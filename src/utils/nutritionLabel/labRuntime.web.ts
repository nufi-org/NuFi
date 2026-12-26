import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { runNutritionLabelScan } from "./engine";
import { WebWorkerImageProcessor } from "./WebWorkerImageProcessor.web";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import { createTesseractWebOcrProvider } from "./ocr/TesseractWebOcrProvider.web";

export const runNutritionLabelLab = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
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
    const result = await runNutritionLabelScan({
      imageUri: params.photoUri,
      imageProcessor: processor,
      ocr,
      scan: {
        region: { x: 0, y: 0, width: dimensions.width, height: dimensions.height },
        budget: "capture",
        minimumConfidence: 0.65,
        scripts: ["eng", "ara"],
        variantLimit: 4,
      },
      parse: { locale: params.locale },
    });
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
        region: { x: 0, y: 0, width: dimensions.width, height: dimensions.height },
        stable: false,
        stabilizationReads: 0,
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

const getImageDimensions = (uri: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });

const assertLabEnabled = (): void => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new Error("Nutrition-label lab mode is disabled.");
  }
};
