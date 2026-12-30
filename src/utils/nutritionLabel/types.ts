export type NutritionLabelFlag =
  | "partial_crop"
  | "glare_occluded"
  | "missing"
  | "layout_uncertain"
  | "ambiguous"
  | "column_order_suspect"
  | "consistency_mismatch";

export type NutritionBasisId =
  "per_serving" | "per_100g_100ml" | "per_pack" | "as_prepared" | (string & {});

export interface ImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrLine {
  text: string;
  bounds: ImageRect;
  confidence: number;
  tokens?: OcrToken[];
}

export interface OcrToken {
  text: string;
  bounds: ImageRect;
  confidence: number;
}

export interface OcrRead {
  text: string;
  lines: OcrLine[];
  imageWidth: number;
  imageHeight: number;
  engineVersion: string;
}

export interface OcrCapabilities {
  supportsArabic: boolean;
  supportsEnglish: boolean;
  hasBoundingBoxes: boolean;
  ocrEngineVersion: string;
}

export type OcrScript = "ara" | "eng";

export interface ProcessedNutritionImage {
  uri: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  sourceBounds: ImageRect;
  partialCrop: boolean;
  glareOccluded: boolean;
  glareMask: { width: number; height: number; values: boolean[] } | null;
  qualityMetrics?: ImageQualityMetrics | null;
  occludedBounds: ImageRect[];
  mapRectToSource: (bounds: ImageRect) => ImageRect;
}

export interface ImageQualityMetrics {
  blurScore: number;
  glareRatio: number;
  roiCoverage: number;
  contrast?: number;
  clippedGlareRatio?: number;
}

export type CaptureQualityIssue =
  | "blur_score"
  | "glare_ratio"
  | "roi_coverage"
  | "dimensions"
  | "contrast"
  | "clipped_glare";

export interface NutritionImageVariant extends ProcessedNutritionImage {
  id: string;
}

export interface NutritionProvenance {
  rawText: string;
  bounds: ImageRect | null;
  confidence: number;
  ocrEngineVersion: string;
  rulesetVersion: string;
  preprocessingVariant: string;
  zone: "header" | "body" | "footer" | "unknown";
  basisId: NutritionBasisId;
}

export interface NutritionField {
  nutrientId: string;
  amount: number | null;
  observedAmount: number | null;
  unit: string | null;
  percentDailyValue: number | null;
  observedPercentDailyValue: number | null;
  status: "confirmed" | "unconfirmed" | "missing";
  flags: NutritionLabelFlag[];
  provenance: NutritionProvenance[];
}

export interface NutritionLabelResult {
  rulesetVersion: string;
  fields: NutritionField[];
  rawText: string;
  flags: NutritionLabelFlag[];
  selectedVariant: string;
  engineVersion: string;
}

export type LocalOcrEngine = {
  readonly version: string;
  readonly capabilities?: OcrCapabilities;
  recognize: (
    imageUri: string,
    region?: ImageRect,
    scripts?: OcrScript[],
  ) => Promise<OcrRead>;
};

export type NutritionImageProcessor = {
  crop: (imageUri: string, region: ImageRect) => Promise<string>;
  createVariants: (
    imageUri: string,
    options: {
      includeAdvanced: boolean;
      includeSegmentedRowsAndCells: boolean;
      toggles: PreprocessingToggles;
    },
  ) => Promise<{ id: string; uri: string }[]>;
};

export type AdvancedNutritionImageProcessor = {
  readonly type: "advanced";
  crop: (
    imageUri: string,
    region: ImageRect,
    options?: { glareDetection?: boolean },
  ) => Promise<ProcessedNutritionImage>;
  createVariants: (
    image: ProcessedNutritionImage,
    options: {
      includeAdvanced: boolean;
      includeSegmentedRowsAndCells: boolean;
      toggles: PreprocessingToggles;
      confidence?: number;
      minimumConfidence?: number;
      remainingBudgetMs?: number;
      skewDegrees?: number;
      curvature?: number;
      strokeAdjustment?: "thin" | "thicken";
    },
  ) => Promise<NutritionImageVariant[]>;
};

export interface PreprocessingToggles {
  contrast: boolean;
  denoise: boolean;
  upscale: boolean;
  deskew: boolean;
  curvature: boolean;
  strokeWeight: boolean;
  gridLines: boolean;
  inverted: boolean;
}

export type ComputeBudget = "live" | "capture";

export interface ScanOptions {
  region: ImageRect;
  budget: ComputeBudget;
  minimumConfidence: number;
  scripts?: OcrScript[];
  variantLimit?: number;
  preprocessingToggles?: Partial<PreprocessingToggles>;
}
