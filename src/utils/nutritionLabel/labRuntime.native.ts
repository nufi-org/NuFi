import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { createExpoNutritionImageProcessor } from "./expoImageProcessor.native";
import { runNutritionLabelScan } from "./engine";
import {
  normalizeRoiSelection,
  resolveNormalizedRoi,
  stabilizeNutritionRead,
} from "./capture";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import { createNativeNutritionOcrProvider } from "./ocr/NativeLatinOcrProvider.native";

function resolveLabScripts(locale: string, ocr: ReturnType<typeof createNativeNutritionOcrProvider>) {
  const wantsArabic = locale.toLowerCase().startsWith("ar");
  if (wantsArabic && ocr.capabilities.supportsArabic) return ["ara" as const];
  return ["eng" as const];
}

async function runStabilizedNativeScan(params: {
  photoUri: string;
  locale: string;
  region: ReturnType<typeof resolveNormalizedRoi>;
  scripts: ReturnType<typeof resolveLabScripts>;
  ocr: ReturnType<typeof createNativeNutritionOcrProvider>;
}) {
  const { photoUri, locale, region, scripts, ocr } = params;
  let result = await runNutritionLabelScan({
    imageUri: photoUri,
    imageProcessor: createExpoNutritionImageProcessor(),
    ocr,
    scan: { region, budget: "capture", minimumConfidence: 0.65, scripts, variantLimit: 4 },
    parse: { locale },
  });
  const candidate = result.diagnostics.candidateUris.find(
    ({ variant }) => variant === result.selectedVariant,
  );
  const stabilityStartedAt = Date.now();
  const stability = candidate
    ? await stabilizeNutritionRead(result.diagnostics.rawOcr, () =>
        ocr.recognize(candidate.uri, undefined, scripts),
      )
    : { stable: false, reads: 0 };
  const ocrLatency = stability.reads > 1 ? Date.now() - stabilityStartedAt : 0;
  result = {
    ...result,
    stageLatenciesMs: { ...result.stageLatenciesMs, ocr: result.stageLatenciesMs.ocr + ocrLatency },
  };
  return { result, stability };
}

async function retainNativeArtifacts(params: {
  result: Awaited<ReturnType<typeof runNutritionLabelScan>>;
  sessionId: string;
  frameId: string;
}) {
  const { result, sessionId, frameId } = params;
  const artifactPrefix = `nufi-nutrition-${sessionId}-${frameId}`;
  const retainedCrop = await retainNativePng(result.diagnostics.cropUri, `${artifactPrefix}-crop.png`);
  const retainedCandidates = await Promise.all(
    result.diagnostics.candidateUris.map(async (candidate) => ({
      variant: candidate.variant,
      uri: await retainNativePng(
        candidate.uri,
        `${artifactPrefix}-${safeNativeArtifactName(candidate.variant)}.png`,
      ),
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

export const runNutritionLabelLab = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
  normalizedRoi?: unknown;
}): Promise<NutritionLabSessionRecord> => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new Error("Nutrition-label lab mode is disabled.");
  }
  const dimensions = await getImageDimensions(params.photoUri);
  const ocr = createNativeNutritionOcrProvider();
  const scripts = resolveLabScripts(params.locale, ocr);
  const normalizedRoi = normalizeRoiSelection(params.normalizedRoi);
  const region = resolveNormalizedRoi(normalizedRoi, dimensions.width, dimensions.height);
  const { result, stability } = await runStabilizedNativeScan({
    photoUri: params.photoUri,
    locale: params.locale,
    region,
    scripts,
    ocr,
  });
  const frameId = Crypto.randomUUID();
  const artifacts = await retainNativeArtifacts({ result, sessionId: params.sessionId, frameId });
  return saveNutritionLabRecord({
    sessionId: params.sessionId,
    frameId,
    createdAt: Date.now(),
    originalDimensions: dimensions,
    region,
    stable: stability.stable,
    stabilizationReads: stability.reads,
    result: artifacts.result,
    cropRef: artifacts.retainedCrop,
  });
};
const getImageDimensions = (
  uri: string,
): Promise<{ width: number; height: number }> => Image.getSize(uri);

const retainNativePng = async (
  sourceUri: string,
  fileName: string,
): Promise<string> => {
  const source = new File(sourceUri);
  if (!source.exists) {
    throw new Error("The native nutrition-label crop artifact is unavailable.");
  }
  const bytes = await source.arrayBuffer();
  const destination = new File(Paths.cache, fileName);
  await destination.write(new Uint8Array(bytes));
  return destination.uri;
};

const safeNativeArtifactName = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "variant";
