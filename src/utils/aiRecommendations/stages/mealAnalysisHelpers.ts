import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { TIMING_AND_PACING_THRESHOLDS } from "../contracts";
import type { NormalizedRecommendationInput } from "../inputs";
import {
  resolveCaffeineLimitMg,
  resolveClinicalWaterTargetMl,
} from "../primitives";
import type {
  AdvisorStateFlags,
  AnalyzedFoodImpact,
  BudgetState,
  CompactSignalCounts,
  DailyAdvisorContext,
  DataGapSummary,
  EvaluationScope,
  FoodQualitySummary,
  MealTimelineSummary,
  SourceBasisCaveat,
  SuppressedCaveat,
  TargetsSnapshot,
  UsdaSourceDataType,
  VerdictMode,
} from "../types";

export type NonMealKind =
  | "water_only"
  | "supplements_only"
  | "recovery_only"
  | "non_meal_partial"
  | "empty";

const SOURCE_CAVEAT_META: Readonly<
  Record<UsdaSourceDataType, { noteKey: string; affectsPrecision: boolean }>
> = {
  foundation: {
    noteKey: "aiRecommendation.sourceBasis.foundation",
    affectsPrecision: false,
  },
  sr_legacy: {
    noteKey: "aiRecommendation.sourceBasis.srLegacyHistorical",
    affectsPrecision: true,
  },
  fndds: {
    noteKey: "aiRecommendation.sourceBasis.surveyFndds",
    affectsPrecision: false,
  },
  branded: {
    noteKey: "aiRecommendation.sourceBasis.brandedLabelRounding",
    affectsPrecision: true,
  },
  local_catalog: {
    noteKey: "aiRecommendation.sourceBasis.localCatalog",
    affectsPrecision: true,
  },
  custom_user: {
    noteKey: "aiRecommendation.sourceBasis.customUser",
    affectsPrecision: true,
  },
  unknown: {
    noteKey: "aiRecommendation.sourceBasis.unknownSource",
    affectsPrecision: true,
  },
};

export const classifyNonMealKind = (flags: {
  hasWater: boolean;
  hasSupplements: boolean;
  hasRecovery: boolean;
}): NonMealKind => {
  const activeCount =
    Number(flags.hasWater) +
    Number(flags.hasSupplements) +
    Number(flags.hasRecovery);
  if (activeCount === 0) return "empty";
  if (activeCount > 1) return "non_meal_partial";
  if (flags.hasWater) return "water_only";
  if (flags.hasSupplements) return "supplements_only";
  return "recovery_only";
};

const isLoqGapImpact = (impact: AnalyzedFoodImpact): boolean =>
  impact.nutrients.calories > 50 &&
  impact.nutrients.fiber === 0 &&
  impact.nutrients.sodiumMg === 0 &&
  impact.nutrients.potassiumMg === 0;

const isMissingIngredientImpact = (impact: AnalyzedFoodImpact): boolean => {
  if (impact.ingredientCompleteness === "missing") return true;
  return impact.ingredientsInspected === false;
};

interface FoodImpactScan {
  sourceTypeCounts: Map<UsdaSourceDataType, number>;
  missingIngredientCount: number;
  loqGapCount: number;
  lookupFailureCount: number;
}

const scanFoodImpacts = ({
  foodImpacts,
}: {
  foodImpacts: readonly AnalyzedFoodImpact[];
}): FoodImpactScan => {
  const sourceTypeCounts = new Map<UsdaSourceDataType, number>();
  let missingIngredientCount = 0;
  let loqGapCount = 0;
  let lookupFailureCount = 0;
  for (const impact of foodImpacts) {
    if (impact.qualityTier === "supplement") continue;
    const dt: UsdaSourceDataType = impact.dataType ?? "unknown";
    sourceTypeCounts.set(dt, (sourceTypeCounts.get(dt) ?? 0) + 1);
    if (isMissingIngredientImpact(impact)) missingIngredientCount += 1;
    if (isLoqGapImpact(impact)) loqGapCount += 1;
    if (impact.lookupErrorReason != null) lookupFailureCount += 1;
  }
  return {
    sourceTypeCounts,
    missingIngredientCount,
    loqGapCount,
    lookupFailureCount,
  };
};

const buildSourceBasisCaveats = ({
  sourceTypeCounts,
}: {
  sourceTypeCounts: ReadonlyMap<UsdaSourceDataType, number>;
}): SourceBasisCaveat[] => {
  const caveats: SourceBasisCaveat[] = [];
  for (const [dt, count] of sourceTypeCounts.entries()) {
    if (count <= 0) continue;
    const meta = SOURCE_CAVEAT_META[dt];
    caveats.push({
      dataType: dt,
      count,
      noteKey: meta.noteKey,
      affectsPrecision: meta.affectsPrecision,
    });
  }
  return caveats;
};

const countMissingTimestamps = ({
  mealTimeline,
}: {
  mealTimeline: MealTimelineSummary;
}): number => {
  let count = 0;
  for (const entry of mealTimeline.entries) {
    if (!entry.timestampVerified) count += 1;
  }
  return count;
};

const hasPositiveGapCounts = (gaps: DataGapSummary): boolean => {
  if (gaps.lookupFailureCount > 0) return true;
  if (gaps.unverifiedItemsCount > 0) return true;
  if (gaps.lowConfidenceCount > 0) return true;
  return gaps.missingTimestampCount > 0;
};

const hasAnyDataGap = ({
  gaps,
  mealTimeline,
  targetsConfigured,
  timeBindingApplied,
}: {
  gaps: DataGapSummary;
  mealTimeline: MealTimelineSummary;
  targetsConfigured: boolean;
  timeBindingApplied: boolean;
}): boolean => {
  if (hasPositiveGapCounts(gaps)) return true;
  if (mealTimeline.timezoneShiftDetected) return true;
  if (!targetsConfigured) return true;
  return !timeBindingApplied;
};

export const buildSourceBasisAndDataGaps = (params: {
  foodImpacts: readonly AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  mealTimeline: MealTimelineSummary;
  targetsConfigured: boolean;
  timeBindingApplied: boolean;
}): {
  sourceBasisCaveats: SourceBasisCaveat[];
  dataGapsSummary: DataGapSummary;
} => {
  const {
    foodImpacts,
    foodQualitySummary,
    mealTimeline,
    targetsConfigured,
    timeBindingApplied,
  } = params;
  const scan = scanFoodImpacts({ foodImpacts });
  const sourceBasisCaveats = buildSourceBasisCaveats({
    sourceTypeCounts: scan.sourceTypeCounts,
  });
  const missingTimestampCount = countMissingTimestamps({ mealTimeline });
  const gapsBase: DataGapSummary = {
    lookupFailureCount: scan.lookupFailureCount,
    unverifiedItemsCount: foodQualitySummary.unverifiedCount,
    lowConfidenceCount: foodQualitySummary.lowConfidenceCount,
    missingTimestampCount,
    missingIngredientCount: scan.missingIngredientCount,
    loqGapCount: scan.loqGapCount,
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    targetsConfigured,
    hasAnyGap: false,
  };
  const dataGapsSummary: DataGapSummary = {
    ...gapsBase,
    hasAnyGap: hasAnyDataGap({
      gaps: gapsBase,
      mealTimeline,
      targetsConfigured,
      timeBindingApplied,
    }),
  };
  return { sourceBasisCaveats, dataGapsSummary };
};

export interface ConflictPrecedenceResult {
  appliedConflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  suppressedCaveats: SuppressedCaveat[];
}

type ConflictPrecedenceParams = {
  hasUnresolvedConflicts: boolean;
  hasClinicalAlert: boolean;
  isOverCalories: boolean;
  lateNightCaveatActive: boolean;
  wouldApplyFirstMealLeniency: boolean;
  ramadanFasting: boolean;
  nightShift: boolean;
  advisorTimeOfDay: NormalizedRecommendationInput["advisorTimeOfDay"];
};

const buildPrecedenceOrder = (
  params: ConflictPrecedenceParams,
): string[] => {
  const order: string[] = [];
  if (params.hasUnresolvedConflicts) order.push("p1_p2_needs_confirmation");
  if (params.hasClinicalAlert) order.push("clinical_guardrails");
  if (params.isOverCalories) order.push("over_budget_goal_guardrails");
  if (params.lateNightCaveatActive) order.push("late_night_caveat");
  if (params.wouldApplyFirstMealLeniency) {
    order.push("first_meal_partial_day_framing");
  }
  return order;
};

const hasLowerTierActive = (params: ConflictPrecedenceParams): boolean => {
  if (params.isOverCalories) return true;
  if (params.lateNightCaveatActive) return true;
  return params.wouldApplyFirstMealLeniency;
};

const resolveFirstMealLeniencyConflict = (
  params: ConflictPrecedenceParams,
): { conflict: string | null; suppressed: SuppressedCaveat | null } => {
  if (!params.wouldApplyFirstMealLeniency) {
    return { conflict: null, suppressed: null };
  }
  if (params.isOverCalories) {
    return {
      conflict: "over_budget > first_meal_leniency",
      suppressed: {
        id: "first_meal_leniency",
        reason: "Daily calorie budget exceeded on logged meals",
        supersededBy: "over_budget_goal_guardrails",
      },
    };
  }
  if (params.lateNightCaveatActive) {
    return {
      conflict: "late_night_caveat > first_meal_leniency",
      suppressed: {
        id: "first_meal_leniency_for_late_meal",
        reason: "Late-night meal caveat overrides first-meal leniency",
        supersededBy: "late_night_caveat",
      },
    };
  }
  return { conflict: null, suppressed: null };
};

const collectLowerTierConflicts = (
  params: ConflictPrecedenceParams,
): { conflicts: string[]; suppressed: SuppressedCaveat[] } => {
  const conflicts: string[] = [];
  const suppressed: SuppressedCaveat[] = [];
  if (params.hasClinicalAlert && hasLowerTierActive(params)) {
    conflicts.push("clinical_guardrails > lower_tiers");
  }
  if (params.isOverCalories && params.lateNightCaveatActive) {
    conflicts.push("over_budget > late_night_caveat");
  }
  const leniency = resolveFirstMealLeniencyConflict(params);
  if (leniency.conflict) conflicts.push(leniency.conflict);
  if (leniency.suppressed) suppressed.push(leniency.suppressed);
  return { conflicts, suppressed };
};

const isEveningOrLate = ({
  advisorTimeOfDay,
}: ConflictPrecedenceParams): boolean => {
  if (advisorTimeOfDay === "late_night") return true;
  return advisorTimeOfDay === "evening";
};

const buildCircadianSuppressedCaveats = (
  params: ConflictPrecedenceParams,
): SuppressedCaveat[] => {
  if (!isEveningOrLate(params)) return [];
  const caveats: SuppressedCaveat[] = [];
  if (params.ramadanFasting) {
    caveats.push({
      id: "late_night_circadian",
      reason: "Ramadan fasting schedule active",
      supersededBy: "ramadan_fasting_context",
    });
  }
  if (params.nightShift) {
    caveats.push({
      id: "late_night_circadian",
      reason: "Night-shift chronotype schedule active",
      supersededBy: "night_shift_context",
    });
  }
  return caveats;
};

export const resolveConflictPrecedence = (
  params: ConflictPrecedenceParams,
): ConflictPrecedenceResult => {
  const appliedPrecedenceOrder = buildPrecedenceOrder(params);
  const appliedConflictPrecedence: string[] = [];
  if (params.hasUnresolvedConflicts) {
    appliedConflictPrecedence.push("p1_p2_needs_confirmation > lower_tiers");
  }
  const lowerTier = collectLowerTierConflicts(params);
  appliedConflictPrecedence.push(...lowerTier.conflicts);
  const suppressedCaveats = [
    ...lowerTier.suppressed,
    ...buildCircadianSuppressedCaveats(params),
  ];
  return { appliedConflictPrecedence, appliedPrecedenceOrder, suppressedCaveats };
};

const isLateNightContextBlocked = ({
  input,
  totalFoodItems,
}: {
  input: NormalizedRecommendationInput;
  totalFoodItems: number;
}): boolean => {
  if (!input.timeBindingApplied) return true;
  if (input.lifestyleFlags.ramadanFasting) return true;
  if (input.lifestyleFlags.nightShift) return true;
  return totalFoodItems === 0;
};

const isLateWindowActive = ({
  input,
  lateMealCalories,
  eveningThreshold,
}: {
  input: NormalizedRecommendationInput;
  lateMealCalories: number;
  eveningThreshold: number;
}): boolean => {
  if (input.advisorTimeOfDay === "late_night") return true;
  if (input.lifestyleFlags.heavyLateDinnerNote) return true;
  if (input.advisorTimeOfDay !== "evening") return false;
  return lateMealCalories >= eveningThreshold;
};

const isLateMealHeavy = ({
  input,
  lateMealCalories,
  lateMealFat,
  caloriesTarget,
}: {
  input: NormalizedRecommendationInput;
  lateMealCalories: number;
  lateMealFat: number;
  caloriesTarget: number;
}): boolean => {
  const heavyMealThreshold = Math.max(
    TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
    caloriesTarget * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
  );
  if (lateMealCalories >= heavyMealThreshold) return true;
  if (lateMealFat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams) {
    return true;
  }
  if (input.clinicalFlags.giRefluxOrIbs) return true;
  return input.lifestyleFlags.poorSleep;
};

export const isLateNightCaveatTriggered = (params: {
  input: NormalizedRecommendationInput;
  totalFoodItems: number;
  lateMealCalories: number;
  lateMealFat: number;
  caloriesTarget: number;
}): boolean => {
  const {
    input,
    totalFoodItems,
    lateMealCalories,
    lateMealFat,
    caloriesTarget,
  } = params;
  if (isLateNightContextBlocked({ input, totalFoodItems })) return false;
  const eveningThreshold = Math.max(
    TIMING_AND_PACING_THRESHOLDS.eveningHeavyKcalFloor,
    caloriesTarget * TIMING_AND_PACING_THRESHOLDS.eveningHeavyPctOfTarget,
  );
  if (!isLateWindowActive({ input, lateMealCalories, eveningThreshold })) {
    return false;
  }
  return isLateMealHeavy({
    input,
    lateMealCalories,
    lateMealFat,
    caloriesTarget,
  });
};

interface TargetSnapshotBuild {
  waterTargetMl: number;
  caffeineLimitMg: number;
  targetsSnapshot: TargetsSnapshot;
}

const buildTargetSnapshotBundle = ({
  input,
  caloriesConsumed,
  proteinConsumed,
  carbsConsumed,
  fatConsumed,
  fiberConsumed,
  foodQualitySummary,
}: {
  input: NormalizedRecommendationInput;
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  fiberConsumed: number;
  foodQualitySummary: FoodQualitySummary;
}): TargetSnapshotBuild => {
  const fiberTarget = Math.max(
    input.activeTargets.fiberGrams,
    Math.round((input.activeTargets.targetCalories / 1000) * 14),
  );
  const waterTargetMl = resolveClinicalWaterTargetMl(
    input.nutritionState,
    input.activeTargets.hydrationTargetMl,
    input.sportContext.dailySweatMinutes,
    input.clinicalFlags,
  );
  const caffeineLimitMg = resolveCaffeineLimitMg(
    input.nutritionState,
    input.clinicalFlags.hypertension,
  );
  const targetsSnapshot: TargetsSnapshot = {
    caloriesTarget: Math.round(input.activeTargets.targetCalories),
    caloriesConsumed: Math.round(caloriesConsumed),
    proteinTarget: Math.round(input.activeTargets.proteinGrams),
    proteinConsumed: Math.round(proteinConsumed),
    carbsTarget: Math.round(input.activeTargets.carbsGrams),
    carbsConsumed: Math.round(carbsConsumed),
    fatTarget: Math.round(input.activeTargets.fatGrams),
    fatConsumed: Math.round(fatConsumed),
    fiberTarget: Math.round(fiberTarget),
    fiberConsumed: Math.round(fiberConsumed),
    waterTargetMl,
    waterConsumedMl: Math.round(input.waterMl),
    caffeineMg: foodQualitySummary.caffeineMg,
    caffeineLimitMg,
  };
  return { waterTargetMl, caffeineLimitMg, targetsSnapshot };
};

interface MicroBuckets {
  evaluatedMicrosCount: number;
  microOptimalCount: number;
  microCriticalLow: MicronutrientAnalyzedItem[];
  microAttentionLow: MicronutrientAnalyzedItem[];
  microCriticalHighCount: number;
  microHigh: MicronutrientAnalyzedItem[];
}

const applyMicroStatus = ({
  buckets,
  item,
}: {
  buckets: MicroBuckets;
  item: MicronutrientAnalyzedItem;
}): void => {
  switch (item.status) {
    case "optimal":
      buckets.microOptimalCount += 1;
      return;
    case "critical_low":
      buckets.microCriticalLow.push(item);
      return;
    case "attention_low":
      buckets.microAttentionLow.push(item);
      return;
    case "critical_high":
      buckets.microCriticalHighCount += 1;
      buckets.microHigh.push(item);
      return;
    case "attention_high":
      buckets.microHigh.push(item);
      return;
    default:
      return;
  }
};

const bucketMicronutrients = ({
  items,
}: {
  items: readonly MicronutrientAnalyzedItem[];
}): MicroBuckets => {
  const buckets: MicroBuckets = {
    evaluatedMicrosCount: 0,
    microOptimalCount: 0,
    microCriticalLow: [],
    microAttentionLow: [],
    microCriticalHighCount: 0,
    microHigh: [],
  };
  for (const item of items) {
    if (item.status === "no_data") continue;
    buckets.evaluatedMicrosCount += 1;
    applyMicroStatus({ buckets, item });
  }
  return buckets;
};

export const buildTargetsAndMicroBuckets = (params: {
  input: NormalizedRecommendationInput;
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  fiberConsumed: number;
  foodQualitySummary: FoodQualitySummary;
}): TargetSnapshotBuild & MicroBuckets => {
  const targetBundle = buildTargetSnapshotBundle(params);
  const buckets = bucketMicronutrients({
    items: params.input.micronutrientAnalysis.items,
  });
  return { ...targetBundle, ...buckets };
};

interface DailyThresholdParams {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  targetsConfigured: boolean;
  budgetState: BudgetState;
  waterTargetMl: number;
}

const resolveCalorieThresholdFlags = (
  params: DailyThresholdParams,
): { caloriesOver: number; isOverCalories: boolean } => {
  const { input, targetsSnapshot, budgetState, targetsConfigured } = params;
  const caloriesOver = targetsConfigured
    ? targetsSnapshot.caloriesConsumed - targetsSnapshot.caloriesTarget
    : 0;
  if (!targetsConfigured) return { caloriesOver, isOverCalories: false };
  if (params.foodQualitySummary.totalFoodItems <= 0) {
    return { caloriesOver, isOverCalories: false };
  }
  const hasBudgetStateSignal = budgetState === "over_budget";
  const hasLargeOver = caloriesOver >= 150;
  const isNonBulkOverGoal =
    input.nutritionState.profile.goal !== "bulk" && caloriesOver > 0;
  const isOverCalories =
    hasBudgetStateSignal || hasLargeOver || isNonBulkOverGoal;
  return { caloriesOver, isOverCalories };
};

const exceedsKidneyProteinLimit = ({
  input,
  targetsSnapshot,
  proteinOver,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  proteinOver: number;
}): boolean => {
  if (!input.clinicalFlags.kidneyCaution) return false;
  if (proteinOver < 15) return false;
  return targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.15;
};

const exceedsHighProteinLimit = ({
  targetsSnapshot,
  proteinOver,
}: {
  targetsSnapshot: TargetsSnapshot;
  proteinOver: number;
}): boolean => {
  if (proteinOver < 25) return false;
  return targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.35;
};

const resolveProteinThresholdFlags = (
  params: DailyThresholdParams,
): { proteinOver: number; isOverProtein: boolean } => {
  const { input, targetsSnapshot, foodQualitySummary } = params;
  const proteinOver =
    targetsSnapshot.proteinConsumed - targetsSnapshot.proteinTarget;
  if (foodQualitySummary.totalFoodItems <= 0) {
    return { proteinOver, isOverProtein: false };
  }
  const kidneyOver = exceedsKidneyProteinLimit({
    input,
    targetsSnapshot,
    proteinOver,
  });
  const highOver = exceedsHighProteinLimit({ targetsSnapshot, proteinOver });
  return { proteinOver, isOverProtein: kidneyOver || highOver };
};

const isAboveDynamicWaterLimit = ({
  input,
  waterTargetMl,
}: {
  input: NormalizedRecommendationInput;
  waterTargetMl: number;
}): boolean => {
  if (input.waterMl <= waterTargetMl * 1.45) return false;
  return input.waterMl >= 3800;
};

const resolveWaterAndSodiumThresholdFlags = (
  params: DailyThresholdParams,
): { isOverWater: boolean; sodiumLimit: number; isOverSodium: boolean } => {
  const { input, foodQualitySummary, waterTargetMl } = params;
  const isOverWater =
    input.waterMl >= 4500 ||
    isAboveDynamicWaterLimit({ input, waterTargetMl });
  const isSensitiveSodium =
    input.clinicalFlags.hypertension || input.clinicalFlags.heartFailure;
  const sodiumLimit = isSensitiveSodium ? 1500 : 2300;
  const isOverSodium = foodQualitySummary.sodiumMg > sodiumLimit;
  return { isOverWater, sodiumLimit, isOverSodium };
};

const isLatePhaseOfDay = ({
  input,
}: {
  input: NormalizedRecommendationInput;
}): boolean => {
  if (input.timeOfDayPhase === "evening") return true;
  if (input.timeOfDayPhase === "night") return true;
  return input.timeOfDayPhase === "past_day";
};

const resolveSevereUndereatingFlag = ({
  input,
  targetsSnapshot,
  hasFood,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  hasFood: boolean;
}): boolean => {
  if (!input.timeBindingApplied) return false;
  if (!hasFood) return false;
  if (!isLatePhaseOfDay({ input })) return false;
  const consumed = targetsSnapshot.caloriesConsumed;
  if (consumed <= 0) return false;
  const threshold = Math.min(1100, targetsSnapshot.caloriesTarget * 0.45);
  return consumed < threshold;
};

const resolveClinicalAlertFlag = ({
  input,
  alcoholLogged,
  isOverWater,
}: {
  input: NormalizedRecommendationInput;
  alcoholLogged: boolean;
  isOverWater: boolean;
}): boolean => {
  if (input.clinicalFlags.hasAnyClinicalNote) return true;
  if (input.nutritionState.profile.physiologicalStatus !== "standard") return true;
  if (input.userAge < 18) return true;
  if (alcoholLogged) return true;
  return isOverWater;
};

export const evaluateDailyThresholdFlags = (params: DailyThresholdParams) => {
  const { input, targetsSnapshot, foodQualitySummary } = params;
  const hasFood = foodQualitySummary.totalFoodItems > 0;
  const calorieFlags = resolveCalorieThresholdFlags(params);
  const proteinFlags = resolveProteinThresholdFlags(params);
  const waterSodiumFlags = resolveWaterAndSodiumThresholdFlags(params);
  const alcoholLogged = foodQualitySummary.alcoholG > 0;
  const hasClinicalAlert = resolveClinicalAlertFlag({
    input,
    alcoholLogged,
    isOverWater: waterSodiumFlags.isOverWater,
  });
  return {
    ...calorieFlags,
    ...proteinFlags,
    ...waterSodiumFlags,
    isPastDay: input.timeOfDayPhase === "past_day",
    severeUndereating: resolveSevereUndereatingFlag({
      input,
      targetsSnapshot,
      hasFood,
    }),
    alcoholLogged,
    hasClinicalAlert,
  };
};

interface DailyContextAssemblyParams {
  input: NormalizedRecommendationInput;
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  firstMealLocalTime: string | null;
  hoursSinceLastMeal: number | null;
  loggedMealsCount: number;
  mealTimeline: MealTimelineSummary;
  isFirstMealOfDay: boolean;
  isEarlyInDay: boolean;
  suppressDayVerdict: boolean;
  targetsConfigured: boolean;
  remainingCalories: number | null;
  remainingProtein: number | null;
  remainingCarbs: number | null;
  remainingFat: number | null;
  remainingBudgetRatio: number | null;
  budgetState: BudgetState;
  expectedRemainingMeals: number;
  precedence: ConflictPrecedenceResult;
  dataGapsSummary: DataGapSummary;
  sourceBasisCaveats: SourceBasisCaveat[];
  lateNightCaveatActive: boolean;
}

const resolveLatestMealEntry = ({
  mealTimeline,
}: {
  mealTimeline: MealTimelineSummary;
}) => {
  if (mealTimeline.entries.length === 0) return null;
  return mealTimeline.entries[mealTimeline.entries.length - 1];
};

const buildAdvisorStateFlags = ({
  input,
  lateNightCaveatActive,
}: {
  input: NormalizedRecommendationInput;
  lateNightCaveatActive: boolean;
}): AdvisorStateFlags => ({
  lateCaffeineFlag: input.lateCaffeine,
  ramadanFasting: input.lifestyleFlags.ramadanFasting,
  nightShift: input.lifestyleFlags.nightShift,
  giRefluxOrIbs: input.clinicalFlags.giRefluxOrIbs,
  poorSleep: input.lifestyleFlags.poorSleep,
  lateNightCaveatActive,
  isFastingPattern: input.lifestyleFlags.isFastingPattern,
});

const buildPlaceholderSignalCounts = ({
  unverifiedItemsCount,
}: {
  unverifiedItemsCount: number;
}): CompactSignalCounts => ({
  critical: 0,
  caution: 0,
  info: 0,
  dataGaps: 0,
  unverified: unverifiedItemsCount,
});

const hasAllRemainingMacros = ({
  targetsConfigured,
  remainingCalories,
  remainingProtein,
  remainingCarbs,
  remainingFat,
}: DailyContextAssemblyParams): boolean => {
  if (!targetsConfigured) return false;
  if (remainingCalories === null) return false;
  if (remainingProtein === null) return false;
  if (remainingCarbs === null) return false;
  return remainingFat !== null;
};

const resolveRemainingMacros = (
  params: DailyContextAssemblyParams,
): DailyAdvisorContext["remainingMacros"] => {
  if (!hasAllRemainingMacros(params)) return null;
  return {
    calories: params.remainingCalories as number,
    protein: params.remainingProtein as number,
    carbs: params.remainingCarbs as number,
    fat: params.remainingFat as number,
  };
};

const buildDailyTimingFields = ({
  params,
  latestEntry,
}: {
  params: DailyContextAssemblyParams;
  latestEntry: ReturnType<typeof resolveLatestMealEntry>;
}) => {
  const { input, mealTimeline } = params;
  return {
    evaluationScope: params.evaluationScope,
    verdictMode: params.verdictMode,
    timeBindingApplied: input.timeBindingApplied,
    timeBasis: input.timeBasis,
    localTime: input.localTime,
    timezone: input.resolvedTimezone,
    timeOfDay: input.advisorTimeOfDay,
    firstMealLocalTime: params.firstMealLocalTime,
    hoursSinceLastMeal: params.hoursSinceLastMeal,
    loggedMealsCount: params.loggedMealsCount,
    mealSequenceIndex: latestEntry?.mealSequenceIndex ?? null,
    mealTimestampsLocal: mealTimeline.mealTimestampsLocal,
    mealSpacingHours: mealTimeline.mealSpacingHours,
    cumulativeCaloriesSoFar: mealTimeline.cumulativeCaloriesSoFar,
    cumulativeMacrosSoFar: mealTimeline.cumulativeMacrosSoFar,
    remainingDayFraction: mealTimeline.remainingDayFraction,
    mealTimeline,
    isFirstMealOfDay: params.isFirstMealOfDay,
    isEarlyInDay: params.isEarlyInDay,
    suppressDayVerdict: params.suppressDayVerdict,
  };
};

const buildDailyBudgetFields = ({
  params,
}: {
  params: DailyContextAssemblyParams;
}) => ({
  targetsConfigured: params.targetsConfigured,
  remainingCalories: params.remainingCalories,
  remainingMacros: resolveRemainingMacros(params),
  remainingProtein: params.remainingProtein,
  remainingCarbs: params.remainingCarbs,
  remainingFat: params.remainingFat,
  remainingBudgetRatio: params.remainingBudgetRatio,
  budgetState: params.budgetState,
  expectedRemainingMeals: params.expectedRemainingMeals,
});

const buildDailyDiagnosticsFields = ({
  params,
}: {
  params: DailyContextAssemblyParams;
}) => {
  const { mealTimeline } = params;
  return {
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    detectedTimezoneOffsets: mealTimeline.detectedTimezoneOffsets,
    appliedConflictPrecedence: params.precedence.appliedConflictPrecedence,
    appliedPrecedenceOrder: params.precedence.appliedPrecedenceOrder,
    suppressedCaveats: params.precedence.suppressedCaveats,
    dataGapsSummary: params.dataGapsSummary,
    sourceBasisCaveats: params.sourceBasisCaveats,
  };
};

const resolveCircadianSchedule = ({
  input,
}: {
  input: NormalizedRecommendationInput;
}): DailyAdvisorContext["circadianSchedule"] => {
  if (!input.timeBindingApplied) return null;
  return input.circadianSchedule;
};

const resolveHoursUntilBedtime = ({
  input,
}: {
  input: NormalizedRecommendationInput;
}): number | null => {
  if (!input.timeBindingApplied) return null;
  if (input.lifestyleFlags.nightShift) return null;
  return input.hoursUntilBedtime;
};

export const assembleDailyAdvisorContext = (
  params: DailyContextAssemblyParams,
): DailyAdvisorContext => {
  const latestEntry = resolveLatestMealEntry({
    mealTimeline: params.mealTimeline,
  });
  const timingFields = buildDailyTimingFields({ params, latestEntry });
  const budgetFields = buildDailyBudgetFields({ params });
  const diagnosticsFields = buildDailyDiagnosticsFields({ params });
  const stateFlags = buildAdvisorStateFlags({
    input: params.input,
    lateNightCaveatActive: params.lateNightCaveatActive,
  });
  const signalCounts = buildPlaceholderSignalCounts({
    unverifiedItemsCount: params.dataGapsSummary.unverifiedItemsCount,
  });
  const liveMealContextField =
    params.input.liveMealContext !== undefined
      ? { liveMealContext: params.input.liveMealContext }
      : {};
  return {
    ...timingFields,
    ...budgetFields,
    ...diagnosticsFields,
    signalCounts,
    stateFlags,
    circadianSchedule: resolveCircadianSchedule({ input: params.input }),
    hoursUntilBedtime: resolveHoursUntilBedtime({ input: params.input }),
    unmappedInputs: params.input.unmappedInputs,
    ...liveMealContextField,
  };
};

export const attachTimelineToFoodImpacts = (
  foodImpacts: readonly AnalyzedFoodImpact[],
  mealTimeline: MealTimelineSummary,
): AnalyzedFoodImpact[] => {
  const timelineBySlot = new Map(
    mealTimeline.entries.map((entry) => [entry.mealTime, entry]),
  );
  return foodImpacts.map((impact) => {
    const entry = timelineBySlot.get(impact.mealTime);
    const attachSequence = Boolean(entry && impact.qualityTier !== "supplement");
    return {
      ...impact,
      mealSequenceIndex: attachSequence
        ? (entry?.mealSequenceIndex ?? null)
        : null,
      timestampLocal: attachSequence ? (entry?.timestampLocal ?? null) : null,
    };
  });
};
