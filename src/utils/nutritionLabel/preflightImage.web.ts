import { NutritionWorkerError } from "./errors";
import {
  evaluateNutritionPreflight,
  measureImagePreflight,
  resolveActiveCropBounds,
  type NutritionPreflightResult,
} from "./preflight";
import type { ImageRect } from "./types";

export interface WebPreflightParams {
  imageUri: string;
  frame: { width: number; height: number };
  crop: ImageRect;
}

const MAX_PREFLIGHT_SAMPLE_EDGE = 128;

const sampleCropMetrics = async (
  imageUri: string,
  frame: { width: number; height: number },
  crop: ImageRect,
) => {
  const response = await fetch(imageUri);
  if (!response.ok) {
    throw new NutritionWorkerError(
      "ocr_unavailable",
      `Unable to read local photo for preflight (${response.status}).`,
      { stage: "preflight" },
    );
  }
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const scaleX = bitmap.width / Math.max(frame.width, 1);
    const scaleY = bitmap.height / Math.max(frame.height, 1);
    const sourceX = crop.x * scaleX;
    const sourceY = crop.y * scaleY;
    const sourceWidth = Math.max(1, crop.width * scaleX);
    const sourceHeight = Math.max(1, crop.height * scaleY);
    const sampleScale = Math.min(
      1,
      MAX_PREFLIGHT_SAMPLE_EDGE / Math.max(sourceWidth, sourceHeight),
    );
    const sampleWidth = Math.max(1, Math.round(sourceWidth * sampleScale));
    const sampleHeight = Math.max(1, Math.round(sourceHeight * sampleScale));
    const canvas = new OffscreenCanvas(sampleWidth, sampleHeight);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(
      bitmap,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      sampleWidth,
      sampleHeight,
    );
    const imageData = context.getImageData(0, 0, sampleWidth, sampleHeight);
    return measureImagePreflight({
      width: imageData.width,
      height: imageData.height,
      data: imageData.data,
    });
  } finally {
    bitmap.close();
  }
};

const hasBrowserSamplingSupport = (): boolean => {
  if (typeof fetch !== "function") return false;
  if (typeof createImageBitmap !== "function") return false;
  return typeof OffscreenCanvas !== "undefined";
};

const asPreflightDecodeError = (error: unknown): NutritionWorkerError => {
  if (error instanceof NutritionWorkerError) return error;
  const message =
    error instanceof Error
      ? error.message
      : "Unable to decode the local photo for preflight.";
  const errorName = error instanceof Error ? error.name : undefined;
  return new NutritionWorkerError("ocr_unavailable", message, {
    stage: "preflight",
    errorName,
  });
};

const sampleWithFallback = async (params: {
  imageUri: string;
  frame: { width: number; height: number };
  crop: ImageRect;
  baseResult: NutritionPreflightResult;
}): Promise<NutritionPreflightResult> => {
  const sampled = await sampleCropMetrics(
    params.imageUri,
    params.frame,
    params.crop,
  );
  if (!sampled) return params.baseResult;
  return evaluateNutritionPreflight({
    frame: params.frame,
    crop: params.crop,
    contrast: sampled.contrast,
    clippedGlareRatio: sampled.clippedGlareRatio,
  });
};

export const runWebImagePreflight = async (
  params: WebPreflightParams,
): Promise<NutritionPreflightResult> => {
  const activeCrop = resolveActiveCropBounds({
    frame: params.frame,
    crop: params.crop,
  });
  const baseResult = evaluateNutritionPreflight({
    frame: params.frame,
    crop: activeCrop,
  });
  if (!baseResult.ok) return baseResult;
  if (!hasBrowserSamplingSupport()) return baseResult;
  try {
    return await sampleWithFallback({
      imageUri: params.imageUri,
      frame: params.frame,
      crop: activeCrop,
      baseResult,
    });
  } catch (error) {
    throw asPreflightDecodeError(error);
  }
};
