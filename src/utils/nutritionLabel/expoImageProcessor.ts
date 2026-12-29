import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { mapRectThrough } from "./coordinates";
import { createPreprocessingVariants } from "./preprocessing";
import {
  buildCropMapper,
  detectCropGlareState,
  resolveCropSourceBounds,
} from "./expoImageProcessorParts";
import type { PixelCodec } from "./pixelCodec";
import type {
  AdvancedNutritionImageProcessor,
  ImageRect,
  NutritionImageVariant,
  PreprocessingToggles,
  ProcessedNutritionImage,
} from "./types";
import type { RgbaImage } from "./capture";

const DEFAULT_TOGGLES: PreprocessingToggles = {
  contrast: true,
  denoise: true,
  upscale: true,
  deskew: true,
  curvature: true,
  strokeWeight: true,
  gridLines: true,
  inverted: true,
};

export class ExpoNutritionImageProcessor implements AdvancedNutritionImageProcessor {
  readonly type = "advanced" as const;

  constructor(private readonly pixelCodec: PixelCodec) {}

  async crop(
    imageUri: string,
    region: ImageRect,
    options: { glareDetection?: boolean } = {},
  ): Promise<ProcessedNutritionImage> {
    if (!imageUri.trim()) throw new Error("A local image URI is required.");
    const sourceImage =
      await ImageManipulator.manipulate(imageUri).renderAsync();
    const sourceBounds = resolveCropSourceBounds(
      region,
      sourceImage.width,
      sourceImage.height,
    );
    const cropped = await ImageManipulator.manipulate(imageUri)
      .crop({
        originX: sourceBounds.x,
        originY: sourceBounds.y,
        width: sourceBounds.width,
        height: sourceBounds.height,
      })
      .renderAsync();
    const savedCrop = await cropped.saveAsync({
      format: SaveFormat.PNG,
      compress: 1,
    });
    const mapRectToSource = buildCropMapper({
      sourceBounds,
      croppedWidth: cropped.width,
      croppedHeight: cropped.height,
    });
    const glareState = options.glareDetection
      ? await detectCropGlareState({
          pixelCodec: this.pixelCodec,
          savedUri: savedCrop.uri,
          mapRectToSource,
        })
      : { glareOccluded: false, glareMask: null, occludedBounds: [] };
    return {
      uri: savedCrop.uri,
      width: cropped.width,
      height: cropped.height,
      sourceWidth: sourceImage.width,
      sourceHeight: sourceImage.height,
      sourceBounds,
      partialCrop:
        region.x < 0 ||
        region.y < 0 ||
        region.x + region.width > sourceImage.width ||
        region.y + region.height > sourceImage.height,
      ...glareState,
      mapRectToSource,
    };
  }

  async createVariants(
    image: ProcessedNutritionImage,
    options: Parameters<AdvancedNutritionImageProcessor["createVariants"]>[1],
  ): Promise<NutritionImageVariant[]> {
    const rgba = await this.pixelCodec.read(image.uri);
    if (rgba.width !== image.width || rgba.height !== image.height) {
      throw new Error(
        "Pixel decoder dimensions do not match the cropped image.",
      );
    }
    const variants = createPreprocessingVariants(rgba, {
      includeAdvanced: options.includeAdvanced,
      includeSegmentedRowsAndCells: options.includeSegmentedRowsAndCells,
      toggles: { ...DEFAULT_TOGGLES, ...options.toggles },
      confidence: options.confidence ?? 0,
      minimumConfidence: options.minimumConfidence ?? 0.65,
      remainingBudgetMs: options.remainingBudgetMs ?? 0,
      skewDegrees: options.skewDegrees,
      curvature: options.curvature,
      strokeAdjustment: options.strokeAdjustment,
    });

    return Promise.all(
      variants.map(async (variant): Promise<NutritionImageVariant> => {
        const uri =
          variant.id === "raw"
            ? image.uri
            : await this.pixelCodec.write(variant.image);
        const mapRectToSource = (bounds: ImageRect): ImageRect =>
          mapRectThrough(bounds, (point) => {
            const inputPoint = variant.mapPointToInput?.(point) ?? point;
            return {
              x:
                image.sourceBounds.x +
                (inputPoint.x / image.width) * image.sourceBounds.width,
              y:
                image.sourceBounds.y +
                (inputPoint.y / image.height) * image.sourceBounds.height,
            };
          });
        return {
          ...image,
          id: variant.id,
          uri,
          width: variant.image.width,
          height: variant.image.height,
          mapRectToSource,
        };
      }),
    );
  }
}

export type { RgbaImage };
