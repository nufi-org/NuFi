import { Image } from "react-native";
import * as Crypto from "expo-crypto";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import { createExpoNutritionImageProcessor } from "./expoImageProcessor";
import { runNutritionLabelScan } from "./engine";
import { saveNutritionLabRecord } from "./labSessionStore";
import type { NutritionLabSessionRecord } from "./labSessions";
import { createNativeNutritionOcrProvider } from "./ocr/NativeLatinOcrProvider.native";

export const runNutritionLabelLab = async (params: {
  photoUri: string;
  sessionId: string;
  locale: string;
}): Promise<NutritionLabSessionRecord> => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new Error("Nutrition-label lab mode is disabled.");
  }
  const dimensions = await getImageDimensions(params.photoUri);
  const result = await runNutritionLabelScan({
    imageUri: params.photoUri,
    imageProcessor: createExpoNutritionImageProcessor(),
    ocr: createNativeNutritionOcrProvider(),
    scan: {
      region: { x: 0, y: 0, width: dimensions.width, height: dimensions.height },
      budget: "capture",
      minimumConfidence: 0.65,
      scripts: params.locale.toLowerCase().startsWith("ar") ? ["ara"] : ["eng"],
      variantLimit: 4,
    },
    parse: { locale: params.locale },
  });
  const frameId = Crypto.randomUUID();
  return saveNutritionLabRecord({
    sessionId: params.sessionId,
    frameId,
    createdAt: Date.now(),
    originalDimensions: dimensions,
    region: { x: 0, y: 0, width: dimensions.width, height: dimensions.height },
    stable: false,
    stabilizationReads: 0,
    result,
    cropRef: result.diagnostics.cropUri,
  });
};

const getImageDimensions = (uri: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
