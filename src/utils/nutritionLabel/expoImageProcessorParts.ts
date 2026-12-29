import { mapRectThrough } from "./coordinates";
import { detectGlareMask } from "./capture";
import type { PixelCodec } from "./pixelCodec";
import type { ImageRect, ProcessedNutritionImage } from "./types";

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

const isPositiveRect = (rect: ImageRect): boolean =>
  Number.isFinite(rect.x) &&
  Number.isFinite(rect.y) &&
  Number.isFinite(rect.width) &&
  Number.isFinite(rect.height) &&
  rect.width > 0 &&
  rect.height > 0;

export function resolveCropSourceBounds(
  region: ImageRect,
  sourceWidth: number,
  sourceHeight: number,
): ImageRect {
  if (!isPositiveRect(region)) {
    throw new Error(
      "The nutrition label crop must be a positive image rectangle.",
    );
  }
  const left = clamp(Math.floor(region.x), 0, sourceWidth);
  const top = clamp(Math.floor(region.y), 0, sourceHeight);
  const right = clamp(Math.ceil(region.x + region.width), 0, sourceWidth);
  const bottom = clamp(Math.ceil(region.y + region.height), 0, sourceHeight);
  if (right <= left || bottom <= top) {
    throw new Error(
      "The nutrition label crop does not intersect the source image.",
    );
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function buildCropMapper(params: {
  sourceBounds: ImageRect;
  croppedWidth: number;
  croppedHeight: number;
}): (bounds: ImageRect) => ImageRect {
  const { sourceBounds, croppedWidth, croppedHeight } = params;
  return (bounds) =>
    mapRectThrough(bounds, (point) => ({
      x: sourceBounds.x + (point.x / croppedWidth) * sourceBounds.width,
      y: sourceBounds.y + (point.y / croppedHeight) * sourceBounds.height,
    }));
}

export interface CropGlareState {
  glareOccluded: boolean;
  glareMask: ProcessedNutritionImage["glareMask"];
  occludedBounds: ImageRect[];
  mapRectToSource: (bounds: ImageRect) => ImageRect;
}

function buildOccludedBounds(params: {
  mask: boolean[];
  columns: number;
  rows: number;
  imageWidth: number;
  imageHeight: number;
  mapRectToSource: (bounds: ImageRect) => ImageRect;
}): ImageRect[] {
  const { mask, columns, rows, imageWidth, imageHeight, mapRectToSource } = params;
  return mask.flatMap((isGlare, index) => {
    if (!isGlare) return [];
    const column = index % columns;
    const row = Math.floor(index / columns);
    return [
      mapRectToSource({
        x: (column / columns) * imageWidth,
        y: (row / rows) * imageHeight,
        width: imageWidth / columns,
        height: imageHeight / rows,
      }),
    ];
  });
}

export async function detectCropGlareState(params: {
  pixelCodec: PixelCodec;
  savedUri: string;
  mapRectToSource: (bounds: ImageRect) => ImageRect;
}): Promise<Pick<CropGlareState, "glareOccluded" | "glareMask" | "occludedBounds">> {
  const { pixelCodec, savedUri, mapRectToSource } = params;
  const image = await pixelCodec.read(savedUri);
  const glare = detectGlareMask(image);
  return {
    glareOccluded: glare.occluded,
    glareMask: {
      width: glare.columns,
      height: glare.rows,
      values: glare.mask,
    },
    occludedBounds: buildOccludedBounds({
      mask: glare.mask,
      columns: glare.columns,
      rows: glare.rows,
      imageWidth: image.width,
      imageHeight: image.height,
      mapRectToSource,
    }),
  };
}
