import type { ImageRect, OcrLine, OcrRead } from "./types";

export interface NormalizedRoiSelection {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_NORMALIZED_ROI: NormalizedRoiSelection = Object.freeze({
  x: 0.14,
  y: 0.12,
  width: 0.72,
  height: 0.76,
});

export const normalizeRoiSelection = (
  value: unknown,
  fallback: NormalizedRoiSelection = DEFAULT_NORMALIZED_ROI,
): NormalizedRoiSelection => {
  if (!value || typeof value !== "object") return { ...fallback };
  const candidate = value as Partial<NormalizedRoiSelection>;
  const numbers = [candidate.x, candidate.y, candidate.width, candidate.height];
  if (
    numbers.some(
      (number) =>
        typeof number !== "number" ||
        !Number.isFinite(number) ||
        number < 0 ||
        number > 1,
    )
  ) {
    return { ...fallback };
  }
  if ((candidate.width ?? 0) <= 0 || (candidate.height ?? 0) <= 0) {
    return { ...fallback };
  }
  if ((candidate.x ?? 0) + (candidate.width ?? 0) > 1 ||
      (candidate.y ?? 0) + (candidate.height ?? 0) > 1) {
    return { ...fallback };
  }
  return {
    x: candidate.x!,
    y: candidate.y!,
    width: candidate.width!,
    height: candidate.height!,
  };
};

export const resolveNormalizedRoi = (
  selection: unknown,
  imageWidth: number,
  imageHeight: number,
): ImageRect => {
  const roi = normalizeRoiSelection(selection);
  return {
    x: Math.floor(roi.x * imageWidth),
    y: Math.floor(roi.y * imageHeight),
    width: Math.max(1, Math.ceil(roi.width * imageWidth)),
    height: Math.max(1, Math.ceil(roi.height * imageHeight)),
  };
};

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

const estimateDarkInkRatio = (image: RgbaImage): number => {
  const stride = Math.max(
    1,
    Math.floor(Math.min(image.width, image.height) / 200),
  );
  let dark = 0;
  let total = 0;
  for (let y = 0; y < image.height; y += stride) {
    for (let x = 0; x < image.width; x += stride) {
      const offset = (y * image.width + x) * 4;
      if ((image.data[offset + 3] ?? 255) < 16) continue;
      const red = image.data[offset] ?? 0;
      const green = image.data[offset + 1] ?? 0;
      const blue = image.data[offset + 2] ?? 0;
      if ((red * 299 + green * 587 + blue * 114) / 1000 < 110) dark += 1;
      total += 1;
    }
  }
  return total === 0 ? 0 : dark / total;
};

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
  const paperWhiteBackground = ratio >= 0.45 && estimateDarkInkRatio(image) >= 0.005;
  if (paperWhiteBackground) {
    return {
      occluded: false,
      ratio: 0,
      mask: mask.map(() => false),
      columns,
      rows,
    };
  }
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

export interface NutritionReadStability {
  stable: boolean;
  reads: number;
}

export const stabilizeNutritionRead = async (
  initialRead: OcrRead | null,
  readAgain: () => Promise<OcrRead>,
  maximumReads: 2 | 3 = 3,
): Promise<NutritionReadStability> => {
  if (!initialRead) return { stable: false, reads: 0 };
  const firstFrame = toFrameRead(initialRead);
  if (!firstFrame) return { stable: false, reads: 1 };
  const stabilizer = new FrameReadStabilizer(2);
  let stable = stabilizer.push(firstFrame).stable;
  let reads = 1;
  while (!stable && reads < maximumReads) {
    const nextRead = await readAgain();
    reads += 1;
    const frameRead = toFrameRead(nextRead);
    if (!frameRead) return { stable: false, reads };
    stable = stabilizer.push(frameRead).stable;
  }
  return { stable, reads };
};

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

const toFrameRead = (read: OcrRead): FrameRead | null => {
  if (read.lines.length === 0 || !read.text.trim()) return null;
  const left = Math.min(...read.lines.map(({ bounds }) => bounds.x));
  const top = Math.min(...read.lines.map(({ bounds }) => bounds.y));
  const right = Math.max(
    ...read.lines.map(({ bounds }) => bounds.x + bounds.width),
  );
  const bottom = Math.max(
    ...read.lines.map(({ bounds }) => bounds.y + bounds.height),
  );
  if (right <= left || bottom <= top) return null;
  return {
    text: read.text,
    bounds: { x: left, y: top, width: right - left, height: bottom - top },
    confidence:
      read.lines.reduce((sum, line) => sum + line.confidence, 0) /
      read.lines.length,
  };
};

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
