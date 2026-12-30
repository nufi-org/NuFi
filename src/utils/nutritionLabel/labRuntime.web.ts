import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { runNutritionLabelScan, type NutritionScanResult } from "./engine";
import {
  normalizeRoiSelection,
  resolveNormalizedRoi,
  stabilizeNutritionReadRecoverably,
  type RecoverableNutritionReadStability,
} from "./capture";
import {
  NutritionLabAbortedError,
  NutritionLabCaptureQualityError,
  NutritionLabEngineFailure,
  NutritionWorkerError,
  classifyNutritionLabError,
  getErrorMessage,
  isNutritionLabAbortError,
  type NutritionLabErrorDiagnostic,
  type NutritionLabRunContextInfo,
} from "./errors";
import {
  NUTRITION_LAB_OCR_CALL_TIMEOUT_MS,
  NUTRITION_LAB_MAX_OCR_CALLS,
  createBudgetedOcrEngine,
} from "./ocrBudget";
import {
  NUTRITION_LAB_RUN_TIMEOUT_MS,
  NutritionLabRunController,
  type NutritionLabRunContext,
} from "./labRunController";
import { resolveActiveCropBounds } from "./preflight";
import { runWebImagePreflight } from "./preflightImage.web";
import { WebWorkerImageProcessor } from "./WebWorkerImageProcessor.web";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import {
  createTesseractWebOcrProvider,
  type TesseractWebOcrProvider,
} from "./ocr/TesseractWebOcrProvider.web";

const OCR_ASSETS = {
  workerUri: "/nutrition-ocr/worker.min.js",
  coreUri: "/nutrition-ocr/tesseract-core-lstm.wasm.js",
  languageDataUri: "/nutrition-ocr",
};

const runController = new NutritionLabRunController({
  perRunTimeoutMs: NUTRITION_LAB_RUN_TIMEOUT_MS,
  maxPendingRuns: 2,
});

let sharedOcrProvider: TesseractWebOcrProvider | null = null;
let sharedOcrProviderPromise: Promise<TesseractWebOcrProvider> | null = null;

const getSharedOcrProvider = async (): Promise<TesseractWebOcrProvider> => {
  if (sharedOcrProvider) return sharedOcrProvider;
  if (!sharedOcrProviderPromise) {
    const pending = createTesseractWebOcrProvider(OCR_ASSETS)
      .then((provider) => {
        if (sharedOcrProviderPromise === pending) {
          sharedOcrProvider = provider;
        } else {
          void provider.dispose();
        }
        return provider;
      })
      .catch((error: unknown) => {
        if (sharedOcrProviderPromise === pending) {
          sharedOcrProviderPromise = null;
        }
        throw error;
      });
    sharedOcrProviderPromise = pending;
  }
  return sharedOcrProviderPromise;
};

export const cancelNutritionLabelLab = (runId?: string): void => {
  runController.cancel(runId);
};

export const resetNutritionLabelLabEngine = async (): Promise<void> => {
  runController.cancelAll();
  const provider = sharedOcrProvider;
  sharedOcrProvider = null;
  sharedOcrProviderPromise = null;
  if (provider) {
    await provider.resetEngine().catch(() => undefined);
  }
};

const enrichDiagnostic = (
  diagnostic: NutritionLabErrorDiagnostic,
  context: NutritionLabRunContextInfo,
): NutritionLabErrorDiagnostic => ({
  ...diagnostic,
  sessionId: context.sessionId,
  runId: context.runId,
  frameDimensions: context.frameDimensions,
  cropBounds: context.cropBounds,
});

interface WebScanOutcome {
  result: NutritionScanResult;
  stability: RecoverableNutritionReadStability;
}

async function runWebNutritionScan(params: {
  photoUri: string;
  locale: string;
  region: ReturnType<typeof resolveNormalizedRoi>;
  processor: WebWorkerImageProcessor;
  ocr: ReturnType<typeof createBudgetedOcrEngine>;
}): Promise<WebScanOutcome> {
  const { photoUri, locale, region, processor, ocr } = params;
  const scripts = ["eng", "ara"] as const;
  let result = await runNutritionLabelScan({
    imageUri: photoUri,
    imageProcessor: processor,
    ocr,
    scan: {
      region,
      budget: "capture",
      minimumConfidence: 0.65,
      scripts: [...scripts],
      variantLimit: 4,
    },
    parse: { locale },
  });
  const candidate = result.diagnostics.candidateUris.find(
    ({ variant }) => variant === result.selectedVariant,
  );
  const stabilityStartedAt = Date.now();
  const stability = candidate
    ? await stabilizeNutritionReadRecoverably(
        result.diagnostics.rawOcr,
        () => ocr.recognize(candidate.uri, undefined, [...scripts]),
        { maximumReads: 3 },
      )
    : ({ stable: false, reads: 0 } satisfies RecoverableNutritionReadStability);
  const ocrLatency = stability.reads > 1 ? Date.now() - stabilityStartedAt : 0;
  result = {
    ...result,
    stageLatenciesMs: {
      ...result.stageLatenciesMs,
      ocr: result.stageLatenciesMs.ocr + ocrLatency,
    },
  };
  return { result, stability };
}

async function collectWebLabArtifacts(result: NutritionScanResult) {
  const candidateBlobs = Object.fromEntries(
    await Promise.all(
      result.diagnostics.candidateUris.map(async ({ variant, uri }) => [
        variant,
        await (await fetch(uri)).blob(),
      ]),
    ),
  );
  const cropBlob = await (await fetch(result.diagnostics.cropUri)).blob();
  return { cropBlob, candidateBlobs };
}

const checkAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw signal.reason === "timeout"
      ? new NutritionWorkerError(
          "ocr_timeout",
          "The nutrition-label capture exceeded its time budget.",
          { stage: "controller" },
        )
      : new NutritionLabAbortedError();
  }
};

const resolveDimensionsForCapture = async (
  photoUri: string,
  sessionId: string,
  runId: string,
): Promise<{ width: number; height: number }> => {
  try {
    return await getImageDimensions(photoUri);
  } catch (error) {
    throw new NutritionLabCaptureQualityError(getErrorMessage(error), {
      issues: ["dimensions"],
      context: {
        sessionId,
        runId,
        frameDimensions: { width: 0, height: 0 },
        cropBounds: { x: 0, y: 0, width: 0, height: 0 },
      },
    });
  }
};

const applyScanFailure = (params: {
  result: NutritionScanResult;
  stability: RecoverableNutritionReadStability;
  context: NutritionLabRunContextInfo;
}): NutritionScanResult => {
  const { result, stability, context } = params;
  if (stability.failure !== undefined) {
    if (isNutritionLabAbortError(stability.failure)) throw stability.failure;
    const diagnostic = enrichDiagnostic(
      classifyNutritionLabError(stability.failure, {
        ...context,
        stage: "stabilize",
      }),
      context,
    );
    return { ...result, engineFailure: diagnostic };
  }
  if (result.engineFailure) {
    return {
      ...result,
      engineFailure: enrichDiagnostic(result.engineFailure, context),
    };
  }
  return result;
};

interface WebCapturePlan {
  dimensions: { width: number; height: number };
  region: ReturnType<typeof resolveNormalizedRoi>;
  runContext: NutritionLabRunContextInfo;
}

const createPreflightError = (input: {
  preflight: Awaited<ReturnType<typeof runWebImagePreflight>>;
  runContext: NutritionLabRunContextInfo;
}): NutritionLabCaptureQualityError =>
  new NutritionLabCaptureQualityError(
    "Capture quality preflight failed; reframe the nutrition label before OCR.",
    {
      issues: input.preflight.issues,
      context: input.runContext,
      metrics: {
        contrast: input.preflight.metrics.contrast,
        clippedGlareRatio: input.preflight.metrics.clippedGlareRatio,
      },
    },
  );

const resolveWebCapturePlan = async (input: {
  photoUri: string;
  sessionId: string;
  normalizedRoi?: unknown;
  context: NutritionLabRunContext;
}): Promise<WebCapturePlan> => {
  const { photoUri, sessionId, normalizedRoi, context } = input;
  checkAborted(context.signal);
  const dimensions = await resolveDimensionsForCapture(
    photoUri,
    sessionId,
    context.runId,
  );
  const normalized = normalizeRoiSelection(normalizedRoi);
  const region = resolveNormalizedRoi(
    normalized,
    dimensions.width,
    dimensions.height,
  );
  const cropBounds = resolveActiveCropBounds({
    frame: dimensions,
    crop: region,
  });
  const runContext: NutritionLabRunContextInfo = {
    sessionId,
    runId: context.runId,
    frameDimensions: dimensions,
    cropBounds,
  };
  checkAborted(context.signal);
  const preflight = await runWebImagePreflight({
    imageUri: photoUri,
    frame: dimensions,
    crop: cropBounds,
  });
  if (!preflight.ok) throw createPreflightError({ preflight, runContext });
  checkAborted(context.signal);
  return { dimensions, region, runContext };
};

const shouldResetWebEngine = (error: unknown): boolean => {
  if (isNutritionLabAbortError(error)) return true;
  if (error instanceof NutritionWorkerError) {
    return error.code === "ocr_timeout";
  }
  return false;
};

const resolveFailureStage = (error: unknown): string => {
  if (error instanceof NutritionWorkerError) {
    if (error.stage) return error.stage;
  }
  return "scan";
};

const failWebCapture = async (input: {
  error: unknown;
  provider: TesseractWebOcrProvider;
  runContext: NutritionLabRunContextInfo;
}): Promise<never> => {
  const { error, provider, runContext } = input;
  if (shouldResetWebEngine(error)) {
    await provider.resetEngine().catch(() => undefined);
  }
  if (isNutritionLabAbortError(error)) throw error;
  if (error instanceof NutritionLabCaptureQualityError) throw error;
  const diagnostic = enrichDiagnostic(
    classifyNutritionLabError(error, {
      ...runContext,
      stage: resolveFailureStage(error),
    }),
    runContext,
  );
  throw new NutritionLabEngineFailure(diagnostic, error);
};

const runWebCaptureWithProvider = async (input: {
  photoUri: string;
  locale: string;
  sessionId: string;
  plan: WebCapturePlan;
  ocr: ReturnType<typeof createBudgetedOcrEngine>;
  provider: TesseractWebOcrProvider;
  context: NutritionLabRunContext;
}): Promise<NutritionLabSessionRecord> => {
  const { photoUri, locale, sessionId, plan, ocr, provider, context } = input;
  const processor = new WebWorkerImageProcessor();
  try {
    const scan = await runWebNutritionScan({
      photoUri,
      locale,
      region: plan.region,
      processor,
      ocr,
    });
    const result = applyScanFailure({
      result: scan.result,
      stability: scan.stability,
      context: plan.runContext,
    });
    checkAborted(context.signal);
    const frameId = Crypto.randomUUID();
    const { cropBlob, candidateBlobs } = await collectWebLabArtifacts(result);
    return await saveNutritionLabRecord(
      {
        sessionId,
        frameId,
        runId: context.runId,
        createdAt: Date.now(),
        originalDimensions: plan.dimensions,
        region: plan.region,
        stable: scan.stability.stable,
        stabilizationReads: scan.stability.reads,
        result,
        cropRef: null,
      },
      cropBlob,
      candidateBlobs,
    );
  } catch (error) {
    return failWebCapture({ error, provider, runContext: plan.runContext });
  } finally {
    await processor.dispose().catch(() => undefined);
  }
};

const executeWebCapture = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
  normalizedRoi?: unknown;
  context: NutritionLabRunContext;
}): Promise<NutritionLabSessionRecord> => {
  const { photoUri, sessionId, locale, normalizedRoi, context } = params;
  assertLabEnabled();
  const plan = await resolveWebCapturePlan({
    photoUri,
    sessionId,
    normalizedRoi,
    context,
  });
  const provider = await getSharedOcrProvider();
  const ocr = createBudgetedOcrEngine(provider, {
    perCallTimeoutMs: NUTRITION_LAB_OCR_CALL_TIMEOUT_MS,
    maxCalls: NUTRITION_LAB_MAX_OCR_CALLS,
    signal: context.signal,
    stage: "ocr",
  });
  return runWebCaptureWithProvider({
    photoUri,
    locale,
    sessionId,
    plan,
    ocr,
    provider,
    context,
  });
};

export const runNutritionLabelLab = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
  normalizedRoi?: unknown;
  runId?: string;
}): Promise<NutritionLabSessionRecord> => {
  assertLabEnabled();
  const runId = params.runId || Crypto.randomUUID();
  return runController.run(runId, (context) =>
    executeWebCapture({
      photoUri: params.photoUri,
      sessionId: params.sessionId,
      locale: params.locale,
      normalizedRoi: params.normalizedRoi,
      context,
    }),
  );
};

const getImageDimensions = (
  uri: string,
): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (error) =>
        reject(
          new Error(
            `Unable to read local image dimensions: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
        ),
    );
  });

const assertLabEnabled = (): void => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new NutritionWorkerError(
      "ocr_unavailable",
      "Nutrition-label lab mode is disabled.",
      { stage: "controller" },
    );
  }
};
