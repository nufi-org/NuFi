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

const isValidUnitNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  if (value < 0) return false;
  return value <= 1;
};

const isValidNormalizedRoi = (
  candidate: Partial<NormalizedRoiSelection>,
): candidate is NormalizedRoiSelection => {
  const { x, y, width, height } = candidate;
  if (!isValidUnitNumber(x)) return false;
  if (!isValidUnitNumber(y)) return false;
  if (!isValidUnitNumber(width)) return false;
  if (!isValidUnitNumber(height)) return false;
  if (width <= 0) return false;
  if (height <= 0) return false;
  if (x + width > 1) return false;
  return y + height <= 1;
};

export const normalizeRoiSelection = (
  value: unknown,
  fallback: NormalizedRoiSelection = DEFAULT_NORMALIZED_ROI,
): NormalizedRoiSelection => {
  if (value === null) return { ...fallback };
  if (typeof value !== "object") return { ...fallback };
  const candidate = value as Partial<NormalizedRoiSelection>;
  if (!isValidNormalizedRoi(candidate)) return { ...fallback };
  return {
    x: candidate.x,
    y: candidate.y,
    width: candidate.width,
    height: candidate.height,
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

const touchesStartEdge = (options: {
  lineStart: number;
  regionStart: number;
  tolerance: number;
}): boolean => {
  if (options.lineStart < options.regionStart) return true;
  return Math.abs(options.lineStart - options.regionStart) <= options.tolerance;
};

const touchesEndEdge = (options: {
  lineEnd: number;
  regionEnd: number;
  tolerance: number;
}): boolean => {
  if (options.lineEnd > options.regionEnd) return true;
  return Math.abs(options.lineEnd - options.regionEnd) <= options.tolerance;
};

const markLineTouchedEdges = (options: {
  bounds: ImageRect;
  region: ImageRect;
  tolerance: number;
  touchedEdges: Set<CropEdge>;
}): void => {
  const { bounds, region, tolerance, touchedEdges } = options;
  const right = region.x + region.width;
  const bottom = region.y + region.height;
  const lineRight = bounds.x + bounds.width;
  const lineBottom = bounds.y + bounds.height;
  if (touchesStartEdge({ lineStart: bounds.x, regionStart: region.x, tolerance })) {
    touchedEdges.add("left");
  }
  if (touchesEndEdge({ lineEnd: lineRight, regionEnd: right, tolerance })) {
    touchedEdges.add("right");
  }
  if (touchesStartEdge({ lineStart: bounds.y, regionStart: region.y, tolerance })) {
    touchedEdges.add("top");
  }
  if (touchesEndEdge({ lineEnd: lineBottom, regionEnd: bottom, tolerance })) {
    touchedEdges.add("bottom");
  }
};

const collectTouchedEdges = (options: {
  region: ImageRect;
  lines: OcrLine[];
  tolerance: number;
}): Set<CropEdge> => {
  const { region, lines, tolerance } = options;
  const touchedEdges = new Set<CropEdge>();
  for (const line of lines) {
    markLineTouchedEdges({
      bounds: line.bounds,
      region,
      tolerance,
      touchedEdges,
    });
  }
  return touchedEdges;
};

const isRegionClippedPastImage = (options: {
  region: ImageRect;
  imageWidth: number;
  imageHeight: number;
}): boolean => {
  const { region, imageWidth, imageHeight } = options;
  if (region.x < 0) return true;
  if (region.y < 0) return true;
  if (region.x + region.width > imageWidth) return true;
  return region.y + region.height > imageHeight;
};

export const inspectRoiCrop = (
  ...args: [
    region: ImageRect,
    lines: OcrLine[],
    imageWidth: number,
    imageHeight: number,
    tolerance?: number,
  ]
): CropInspection => {
  const [region, lines, imageWidth, imageHeight, tolerance = 2] = args;
  const touchedEdges = collectTouchedEdges({ region, lines, tolerance });
  const clippedPastImage = isRegionClippedPastImage({
    region,
    imageWidth,
    imageHeight,
  });
  return {
    partialCrop: clippedPastImage ? true : touchedEdges.size > 0,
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

export interface RecoverableNutritionReadStability extends NutritionReadStability {
  failure?: unknown;
}

export const stabilizeNutritionReadRecoverably = async (
  initialRead: OcrRead | null,
  readAgain: () => Promise<OcrRead>,
  options: {
    maximumReads?: 2 | 3;
    onReadError?: (error: unknown) => void;
  } = {},
): Promise<RecoverableNutritionReadStability> => {
  const maximumReads = options.maximumReads ?? 3;
  if (!initialRead) return { stable: false, reads: 0 };
  const firstFrame = toFrameRead(initialRead);
  if (!firstFrame) return { stable: false, reads: 1 };
  const stabilizer = new FrameReadStabilizer(2);
  let stable = stabilizer.push(firstFrame).stable;
  let reads = 1;
  while (!stable && reads < maximumReads) {
    let nextRead: OcrRead;
    try {
      nextRead = await readAgain();
    } catch (failure) {
      options.onReadError?.(failure);
      return { stable: false, reads, failure };
    }
    reads += 1;
    const frameRead = toFrameRead(nextRead);
    if (!frameRead) return { stable: false, reads };
    stable = stabilizer.push(frameRead).stable;
  }
  return { stable, reads };
};

export const stabilizeNutritionRead = async (
  initialRead: OcrRead | null,
  readAgain: () => Promise<OcrRead>,
  maximumReads: 2 | 3 = 3,
): Promise<NutritionReadStability> => {
  const result = await stabilizeNutritionReadRecoverably(
    initialRead,
    readAgain,
    { maximumReads },
  );
  if (result.failure !== undefined) throw result.failure;
  return { stable: result.stable, reads: result.reads };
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
