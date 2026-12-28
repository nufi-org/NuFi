import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { runNutritionLabelScan } from "./engine";
import {
  normalizeRoiSelection,
  resolveNormalizedRoi,
  stabilizeNutritionRead,
} from "./capture";
import { WebWorkerImageProcessor } from "./WebWorkerImageProcessor.web";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import { createTesseractWebOcrProvider } from "./ocr/TesseractWebOcrProvider.web";

export const runNutritionLabelLab = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
  normalizedRoi?: unknown;
}): Promise<NutritionLabSessionRecord> => {
  assertLabEnabled();
  const dimensions = await getImageDimensions(params.photoUri);
  const processor = new WebWorkerImageProcessor();
  let ocr: Awaited<ReturnType<typeof createTesseractWebOcrProvider>> | undefined;
  try {
    ocr = await createTesseractWebOcrProvider({
      workerUri: "/nutrition-ocr/worker.min.js",
      coreUri: "/nutrition-ocr/tesseract-core-lstm.wasm.js",
      languageDataUri: "/nutrition-ocr",
    });
    const scripts = ["eng", "ara"] as const;
    const normalizedRoi = normalizeRoiSelection(params.normalizedRoi);
    const region = resolveNormalizedRoi(normalizedRoi, dimensions.width, dimensions.height);
    let result = await runNutritionLabelScan({
      imageUri: params.photoUri,
      imageProcessor: processor,
      ocr,
      scan: {
        region,
        budget: "capture",
        minimumConfidence: 0.65,
        scripts: [...scripts],
        variantLimit: 4,
      },
      parse: { locale: params.locale },
    });
    const candidate = result.diagnostics.candidateUris.find(
      ({ variant }) => variant === result.selectedVariant,
    );
    const stabilityStartedAt = Date.now();
    const stability = candidate
      ? await stabilizeNutritionRead(result.diagnostics.rawOcr, () =>
          ocr!.recognize(candidate.uri, undefined, [...scripts]),
        )
      : { stable: false, reads: 0 };
    result = {
      ...result,
      stageLatenciesMs: {
        ...result.stageLatenciesMs,
        ocr:
          result.stageLatenciesMs.ocr +
          (stability.reads > 1 ? Date.now() - stabilityStartedAt : 0),
      },
    };
    const frameId = Crypto.randomUUID();
    const candidateBlobs = Object.fromEntries(
      await Promise.all(
        result.diagnostics.candidateUris.map(async ({ variant, uri }) => [
          variant,
          await (await fetch(uri)).blob(),
        ]),
      ),
    );
    const cropBlob = await (await fetch(result.diagnostics.cropUri)).blob();
    return await saveNutritionLabRecord(
      {
        sessionId: params.sessionId,
        frameId,
        createdAt: Date.now(),
        originalDimensions: dimensions,
        region,
        stable: stability.stable,
        stabilizationReads: stability.reads,
        result,
        cropRef: null,
      },
      cropBlob,
      candidateBlobs,
    );
  } finally {
    await processor.dispose();
    if (ocr) await ocr.dispose();
  }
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
    throw new Error("Nutrition-label lab mode is disabled.");
  }
};
