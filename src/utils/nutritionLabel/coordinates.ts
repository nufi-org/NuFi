import type { ImageRect, ProcessedNutritionImage } from "./types";

export interface Point {
  x: number;
  y: number;
}

export type PointMapper = (point: Point) => Point;

export const mapRectThrough = (
  rect: ImageRect,
  mapper: PointMapper,
): ImageRect => {
  const corners = [
    mapper({ x: rect.x, y: rect.y }),
    mapper({ x: rect.x + rect.width, y: rect.y }),
    mapper({ x: rect.x, y: rect.y + rect.height }),
    mapper({ x: rect.x + rect.width, y: rect.y + rect.height }),
  ];
  const x = Math.min(...corners.map((point) => point.x));
  const y = Math.min(...corners.map((point) => point.y));
  const right = Math.max(...corners.map((point) => point.x));
  const bottom = Math.max(...corners.map((point) => point.y));
  return { x, y, width: right - x, height: bottom - y };
};

export const createSourceMapper = (
  image: Pick<
    ProcessedNutritionImage,
    "sourceBounds" | "width" | "height"
  >,
  candidatePointToInput: PointMapper = (point) => point,
): PointMapper => (candidatePoint) => {
  const point = candidatePointToInput(candidatePoint);
  return {
    x: image.sourceBounds.x + (point.x / image.width) * image.sourceBounds.width,
    y: image.sourceBounds.y + (point.y / image.height) * image.sourceBounds.height,
  };
};

export const createCropMapping = (
  sourceBounds: ImageRect,
  width: number,
  height: number,
): PointMapper => (point) => ({
  x: sourceBounds.x + (point.x / width) * sourceBounds.width,
  y: sourceBounds.y + (point.y / height) * sourceBounds.height,
});
