import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { mapRectThrough } from "./coordinates";
import { detectGlareMask } from "./capture";
import { createPreprocessingVariants } from "./preprocessing";
import type {
  AdvancedNutritionImageProcessor,
  ImageRect,
  NutritionImageVariant,
  PreprocessingToggles,
  ProcessedNutritionImage,
} from "./types";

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

export class NodeSharpImageProcessor implements AdvancedNutritionImageProcessor {
  readonly type = "advanced" as const;

  readonly diagnosticsDirectory: string;

  constructor(
    diagnosticsDirectory = mkdtempSync(join(tmpdir(), "nufi-label-")),
  ) {
    this.diagnosticsDirectory = diagnosticsDirectory;
    mkdirSync(diagnosticsDirectory, { recursive: true });
  }

  async crop(
    imageUri: string,
    region: ImageRect,
    options: { glareDetection?: boolean } = {},
  ): Promise<ProcessedNutritionImage> {
    const decoded = await sharp(imageUri)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const sourceWidth = decoded.info.width;
    const sourceHeight = decoded.info.height;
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
    const croppedPixels = await sharp(decoded.data, {
      raw: {
        width: sourceWidth,
        height: sourceHeight,
        channels: 4,
      },
    })
      .extract({
        left,
        top,
        width: sourceBounds.width,
        height: sourceBounds.height,
      })
      .png()
      .toBuffer({ resolveWithObject: true });
    const cropPath = join(this.diagnosticsDirectory, "crop.png");
    await sharp(croppedPixels.data).png().toFile(cropPath);
    const mapRectToSource = (bounds: ImageRect): ImageRect =>
      mapRectThrough(bounds, (point) => ({
        x:
          sourceBounds.x +
          (point.x / croppedPixels.info.width) * sourceBounds.width,
        y:
          sourceBounds.y +
          (point.y / croppedPixels.info.height) * sourceBounds.height,
      }));
    let glareOccluded = false;
    let occludedBounds: ImageRect[] = [];
    let glareMask: ProcessedNutritionImage["glareMask"] = null;
    if (options.glareDetection) {
      const image = {
        width: croppedPixels.info.width,
        height: croppedPixels.info.height,
        data: new Uint8ClampedArray(croppedPixels.data),
      };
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
      uri: cropPath,
      width: croppedPixels.info.width,
      height: croppedPixels.info.height,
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
    const decoded = await sharp(image.uri)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (
      decoded.info.width !== image.width ||
      decoded.info.height !== image.height
    ) {
      throw new Error(
        "Pixel decoder dimensions do not match the cropped image.",
      );
    }
    const rgba = {
      width: decoded.info.width,
      height: decoded.info.height,
      data: new Uint8ClampedArray(decoded.data),
    };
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
        let uri = image.uri;
        if (variant.id !== "raw") {
          uri = join(
            this.diagnosticsDirectory,
            `${safeFileName(variant.id)}.png`,
          );
          await sharp(Buffer.from(variant.image.data), {
            raw: {
              width: variant.image.width,
              height: variant.image.height,
              channels: 4,
            },
          })
            .png()
            .toFile(uri);
        }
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

const safeFileName = (value: string): string =>
  value.replace(/[^A-Za-z0-9_-]+/g, "_");

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));
