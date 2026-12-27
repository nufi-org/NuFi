import { inspectRoiCrop } from "./capture";
import { createCropMapping, mapRectThrough } from "./coordinates";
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
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor;
  scan: ScanOptions;
  parse: ParseNutritionOptions;
}): Promise<NutritionScanResult> => {
  const { imageUri, ocr, imageProcessor, scan, parse } = params;
  const stageLatenciesMs = { crop: 0, preprocessing: 0, ocr: 0, parse: 0 };
  validateScanInput(imageUri, scan);
  const cropStarted = Date.now();
  const croppedImage = isAdvancedImageProcessor(imageProcessor)
    ? await imageProcessor.crop(imageUri, scan.region, {
        glareDetection: true,
      })
    : legacyCropResult(
        await imageProcessor.crop(imageUri, scan.region),
        scan.region,
      );
  stageLatenciesMs.crop = Date.now() - cropStarted;
  if (!croppedImage.uri.trim()) {
    throw new Error("The local image processor returned an empty crop.");
  }
  const qualityMetrics = croppedImage.qualityMetrics ?? null;
  const qualityIssues = assessCaptureQuality(qualityMetrics);
  const ocrCapabilities = getOcrCapabilities(ocr);
  const scripts = requestedScripts(scan, parse.locale);
  const unsupportedScripts = getUnsupportedScripts(ocrCapabilities, scripts);
  const capabilityWarnings = getCapabilityWarnings(ocr, ocrCapabilities);
  if (
    qualityIssues.length > 0 ||
    unsupportedScripts.length > 0 ||
    !ocrCapabilities.hasBoundingBoxes
  ) {
    return buildAbstainedResult({
      ocr,
      ocrCapabilities,
      parse,
      imageWidth: croppedImage.sourceWidth,
      imageHeight: croppedImage.sourceHeight,
      cropUri: croppedImage.uri,
      partialCrop: croppedImage.partialCrop,
      glareOccluded: croppedImage.glareOccluded,
      glareMask: croppedImage.glareMask,
      qualityMetrics,
      qualityIssues,
      unsupportedScripts,
      capabilityWarnings,
      stageLatenciesMs,
    });
  }
  const preprocessingStarted = Date.now();
  const variants = await getCandidates(
    croppedImage,
    imageProcessor,
    scan.budget,
    scan.variantLimit,
    scan.preprocessingToggles,
    scan.minimumConfidence,
    null,
  );
  stageLatenciesMs.preprocessing = Date.now() - preprocessingStarted;
  const failures: NutritionScanResult["candidateFailures"] = [];
  const candidateUris = new Map<string, string>();
  const best: { value: BestCandidate | undefined } = { value: undefined };
  const tried = new Set<string>();
  const runCandidates = async (
    candidates: NutritionImageVariant[],
  ): Promise<void> => {
    for (const candidate of candidates) {
      if (tried.has(candidate.id)) continue;
      tried.add(candidate.id);
      candidateUris.set(candidate.id, candidate.uri);
      try {
        const ocrStarted = Date.now();
        const rawRead = await ocr.recognize(candidate.uri, undefined, scripts);
        stageLatenciesMs.ocr += Date.now() - ocrStarted;
        validateOcrRead(rawRead, ocr.version);
        const partialRead = inspectRoiCrop(
          {
            x: 0,
            y: 0,
            width: rawRead.imageWidth,
            height: rawRead.imageHeight,
          },
          rawRead.lines,
          rawRead.imageWidth,
          rawRead.imageHeight,
        );
        const read = mapReadToSource(rawRead, candidate);
        validateOcrRead(read, ocr.version);
        const score = scoreRead(
          read.lines.map(({ confidence }) => confidence),
          read.text,
        );
        if (!best.value || score > best.value.score) {
          best.value = {
            read,
            rawRead,
            variant: candidate.id,
            score,
            partialCrop: partialRead.partialCrop || candidate.partialCrop,
            glareOccluded: candidate.glareOccluded,
            occludedBounds: candidate.occludedBounds,
          };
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
    best.value &&
    selectComputeBudget("live", best.value.score, scan.minimumConfidence) ===
      "capture"
  ) {
    const preprocessingStarted = Date.now();
    await runCandidates(
      await getCandidates(
        croppedImage,
        imageProcessor,
        "capture",
        scan.variantLimit,
        scan.preprocessingToggles,
        scan.minimumConfidence,
        best.value.score,
      ),
    );
    stageLatenciesMs.preprocessing += Date.now() - preprocessingStarted;
  }

  if (!best.value) {
    const details = failures
      .map(({ variant, message }) => `${variant}: ${message}`)
      .join("; ");
    throw new Error(`Local OCR failed for every candidate. ${details}`);
  }
  if (best.value.score === 0) {
    throw new Error("Local OCR returned no readable text for any candidate.");
  }

  const { read, variant } = best.value;
  const parseStarted = Date.now();
  const result = parseNutritionLabel(read, {
    ...parse,
    selectedVariant: variant,
    minimumConfidence: parse.minimumConfidence ?? scan.minimumConfidence,
    partialCrop: parse.partialCrop || best.value.partialCrop,
    glareOccluded: parse.glareOccluded || best.value.glareOccluded,
    occludedBounds: best.value.occludedBounds,
  });
  assertNoZeroCoercion(result.fields);
  stageLatenciesMs.parse = Date.now() - parseStarted;
  return {
    ...result,
    averageConfidence: averageConfidence(
      read.lines.map(({ confidence }) => confidence),
    ),
    candidateFailures: failures,
    ocrCapabilities,
    unsupportedScripts,
    capabilityWarnings,
    stageLatenciesMs,
    diagnostics: {
      cropUri: croppedImage.uri,
      candidateUris: [...candidateUris.entries()].map(([variant, uri]) => ({
        variant,
        uri,
      })),
      glareMask: croppedImage.glareMask,
      rawOcr: best.value.rawRead,
    },
    qualityMetrics,
    qualityIssues,
  };
};

const getCandidates = async (
  croppedImage: ProcessedNutritionImage,
  imageProcessor: NutritionImageProcessor | AdvancedNutritionImageProcessor,
  budget: ComputeBudget,
  variantLimit = 4,
  preprocessingToggles?: ScanOptions["preprocessingToggles"],
  minimumConfidence = 0.65,
  confidence: number | null = null,
): Promise<NutritionImageVariant[]> => {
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
    if (variant.id.trim() && variant.uri.trim())
      unique.set(variant.id, variant);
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

const assessCaptureQuality = (
  metrics: ImageQualityMetrics | null,
): CaptureQualityIssue[] => {
  if (!metrics) return [];
  return [
    ...(metrics.blurScore < 18 ? (["blur_score"] as const) : []),
    ...(metrics.glareRatio > 0.45 ? (["glare_ratio"] as const) : []),
    ...(metrics.roiCoverage < 0.025 ? (["roi_coverage"] as const) : []),
  ];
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

const getPreprocessingToggles = (
  toggles: ScanOptions["preprocessingToggles"],
): PreprocessingToggles => ({
  contrast: toggles?.contrast ?? true,
  denoise: toggles?.denoise ?? true,
  upscale: toggles?.upscale ?? true,
  deskew: toggles?.deskew ?? true,
  curvature: toggles?.curvature ?? true,
  strokeWeight: toggles?.strokeWeight ?? true,
  gridLines: toggles?.gridLines ?? true,
  inverted: toggles?.inverted ?? true,
});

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

const validateScanInput = (
  imageUri: string,
  scan: ScanOptions,
): void => {
  if (!imageUri.trim()) throw new Error("A local image URI is required.");
  validateRegion(scan.region);
  if (
    !Number.isFinite(scan.minimumConfidence) ||
    scan.minimumConfidence < 0 ||
    scan.minimumConfidence > 1
  ) {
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
    throw new Error(
      "The nutrition label scan region must be a positive image rectangle.",
    );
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
