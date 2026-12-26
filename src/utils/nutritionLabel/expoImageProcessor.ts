import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { mapRectThrough } from "./coordinates";
import { detectGlareMask } from "./capture";
import { createPreprocessingVariants } from "./preprocessing";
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

const isPositiveRect = (rect: ImageRect): boolean =>
  Number.isFinite(rect.x) &&
  Number.isFinite(rect.y) &&
  Number.isFinite(rect.width) &&
  Number.isFinite(rect.height) &&
  rect.width > 0 &&
  rect.height > 0;

export class ExpoNutritionImageProcessor implements AdvancedNutritionImageProcessor {
  readonly type = "advanced" as const;

  constructor(private readonly pixelCodec: PixelCodec) {}

  async crop(
    imageUri: string,
    region: ImageRect,
    options: { glareDetection?: boolean } = {},
  ): Promise<ProcessedNutritionImage> {
    if (!imageUri.trim()) throw new Error("A local image URI is required.");
    if (!isPositiveRect(region)) {
      throw new Error(
        "The nutrition label crop must be a positive image rectangle.",
      );
    }

    const sourceImage =
      await ImageManipulator.manipulate(imageUri).renderAsync();
    const sourceWidth = sourceImage.width;
    const sourceHeight = sourceImage.height;
    const left = clamp(Math.floor(region.x), 0, sourceWidth);
    const top = clamp(Math.floor(region.y), 0, sourceHeight);
    const right = clamp(Math.ceil(region.x + region.width), 0, sourceWidth);
    const bottom = clamp(Math.ceil(region.y + region.height), 0, sourceHeight);
    if (right <= left || bottom <= top) {
      throw new Error(
        "The nutrition label crop does not intersect the source image.",
      );
    }

    const sourceBounds = {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    };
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
    const mapRectToSource = (bounds: ImageRect): ImageRect =>
      mapRectThrough(bounds, (point) => ({
        x: sourceBounds.x + (point.x / cropped.width) * sourceBounds.width,
        y: sourceBounds.y + (point.y / cropped.height) * sourceBounds.height,
      }));
    let glareOccluded = false;
    let occludedBounds: ImageRect[] = [];
    let glareMask: ProcessedNutritionImage["glareMask"] = null;
    if (options.glareDetection) {
      const image = await this.pixelCodec.read(savedCrop.uri);
      const glare = detectGlareMask(image);
      glareOccluded = glare.occluded;
      glareMask = {
        width: glare.columns,
        height: glare.rows,
        values: glare.mask,
      };
      occludedBounds = glare.mask.flatMap((isGlare, index) => {
        if (!isGlare) return [];
        const column = index % glare.columns;
        const row = Math.floor(index / glare.columns);
        return [
          mapRectToSource({
            x: (column / glare.columns) * image.width,
            y: (row / glare.rows) * image.height,
            width: image.width / glare.columns,
            height: image.height / glare.rows,
          }),
        ];
      });
    }
    return {
      uri: savedCrop.uri,
      width: cropped.width,
      height: cropped.height,
      sourceWidth,
      sourceHeight,
      sourceBounds,
      partialCrop:
        region.x < 0 ||
        region.y < 0 ||
        region.x + region.width > sourceWidth ||
        region.y + region.height > sourceHeight,
      glareOccluded,
      glareMask,
      occludedBounds,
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

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

export type { RgbaImage };
