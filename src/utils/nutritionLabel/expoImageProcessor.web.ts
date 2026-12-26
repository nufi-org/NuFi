import { ExpoNutritionImageProcessor } from "./expoImageProcessor";
import { createExpoPixelCodec } from "./expoPixelCodec.web";

export const createExpoNutritionImageProcessor = (): ExpoNutritionImageProcessor =>
  new ExpoNutritionImageProcessor(createExpoPixelCodec());
