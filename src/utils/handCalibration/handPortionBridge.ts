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
import { resolveActiveMetricsForHand } from "./activeMetrics";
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

const DENSITY_PROFILES: Record<string, DensityProfile> = {
  cookedPasta: { key: "cooked_pasta", gPerMl: 0.59 },
  cookedRice: { key: "cooked_rice", gPerMl: 0.78 },
  oats: { key: "oats", gPerMl: 0.92 },
  legumes: { key: "legumes", gPerMl: 0.76 },
  starchyVeg: { key: "starchy_veg", gPerMl: 0.68 },
  poppedSnack: { key: "popped_snack", gPerMl: 0.09 },
  nutsSeeds: { key: "nuts_seeds", gPerMl: 0.58 },
  berriesLoose: { key: "berries_loose", gPerMl: 0.62 },
  denseCheese: {
    key: "dense_cheese",
    gPerMl: 1.05,
    thumbBaseGrams: REFERENCE_HAND_GEOMETRY.cheeseThumbBaseGrams,
  },
  fatSpread: {
    key: "fat_spread",
    gPerMl: 0.98,
    thumbBaseGrams: REFERENCE_HAND_GEOMETRY.thumbBaseGrams,
  },
  fishFillet: { key: "fish_fillet", gPerMl: 1.02, palmBaseGrams: 105 },
  denseProtein: { key: "dense_protein", gPerMl: 1.06, palmBaseGrams: 110 },
  grainsDefault: { key: "grains_default", gPerMl: 0.68 },
  legumesDefault: { key: "legumes_default", gPerMl: 0.74 },
  vegetablesDefault: { key: "vegetables_default", gPerMl: 0.42 },
  fruitsDefault: { key: "fruits_default", gPerMl: 0.56 },
  nutsSeedsDefault: { key: "nuts_seeds_default", gPerMl: 0.58 },
  snacksDefault: { key: "snacks_default", gPerMl: 0.28 },
  fatsDefault: {
    key: "fats_default",
    gPerMl: 0.94,
    thumbBaseGrams: REFERENCE_HAND_GEOMETRY.thumbBaseGrams,
  },
  proteinDefault: { key: "protein_default", gPerMl: 1.04, palmBaseGrams: 105 },
  genericFood: { key: "generic_food", gPerMl: 0.65 },
};

const NAME_DENSITY_RULES: readonly { pattern: RegExp; profile: DensityProfile }[] = [
  {
    pattern: /\b(pasta|spaghetti|macaroni|penne|fusilli|noodle)\b|(معكرونة|مكرونة|نودلز)/i,
    profile: DENSITY_PROFILES.cookedPasta,
  },
  {
    pattern: /\b(rice|couscous|quinoa|bulgur)\b|(أرز|كسكس|كينوا|برغل)/i,
    profile: DENSITY_PROFILES.cookedRice,
  },
  {
    pattern: /\b(oat|oatmeal|porridge)\b|(شوفان|عصيدة)/i,
    profile: DENSITY_PROFILES.oats,
  },
  {
    pattern: /\b(bean|lentil|chickpea|garbanzo|pea)\b|(فاصوليا|عدس|حمص|بازلاء|فول)/i,
    profile: DENSITY_PROFILES.legumes,
  },
  {
    pattern: /\b(potato|sweet potato|yam)\b|(بطاطس|بطاطا)/i,
    profile: DENSITY_PROFILES.starchyVeg,
  },
  {
    pattern: /\b(popcorn|puff)\b|(فشار)/i,
    profile: DENSITY_PROFILES.poppedSnack,
  },
  {
    pattern:
      /\b(almond|walnut|cashew|pistachio|pecan|peanut|nut|seed)\b|(لوز|جوز|كاجو|فستق|مكسرات|بذور)/i,
    profile: DENSITY_PROFILES.nutsSeeds,
  },
  {
    pattern:
      /\b(berry|berries|blueberr|strawberr|raspberr|grape|raisin)\b|(توت|فراولة|عنب|زبيب)/i,
    profile: DENSITY_PROFILES.berriesLoose,
  },
  {
    pattern: /\b(cheese|cheddar|mozzarella|feta|parmesan)\b|(جبن|جبنة|شيدر|موتزاريلا|فيتا)/i,
    profile: DENSITY_PROFILES.denseCheese,
  },
  {
    pattern:
      /\b(butter|ghee|margarine|tahini|peanut butter|almond butter)\b|(زبدة|سمن|طحينة)/i,
    profile: DENSITY_PROFILES.fatSpread,
  },
  {
    pattern: /\b(fish|salmon|tuna|cod|shrimp)\b|(سمك|سلمون|تونة|روبيان|جمبري)/i,
    profile: DENSITY_PROFILES.fishFillet,
  },
  {
    pattern:
      /\b(chicken|turkey|beef|steak|lamb|pork|meat|tofu)\b|(دجاج|لحم|ستيك|ضأن|توفو)/i,
    profile: DENSITY_PROFILES.denseProtein,
  },
];

const CATEGORY_DENSITY_PROFILES: readonly {
  categoryIds: readonly number[];
  profile: DensityProfile;
}[] = [
  { categoryIds: [USDA_CATEGORY_IDS.cerealGrainsPasta], profile: DENSITY_PROFILES.grainsDefault },
  { categoryIds: [USDA_CATEGORY_IDS.legumes], profile: DENSITY_PROFILES.legumesDefault },
  { categoryIds: [USDA_CATEGORY_IDS.vegetables], profile: DENSITY_PROFILES.vegetablesDefault },
  { categoryIds: [USDA_CATEGORY_IDS.fruitsAndJuices], profile: DENSITY_PROFILES.fruitsDefault },
  { categoryIds: [USDA_CATEGORY_IDS.nutsAndSeeds], profile: DENSITY_PROFILES.nutsSeedsDefault },
  { categoryIds: [USDA_CATEGORY_IDS.snacks], profile: DENSITY_PROFILES.snacksDefault },
  { categoryIds: [USDA_CATEGORY_IDS.fatsAndOils], profile: DENSITY_PROFILES.fatsDefault },
  {
    categoryIds: [
      USDA_CATEGORY_IDS.poultry,
      USDA_CATEGORY_IDS.beef,
      USDA_CATEGORY_IDS.pork,
      USDA_CATEGORY_IDS.lambVealGame,
      USDA_CATEGORY_IDS.finfishShellfish,
    ],
    profile: DENSITY_PROFILES.proteinDefault,
  },
];

/**
 * Pure external density profile lookup so identical hand dimensions yield
 * distinct weights for foods with different densities (e.g. rice != pasta).
 */
export const resolveExternalDensityProfile = (
  food: Pick<CatalogHandEligibilityInput, "categoryId" | "nameEn" | "nameAr">,
): DensityProfile => {
  const combined = `${food.nameEn ?? ""} ${food.nameAr ?? ""}`.toLowerCase();
  const nameRule = NAME_DENSITY_RULES.find(({ pattern }) => pattern.test(combined));
  if (nameRule) return nameRule.profile;
  const categoryRule = CATEGORY_DENSITY_PROFILES.find(({ categoryIds }) =>
    categoryIds.includes(food.categoryId),
  );
  return categoryRule?.profile ?? DENSITY_PROFILES.genericFood;
};

const CUP_MEASURE_REGEX = /\bcup(?:s)?\b|كوب|أكواب/i;

const hasCupDescription = (measurement: FoodMeasurementRef): boolean =>
  CUP_MEASURE_REGEX.test(measurement.description ?? "") ||
  CUP_MEASURE_REGEX.test(measurement.description_en ?? "") ||
  CUP_MEASURE_REGEX.test(measurement.description_ar ?? "");

const isCupMeasurement = (measurement: FoodMeasurementRef): boolean => {
  const matchesCup =
    measurement.type?.toLowerCase() === "cup" || hasCupDescription(measurement);
  return matchesCup && Number.isFinite(measurement.unit) && measurement.unit > 0;
};

/**
 * Extracts a positive gram weight for a standard cup serving from the catalog item's
 * measurement options, if available. Returns null when no cup reference exists.
 */
export const extractCatalogCupGrams = (
  measurements?: readonly FoodMeasurementRef[],
): number | null => {
  if (!measurements || measurements.length === 0) return null;
  const cup = measurements.find(isCupMeasurement);
  return cup ? round1(cup.unit) : null;
};

const getActiveMetricSet = (
  session: HandCalibrationSession,
  requestedSide: HandSelectionSide,
  secondaryConfirmed: boolean,
) => resolveActiveMetricsForHand(session, requestedSide, { secondaryConfirmed });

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
interface EstimateContext {
  input: HandPortionEstimateInput;
  safeQuantity: number;
  preparationState: FoodPreparationState;
  preparationFactor: number;
  eligibility: ReturnType<typeof classifyCatalogHandEligibility>;
  servingMapping: ReturnType<typeof buildServingMappingInput>;
  softExpiry: ReturnType<typeof evaluateSoftExpiry>;
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  recheckStatus: HandPortionRecheckStatus;
  activeMetrics: ReturnType<typeof resolveActiveMetricsForHand>;
  densityProfile: DensityProfile;
  catalogCupGrams: number | null;
  shadowMode: boolean;
  autoPromotionBlocked: boolean;
  baseInputFp: string;
}

interface BiasResolution {
  effectiveBiasFactor: number;
  biasApplied: boolean;
  biasDisabledReason: string;
  biasLifecycleState: BiasLifecycleState;
  scaleSampleCount: number;
  acceptedScaleSampleCount: number;
  minScaleSamplesRequired: number;
  rejectedOutlierCount: number;
  freezeReviewRequired: boolean;
}

interface ConversionResult {
  conversionPath: HybridConversionPath;
  cupRatio: number | null;
  areaRatio: number | null;
  perUnitGrams: number;
  unbiasedPerUnitGrams: number;
  rangeGrams: HandPortionRangeGrams | null;
}

interface ConversionInputs {
  activeMetrics: ReturnType<typeof resolveActiveMetricsForHand>;
  unit: HandMetricKey;
  catalogCupGrams: number | null;
  densityProfile: DensityProfile;
  preparationFactor: number;
  effectiveBiasFactor: number;
  safeQuantity: number;
}

const resolveSafeQuantity = (quantity: number | undefined): number => {
  const requested = quantity ?? 1;
  return clamp(Number.isFinite(requested) ? requested : 1, 0.5, 20);
};

const isForcedRecheck = (params: {
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  ageStatus: ReturnType<typeof evaluateSoftExpiry>["ageStatus"];
  sessionState: HandCalibrationSession["state"];
}): boolean => {
  if (params.driftStatus === "locked") return true;
  if (params.ageStatus === "expired") return true;
  return (
    params.sessionState === "needs_recheck" ||
    params.sessionState === "partial_recovery"
  );
};

const resolveRecheckStatus = (params: {
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  ageStatus: ReturnType<typeof evaluateSoftExpiry>["ageStatus"];
  sessionState: HandCalibrationSession["state"];
}): HandPortionRecheckStatus => {
  if (isForcedRecheck(params)) return "needs_recheck";
  return params.ageStatus === "stale" ? "calibration_stale" : "ok";
};

const resolveAutoPromotionBlocked = (params: {
  shadowMode: boolean;
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  errorRingLength: number;
}): boolean => {
  const rollbackGuardTriggered =
    params.driftStatus === "locked" || params.errorRingLength > 0;
  return (
    params.shadowMode &&
    (SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked || rollbackGuardTriggered)
  );
};

const buildBaseInputFingerprint = (params: {
  input: HandPortionEstimateInput;
  activeMetrics: ReturnType<typeof resolveActiveMetricsForHand>;
  preparationState: FoodPreparationState;
  densityProfile: DensityProfile;
  catalogCupGrams: number | null;
  eligibility: ReturnType<typeof classifyCatalogHandEligibility>;
}): string =>
  hashCanonical64(
    canonicalStringify({
      foodId: params.input.food.id,
      calibrationId: params.input.session.calibrationId,
      generationId: params.input.session.screenCalibration.generationId,
      calibrationFingerprint:
        params.input.session.screenCalibration.calibrationFingerprint,
      definitionVersion: params.input.session.definitionVersion,
      activeHand: params.activeMetrics.activeHand,
      preparationState: params.preparationState,
      densityProfileKey: params.densityProfile.key,
      catalogCupGrams: params.catalogCupGrams,
      eligible: params.eligibility.status === "eligible",
      unit: params.eligibility.defaultUnit,
    }),
  );

const prepareEstimateContext = (
  input: HandPortionEstimateInput,
): EstimateContext => {
  const nowIso = input.nowIso ?? input.session.updatedAt;
  const safeQuantity = resolveSafeQuantity(input.quantity);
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
  const recheckStatus = resolveRecheckStatus({
    driftStatus,
    ageStatus: softExpiry.ageStatus,
    sessionState: input.session.state,
  });
  const activeMetrics = getActiveMetricSet(
    input.session,
    input.handSelection ?? "dominant",
    input.secondaryHandConfirmed === true,
  );
  const densityProfile = resolveExternalDensityProfile(input.food);
  const catalogCupGrams = extractCatalogCupGrams(input.measurements);
  const shadowMode = input.explicitlyPromoted !== true;
  const autoPromotionBlocked = resolveAutoPromotionBlocked({
    shadowMode,
    driftStatus,
    errorRingLength: input.session.errorRing.length,
  });
  const baseInputFp = buildBaseInputFingerprint({
    input,
    activeMetrics,
    preparationState,
    densityProfile,
    catalogCupGrams,
    eligibility,
  });

  return {
    input,
    safeQuantity,
    preparationState,
    preparationFactor,
    eligibility,
    servingMapping,
    softExpiry,
    driftStatus,
    recheckStatus,
    activeMetrics,
    densityProfile,
    catalogCupGrams,
    shadowMode,
    autoPromotionBlocked,
    baseInputFp,
  };
};

const buildIneligibleResult = (ctx: EstimateContext): HandPortionEstimateResult => ({
  eligible: false,
  exclusionReason: ctx.eligibility.exclusionReason ?? "missing_classification",
  matchedRule: ctx.eligibility.matchedRule,
  unit: null,
  conversionPath: null,
  cupRatio: null,
  areaRatio: null,
  catalogCupGrams: ctx.catalogCupGrams,
  densityProfileKey: ctx.densityProfile.key,
  densityGPerMl: ctx.densityProfile.gPerMl,
  preparationState: ctx.preparationState,
  preparationFactor: ctx.preparationFactor,
  quantity: ctx.safeQuantity,
  perUnitGrams: null,
  unbiasedPerUnitGrams: null,
  estimatedGrams: null,
  rangeGrams: null,
  uncertaintyBudget: ctx.servingMapping.uncertaintyBudget,
  disclaimerTier: "recheck_required",
  recheckStatus: ctx.recheckStatus,
  calibrationStale: ctx.softExpiry.softExpired,
  biasApplied: false,
  effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
  biasDisabledReason: "not_applicable",
  biasLifecycleState: "inactive",
  scaleSampleCount: 0,
  acceptedScaleSampleCount: 0,
  minScaleSamplesRequired:
    ctx.input.session.optionalCorrections.scaleBias?.minSamplesRequired ??
    SCALE_BIAS_CONFIG.minSamplesRequired,
  rejectedOutlierCount: 0,
  freezeReviewRequired: false,
  manualLocked: false,
  activeHand: ctx.activeMetrics.activeHand,
  secondaryAvailable: ctx.activeMetrics.secondaryAvailable,
  inputFingerprint: ctx.baseInputFp,
  generationId: ctx.input.session.screenCalibration.generationId,
  calibrationFingerprint: ctx.input.session.screenCalibration.calibrationFingerprint,
  mappingVersion: CATALOG_HAND_MAPPING_VERSION,
  servingMappingVersion: SERVING_MAPPING_VERSION,
  shadowMode: ctx.shadowMode,
  autoPromotionBlocked: ctx.autoPromotionBlocked,
  densityWarningKey: "handPortionWidget.densityWarning",
});

const selectActiveUnitMetric = (
  metrics: ReturnType<typeof resolveActiveMetricsForHand>,
  unit: HandMetricKey,
) => {
  switch (unit) {
    case "palm":
      return metrics.palm;
    case "fist":
      return metrics.fist;
    case "thumb":
      return metrics.thumb;
    case "cuppedHand":
      return metrics.cuppedHand;
  }
};

const detectRadicalScaleShift = (
  session: HandCalibrationSession,
  previousScalePxPerMm?: number,
): boolean => {
  if (typeof previousScalePxPerMm !== "number" || previousScalePxPerMm <= 0) {
    return false;
  }
  const currentPxPerMm =
    (session.screenCalibration.pxPerMmX + session.screenCalibration.pxPerMmY) / 2;
  const ratioShift =
    Math.abs(currentPxPerMm - previousScalePxPerMm) / previousScalePxPerMm;
  return ratioShift > DYNAMIC_RATIO_BOUNDS.radicalScaleShiftThreshold;
};

const createDefaultBiasResolution = (params: {
  session: HandCalibrationSession;
  corrections: ReturnType<typeof evaluateOptionalCorrections>;
}): BiasResolution => ({
  effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
  biasApplied: false,
  biasDisabledReason: params.corrections.disabledReason,
  biasLifecycleState: "inactive",
  scaleSampleCount: 0,
  acceptedScaleSampleCount: 0,
  minScaleSamplesRequired:
    params.session.optionalCorrections.scaleBias?.minSamplesRequired ??
    SCALE_BIAS_CONFIG.minSamplesRequired,
  rejectedOutlierCount: 0,
  freezeReviewRequired: false,
});

const applyScaleBiasStatus = (
  base: BiasResolution,
  status: ReturnType<typeof evaluateScaleBiasStatus>,
): BiasResolution => ({
  effectiveBiasFactor: status.effectiveBiasFactor,
  biasApplied: status.biasApplied,
  biasDisabledReason: status.disabledReason,
  biasLifecycleState: status.lifecycleState,
  scaleSampleCount: status.sampleCount,
  acceptedScaleSampleCount: status.acceptedCount,
  minScaleSamplesRequired: status.minSamplesRequired,
  rejectedOutlierCount: status.rejectedOutlierCount,
  freezeReviewRequired: status.freezeReviewRequired,
});

const isPausedCorrectionReason = (reason: string): boolean =>
  reason === "fingerprint_changed" || reason === "definition_version_changed";

const isUserDisabledWithNonNeutralBias = (
  reason: string,
  biasFactor: number,
): boolean =>
  reason === "user_disabled" &&
  Math.abs(biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6;

const applyCorrectionState = (
  base: BiasResolution,
  corrections: ReturnType<typeof evaluateOptionalCorrections>,
): BiasResolution => {
  if (isPausedCorrectionReason(corrections.disabledReason)) {
    return { ...base, biasLifecycleState: "paused_fingerprint_mismatch" };
  }
  if (corrections.enabled) {
    const biasFactor = corrections.biasFactor;
    return {
      ...base,
      effectiveBiasFactor: biasFactor,
      biasApplied: Math.abs(biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6,
      biasDisabledReason: "none",
      biasLifecycleState: "active",
    };
  }
  if (
    isUserDisabledWithNonNeutralBias(
      corrections.disabledReason,
      corrections.biasFactor,
    )
  ) {
    return { ...base, biasLifecycleState: "disabled" };
  }
  return base;
};

const resolveFrozenBiasReason = (radicalScaleShift: boolean): string =>
  radicalScaleShift ? "scale_shift_frozen" : "drift_locked";

const applyCorrectionFallback = (params: {
  base: BiasResolution;
  unit: HandMetricKey;
  manualLocked: boolean;
  radicalScaleShift: boolean;
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  corrections: ReturnType<typeof evaluateOptionalCorrections>;
}): BiasResolution => {
  const { base, unit, manualLocked, radicalScaleShift, driftStatus, corrections } =
    params;
  if (unit === "cuppedHand") {
    return {
      ...base,
      biasDisabledReason: "cupped_hand_derived_only",
      biasLifecycleState: "inactive",
    };
  }
  if (manualLocked) {
    return {
      ...base,
      biasDisabledReason: "superseded_by_higher_priority",
      biasLifecycleState: "disabled",
    };
  }
  if (radicalScaleShift || driftStatus === "locked") {
    return {
      ...base,
      biasDisabledReason: resolveFrozenBiasReason(radicalScaleShift),
      biasLifecycleState: "frozen_drift",
      freezeReviewRequired: true,
    };
  }
  return applyCorrectionState(base, corrections);
};

const resolveBiasResolution = (params: {
  session: HandCalibrationSession;
  input: HandPortionEstimateInput;
  activeMetrics: ReturnType<typeof resolveActiveMetricsForHand>;
  unit: HandMetricKey;
  manualLocked: boolean;
  radicalScaleShift: boolean;
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  corrections: ReturnType<typeof evaluateOptionalCorrections>;
}): BiasResolution => {
  const base = createDefaultBiasResolution({
    session: params.session,
    corrections: params.corrections,
  });
  if (!params.session.optionalCorrections.scaleBias) {
    return applyCorrectionFallback({
      base,
      unit: params.unit,
      manualLocked: params.manualLocked,
      radicalScaleShift: params.radicalScaleShift,
      driftStatus: params.driftStatus,
      corrections: params.corrections,
    });
  }
  const scaleBiasStatus = evaluateScaleBiasStatus(params.session, {
    handSide: params.activeMetrics.activeHand,
    unit: params.unit,
    previousScalePxPerMm: params.input.previousScalePxPerMm,
  });
  return applyScaleBiasStatus(base, scaleBiasStatus);
};

const usesCatalogCupGrams = (catalogCupGrams: number | null): boolean =>
  catalogCupGrams !== null && catalogCupGrams > 0;

const computeFistConversion = (params: ConversionInputs): ConversionResult => {
  const usesCup = usesCatalogCupGrams(params.catalogCupGrams);
  const catalogCupGrams = params.catalogCupGrams ?? 0;
  const areaScale =
    params.activeMetrics.fist.areaMm2 / REFERENCE_HAND_GEOMETRY.fistAreaMm2;
  const cupRatio = round4(
    clamp(
      REFERENCE_HAND_GEOMETRY.fistBaseCupFraction * Math.pow(areaScale, 0.75),
      DYNAMIC_RATIO_BOUNDS.cupRatioMin,
      DYNAMIC_RATIO_BOUNDS.cupRatioMax,
    ),
  );
  const rawPerUnit = usesCup
    ? catalogCupGrams * cupRatio
    : REFERENCE_HAND_GEOMETRY.standardCupMl *
      cupRatio *
      params.densityProfile.gPerMl;
  return {
    conversionPath: usesCup ? "hybrid_cup" : "density_state_fallback",
    cupRatio,
    areaRatio: null,
    unbiasedPerUnitGrams: round1(rawPerUnit * params.preparationFactor),
    perUnitGrams: round1(
      rawPerUnit * params.preparationFactor * params.effectiveBiasFactor,
    ),
    rangeGrams: null,
  };
};

const computeCuppedRatio = (
  scale: number,
  minFactor: number,
  maxFactor: number,
): number =>
  clamp(
    REFERENCE_HAND_GEOMETRY.cuppedBaseCupFraction * Math.pow(scale, 1.5),
    DYNAMIC_RATIO_BOUNDS.cupRatioMin * minFactor,
    DYNAMIC_RATIO_BOUNDS.cupRatioMax * maxFactor,
  );

const cuppedRatioToGrams = (params: {
  ratio: number;
  usesCup: boolean;
  catalogCupGrams: number;
  densityProfile: DensityProfile;
  preparationFactor: number;
}): number => {
  const raw = params.usesCup
    ? params.catalogCupGrams * params.ratio
    : REFERENCE_HAND_GEOMETRY.standardCupMl *
      params.ratio *
      params.densityProfile.gPerMl;
  return round1(raw * params.preparationFactor);
};

const computeCuppedConversion = (params: ConversionInputs): ConversionResult => {
  const usesCup = usesCatalogCupGrams(params.catalogCupGrams);
  const catalogCupGrams = params.catalogCupGrams ?? 0;
  const cupped = params.activeMetrics.cuppedHand;
  const medScale = cupped.medianMm / REFERENCE_HAND_GEOMETRY.cuppedMedianMm;
  const lowScale = cupped.lowerMm / REFERENCE_HAND_GEOMETRY.cuppedMedianMm;
  const highScale = cupped.upperMm / REFERENCE_HAND_GEOMETRY.cuppedMedianMm;
  const cupRatio = round4(computeCuppedRatio(medScale, 0.35, 0.65));
  const lowRatio = computeCuppedRatio(lowScale, 0.25, 0.65);
  const highRatio = computeCuppedRatio(highScale, 0.35, 0.8);
  const scaleToGrams = (ratio: number) =>
    cuppedRatioToGrams({
      ratio,
      usesCup,
      catalogCupGrams,
      densityProfile: params.densityProfile,
      preparationFactor: params.preparationFactor,
    });
  const minUnit = scaleToGrams(lowRatio);
  const medUnit = scaleToGrams(cupRatio);
  const maxUnit = scaleToGrams(highRatio);
  return {
    conversionPath: usesCup ? "hybrid_cup" : "density_state_fallback",
    cupRatio,
    areaRatio: null,
    perUnitGrams: medUnit,
    unbiasedPerUnitGrams: medUnit,
    rangeGrams: {
      min: round1(minUnit * params.safeQuantity),
      median: round1(medUnit * params.safeQuantity),
      max: round1(maxUnit * params.safeQuantity),
    },
  };
};

const computeAreaConversion = (params: {
  areaMm2: number;
  referenceAreaMm2: number;
  baseGrams: number;
  preparationFactor: number;
  effectiveBiasFactor: number;
}): ConversionResult => {
  const areaRatio = round4(
    clamp(
      params.areaMm2 / params.referenceAreaMm2,
      DYNAMIC_RATIO_BOUNDS.areaRatioMin,
      DYNAMIC_RATIO_BOUNDS.areaRatioMax,
    ),
  );
  const unbiasedPerUnitGrams = round1(
    params.baseGrams * areaRatio * params.preparationFactor,
  );
  return {
    conversionPath: "direct_area",
    cupRatio: null,
    areaRatio,
    perUnitGrams: round1(
      params.baseGrams *
        areaRatio *
        params.preparationFactor *
        params.effectiveBiasFactor,
    ),
    unbiasedPerUnitGrams,
    rangeGrams: null,
  };
};

const resolveDirectAreaConversion = (params: ConversionInputs): ConversionResult => {
  const isPalm = params.unit === "palm";
  const metric = isPalm ? params.activeMetrics.palm : params.activeMetrics.thumb;
  const profileBaseGrams = isPalm
    ? params.densityProfile.palmBaseGrams
    : params.densityProfile.thumbBaseGrams;
  const defaultBaseGrams = isPalm
    ? REFERENCE_HAND_GEOMETRY.palmBaseGrams
    : REFERENCE_HAND_GEOMETRY.thumbBaseGrams;
  const referenceAreaMm2 = isPalm
    ? REFERENCE_HAND_GEOMETRY.palmAreaMm2
    : REFERENCE_HAND_GEOMETRY.thumbAreaMm2;
  return computeAreaConversion({
    areaMm2: metric.areaMm2,
    referenceAreaMm2,
    baseGrams: profileBaseGrams ?? defaultBaseGrams,
    preparationFactor: params.preparationFactor,
    effectiveBiasFactor: params.effectiveBiasFactor,
  });
};

const resolveConversion = (params: ConversionInputs): ConversionResult => {
  if (params.unit === "fist") return computeFistConversion(params);
  if (params.unit === "cuppedHand") return computeCuppedConversion(params);
  return resolveDirectAreaConversion(params);
};

const resolveDisclaimerTier = (params: {
  baseTier: DisclaimerTier;
  unit: HandMetricKey;
  recheckStatus: HandPortionRecheckStatus;
  conversionPath: HybridConversionPath;
}): DisclaimerTier => {
  if (params.unit === "cuppedHand") return "derived_range_only";
  if (params.recheckStatus === "needs_recheck") return "recheck_required";
  if (params.recheckStatus === "calibration_stale") return "reduced_confidence";
  if (params.conversionPath === "density_state_fallback") {
    return "reduced_confidence";
  }
  return params.baseTier;
};

const resolveUnitGeometry = (
  metrics: ReturnType<typeof resolveActiveMetricsForHand>,
  unit: HandMetricKey,
) => {
  if (unit === "cuppedHand") {
    return {
      l: metrics.cuppedHand.lowerMm,
      m: metrics.cuppedHand.medianMm,
      u: metrics.cuppedHand.upperMm,
    };
  }
  if (unit === "palm") {
    return {
      w: metrics.palm.widthMm,
      l: metrics.palm.lengthMm,
      a: metrics.palm.areaMm2,
    };
  }
  if (unit === "fist") {
    return {
      w: metrics.fist.widthMm,
      l: metrics.fist.lengthMm,
      a: metrics.fist.areaMm2,
    };
  }
  return {
    w: metrics.thumb.widthMm,
    l: metrics.thumb.lengthMm,
    a: metrics.thumb.areaMm2,
  };
};

const buildEligibleInputFingerprint = (params: {
  input: HandPortionEstimateInput;
  activeMetrics: ReturnType<typeof resolveActiveMetricsForHand>;
  unit: HandMetricKey;
  unitGeometry: ReturnType<typeof resolveUnitGeometry>;
  manualLocked: boolean;
  bias: BiasResolution;
  conversion: ConversionResult;
  catalogCupGrams: number | null;
  preparationState: FoodPreparationState;
  densityProfile: DensityProfile;
}): string =>
  hashCanonical64(
    canonicalStringify({
      foodId: params.input.food.id,
      calibrationId: params.input.session.calibrationId,
      generationId: params.input.session.screenCalibration.generationId,
      calibrationFingerprint:
        params.input.session.screenCalibration.calibrationFingerprint,
      definitionVersion: params.input.session.definitionVersion,
      activeHand: params.activeMetrics.activeHand,
      unit: params.unit,
      unitGeometry: params.unitGeometry,
      manualLocked: params.manualLocked,
      effectiveBiasFactor: params.bias.effectiveBiasFactor,
      conversionPath: params.conversion.conversionPath,
      catalogCupGrams: params.catalogCupGrams,
      preparationState: params.preparationState,
      densityProfileKey: params.densityProfile.key,
    }),
  );

const buildEligibleResult = (params: {
  ctx: EstimateContext;
  unit: HandMetricKey;
  manualLocked: boolean;
  bias: BiasResolution;
  conversion: ConversionResult;
  estimatedGrams: number;
  disclaimerTier: DisclaimerTier;
  inputFingerprint: string;
}): HandPortionEstimateResult => {
  const { ctx, unit, manualLocked, bias, conversion } = params;
  return {
    eligible: true,
    exclusionReason: null,
    matchedRule: ctx.eligibility.matchedRule,
    unit,
    conversionPath: conversion.conversionPath,
    cupRatio: conversion.cupRatio,
    areaRatio: conversion.areaRatio,
    catalogCupGrams: ctx.catalogCupGrams,
    densityProfileKey: ctx.densityProfile.key,
    densityGPerMl: ctx.densityProfile.gPerMl,
    preparationState: ctx.preparationState,
    preparationFactor: ctx.preparationFactor,
    quantity: ctx.safeQuantity,
    perUnitGrams: conversion.perUnitGrams,
    unbiasedPerUnitGrams: conversion.unbiasedPerUnitGrams,
    estimatedGrams: params.estimatedGrams,
    rangeGrams: conversion.rangeGrams,
    uncertaintyBudget: ctx.servingMapping.uncertaintyBudget,
    disclaimerTier: params.disclaimerTier,
    recheckStatus: ctx.recheckStatus,
    calibrationStale: ctx.softExpiry.softExpired,
    biasApplied: bias.biasApplied,
    effectiveBiasFactor: bias.effectiveBiasFactor,
    biasDisabledReason: bias.biasDisabledReason,
    biasLifecycleState: bias.biasLifecycleState,
    scaleSampleCount: bias.scaleSampleCount,
    acceptedScaleSampleCount: bias.acceptedScaleSampleCount,
    minScaleSamplesRequired: bias.minScaleSamplesRequired,
    rejectedOutlierCount: bias.rejectedOutlierCount,
    freezeReviewRequired: bias.freezeReviewRequired,
    manualLocked,
    activeHand: ctx.activeMetrics.activeHand,
    secondaryAvailable: ctx.activeMetrics.secondaryAvailable,
    inputFingerprint: params.inputFingerprint,
    generationId: ctx.input.session.screenCalibration.generationId,
    calibrationFingerprint:
      ctx.input.session.screenCalibration.calibrationFingerprint,
    mappingVersion: CATALOG_HAND_MAPPING_VERSION,
    servingMappingVersion: SERVING_MAPPING_VERSION,
    shadowMode: ctx.shadowMode,
    autoPromotionBlocked: ctx.autoPromotionBlocked,
    densityWarningKey: "handPortionWidget.densityWarning",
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
const evaluateEligibleEstimate = (
  ctx: EstimateContext,
  unit: HandMetricKey,
): HandPortionEstimateResult => {
  const input = ctx.input;
  const manualLocked =
    selectActiveUnitMetric(ctx.activeMetrics, unit).manualLockOnMetric === true;
  const radicalScaleShift = detectRadicalScaleShift(
    input.session,
    input.previousScalePxPerMm,
  );
  const corrections = evaluateOptionalCorrections(
    input.session.optionalCorrections,
    input.session.screenCalibration.calibrationFingerprint,
    input.session.definitionVersion,
    ctx.driftStatus,
  );
  const bias = resolveBiasResolution({
    session: input.session,
    input,
    activeMetrics: ctx.activeMetrics,
    unit,
    manualLocked,
    radicalScaleShift,
    driftStatus: ctx.driftStatus,
    corrections,
  });
  const conversion = resolveConversion({
    activeMetrics: ctx.activeMetrics,
    unit,
    catalogCupGrams: ctx.catalogCupGrams,
    densityProfile: ctx.densityProfile,
    preparationFactor: ctx.preparationFactor,
    effectiveBiasFactor: bias.effectiveBiasFactor,
    safeQuantity: ctx.safeQuantity,
  });
  const estimatedGrams = round1(conversion.perUnitGrams * ctx.safeQuantity);
  const disclaimerTier = resolveDisclaimerTier({
    baseTier: ctx.servingMapping.disclaimerTier,
    unit,
    recheckStatus: ctx.recheckStatus,
    conversionPath: conversion.conversionPath,
  });
  const unitGeometry = resolveUnitGeometry(ctx.activeMetrics, unit);
  const inputFingerprint = buildEligibleInputFingerprint({
    input,
    activeMetrics: ctx.activeMetrics,
    unit,
    unitGeometry,
    manualLocked,
    bias,
    conversion,
    catalogCupGrams: ctx.catalogCupGrams,
    preparationState: ctx.preparationState,
    densityProfile: ctx.densityProfile,
  });
  return buildEligibleResult({
    ctx,
    unit,
    manualLocked,
    bias,
    conversion,
    estimatedGrams,
    disclaimerTier,
    inputFingerprint,
  });
};

export const evaluateHandPortionEstimate = (
  input: HandPortionEstimateInput,
): HandPortionEstimateResult => {
  const ctx = prepareEstimateContext(input);
  if (ctx.eligibility.status !== "eligible" || !ctx.eligibility.defaultUnit) {
    return buildIneligibleResult(ctx);
  }
  return evaluateEligibleEstimate(ctx, ctx.eligibility.defaultUnit);
};
