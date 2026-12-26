import { inspectRoiCrop } from "./capture";
import { parseNutritionLabel } from "./parser";
import type { ParseNutritionOptions } from "./parser";
import type {
  ComputeBudget,
  LocalOcrEngine,
  NutritionImageProcessor,
  NutritionLabelResult,
  ScanOptions,
} from "./types";

export interface NutritionScanResult extends NutritionLabelResult {
  averageConfidence: number;
  candidateFailures: { variant: string; message: string }[];
}

const averageConfidence = (confidence: number[]): number =>
  confidence.length === 0
    ? 0
    : confidence.reduce((total, value) => total + value, 0) / confidence.length;

const scoreRead = (confidence: number[], text: string): number => {
  if (text.trim().length === 0 || confidence.length === 0) return 0;
  const textSignal = Math.min(text.trim().length / 24, 1);
  return averageConfidence(confidence) * (0.75 + textSignal * 0.25);
};

export const runNutritionLabelScan = async (params: {
  imageUri: string;
  ocr: LocalOcrEngine;
  imageProcessor: NutritionImageProcessor;
  scan: ScanOptions;
  parse: ParseNutritionOptions;
}): Promise<NutritionScanResult> => {
  const { imageUri, ocr, imageProcessor, scan, parse } = params;
  if (!imageUri.trim()) throw new Error("A local image URI is required.");
  validateRegion(scan.region);
  if (
    !Number.isFinite(scan.minimumConfidence) ||
    scan.minimumConfidence < 0 ||
    scan.minimumConfidence > 1
  ) {
    throw new Error("The minimum OCR confidence must be between 0 and 1.");
  }
  const croppedImage = await imageProcessor.crop(imageUri, scan.region);
  if (!croppedImage.trim()) {
    throw new Error("The local image processor returned an empty crop.");
  }
  const variants = await getCandidates(
    croppedImage,
    imageProcessor,
    scan.budget,
    scan.variantLimit,
    scan.preprocessingToggles,
  );
  const failures: NutritionScanResult["candidateFailures"] = [];
  let best:
    | { read: Awaited<ReturnType<LocalOcrEngine["recognize"]>>; variant: string; score: number }
    | undefined;
  const tried = new Set<string>();
  const runCandidates = async (
    candidates: { id: string; uri: string }[],
  ): Promise<void> => {
    for (const candidate of candidates) {
      if (tried.has(candidate.id)) continue;
      tried.add(candidate.id);
      try {
        const read = await ocr.recognize(candidate.uri);
        validateOcrRead(read, ocr.version);
        const score = scoreRead(
          read.lines.map(({ confidence }) => confidence),
          read.text,
        );
        if (!best || score > best.score) {
          best = { read, variant: candidate.id, score };
        }
      } catch (error) {
        failures.push({
          variant: candidate.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };
  await runCandidates(variants);
  if (
    scan.budget === "live" &&
    best &&
    selectComputeBudget("live", best.score, scan.minimumConfidence) === "capture"
  ) {
    await runCandidates(
      await getCandidates(
        croppedImage,
        imageProcessor,
        "capture",
        scan.variantLimit,
        scan.preprocessingToggles,
      ),
    );
  }

  if (!best) {
    const details = failures.map(({ variant, message }) => `${variant}: ${message}`).join("; ");
    throw new Error(`Local OCR failed for every candidate. ${details}`);
  }
  if (best.score === 0) {
    throw new Error("Local OCR returned no readable text for any candidate.");
  }

  const { read, variant } = best;
  const crop = inspectRoiCrop(
    { x: 0, y: 0, width: read.imageWidth, height: read.imageHeight },
    read.lines,
    read.imageWidth,
    read.imageHeight,
  );
  const result = parseNutritionLabel(read, {
    ...parse,
    selectedVariant: variant,
    minimumConfidence: parse.minimumConfidence ?? scan.minimumConfidence,
    partialCrop: parse.partialCrop || crop.partialCrop,
  });
  return {
    ...result,
    averageConfidence: averageConfidence(read.lines.map((line) => line.confidence)),
    candidateFailures: failures,
  };
};

const getCandidates = async (
  croppedImage: string,
  imageProcessor: NutritionImageProcessor,
  budget: ComputeBudget,
  variantLimit = 4,
  preprocessingToggles?: ScanOptions["preprocessingToggles"],
): Promise<{ id: string; uri: string }[]> => {
  if (budget === "live") return [{ id: "roi_direct", uri: croppedImage }];
  const variants = await imageProcessor.createVariants(croppedImage, {
    includeAdvanced: true,
    includeSegmentedRowsAndCells: true,
    toggles: {
      contrast: preprocessingToggles?.contrast ?? true,
      denoise: preprocessingToggles?.denoise ?? true,
      upscale: preprocessingToggles?.upscale ?? true,
      deskew: preprocessingToggles?.deskew ?? true,
      curvature: preprocessingToggles?.curvature ?? true,
      strokeWeight: preprocessingToggles?.strokeWeight ?? true,
      gridLines: preprocessingToggles?.gridLines ?? true,
      inverted: preprocessingToggles?.inverted ?? true,
    },
  });
  const unique = new Map<string, { id: string; uri: string }>();
  for (const variant of variants) {
    if (variant.id.trim() && variant.uri.trim()) unique.set(variant.id, variant);
  }
  if (unique.size === 0) {
    throw new Error("Capture-mode preprocessing returned no usable candidates.");
  }
  return [...unique.values()].slice(0, Math.max(1, variantLimit));
};

export const runDirectNutritionRead = async (params: {
  imageUri: string;
  ocr: LocalOcrEngine;
  parse: ParseNutritionOptions;
}): Promise<NutritionScanResult> => {
  if (!params.imageUri.trim()) throw new Error("A local image URI is required.");
  const read = await params.ocr.recognize(params.imageUri);
  validateOcrRead(read, params.ocr.version);
  const result = parseNutritionLabel(read, {
    ...params.parse,
    selectedVariant: params.parse.selectedVariant ?? "raw",
  });
  return {
    ...result,
    averageConfidence: averageConfidence(read.lines.map(({ confidence }) => confidence)),
    candidateFailures: [],
  };
};

const validateOcrRead = (
  read: Awaited<ReturnType<LocalOcrEngine["recognize"]>>,
  engineVersion: string,
): void => {
  if (
    !engineVersion.trim() ||
    read.engineVersion !== engineVersion ||
    !read.engineVersion.trim() ||
    !Number.isFinite(read.imageWidth) ||
    !Number.isFinite(read.imageHeight) ||
    read.imageWidth <= 0 ||
    read.imageHeight <= 0 ||
    read.lines.some(
      (line) =>
        !line.text.trim() ||
        !Number.isFinite(line.confidence) ||
        line.confidence < 0 ||
        line.confidence > 1 ||
        !Number.isFinite(line.bounds.x) ||
        !Number.isFinite(line.bounds.y) ||
        !Number.isFinite(line.bounds.width) ||
        !Number.isFinite(line.bounds.height) ||
        line.bounds.width <= 0 ||
        line.bounds.height <= 0,
    )
  ) {
    throw new Error("Local OCR returned an invalid or incomplete read.");
  }
};

const validateRegion = (region: ScanOptions["region"]): void => {
  if (
    !Number.isFinite(region.x) ||
    !Number.isFinite(region.y) ||
    !Number.isFinite(region.width) ||
    !Number.isFinite(region.height) ||
    region.x < 0 ||
    region.y < 0 ||
    region.width <= 0 ||
    region.height <= 0 ||
    !Number.isFinite(region.x + region.width) ||
    !Number.isFinite(region.y + region.height)
  ) {
    throw new Error("The nutrition label scan region must be a positive image rectangle.");
  }
};

export const selectComputeBudget = (
  requested: ComputeBudget,
  confidence: number | null,
  threshold: number,
): ComputeBudget =>
  requested === "capture" || (confidence !== null && confidence < threshold)
    ? "capture"
    : "live";
