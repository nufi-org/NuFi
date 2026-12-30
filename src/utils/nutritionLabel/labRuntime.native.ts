import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { createExpoNutritionImageProcessor } from "./expoImageProcessor.native";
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
import { evaluateNutritionPreflight, resolveActiveCropBounds } from "./preflight";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import { createNativeNutritionOcrProvider } from "./ocr/NativeLatinOcrProvider.native";

const runController = new NutritionLabRunController({
  perRunTimeoutMs: NUTRITION_LAB_RUN_TIMEOUT_MS,
  maxPendingRuns: 2,
});

export const cancelNutritionLabelLab = (runId?: string): void => {
  runController.cancel(runId);
};

export const resetNutritionLabelLabEngine = async (): Promise<void> => {
  runController.cancelAll();
};

const assertNativeLabEnabled = (): void => {
  if (getFeatureFlag("nutritionLabelLabEnabled")) return;
  throw new NutritionWorkerError(
    "ocr_unavailable",
    "Nutrition-label lab mode is disabled.",
    { stage: "controller" },
  );
};

function resolveLabScripts(input: {
  locale: string;
  ocr: ReturnType<typeof createNativeNutritionOcrProvider>;
}) {
  const wantsArabic = input.locale.toLowerCase().startsWith("ar");
  if (wantsArabic && input.ocr.capabilities.supportsArabic) return ["ara" as const];
  return ["eng" as const];
}

async function runStabilizedNativeScan(params: {
  photoUri: string;
  locale: string;
  region: ReturnType<typeof resolveNormalizedRoi>;
  scripts: ReturnType<typeof resolveLabScripts>;
  ocr: ReturnType<typeof createBudgetedOcrEngine>;
}): Promise<{
  result: NutritionScanResult;
  stability: RecoverableNutritionReadStability;
}> {
  const { photoUri, locale, region, scripts, ocr } = params;
  let result = await runNutritionLabelScan({
    imageUri: photoUri,
    imageProcessor: createExpoNutritionImageProcessor(),
    ocr,
    scan: {
      region,
      budget: "capture",
      minimumConfidence: 0.65,
      scripts,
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
        () => ocr.recognize(candidate.uri, undefined, scripts),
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

async function retainNativeArtifacts(params: {
  result: NutritionScanResult;
  sessionId: string;
  frameId: string;
}) {
  const { result, sessionId, frameId } = params;
  const artifactPrefix = `nufi-nutrition-${sessionId}-${frameId}`;
  const retainedCrop = await retainNativePng({
    sourceUri: result.diagnostics.cropUri,
    fileName: `${artifactPrefix}-crop.png`,
  });
  const retainedCandidates = await Promise.all(
    result.diagnostics.candidateUris.map(async (candidate) => ({
      variant: candidate.variant,
      uri: await retainNativePng({
        sourceUri: candidate.uri,
        fileName: `${artifactPrefix}-${safeNativeArtifactName({
          value: candidate.variant,
        })}.png`,
      }),
    })),
  );
  return {
    retainedCrop,
    result: {
      ...result,
      diagnostics: {
        ...result.diagnostics,
        cropUri: retainedCrop,
        candidateUris: retainedCandidates,
      },
    },
  };
}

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

const checkAborted = (signal: AbortSignal): void => {
  if (!signal.aborted) return;
  if (signal.reason === "timeout") {
    throw new NutritionWorkerError(
      "ocr_timeout",
      "The nutrition-label capture exceeded its time budget.",
      { stage: "controller" },
    );
  }
  throw new NutritionLabAbortedError();
};

const resolveNativeDimensions = async (input: {
  photoUri: string;
  sessionId: string;
  runId: string;
}): Promise<{ width: number; height: number }> => {
  try {
    return await getImageDimensions({ uri: input.photoUri });
  } catch (error) {
    throw new NutritionLabCaptureQualityError(getErrorMessage(error), {
      issues: ["dimensions"],
      context: {
        sessionId: input.sessionId,
        runId: input.runId,
        frameDimensions: { width: 0, height: 0 },
        cropBounds: { x: 0, y: 0, width: 0, height: 0 },
      },
    });
  }
};

interface NativeCapturePlan {
  dimensions: { width: number; height: number };
  region: ReturnType<typeof resolveNormalizedRoi>;
  runContext: NutritionLabRunContextInfo;
}

const resolveNativeCapturePlan = async (input: {
  photoUri: string;
  sessionId: string;
  normalizedRoi?: unknown;
  context: NutritionLabRunContext;
}): Promise<NativeCapturePlan> => {
  const { photoUri, sessionId, normalizedRoi, context } = input;
  checkAborted(context.signal);
  const dimensions = await resolveNativeDimensions({
    photoUri,
    sessionId,
    runId: context.runId,
  });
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
  const preflight = evaluateNutritionPreflight({
    frame: dimensions,
    crop: cropBounds,
  });
  if (!preflight.ok) {
    throw new NutritionLabCaptureQualityError(
      "Capture quality preflight failed; reframe the nutrition label before OCR.",
      { issues: preflight.issues, context: runContext },
    );
  }
  checkAborted(context.signal);
  return { dimensions, region, runContext };
};

const applyNativeScanFailure = (input: {
  result: NutritionScanResult;
  stability: RecoverableNutritionReadStability;
  context: NutritionLabRunContextInfo;
}): NutritionScanResult => {
  const { result, stability, context } = input;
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
  if (!result.engineFailure) return result;
  return {
    ...result,
    engineFailure: enrichDiagnostic(result.engineFailure, context),
  };
};

const resolveFailureStage = (error: unknown): string => {
  if (error instanceof NutritionWorkerError) {
    if (error.stage) return error.stage;
  }
  return "scan";
};

const throwNativeCaptureFailure = (input: {
  error: unknown;
  runContext: NutritionLabRunContextInfo;
}): never => {
  const { error, runContext } = input;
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

const runNativeCaptureWithProvider = async (input: {
  photoUri: string;
  sessionId: string;
  locale: string;
  plan: NativeCapturePlan;
  ocr: ReturnType<typeof createBudgetedOcrEngine>;
  scripts: ReturnType<typeof resolveLabScripts>;
  context: NutritionLabRunContext;
}): Promise<NutritionLabSessionRecord> => {
  const { photoUri, sessionId, locale, plan, ocr, scripts, context } = input;
  try {
    const scan = await runStabilizedNativeScan({
      photoUri,
      locale,
      region: plan.region,
      scripts,
      ocr,
    });
    const result = applyNativeScanFailure({
      result: scan.result,
      stability: scan.stability,
      context: plan.runContext,
    });
    checkAborted(context.signal);
    const frameId = Crypto.randomUUID();
    const artifacts = await retainNativeArtifacts({
      result,
      sessionId,
      frameId,
    });
    return saveNutritionLabRecord({
      sessionId,
      frameId,
      runId: context.runId,
      createdAt: Date.now(),
      originalDimensions: plan.dimensions,
      region: plan.region,
      stable: scan.stability.stable,
      stabilizationReads: scan.stability.reads,
      result: artifacts.result,
      cropRef: artifacts.retainedCrop,
    });
  } catch (error) {
    return throwNativeCaptureFailure({ error, runContext: plan.runContext });
  }
};

const executeNativeCapture = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
  normalizedRoi?: unknown;
  context: NutritionLabRunContext;
}): Promise<NutritionLabSessionRecord> => {
  const { photoUri, sessionId, locale, normalizedRoi, context } = params;
  assertNativeLabEnabled();
  const plan = await resolveNativeCapturePlan({
    photoUri,
    sessionId,
    normalizedRoi,
    context,
  });
  const provider = createNativeNutritionOcrProvider();
  const scripts = resolveLabScripts({ locale, ocr: provider });
  const ocr = createBudgetedOcrEngine(provider, {
    perCallTimeoutMs: NUTRITION_LAB_OCR_CALL_TIMEOUT_MS,
    maxCalls: NUTRITION_LAB_MAX_OCR_CALLS,
    signal: context.signal,
    stage: "ocr",
  });
  return runNativeCaptureWithProvider({
    photoUri,
    sessionId,
    locale,
    plan,
    ocr,
    scripts,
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
  assertNativeLabEnabled();
  const runId = params.runId || Crypto.randomUUID();
  return runController.run(runId, (context) =>
    executeNativeCapture({
      photoUri: params.photoUri,
      sessionId: params.sessionId,
      locale: params.locale,
      normalizedRoi: params.normalizedRoi,
      context,
    }),
  );
};

const getImageDimensions = (input: {
  uri: string;
}): Promise<{ width: number; height: number }> => Image.getSize(input.uri);

const retainNativePng = async (input: {
  sourceUri: string;
  fileName: string;
}): Promise<string> => {
  const source = new File(input.sourceUri);
  if (!source.exists) {
    throw new Error("The native nutrition-label crop artifact is unavailable.");
  }
  const bytes = await source.arrayBuffer();
  const destination = new File(Paths.cache, input.fileName);
  await destination.write(new Uint8Array(bytes));
  return destination.uri;
};

const safeNativeArtifactName = (input: { value: string }): string =>
  input.value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "variant";
