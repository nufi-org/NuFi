import { ExpoNutritionImageProcessor } from "./expoImageProcessor";
import { createExpoPixelCodec } from "./expoPixelCodec.native";

export const createExpoNutritionImageProcessor = (): ExpoNutritionImageProcessor =>
  new ExpoNutritionImageProcessor(createExpoPixelCodec());
