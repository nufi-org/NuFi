import {
  CATALOG_HAND_MAPPING_VERSION,
  SERVING_MAPPING_VERSION,
  type BiasLifecycleState,
  type CatalogHandEligibilityInput,
  type DisclaimerTier,
  type HandCalibrationSession,
  type HandExclusionReason,
  type HandMetricKey,
  type HandSelectionSide,
  type UncertaintyBudget,
} from "@/src/types/handCalibration";
import { evaluateScaleBiasStatus } from "./biasCalibration";
import { classifyCatalogHandEligibility, USDA_CATEGORY_IDS } from "./catalogEligibility";
import { canonicalStringify, hashCanonical64 } from "./checksums";
import {
  BIAS_FACTOR_BOUNDS,
  SCALE_BIAS_CONFIG,
  SHADOW_MODE_PROMOTION_CONFIG,
} from "./constants";
import { evaluateSoftExpiry } from "./exportImport";
import {
  buildServingMappingInput,
  evaluateDriftStatus,
  evaluateOptionalCorrections,
} from "./metrics";

export type FoodPreparationState = "raw" | "cooked" | "level" | "heaped";
export type HybridConversionPath =
  | "hybrid_cup"
  | "density_state_fallback"
  | "direct_area";
export type HandPortionRecheckStatus =
  | "ok"
  | "calibration_stale"
  | "needs_recheck";

export interface FoodMeasurementRef {
  id?: string;
  type: string;
  unit: number;
  description?: string;
  description_en?: string;
  description_ar?: string;
}

export interface HandPortionEstimateInput {
  food: CatalogHandEligibilityInput;
  measurements?: readonly FoodMeasurementRef[];
  session: HandCalibrationSession;
  quantity?: number;
  preparationState?: FoodPreparationState;
  handSelection?: HandSelectionSide;
  /** Must be true before switching calculations onto secondaryHandMetrics. */
  secondaryHandConfirmed?: boolean;
  /** Optional explicit user opt-out of Shadow Mode (remains false by default). */
  explicitlyPromoted?: boolean;
  /** Optional prior calibration scale baseline to detect radical shifts (>25%). */
  previousScalePxPerMm?: number;
  nowIso?: string;
}

export interface HandPortionRangeGrams {
  min: number;
  median: number;
  max: number;
}

export interface HandPortionEstimateResult {
  eligible: boolean;
  exclusionReason: HandExclusionReason | null;
  matchedRule: string;
  unit: HandMetricKey | null;
  conversionPath: HybridConversionPath | null;
  /** Dynamic ratio vs reference cup (for volumetric units) or null for direct_area units. */
  cupRatio: number | null;
  /** Dynamic area ratio vs reference hand (for direct_area units) or null for volumetric units. */
  areaRatio: number | null;
  catalogCupGrams: number | null;
  densityProfileKey: string;
  densityGPerMl: number;
  preparationState: FoodPreparationState;
  preparationFactor: number;
  quantity: number;
  perUnitGrams: number | null;
  unbiasedPerUnitGrams: number | null;
  estimatedGrams: number | null;
  rangeGrams: HandPortionRangeGrams | null;
  uncertaintyBudget: UncertaintyBudget;
  disclaimerTier: DisclaimerTier;
  recheckStatus: HandPortionRecheckStatus;
  calibrationStale: boolean;
  biasApplied: boolean;
  effectiveBiasFactor: number;
  biasDisabledReason: string;
  biasLifecycleState: BiasLifecycleState;
  scaleSampleCount: number;
  acceptedScaleSampleCount: number;
  minScaleSamplesRequired: number;
  rejectedOutlierCount: number;
  freezeReviewRequired: boolean;
  manualLocked: boolean;
  activeHand: HandSelectionSide;
  secondaryAvailable: boolean;
  inputFingerprint: string;
  generationId: number;
  calibrationFingerprint: string;
  mappingVersion: string;
  servingMappingVersion: string;
  shadowMode: boolean;
  autoPromotionBlocked: boolean;
  densityWarningKey: string;
}

/**
 * External density & preparation separation constants.
 * NEVER stored inside `handMetrics`, `blockChecksums`, or `CATALOG_HAND_MAPPING_VERSION`.
 */
const REFERENCE_HAND_GEOMETRY = {
  palmAreaMm2: 8364, // 82mm x 102mm
  fistAreaMm2: 7200, // 80mm x 90mm
  thumbAreaMm2: 1472, // 23mm x 64mm
  cuppedMedianMm: 75.36,
  fistBaseCupFraction: 0.95,
  cuppedBaseCupFraction: 0.3,
  standardCupMl: 236.588,
  palmBaseGrams: 100,
  thumbBaseGrams: 15,
  cheeseThumbBaseGrams: 28,
} as const;

export const PREPARATION_STATE_FACTORS: Record<FoodPreparationState, number> = {
  raw: 0.9,
  cooked: 1.0,
  level: 0.92,
  heaped: 1.18,
};

export const DYNAMIC_RATIO_BOUNDS = {
  cupRatioMin: 0.5,
  cupRatioMax: 1.75,
  areaRatioMin: 0.55,
  areaRatioMax: 1.85,
  radicalScaleShiftThreshold: 0.25,
} as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round4 = (value: number): number => Math.round(value * 10_000) / 10_000;

interface DensityProfile {
  key: string;
  gPerMl: number;
  palmBaseGrams?: number;
  thumbBaseGrams?: number;
}

/**
 * Pure external density profile lookup so identical hand dimensions yield
 * distinct weights for foods with different densities (e.g. rice != pasta).
 */
export const resolveExternalDensityProfile = (
  food: Pick<CatalogHandEligibilityInput, "categoryId" | "nameEn" | "nameAr">,
): DensityProfile => {
  const combined = `${food.nameEn ?? ""} ${food.nameAr ?? ""}`.toLowerCase();

  if (/\b(pasta|spaghetti|macaroni|penne|fusilli|noodle)\b|(معكرونة|مكرونة|نودلز)/i.test(combined)) {
    return { key: "cooked_pasta", gPerMl: 0.59 };
  }
  if (/\b(rice|couscous|quinoa|bulgur)\b|(أرز|كسكس|كينوا|برغل)/i.test(combined)) {
    return { key: "cooked_rice", gPerMl: 0.78 };
  }
  if (/\b(oat|oatmeal|porridge)\b|(شوفان|عصيدة)/i.test(combined)) {
    return { key: "oats", gPerMl: 0.92 };
  }
  if (/\b(bean|lentil|chickpea|garbanzo|pea)\b|(فاصوليا|عدس|حمص|بازلاء|فول)/i.test(combined)) {
    return { key: "legumes", gPerMl: 0.76 };
  }
  if (/\b(potato|sweet potato|yam)\b|(بطاطس|بطاطا)/i.test(combined)) {
    return { key: "starchy_veg", gPerMl: 0.68 };
  }
  if (/\b(popcorn|puff)\b|(فشار)/i.test(combined)) {
    return { key: "popped_snack", gPerMl: 0.09 };
  }
  if (/\b(almond|walnut|cashew|pistachio|pecan|peanut|nut|seed)\b|(لوز|جوز|كاجو|فستق|مكسرات|بذور)/i.test(combined)) {
    return { key: "nuts_seeds", gPerMl: 0.58 };
  }
  if (/\b(berry|berries|blueberr|strawberr|raspberr|grape|raisin)\b|(توت|فراولة|عنب|زبيب)/i.test(combined)) {
    return { key: "berries_loose", gPerMl: 0.62 };
  }
  if (/\b(cheese|cheddar|mozzarella|feta|parmesan)\b|(جبن|جبنة|شيدر|موتزاريلا|فيتا)/i.test(combined)) {
    return { key: "dense_cheese", gPerMl: 1.05, thumbBaseGrams: REFERENCE_HAND_GEOMETRY.cheeseThumbBaseGrams };
  }
  if (/\b(butter|ghee|margarine|tahini|peanut butter|almond butter)\b|(زبدة|سمن|طحينة)/i.test(combined)) {
    return { key: "fat_spread", gPerMl: 0.98, thumbBaseGrams: REFERENCE_HAND_GEOMETRY.thumbBaseGrams };
  }
  if (/\b(fish|salmon|tuna|cod|shrimp)\b|(سمك|سلمون|تونة|روبيان|جمبري)/i.test(combined)) {
    return { key: "fish_fillet", gPerMl: 1.02, palmBaseGrams: 105 };
  }
  if (/\b(chicken|turkey|beef|steak|lamb|pork|meat|tofu)\b|(دجاج|لحم|ستيك|ضأن|توفو)/i.test(combined)) {
    return { key: "dense_protein", gPerMl: 1.06, palmBaseGrams: 110 };
  }

  switch (food.categoryId) {
    case USDA_CATEGORY_IDS.cerealGrainsPasta:
      return { key: "grains_default", gPerMl: 0.68 };
    case USDA_CATEGORY_IDS.legumes:
      return { key: "legumes_default", gPerMl: 0.74 };
    case USDA_CATEGORY_IDS.vegetables:
      return { key: "vegetables_default", gPerMl: 0.42 };
    case USDA_CATEGORY_IDS.fruitsAndJuices:
      return { key: "fruits_default", gPerMl: 0.56 };
    case USDA_CATEGORY_IDS.nutsAndSeeds:
      return { key: "nuts_seeds_default", gPerMl: 0.58 };
    case USDA_CATEGORY_IDS.snacks:
      return { key: "snacks_default", gPerMl: 0.28 };
    case USDA_CATEGORY_IDS.fatsAndOils:
      return { key: "fats_default", gPerMl: 0.94, thumbBaseGrams: REFERENCE_HAND_GEOMETRY.thumbBaseGrams };
    case USDA_CATEGORY_IDS.poultry:
    case USDA_CATEGORY_IDS.beef:
    case USDA_CATEGORY_IDS.pork:
    case USDA_CATEGORY_IDS.lambVealGame:
    case USDA_CATEGORY_IDS.finfishShellfish:
      return { key: "protein_default", gPerMl: 1.04, palmBaseGrams: 105 };
    default:
      return { key: "generic_food", gPerMl: 0.65 };
  }
};

const CUP_MEASURE_REGEX = /\bcup(?:s)?\b|كوب|أكواب/i;

/**
 * Extracts a positive gram weight for a standard cup serving from the catalog item's
 * measurement options, if available. Returns null when no cup reference exists.
 */
export const extractCatalogCupGrams = (
  measurements?: readonly FoodMeasurementRef[],
): number | null => {
  if (!measurements || measurements.length === 0) return null;
  const cup = measurements.find((m) => {
    const typeMatch = m.type?.toLowerCase() === "cup";
    const descMatch =
      CUP_MEASURE_REGEX.test(m.description ?? "") ||
      CUP_MEASURE_REGEX.test(m.description_en ?? "") ||
      CUP_MEASURE_REGEX.test(m.description_ar ?? "");
    return (typeMatch || descMatch) && Number.isFinite(m.unit) && m.unit > 0;
  });
  return cup ? round1(cup.unit) : null;
};

const getActiveMetricSet = (
  session: HandCalibrationSession,
  requestedSide: HandSelectionSide,
  secondaryConfirmed: boolean,
) => {
  const secondary = session.handMetrics.secondaryHandMetrics;
  const secondaryAvailable = Boolean(
    secondary &&
      (secondary.palm || secondary.fist || secondary.thumb || secondary.cuppedHand),
  );
  const useSecondary =
    requestedSide === "secondary" && secondaryAvailable && secondaryConfirmed;

  return {
    activeHand: (useSecondary ? "secondary" : "dominant") as HandSelectionSide,
    secondaryAvailable,
    palm: useSecondary && secondary?.palm ? secondary.palm : session.handMetrics.palm,
    fist: useSecondary && secondary?.fist ? secondary.fist : session.handMetrics.fist,
    thumb: useSecondary && secondary?.thumb ? secondary.thumb : session.handMetrics.thumb,
    cuppedHand:
      useSecondary && secondary?.cuppedHand
        ? secondary.cuppedHand
        : session.handMetrics.cuppedHand,
  };
};

/**
 * Pure Batch 5 bridge converting an eligible food record + active
 * `HandCalibrationSession` into a transparent, Shadow-Mode-safe hand portion estimate.
 *
 * Guarantees:
 * - Never mutates `handMetrics`, `blockChecksums`, or `CATALOG_HAND_MAPPING_VERSION`.
 * - Separates density/state (`raw/cooked/level/heaped`) outside hand geometry.
 * - Uses hybrid cup bridging for volumetric units (`fist`, `cuppedHand`) with
 *   density/state fallback when no cup exists; direct area path for `palm` & `thumb`.
 * - Respects `manualLockOnMetric`, freezes `biasFactor` on fingerprint/drift/radical shift.
 * - Keeps `cuppedHand` on `derived_range_only` and `autoPromotionBlocked: true`
 *   unless explicitly promoted in calibration settings.
 */
export const evaluateHandPortionEstimate = (
  input: HandPortionEstimateInput,
): HandPortionEstimateResult => {
  const nowIso = input.nowIso ?? input.session.updatedAt;
  const safeQuantity = clamp(
    Number.isFinite(input.quantity ?? 1) ? (input.quantity ?? 1) : 1,
    0.5,
    20,
  );
  const preparationState: FoodPreparationState = input.preparationState ?? "cooked";
  const preparationFactor = PREPARATION_STATE_FACTORS[preparationState];
  const eligibility = classifyCatalogHandEligibility(input.food);
  const servingMapping = buildServingMappingInput(input.session, nowIso);
  const softExpiry = evaluateSoftExpiry(input.session, nowIso);
  const driftStatus = evaluateDriftStatus(
    input.session.screenCalibration.driftRatio,
    input.session.screenCalibration.maxDriftWarningRatio,
    input.session.screenCalibration.maxDriftLockRatio,
  );

  const recheckStatus: HandPortionRecheckStatus =
    driftStatus === "locked" ||
    softExpiry.ageStatus === "expired" ||
    input.session.state === "needs_recheck" ||
    input.session.state === "partial_recovery"
      ? "needs_recheck"
      : softExpiry.ageStatus === "stale"
        ? "calibration_stale"
        : "ok";

  const activeMetrics = getActiveMetricSet(
    input.session,
    input.handSelection ?? "dominant",
    input.secondaryHandConfirmed === true,
  );

  const densityProfile = resolveExternalDensityProfile(input.food);
  const catalogCupGrams = extractCatalogCupGrams(input.measurements);
  const shadowMode = input.explicitlyPromoted !== true;
  const rollbackGuardTriggered =
    driftStatus === "locked" || input.session.errorRing.length > 0;
  const autoPromotionBlocked =
    shadowMode &&
    (SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked ||
      rollbackGuardTriggered);

  const baseInputFp = hashCanonical64(
    canonicalStringify({
      foodId: input.food.id,
      calibrationId: input.session.calibrationId,
      generationId: input.session.screenCalibration.generationId,
      calibrationFingerprint: input.session.screenCalibration.calibrationFingerprint,
      definitionVersion: input.session.definitionVersion,
      activeHand: activeMetrics.activeHand,
      preparationState,
      densityProfileKey: densityProfile.key,
      catalogCupGrams,
      eligible: eligibility.status === "eligible",
      unit: eligibility.defaultUnit,
    }),
  );

  if (eligibility.status !== "eligible" || !eligibility.defaultUnit) {
    return {
      eligible: false,
      exclusionReason: eligibility.exclusionReason ?? "missing_classification",
      matchedRule: eligibility.matchedRule,
      unit: null,
      conversionPath: null,
      cupRatio: null,
      areaRatio: null,
      catalogCupGrams,
      densityProfileKey: densityProfile.key,
      densityGPerMl: densityProfile.gPerMl,
      preparationState,
      preparationFactor,
      quantity: safeQuantity,
      perUnitGrams: null,
      unbiasedPerUnitGrams: null,
      estimatedGrams: null,
      rangeGrams: null,
      uncertaintyBudget: servingMapping.uncertaintyBudget,
      disclaimerTier: "recheck_required",
      recheckStatus,
      calibrationStale: softExpiry.softExpired,
      biasApplied: false,
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasDisabledReason: "not_applicable",
      biasLifecycleState: "inactive",
      scaleSampleCount: 0,
      acceptedScaleSampleCount: 0,
      minScaleSamplesRequired:
        input.session.optionalCorrections.scaleBias?.minSamplesRequired ??
        SCALE_BIAS_CONFIG.minSamplesRequired,
      rejectedOutlierCount: 0,
      freezeReviewRequired: false,
      manualLocked: false,
      activeHand: activeMetrics.activeHand,
      secondaryAvailable: activeMetrics.secondaryAvailable,
      inputFingerprint: baseInputFp,
      generationId: input.session.screenCalibration.generationId,
      calibrationFingerprint: input.session.screenCalibration.calibrationFingerprint,
      mappingVersion: CATALOG_HAND_MAPPING_VERSION,
      servingMappingVersion: SERVING_MAPPING_VERSION,
      shadowMode,
      autoPromotionBlocked,
      densityWarningKey: "handPortionWidget.densityWarning",
    };
  }

  const unit = eligibility.defaultUnit;
  const activeUnitMetric =
    unit === "palm"
      ? activeMetrics.palm
      : unit === "fist"
        ? activeMetrics.fist
        : unit === "thumb"
          ? activeMetrics.thumb
          : activeMetrics.cuppedHand;

  const manualLocked = activeUnitMetric.manualLockOnMetric === true;

  // Detect radical scale shift (> 25%) to freeze optional biasFactor safely.
  const currentPxPerMm =
    (input.session.screenCalibration.pxPerMmX +
      input.session.screenCalibration.pxPerMmY) /
    2;
  const radicalScaleShift =
    typeof input.previousScalePxPerMm === "number" &&
    input.previousScalePxPerMm > 0 &&
    Math.abs(currentPxPerMm - input.previousScalePxPerMm) /
      input.previousScalePxPerMm >
      DYNAMIC_RATIO_BOUNDS.radicalScaleShiftThreshold;

  const evaluatedCorrections = evaluateOptionalCorrections(
    input.session.optionalCorrections,
    input.session.screenCalibration.calibrationFingerprint,
    input.session.definitionVersion,
    driftStatus,
  );

  let effectiveBiasFactor: number = BIAS_FACTOR_BOUNDS.neutral;
  let biasApplied = false;
  let biasDisabledReason: string = evaluatedCorrections.disabledReason;
  let biasLifecycleState: BiasLifecycleState = "inactive";
  let scaleSampleCount = 0;
  let acceptedScaleSampleCount = 0;
  let minScaleSamplesRequired: number =
    input.session.optionalCorrections.scaleBias?.minSamplesRequired ??
    SCALE_BIAS_CONFIG.minSamplesRequired;
  let rejectedOutlierCount = 0;
  let freezeReviewRequired = false;

  if (input.session.optionalCorrections.scaleBias) {
    const scaleBiasStatus = evaluateScaleBiasStatus(input.session, {
      handSide: activeMetrics.activeHand,
      unit,
      previousScalePxPerMm: input.previousScalePxPerMm,
    });
    effectiveBiasFactor = scaleBiasStatus.effectiveBiasFactor;
    biasApplied = scaleBiasStatus.biasApplied;
    biasDisabledReason = scaleBiasStatus.disabledReason;
    biasLifecycleState = scaleBiasStatus.lifecycleState;
    scaleSampleCount = scaleBiasStatus.sampleCount;
    acceptedScaleSampleCount = scaleBiasStatus.acceptedCount;
    minScaleSamplesRequired = scaleBiasStatus.minSamplesRequired;
    rejectedOutlierCount = scaleBiasStatus.rejectedOutlierCount;
    freezeReviewRequired = scaleBiasStatus.freezeReviewRequired;
  } else if (unit === "cuppedHand") {
    biasDisabledReason = "cupped_hand_derived_only";
    biasLifecycleState = "inactive";
  } else if (manualLocked) {
    biasDisabledReason = "superseded_by_higher_priority";
    biasLifecycleState = "disabled";
  } else if (radicalScaleShift || driftStatus === "locked") {
    biasDisabledReason = radicalScaleShift
      ? "scale_shift_frozen"
      : "drift_locked";
    biasLifecycleState = "frozen_drift";
    freezeReviewRequired = true;
  } else if (
    evaluatedCorrections.disabledReason === "fingerprint_changed" ||
    evaluatedCorrections.disabledReason === "definition_version_changed"
  ) {
    biasLifecycleState = "paused_fingerprint_mismatch";
  } else if (evaluatedCorrections.enabled) {
    effectiveBiasFactor = evaluatedCorrections.biasFactor;
    biasApplied = Math.abs(effectiveBiasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6;
    biasDisabledReason = "none";
    biasLifecycleState = "active";
  } else if (
    evaluatedCorrections.disabledReason === "user_disabled" &&
    Math.abs(evaluatedCorrections.biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6
  ) {
    biasLifecycleState = "disabled";
  }

  let conversionPath: HybridConversionPath;
  let cupRatio: number | null = null;
  let areaRatio: number | null = null;
  let perUnitGrams = 0;
  let unbiasedPerUnitGrams = 0;
  let rangeGrams: HandPortionRangeGrams | null = null;

  if (unit === "fist" || unit === "cuppedHand") {
    const usesCatalogCup = catalogCupGrams !== null && catalogCupGrams > 0;
    conversionPath = usesCatalogCup ? "hybrid_cup" : "density_state_fallback";

    if (unit === "fist") {
      const areaScale =
        activeMetrics.fist.areaMm2 / REFERENCE_HAND_GEOMETRY.fistAreaMm2;
      cupRatio = round4(
        clamp(
          REFERENCE_HAND_GEOMETRY.fistBaseCupFraction * Math.pow(areaScale, 0.75),
          DYNAMIC_RATIO_BOUNDS.cupRatioMin,
          DYNAMIC_RATIO_BOUNDS.cupRatioMax,
        ),
      );
      const rawPerUnit = usesCatalogCup
        ? catalogCupGrams * cupRatio
        : REFERENCE_HAND_GEOMETRY.standardCupMl * cupRatio * densityProfile.gPerMl;
      unbiasedPerUnitGrams = round1(rawPerUnit * preparationFactor);
      perUnitGrams = round1(rawPerUnit * preparationFactor * effectiveBiasFactor);
    } else {
      // cuppedHand: derived strictly as a range from palm soft dependency (never single-value bias override)
      const medScale =
        activeMetrics.cuppedHand.medianMm /
        REFERENCE_HAND_GEOMETRY.cuppedMedianMm;
      const lowScale =
        activeMetrics.cuppedHand.lowerMm /
        REFERENCE_HAND_GEOMETRY.cuppedMedianMm;
      const highScale =
        activeMetrics.cuppedHand.upperMm /
        REFERENCE_HAND_GEOMETRY.cuppedMedianMm;

      cupRatio = round4(
        clamp(
          REFERENCE_HAND_GEOMETRY.cuppedBaseCupFraction * Math.pow(medScale, 1.5),
          DYNAMIC_RATIO_BOUNDS.cupRatioMin * 0.35,
          DYNAMIC_RATIO_BOUNDS.cupRatioMax * 0.65,
        ),
      );
      const lowRatio = clamp(
        REFERENCE_HAND_GEOMETRY.cuppedBaseCupFraction * Math.pow(lowScale, 1.5),
        DYNAMIC_RATIO_BOUNDS.cupRatioMin * 0.25,
        DYNAMIC_RATIO_BOUNDS.cupRatioMax * 0.65,
      );
      const highRatio = clamp(
        REFERENCE_HAND_GEOMETRY.cuppedBaseCupFraction * Math.pow(highScale, 1.5),
        DYNAMIC_RATIO_BOUNDS.cupRatioMin * 0.35,
        DYNAMIC_RATIO_BOUNDS.cupRatioMax * 0.8,
      );

      const scaleToGrams = (ratio: number) =>
        round1(
          (usesCatalogCup
            ? catalogCupGrams * ratio
            : REFERENCE_HAND_GEOMETRY.standardCupMl * ratio * densityProfile.gPerMl) *
            preparationFactor,
        );

      const minUnit = scaleToGrams(lowRatio);
      const medUnit = scaleToGrams(cupRatio);
      const maxUnit = scaleToGrams(highRatio);
      unbiasedPerUnitGrams = medUnit;
      perUnitGrams = medUnit;
      rangeGrams = {
        min: round1(minUnit * safeQuantity),
        median: round1(medUnit * safeQuantity),
        max: round1(maxUnit * safeQuantity),
      };
    }
  } else {
    // Direct area / reference path for palm & thumb (never forced through cup).
    conversionPath = "direct_area";
    if (unit === "palm") {
      areaRatio = round4(
        clamp(
          activeMetrics.palm.areaMm2 / REFERENCE_HAND_GEOMETRY.palmAreaMm2,
          DYNAMIC_RATIO_BOUNDS.areaRatioMin,
          DYNAMIC_RATIO_BOUNDS.areaRatioMax,
        ),
      );
      const baseGrams =
        densityProfile.palmBaseGrams ?? REFERENCE_HAND_GEOMETRY.palmBaseGrams;
      unbiasedPerUnitGrams = round1(baseGrams * areaRatio * preparationFactor);
      perUnitGrams = round1(
        baseGrams * areaRatio * preparationFactor * effectiveBiasFactor,
      );
    } else {
      areaRatio = round4(
        clamp(
          activeMetrics.thumb.areaMm2 / REFERENCE_HAND_GEOMETRY.thumbAreaMm2,
          DYNAMIC_RATIO_BOUNDS.areaRatioMin,
          DYNAMIC_RATIO_BOUNDS.areaRatioMax,
        ),
      );
      const baseGrams =
        densityProfile.thumbBaseGrams ?? REFERENCE_HAND_GEOMETRY.thumbBaseGrams;
      unbiasedPerUnitGrams = round1(baseGrams * areaRatio * preparationFactor);
      perUnitGrams = round1(
        baseGrams * areaRatio * preparationFactor * effectiveBiasFactor,
      );
    }
  }

  const estimatedGrams = round1(perUnitGrams * safeQuantity);

  // Disclaimer tier rules: cuppedHand is ALWAYS derived_range_only!
  let disclaimerTier: DisclaimerTier = servingMapping.disclaimerTier;
  if (unit === "cuppedHand") {
    disclaimerTier = "derived_range_only";
  } else if (recheckStatus === "needs_recheck") {
    disclaimerTier = "recheck_required";
  } else if (
    recheckStatus === "calibration_stale" ||
    conversionPath === "density_state_fallback"
  ) {
    disclaimerTier = "reduced_confidence";
  }

  // Deterministic inputFingerprint capturing active dimensions & bridge inputs
  const unitGeometry =
    unit === "cuppedHand"
      ? {
          l: activeMetrics.cuppedHand.lowerMm,
          m: activeMetrics.cuppedHand.medianMm,
          u: activeMetrics.cuppedHand.upperMm,
        }
      : unit === "palm"
        ? {
            w: activeMetrics.palm.widthMm,
            l: activeMetrics.palm.lengthMm,
            a: activeMetrics.palm.areaMm2,
          }
        : unit === "fist"
          ? {
              w: activeMetrics.fist.widthMm,
              l: activeMetrics.fist.lengthMm,
              a: activeMetrics.fist.areaMm2,
            }
          : {
              w: activeMetrics.thumb.widthMm,
              l: activeMetrics.thumb.lengthMm,
              a: activeMetrics.thumb.areaMm2,
            };

  const inputFingerprint = hashCanonical64(
    canonicalStringify({
      foodId: input.food.id,
      calibrationId: input.session.calibrationId,
      generationId: input.session.screenCalibration.generationId,
      calibrationFingerprint: input.session.screenCalibration.calibrationFingerprint,
      definitionVersion: input.session.definitionVersion,
      activeHand: activeMetrics.activeHand,
      unit,
      unitGeometry,
      manualLocked,
      effectiveBiasFactor,
      conversionPath,
      catalogCupGrams,
      preparationState,
      densityProfileKey: densityProfile.key,
    }),
  );

  return {
    eligible: true,
    exclusionReason: null,
    matchedRule: eligibility.matchedRule,
    unit,
    conversionPath,
    cupRatio,
    areaRatio,
    catalogCupGrams,
    densityProfileKey: densityProfile.key,
    densityGPerMl: densityProfile.gPerMl,
    preparationState,
    preparationFactor,
    quantity: safeQuantity,
    perUnitGrams,
    unbiasedPerUnitGrams,
    estimatedGrams,
    rangeGrams,
    uncertaintyBudget: servingMapping.uncertaintyBudget,
    disclaimerTier,
    recheckStatus,
    calibrationStale: softExpiry.softExpired,
    biasApplied,
    effectiveBiasFactor,
    biasDisabledReason,
    biasLifecycleState,
    scaleSampleCount,
    acceptedScaleSampleCount,
    minScaleSamplesRequired,
    rejectedOutlierCount,
    freezeReviewRequired,
    manualLocked,
    activeHand: activeMetrics.activeHand,
    secondaryAvailable: activeMetrics.secondaryAvailable,
    inputFingerprint,
    generationId: input.session.screenCalibration.generationId,
    calibrationFingerprint: input.session.screenCalibration.calibrationFingerprint,
    mappingVersion: CATALOG_HAND_MAPPING_VERSION,
    servingMappingVersion: SERVING_MAPPING_VERSION,
    shadowMode,
    autoPromotionBlocked,
    densityWarningKey: "handPortionWidget.densityWarning",
  };
};
