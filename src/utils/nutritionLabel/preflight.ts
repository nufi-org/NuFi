import type { RgbaImage } from "./capture";
import type { CaptureQualityIssue, ImageRect } from "./types";

export const PREFLIGHT_MIN_FRAME_EDGE = 64;
export const PREFLIGHT_MIN_CROP_EDGE = 24;
export const PREFLIGHT_MAX_FRAME_PIXELS = 48_000_000;
export const PREFLIGHT_MIN_CONTRAST = 18;
export const PREFLIGHT_MAX_CLIPPED_GLARE_RATIO = 0.35;
const PREFLIGHT_SAMPLE_BUDGET = 4096;

export interface ImagePreflightSampleMetrics {
  contrast: number;
  clippedGlareRatio: number;
}

export interface NutritionPreflightInput {
  frame: { width: number; height: number };
  crop: ImageRect;
  contrast?: number;
  clippedGlareRatio?: number;
}

export interface NutritionPreflightMetrics {
  frameWidth: number;
  frameHeight: number;
  cropWidth: number;
  cropHeight: number;
  contrast: number;
  clippedGlareRatio: number;
}

export interface NutritionPreflightResult {
  ok: boolean;
  issues: CaptureQualityIssue[];
  metrics: NutritionPreflightMetrics;
}

interface FrameCropInput {
  frame: { width: number; height: number };
  crop: ImageRect;
}

const isFinitePositive = (input: { value: number }): boolean =>
  Number.isFinite(input.value) && input.value > 0;

const hasValidFrame = (frame: { width: number; height: number }): boolean => {
  if (!isFinitePositive({ value: frame.width })) return false;
  if (!isFinitePositive({ value: frame.height })) return false;
  if (frame.width * frame.height > PREFLIGHT_MAX_FRAME_PIXELS) return false;
  if (frame.width < PREFLIGHT_MIN_FRAME_EDGE) return false;
  return frame.height >= PREFLIGHT_MIN_FRAME_EDGE;
};

const isCropInsideFrame = (input: FrameCropInput): boolean => {
  const { frame, crop } = input;
  if (crop.x < 0) return false;
  if (crop.y < 0) return false;
  if (crop.x + crop.width > frame.width + 0.5) return false;
  return crop.y + crop.height <= frame.height + 0.5;
};

const isCropLargeEnough = (crop: ImageRect): boolean => {
  if (crop.width < PREFLIGHT_MIN_CROP_EDGE) return false;
  return crop.height >= PREFLIGHT_MIN_CROP_EDGE;
};

const hasValidCrop = (input: FrameCropInput): boolean => {
  if (!isFinitePositive({ value: input.crop.width })) return false;
  if (!isFinitePositive({ value: input.crop.height })) return false;
  if (!isCropLargeEnough(input.crop)) return false;
  return isCropInsideFrame(input);
};

export const hasValidPreflightDimensions = (input: FrameCropInput): boolean => {
  if (!hasValidFrame(input.frame)) return false;
  return hasValidCrop(input);
};

const hasInvalidContrast = (contrast: number | undefined): boolean => {
  if (contrast === undefined) return false;
  if (!Number.isFinite(contrast)) return true;
  return contrast < PREFLIGHT_MIN_CONTRAST;
};

const hasInvalidClippedGlare = (ratio: number | undefined): boolean => {
  if (ratio === undefined) return false;
  if (!Number.isFinite(ratio)) return true;
  return ratio > PREFLIGHT_MAX_CLIPPED_GLARE_RATIO;
};

export const evaluateNutritionPreflight = (
  input: NutritionPreflightInput,
): NutritionPreflightResult => {
  const issues: CaptureQualityIssue[] = [];
  if (!hasValidPreflightDimensions(input)) issues.push("dimensions");
  if (hasInvalidContrast(input.contrast)) issues.push("contrast");
  if (hasInvalidClippedGlare(input.clippedGlareRatio)) {
    issues.push("clipped_glare");
  }
  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      frameWidth: input.frame.width,
      frameHeight: input.frame.height,
      cropWidth: input.crop.width,
      cropHeight: input.crop.height,
      contrast: input.contrast ?? 0,
      clippedGlareRatio: input.clippedGlareRatio ?? 0,
    },
  };
};

const percentileFromHistogram = (input: {
  histogram: Uint32Array;
  total: number;
  fraction: number;
}): number => {
  const { histogram, total, fraction } = input;
  if (total <= 0) return 0;
  const target = Math.max(1, Math.ceil(total * fraction));
  let cumulative = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    cumulative += histogram[index] ?? 0;
    if (cumulative >= target) return index;
  }
  return histogram.length - 1;
};

const resolveSampleStride = (size: {
  width: number;
  height: number;
}): number => {
  const total = Math.max(1, size.width * size.height);
  return Math.max(1, Math.ceil(Math.sqrt(total / PREFLIGHT_SAMPLE_BUDGET)));
};

interface RgbPixel {
  red: number;
  green: number;
  blue: number;
}

const isClippedGlarePixel = (pixel: RgbPixel): boolean => {
  const brightness = Math.max(pixel.red, pixel.green, pixel.blue);
  const saturation = brightness - Math.min(pixel.red, pixel.green, pixel.blue);
  return brightness >= 248 && saturation <= 18;
};

const luminanceOf = (pixel: RgbPixel): number =>
  Math.round(
    (pixel.red * 299 + pixel.green * 587 + pixel.blue * 114) / 1000,
  );

interface PreflightAccumulator {
  histogram: Uint32Array;
  total: number;
  clipped: number;
  darkInk: number;
}

const addSamplePixel = (
  image: RgbaImage,
  offset: number,
  accumulator: PreflightAccumulator,
): void => {
  const alpha = image.data[offset + 3] ?? 255;
  if (alpha < 16) return;
  const pixel: RgbPixel = {
    red: image.data[offset] ?? 0,
    green: image.data[offset + 1] ?? 0,
    blue: image.data[offset + 2] ?? 0,
  };
  const luminance = luminanceOf(pixel);
  accumulator.histogram[luminance] =
    (accumulator.histogram[luminance] ?? 0) + 1;
  if (isClippedGlarePixel(pixel)) accumulator.clipped += 1;
  if (luminance < 110) accumulator.darkInk += 1;
  accumulator.total += 1;
};

const samplePreflightMetrics = (
  image: RgbaImage,
): PreflightAccumulator => {
  const stride = resolveSampleStride(image);
  const accumulator: PreflightAccumulator = {
    histogram: new Uint32Array(256),
    total: 0,
    clipped: 0,
    darkInk: 0,
  };
  for (let y = 0; y < image.height; y += stride) {
    for (let x = 0; x < image.width; x += stride) {
      const offset = (y * image.width + x) * 4;
      addSamplePixel(image, offset, accumulator);
    }
  }
  return accumulator;
};

const isSampleableImage = (image: RgbaImage): boolean => {
  if (image.width <= 0) return false;
  if (image.height <= 0) return false;
  return image.data.length >= 4;
};

const computePreflightMetrics = (
  accumulator: PreflightAccumulator,
): ImagePreflightSampleMetrics => {
  if (accumulator.total === 0) return { contrast: 0, clippedGlareRatio: 1 };
  const low = percentileFromHistogram({
    histogram: accumulator.histogram,
    total: accumulator.total,
    fraction: 0.05,
  });
  const high = percentileFromHistogram({
    histogram: accumulator.histogram,
    total: accumulator.total,
    fraction: 0.95,
  });
  const rawClippedRatio = accumulator.clipped / accumulator.total;
  const paperWhiteBackground =
    rawClippedRatio >= 0.45 && accumulator.darkInk / accumulator.total >= 0.005;
  return {
    contrast: high - low,
    clippedGlareRatio: paperWhiteBackground ? 0 : rawClippedRatio,
  };
};

export const measureImagePreflight = (
  image: RgbaImage,
): ImagePreflightSampleMetrics => {
  if (!isSampleableImage(image)) {
    return { contrast: 0, clippedGlareRatio: 1 };
  }
  return computePreflightMetrics(samplePreflightMetrics(image));
};

export const resolveActiveCropBounds = (input: FrameCropInput): ImageRect => {
  const { frame, crop } = input;
  const left = Math.max(0, Math.min(frame.width, crop.x));
  const top = Math.max(0, Math.min(frame.height, crop.y));
  const right = Math.max(
    left,
    Math.min(frame.width, crop.x + crop.width),
  );
  const bottom = Math.max(
    top,
    Math.min(frame.height, crop.y + crop.height),
  );
  return {
    x: Math.floor(left),
    y: Math.floor(top),
    width: Math.max(0, Math.ceil(right - left)),
    height: Math.max(0, Math.ceil(bottom - top)),
  };
};
