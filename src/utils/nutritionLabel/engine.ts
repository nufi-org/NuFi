import { inspectRoiCrop } from "./capture";
import { createCropMapping, mapRectThrough } from "./coordinates";
import {
  NutritionLabAbortedError,
  NutritionWorkerError,
  classifyNutritionLabError,
  getErrorMessage,
  isFatalWorkerFaultMessage,
  isNutritionLabAbortError,
  type NutritionLabErrorDiagnostic,
} from "./errors";
import {
  PREFLIGHT_MAX_CLIPPED_GLARE_RATIO,
  PREFLIGHT_MIN_CONTRAST,
} from "./preflight";
import { NUTRITION_RULESET_V1 } from "./rulesets/v1";
import { parseNutritionLabel } from "./parser";
import { assertNoZeroCoercion } from "./releaseGates";
import type { ParseNutritionOptions } from "./parser";
import type {
  AdvancedNutritionImageProcessor,
  CaptureQualityIssue,
  ComputeBudget,
  LocalOcrEngine,
  ImageQualityMetrics,
  NutritionImageProcessor,
  NutritionImageVariant,
  NutritionLabelResult,
  OcrCapabilities,
  OcrLine,
  ProcessedNutritionImage,
  PreprocessingToggles,
  OcrRead,
  OcrScript,
  ScanOptions,
} from "./types";

interface BestCandidate {
  read: OcrRead;
  rawRead: OcrRead;
  variant: string;
  score: number;
  partialCrop: boolean;
  glareOccluded: boolean;
  occludedBounds: NutritionImageVariant["occludedBounds"];
}

export interface NutritionScanResult extends NutritionLabelResult {
  averageConfidence: number;
  candidateFailures: { variant: string; message: string }[];
  ocrCapabilities: OcrCapabilities;
  unsupportedScripts: OcrScript[];
  capabilityWarnings: string[];
  stageLatenciesMs: {
    crop: number;
    preprocessing: number;
    ocr: number;
    parse: number;
  };
  diagnostics: {
    cropUri: string;
    candidateUris: { variant: string; uri: string }[];
    glareMask: { width: number; height: number; values: boolean[] } | null;
    rawOcr: OcrRead | null;
  };
  qualityMetrics: ImageQualityMetrics | null;
  qualityIssues: CaptureQualityIssue[];
  engineFailure?: NutritionLabErrorDiagnostic | null;
}

interface ScanPreflight {
  croppedImage: ProcessedNutritionImage;
  qualityMetrics: ImageQualityMetrics | null;
  qualityIssues: CaptureQualityIssue[];
  ocrCapabilities: OcrCapabilities;
  scripts: OcrScript[];
  unsupportedScripts: OcrScript[];
  capabilityWarnings: string[];
  stageLatenciesMs: NutritionScanResult["stageLatenciesMs"];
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

const cropScanRegion = async (
  imageUri: string,
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor,
  scan: ScanOptions,
): Promise<ProcessedNutritionImage> => {
  if (isAdvancedImageProcessor(imageProcessor)) {
    return imageProcessor.crop(imageUri, scan.region, {
      glareDetection: true,
    });
  }
  return legacyCropResult(
    await imageProcessor.crop(imageUri, scan.region),
    scan.region,
  );
};

const prepareScanPreflight = async (params: {
  imageUri: string;
  ocr: LocalOcrEngine;
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor;
  scan: ScanOptions;
  parse: ParseNutritionOptions;
}): Promise<ScanPreflight> => {
  const stageLatenciesMs = { crop: 0, preprocessing: 0, ocr: 0, parse: 0 };
  const cropStarted = Date.now();
  const croppedImage = await cropScanRegion(
    params.imageUri,
    params.imageProcessor,
    params.scan,
  );
  stageLatenciesMs.crop = Date.now() - cropStarted;
  const qualityMetrics = croppedImage.qualityMetrics ?? null;
  const ocrCapabilities = getOcrCapabilities(params.ocr);
  const scripts = requestedScripts(params.scan, params.parse.locale);
  return {
    croppedImage,
    qualityMetrics,
    qualityIssues: assessCaptureQuality(qualityMetrics),
    ocrCapabilities,
    scripts,
    unsupportedScripts: getUnsupportedScripts(ocrCapabilities, scripts),
    capabilityWarnings: getCapabilityWarnings(params.ocr, ocrCapabilities),
    stageLatenciesMs,
  };
};

const shouldAbstainScan = (preflight: ScanPreflight): boolean => {
  if (preflight.qualityIssues.length > 0) return true;
  if (preflight.unsupportedScripts.length > 0) return true;
  return !preflight.ocrCapabilities.hasBoundingBoxes;
};

const evaluateCandidate = (params: {
  rawRead: OcrRead;
  candidate: NutritionImageVariant;
  ocrVersion: string;
}): BestCandidate => {
  validateOcrRead(params.rawRead, params.ocrVersion);
  const partialRead = inspectRoiCrop(
    {
      x: 0,
      y: 0,
      width: params.rawRead.imageWidth,
      height: params.rawRead.imageHeight,
    },
    params.rawRead.lines,
    params.rawRead.imageWidth,
    params.rawRead.imageHeight,
  );
  const read = mapReadToSource(params.rawRead, params.candidate);
  validateOcrRead(read, params.ocrVersion);
  const score = scoreRead(
    read.lines.map(({ confidence }) => confidence),
    read.text,
  );
  return {
    read,
    rawRead: params.rawRead,
    variant: params.candidate.id,
    score,
    partialCrop: partialRead.partialCrop || params.candidate.partialCrop,
    glareOccluded: params.candidate.glareOccluded,
    occludedBounds: params.candidate.occludedBounds,
  };
};

const createCandidateCollector = (params: {
  ocr: LocalOcrEngine;
  scripts: OcrScript[];
  stageLatenciesMs: NutritionScanResult["stageLatenciesMs"];
}) => {
  const failures: NutritionScanResult["candidateFailures"] = [];
  const candidateUris = new Map<string, string>();
  const best: { value: BestCandidate | undefined } = { value: undefined };
  const fatalFailure: { value: unknown } = { value: undefined };
  const tried = new Set<string>();
  const runCandidate = async (candidate: NutritionImageVariant): Promise<void> => {
    tried.add(candidate.id);
    candidateUris.set(candidate.id, candidate.uri);
    try {
      const ocrStarted = Date.now();
      const rawRead = await params.ocr.recognize(
        candidate.uri,
        undefined,
        params.scripts,
      );
      params.stageLatenciesMs.ocr += Date.now() - ocrStarted;
      const evaluated = evaluateCandidate({
        rawRead,
        candidate,
        ocrVersion: params.ocr.version,
      });
      if (!best.value || evaluated.score > best.value.score) {
        best.value = evaluated;
      }
    } catch (error) {
      if (isNutritionLabAbortError(error)) throw error;
      failures.push({
        variant: candidate.id,
        message: getErrorMessage(error),
      });
      if (shouldStopCandidatePasses(error)) fatalFailure.value = error;
    }
  };
  const run = async (candidates: NutritionImageVariant[]): Promise<void> => {
    for (const candidate of candidates) {
      if (fatalFailure.value !== undefined) return;
      if (tried.has(candidate.id)) continue;
      await runCandidate(candidate);
    }
  };
  return {
    run,
    failures,
    candidateUris,
    best,
    getFatalFailure: () => fatalFailure.value,
  };
};

const shouldStopCandidatePasses = (error: unknown): boolean => {
  if (error instanceof NutritionLabAbortedError) return true;
  if (error instanceof NutritionWorkerError) {
    return (
      error.fatal ||
      error.code === "ocr_timeout" ||
      error.code === "ocr_budget_exceeded"
    );
  }
  return isFatalWorkerFaultMessage(getErrorMessage(error));
};

const createCandidates = async (params: {
  preflight: ScanPreflight;
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor;
  scan: ScanOptions;
  budget: ComputeBudget;
  confidence: number | null;
}): Promise<NutritionImageVariant[]> => {
  const started = Date.now();
  const candidates = await getCandidates({
    croppedImage: params.preflight.croppedImage,
    imageProcessor: params.imageProcessor,
    budget: params.budget,
    variantLimit: params.scan.variantLimit,
    preprocessingToggles: params.scan.preprocessingToggles,
    minimumConfidence: params.scan.minimumConfidence,
    confidence: params.confidence,
  });
  params.preflight.stageLatenciesMs.preprocessing += Date.now() - started;
  return candidates;
};

const resolveCaptureUpgradeConfidence = (
  scan: ScanOptions,
  best: BestCandidate | undefined,
): number | null => {
  if (!best) return null;
  if (scan.budget !== "live") return null;
  if (
    selectComputeBudget("live", best.score, scan.minimumConfidence) !== "capture"
  ) {
    return null;
  }
  return best.score;
};

const resolveBestCandidate = (
  collector: ReturnType<typeof createCandidateCollector>,
): BestCandidate => {
  const best = collector.best.value;
  const fatalFailure = collector.getFatalFailure();
  if (!best) {
    if (fatalFailure !== undefined) throw fatalFailure;
    const details = collector.failures
      .map(({ variant, message }) => `${variant}: ${message}`)
      .join("; ");
    throw new Error(`Local OCR failed for every candidate. ${details}`);
  }
  if (best.score === 0) {
    throw new Error("Local OCR returned no readable text for any candidate.");
  }
  return best;
};

const finalizeScanResult = (params: {
  parse: ParseNutritionOptions;
  scan: ScanOptions;
  preflight: ScanPreflight;
  collector: ReturnType<typeof createCandidateCollector>;
}): NutritionScanResult => {
  const best = resolveBestCandidate(params.collector);
  const fatalFailure = params.collector.getFatalFailure();
  const { read, variant } = best;
  const parseStarted = Date.now();
  const result = parseNutritionLabel(read, {
    ...params.parse,
    selectedVariant: variant,
    minimumConfidence:
      params.parse.minimumConfidence ?? params.scan.minimumConfidence,
    partialCrop: params.parse.partialCrop || best.partialCrop,
    glareOccluded: params.parse.glareOccluded || best.glareOccluded,
    occludedBounds: best.occludedBounds,
  });
  assertNoZeroCoercion(result.fields);
  params.preflight.stageLatenciesMs.parse = Date.now() - parseStarted;
  const finalized: NutritionScanResult = {
    ...result,
    averageConfidence: averageConfidence(
      read.lines.map(({ confidence }) => confidence),
    ),
    candidateFailures: params.collector.failures,
    ocrCapabilities: params.preflight.ocrCapabilities,
    unsupportedScripts: params.preflight.unsupportedScripts,
    capabilityWarnings: params.preflight.capabilityWarnings,
    stageLatenciesMs: params.preflight.stageLatenciesMs,
    diagnostics: {
      cropUri: params.preflight.croppedImage.uri,
      candidateUris: [...params.collector.candidateUris.entries()].map(
        ([variantId, uri]) => ({
          variant: variantId,
          uri,
        }),
      ),
      glareMask: params.preflight.croppedImage.glareMask,
      rawOcr: best.rawRead,
    },
    qualityMetrics: params.preflight.qualityMetrics,
    qualityIssues: params.preflight.qualityIssues,
  };
  if (fatalFailure === undefined) return finalized;
  return {
    ...finalized,
    engineFailure: classifyNutritionLabError(fatalFailure, {
      stage: "ocr",
    }),
  };
};

export const runNutritionLabelScan = async (params: {
  imageUri: string;
  ocr: LocalOcrEngine;
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor;
  scan: ScanOptions;
  parse: ParseNutritionOptions;
}): Promise<NutritionScanResult> => {
  const { imageUri, ocr, imageProcessor, scan, parse } = params;
  validateScanInput(imageUri, scan);
  const preflight = await prepareScanPreflight(params);
  if (!preflight.croppedImage.uri.trim()) {
    throw new Error("The local image processor returned an empty crop.");
  }
  if (shouldAbstainScan(preflight)) {
    return buildAbstainedResult({
      ocr,
      ocrCapabilities: preflight.ocrCapabilities,
      parse,
      imageWidth: preflight.croppedImage.sourceWidth,
      imageHeight: preflight.croppedImage.sourceHeight,
      cropUri: preflight.croppedImage.uri,
      partialCrop: preflight.croppedImage.partialCrop,
      glareOccluded: preflight.croppedImage.glareOccluded,
      glareMask: preflight.croppedImage.glareMask,
      qualityMetrics: preflight.qualityMetrics,
      qualityIssues: preflight.qualityIssues,
      unsupportedScripts: preflight.unsupportedScripts,
      capabilityWarnings: preflight.capabilityWarnings,
      stageLatenciesMs: preflight.stageLatenciesMs,
    });
  }
  const collector = createCandidateCollector({
    ocr,
    scripts: preflight.scripts,
    stageLatenciesMs: preflight.stageLatenciesMs,
  });
  await collector.run(
    await createCandidates({
      preflight,
      imageProcessor,
      scan,
      budget: scan.budget,
      confidence: null,
    }),
  );
  if (collector.getFatalFailure() !== undefined) {
    return finalizeScanResult({ parse, scan, preflight, collector });
  }
  const upgradeConfidence = resolveCaptureUpgradeConfidence(
    scan,
    collector.best.value,
  );
  if (upgradeConfidence !== null) {
    await collector.run(
      await createCandidates({
        preflight,
        imageProcessor,
        scan,
        budget: "capture",
        confidence: upgradeConfidence,
      }),
    );
  }
  return finalizeScanResult({ parse, scan, preflight, collector });
};

const getCandidates = async ({
  croppedImage,
  imageProcessor,
  budget,
  variantLimit = 4,
  preprocessingToggles,
  minimumConfidence = 0.65,
  confidence = null,
}: {
  croppedImage: ProcessedNutritionImage;
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor;
  budget: ComputeBudget;
  variantLimit?: number;
  preprocessingToggles?: ScanOptions["preprocessingToggles"];
  minimumConfidence?: number;
  confidence?: number | null;
}): Promise<NutritionImageVariant[]> => {
  if (budget === "live") return [{ ...croppedImage, id: "roi_direct" }];
  const toggles = getPreprocessingToggles(preprocessingToggles);
  const variants = isAdvancedImageProcessor(imageProcessor)
    ? await imageProcessor.createVariants(croppedImage, {
        includeAdvanced: true,
        includeSegmentedRowsAndCells: true,
        confidence: confidence ?? 0,
        minimumConfidence,
        remainingBudgetMs: 500,
        toggles,
      })
    : (
        await imageProcessor.createVariants(croppedImage.uri, {
          includeAdvanced: true,
          includeSegmentedRowsAndCells: true,
          toggles,
        })
      ).map((variant) => ({
        ...croppedImage,
        ...variant,
        width: croppedImage.width,
        height: croppedImage.height,
        mapRectToSource: croppedImage.mapRectToSource,
      }));
  const unique = new Map<string, NutritionImageVariant>();
  for (const variant of variants) {
    if (variant.id.trim() && variant.uri.trim()) unique.set(variant.id, variant);
  }
  if (unique.size === 0) {
    throw new Error(
      "Capture-mode preprocessing returned no usable candidates.",
    );
  }
  return [...unique.values()].slice(0, Math.max(1, variantLimit));
};

export const runDirectNutritionRead = async (params: {
  imageUri: string;
  ocr: LocalOcrEngine;
  parse: ParseNutritionOptions;
}): Promise<NutritionScanResult> => {
  if (!params.imageUri.trim())
    throw new Error("A local image URI is required.");
  const ocrCapabilities = getOcrCapabilities(params.ocr);
  const scripts = requestedScripts({}, params.parse.locale);
  const unsupportedScripts = getUnsupportedScripts(ocrCapabilities, scripts);
  const capabilityWarnings = getCapabilityWarnings(params.ocr, ocrCapabilities);
  if (unsupportedScripts.length > 0 || !ocrCapabilities.hasBoundingBoxes) {
    return buildAbstainedResult({
      ocr: params.ocr,
      ocrCapabilities,
      parse: params.parse,
      imageWidth: 1,
      imageHeight: 1,
      cropUri: params.imageUri,
      partialCrop: false,
      glareOccluded: false,
      glareMask: null,
      qualityMetrics: null,
      qualityIssues: [],
      unsupportedScripts,
      capabilityWarnings,
      stageLatenciesMs: { crop: 0, preprocessing: 0, ocr: 0, parse: 0 },
    });
  }
  const read = await params.ocr.recognize(params.imageUri, undefined, scripts);
  validateOcrRead(read, params.ocr.version);
  const result = parseNutritionLabel(read, {
    ...params.parse,
    selectedVariant: params.parse.selectedVariant ?? "raw",
  });
  assertNoZeroCoercion(result.fields);
  return {
    ...result,
    averageConfidence: averageConfidence(
      read.lines.map(({ confidence }) => confidence),
    ),
    candidateFailures: [],
    ocrCapabilities,
    unsupportedScripts: [],
    capabilityWarnings: [],
    stageLatenciesMs: { crop: 0, preprocessing: 0, ocr: 0, parse: 0 },
    diagnostics: {
      cropUri: params.imageUri,
      candidateUris: [{ variant: "raw", uri: params.imageUri }],
      glareMask: null,
      rawOcr: read,
    },
    qualityMetrics: null,
    qualityIssues: [],
  };
};

const requestedScripts = (
  scan: Pick<ScanOptions, "scripts">,
  locale: string,
): OcrScript[] => {
  const scripts =
    scan.scripts ?? (locale.toLowerCase().startsWith("ar") ? ["ara"] : ["eng"]);
  if (scripts.length === 0) {
    throw new Error("At least one OCR script must be requested.");
  }
  return [...new Set(scripts)];
};

const getOcrCapabilities = (ocr: LocalOcrEngine): OcrCapabilities => {
  if (!ocr.version.trim()) {
    throw new Error("Local OCR provider requires a non-empty engine version.");
  }
  if (!ocr.capabilities) {
    return {
      supportsArabic: false,
      supportsEnglish: true,
      hasBoundingBoxes: true,
      ocrEngineVersion: ocr.version,
    };
  }
  if (ocr.capabilities.ocrEngineVersion !== ocr.version) {
    throw new Error(
      "Local OCR capability version does not match the provider version.",
    );
  }
  return ocr.capabilities;
};

const getCapabilityWarnings = (
  ocr: LocalOcrEngine,
  capabilities: OcrCapabilities,
): string[] => [
  ...(ocr.capabilities
    ? []
    : [
        "OCR provider capabilities were not declared; Arabic support is disabled.",
      ]),
  ...(capabilities.hasBoundingBoxes
    ? []
    : ["OCR provider does not return bounding boxes."]),
];

const addQualityIssueIf = (
  issues: CaptureQualityIssue[],
  condition: boolean,
  issue: CaptureQualityIssue,
): void => {
  if (condition) issues.push(issue);
};

const hasLowContrast = (contrast: number | undefined): boolean => {
  if (contrast === undefined) return false;
  return contrast < PREFLIGHT_MIN_CONTRAST;
};

const hasHighClippedGlare = (ratio: number | undefined): boolean => {
  if (ratio === undefined) return false;
  return ratio > PREFLIGHT_MAX_CLIPPED_GLARE_RATIO;
};

const assessCaptureQuality = (
  metrics: ImageQualityMetrics | null,
): CaptureQualityIssue[] => {
  if (!metrics) return [];
  const issues: CaptureQualityIssue[] = [];
  addQualityIssueIf(issues, metrics.blurScore < 18, "blur_score");
  addQualityIssueIf(issues, metrics.glareRatio > 0.45, "glare_ratio");
  addQualityIssueIf(issues, metrics.roiCoverage < 0.025, "roi_coverage");
  addQualityIssueIf(issues, hasLowContrast(metrics.contrast), "contrast");
  addQualityIssueIf(
    issues,
    hasHighClippedGlare(metrics.clippedGlareRatio),
    "clipped_glare",
  );
  return issues;
};

const getUnsupportedScripts = (
  capabilities: OcrCapabilities,
  scripts: OcrScript[],
): OcrScript[] =>
  scripts.filter((script) =>
    script === "ara"
      ? !capabilities.supportsArabic
      : !capabilities.supportsEnglish,
  );

const DEFAULT_PREPROCESSING_TOGGLES: PreprocessingToggles = {
  contrast: true,
  denoise: true,
  upscale: true,
  deskew: true,
  curvature: true,
  strokeWeight: true,
  gridLines: true,
  inverted: true,
};

const PREPROCESSING_TOGGLE_KEYS: readonly (keyof PreprocessingToggles)[] = [
  "contrast",
  "denoise",
  "upscale",
  "deskew",
  "curvature",
  "strokeWeight",
  "gridLines",
  "inverted",
];

const getPreprocessingToggles = (
  toggles: ScanOptions["preprocessingToggles"],
): PreprocessingToggles => {
  const result = { ...DEFAULT_PREPROCESSING_TOGGLES };
  for (const key of PREPROCESSING_TOGGLE_KEYS) {
    result[key] = toggles?.[key] ?? true;
  }
  return result;
};

const isAdvancedImageProcessor = (
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor,
): imageProcessor is AdvancedNutritionImageProcessor =>
  "type" in imageProcessor && imageProcessor.type === "advanced";

const legacyCropResult = (
  uri: string,
  region: ScanOptions["region"],
): ProcessedNutritionImage => ({
  uri,
  width: Math.max(1, Math.round(region.width)),
  height: Math.max(1, Math.round(region.height)),
  sourceWidth: Math.ceil(region.x + region.width),
  sourceHeight: Math.ceil(region.y + region.height),
  sourceBounds: { ...region },
  partialCrop: false,
  glareOccluded: false,
  glareMask: null,
  occludedBounds: [],
  mapRectToSource: (bounds) =>
    mapRectThrough(
      bounds,
      createCropMapping(
        region,
        Math.max(1, Math.round(region.width)),
        Math.max(1, Math.round(region.height)),
      ),
    ),
});

const buildAbstainedResult = (params: {
  ocr: LocalOcrEngine;
  ocrCapabilities: OcrCapabilities;
  parse: ParseNutritionOptions;
  imageWidth: number;
  imageHeight: number;
  cropUri: string;
  partialCrop: boolean;
  glareOccluded: boolean;
  glareMask: ProcessedNutritionImage["glareMask"];
  qualityMetrics: ImageQualityMetrics | null;
  qualityIssues: CaptureQualityIssue[];
  unsupportedScripts: OcrScript[];
  capabilityWarnings: string[];
  stageLatenciesMs: NutritionScanResult["stageLatenciesMs"];
}): NutritionScanResult => {
  const emptyRead: OcrRead = {
    text: "",
    lines: [],
    imageWidth: params.imageWidth,
    imageHeight: params.imageHeight,
    engineVersion: params.ocr.version,
  };
  const parsed = parseNutritionLabel(emptyRead, {
    ...params.parse,
    expectedNutrientIds:
      params.parse.expectedNutrientIds ??
      NUTRITION_RULESET_V1.nutrients.map(({ id }) => id),
    partialCrop: params.partialCrop,
    glareOccluded: params.glareOccluded,
    selectedVariant: "ocr_unsupported",
  });
  assertNoZeroCoercion(parsed.fields);
  return {
    ...parsed,
    averageConfidence: 0,
    candidateFailures: [],
    ocrCapabilities: params.ocrCapabilities,
    unsupportedScripts: params.unsupportedScripts,
    capabilityWarnings: params.capabilityWarnings,
    stageLatenciesMs: params.stageLatenciesMs,
    diagnostics: {
      cropUri: params.cropUri,
      candidateUris: [],
      glareMask: params.glareMask,
      rawOcr: null,
    },
    qualityMetrics: params.qualityMetrics,
    qualityIssues: params.qualityIssues,
  };
};

const mapReadToSource = (
  read: OcrRead,
  image: NutritionImageVariant,
): OcrRead => ({
  ...read,
  imageWidth: image.sourceWidth,
  imageHeight: image.sourceHeight,
  lines: read.lines.map((line) => ({
    ...line,
    bounds: image.mapRectToSource(line.bounds),
    tokens: line.tokens?.map((token) => ({
      ...token,
      bounds: image.mapRectToSource(token.bounds),
    })),
  })),
});

const validateOcrRead = (
  read: Awaited<ReturnType<LocalOcrEngine["recognize"]>>,
  engineVersion: string,
): void => {
  if (!hasValidOcrReadMetadata(read, engineVersion) || !read.lines.every(hasValidOcrLine)) {
    throw new Error("Local OCR returned an invalid or incomplete read.");
  }
};

const isValidMinimumConfidence = (value: number): boolean => {
  if (!Number.isFinite(value)) return false;
  if (value < 0) return false;
  return value <= 1;
};

const validateScanInput = (
  imageUri: string,
  scan: ScanOptions,
): void => {
  if (!imageUri.trim()) throw new Error("A local image URI is required.");
  validateRegion(scan.region);
  if (!isValidMinimumConfidence(scan.minimumConfidence)) {
    throw new Error("The minimum OCR confidence must be between 0 and 1.");
  }
};

const hasValidOcrReadMetadata = (
  read: Awaited<ReturnType<LocalOcrEngine["recognize"]>>,
  engineVersion: string,
): boolean =>
  Boolean(
    engineVersion.trim() &&
      read.engineVersion === engineVersion &&
      read.engineVersion.trim() &&
      Number.isFinite(read.imageWidth) &&
      Number.isFinite(read.imageHeight) &&
      read.imageWidth > 0 &&
      read.imageHeight > 0,
  );

const hasValidOcrLine = (line: OcrLine): boolean =>
  hasValidOcrLineTextAndConfidence(line) && hasValidOcrBounds(line);

const hasValidOcrLineTextAndConfidence = (line: OcrLine): boolean =>
  Boolean(
    line.text.trim() &&
      Number.isFinite(line.confidence) &&
      line.confidence >= 0 &&
      line.confidence <= 1,
  );

const hasValidOcrBounds = (line: OcrLine): boolean => {
  const bounds = line.bounds;
  return (
    Number.isFinite(bounds.x) &&
    Number.isFinite(bounds.y) &&
    Number.isFinite(bounds.width) &&
    Number.isFinite(bounds.height) &&
    bounds.width > 0 &&
    bounds.height > 0
  );
};

const hasFiniteRegionOrigin = (region: ScanOptions["region"]): boolean => {
  if (!Number.isFinite(region.x)) return false;
  return Number.isFinite(region.y);
};

const hasPositiveRegionWidth = (region: ScanOptions["region"]): boolean => {
  if (!Number.isFinite(region.width)) return false;
  return region.width > 0;
};

const hasPositiveRegionHeight = (region: ScanOptions["region"]): boolean => {
  if (!Number.isFinite(region.height)) return false;
  return region.height > 0;
};

const hasFiniteRegionExtent = (region: ScanOptions["region"]): boolean => {
  if (!Number.isFinite(region.x + region.width)) return false;
  return Number.isFinite(region.y + region.height);
};

const validateRegion = (region: ScanOptions["region"]): void => {
  if (!hasFiniteRegionOrigin(region)) {
    throwRegionError();
  }
  if (!hasPositiveRegionWidth(region)) {
    throwRegionError();
  }
  if (!hasPositiveRegionHeight(region)) {
    throwRegionError();
  }
  if (!hasFiniteRegionExtent(region)) {
    throwRegionError();
  }
};

const throwRegionError = (): never => {
  throw new Error(
    "The nutrition label scan region must be a positive image rectangle.",
  );
};

export const selectComputeBudget = (
  requested: ComputeBudget,
  confidence: number | null,
  threshold: number,
): ComputeBudget =>
  requested === "capture" || (confidence !== null && confidence < threshold)
    ? "capture"
    : "live";
