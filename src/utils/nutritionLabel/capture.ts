import type { ImageRect, OcrLine } from "./types";

export type CropEdge = "top" | "right" | "bottom" | "left";

export interface CropInspection {
  partialCrop: boolean;
  touchedEdges: CropEdge[];
}

export const inspectRoiCrop = (
  region: ImageRect,
  lines: OcrLine[],
  imageWidth: number,
  imageHeight: number,
  tolerance = 2,
): CropInspection => {
  const touchedEdges = new Set<CropEdge>();
  const right = region.x + region.width;
  const bottom = region.y + region.height;
  for (const line of lines) {
    const bounds = line.bounds;
    const lineRight = bounds.x + bounds.width;
    const lineBottom = bounds.y + bounds.height;
    if (bounds.x < region.x) touchedEdges.add("left");
    if (lineRight > right) touchedEdges.add("right");
    if (bounds.y < region.y) touchedEdges.add("top");
    if (lineBottom > bottom) touchedEdges.add("bottom");
    if (Math.abs(bounds.x - region.x) <= tolerance) touchedEdges.add("left");
    if (Math.abs(lineRight - right) <= tolerance) touchedEdges.add("right");
    if (Math.abs(bounds.y - region.y) <= tolerance) touchedEdges.add("top");
    if (Math.abs(lineBottom - bottom) <= tolerance) touchedEdges.add("bottom");
  }

  const clippedPastImage =
    region.x < 0 ||
    region.y < 0 ||
    right > imageWidth ||
    bottom > imageHeight;
  return {
    partialCrop: clippedPastImage || touchedEdges.size > 0,
    touchedEdges: [...touchedEdges],
  };
};

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface GlareDetection {
  occluded: boolean;
  ratio: number;
  mask: boolean[];
  columns: number;
  rows: number;
}

export const detectGlareMask = (
  image: RgbaImage,
  options: {
    gridColumns?: number;
    gridRows?: number;
    brightnessThreshold?: number;
    saturationThreshold?: number;
    minimumOccludedRatio?: number;
  } = {},
): GlareDetection => {
  const columns = options.gridColumns ?? 16;
  const rows = options.gridRows ?? 16;
  const brightnessThreshold = options.brightnessThreshold ?? 238;
  const saturationThreshold = options.saturationThreshold ?? 28;
  const minimumOccludedRatio = options.minimumOccludedRatio ?? 0.02;
  const mask: boolean[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.min(
        image.width - 1,
        Math.floor(((column + 0.5) / columns) * image.width),
      );
      const y = Math.min(
        image.height - 1,
        Math.floor(((row + 0.5) / rows) * image.height),
      );
      const offset = (y * image.width + x) * 4;
      const red = image.data[offset] ?? 0;
      const green = image.data[offset + 1] ?? 0;
      const blue = image.data[offset + 2] ?? 0;
      const brightness = Math.max(red, green, blue);
      const saturation = brightness - Math.min(red, green, blue);
      mask.push(
        brightness >= brightnessThreshold && saturation <= saturationThreshold,
      );
    }
  }
  const glarePixels = mask.filter(Boolean).length;
  const ratio = mask.length === 0 ? 0 : glarePixels / mask.length;
  return { occluded: ratio >= minimumOccludedRatio, ratio, mask, columns, rows };
};

export interface FrameRead {
  text: string;
  bounds: ImageRect;
  confidence: number;
}

export interface StabilizedFrameRead {
  stable: boolean;
  text: string;
  reset: boolean;
}

export class FrameReadStabilizer {
  private history: FrameRead[] = [];

  constructor(
    private readonly requiredMatches = 2,
    private readonly minimumTextLength = 4,
    private readonly maximumGeometryDrift = 0.08,
    private readonly minimumConfidence = 0.55,
  ) {}

  push(read: FrameRead): StabilizedFrameRead {
    const previous = this.history.at(-1);
    const moved =
      previous !== undefined &&
      geometryDrift(previous.bounds, read.bounds) > this.maximumGeometryDrift;
    if (moved) this.history = [];
    this.history.push(read);
    this.history = this.history.slice(-this.requiredMatches);
    const matching =
      this.history.length === this.requiredMatches &&
      this.history.every((entry) => normalizeComparableText(entry.text) === normalizeComparableText(read.text)) &&
      normalizeComparableText(read.text).length >= this.minimumTextLength &&
      this.history.every((entry) => entry.confidence >= this.minimumConfidence) &&
      this.history.every((entry) => geometryDrift(entry.bounds, read.bounds) <= this.maximumGeometryDrift);
    return { stable: matching, text: read.text, reset: moved };
  }

  reset(): void {
    this.history = [];
  }
}

const normalizeComparableText = (value: string): string =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

const geometryDrift = (left: ImageRect, right: ImageRect): number => {
  const scale = Math.max(left.width, left.height, 1);
  return (
    (Math.abs(left.x - right.x) +
      Math.abs(left.y - right.y) +
      Math.abs(left.width - right.width) +
      Math.abs(left.height - right.height)) /
    scale
  );
};
