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
  const { hasWater, hasSupplements, hasRecovery } = flags;
  if (hasWater && !hasSupplements && !hasRecovery) return "water_only";
  if (hasSupplements && !hasWater && !hasRecovery) return "supplements_only";
  if (hasRecovery && !hasWater && !hasSupplements) return "recovery_only";
  if (hasWater || hasSupplements || hasRecovery) return "non_meal_partial";
  return "empty";
};

const isLoqGapImpact = (impact: AnalyzedFoodImpact): boolean =>
  impact.nutrients.calories > 50 &&
  impact.nutrients.fiber === 0 &&
  impact.nutrients.sodiumMg === 0 &&
  impact.nutrients.potassiumMg === 0;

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
  const sourceTypeCounts = new Map<UsdaSourceDataType, number>();
  let missingIngredientCount = 0;
  let loqGapCount = 0;

  for (const impact of foodImpacts) {
    if (impact.qualityTier === "supplement") continue;
    const dt: UsdaSourceDataType = impact.dataType ?? "unknown";
    sourceTypeCounts.set(dt, (sourceTypeCounts.get(dt) ?? 0) + 1);
    if (
      impact.ingredientCompleteness === "missing" ||
      impact.ingredientsInspected === false
    ) {
      missingIngredientCount += 1;
    }
    if (isLoqGapImpact(impact)) loqGapCount += 1;
  }

  const sourceBasisCaveats: SourceBasisCaveat[] = [];
  for (const [dt, count] of sourceTypeCounts.entries()) {
    if (count <= 0) continue;
    const meta = SOURCE_CAVEAT_META[dt];
    sourceBasisCaveats.push({
      dataType: dt,
      count,
      noteKey: meta.noteKey,
      affectsPrecision: meta.affectsPrecision,
    });
  }

  const lookupFailureCount = foodImpacts.filter(
    (item) => item.lookupErrorReason != null,
  ).length;
  const missingTimestampCount = mealTimeline.entries.filter(
    (entry) => !entry.timestampVerified,
  ).length;

  return {
    sourceBasisCaveats,
    dataGapsSummary: {
      lookupFailureCount,
      unverifiedItemsCount: foodQualitySummary.unverifiedCount,
      lowConfidenceCount: foodQualitySummary.lowConfidenceCount,
      missingTimestampCount,
      missingIngredientCount,
      loqGapCount,
      timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
      targetsConfigured,
      hasAnyGap:
        lookupFailureCount > 0 ||
        foodQualitySummary.unverifiedCount > 0 ||
        foodQualitySummary.lowConfidenceCount > 0 ||
        missingTimestampCount > 0 ||
        mealTimeline.timezoneShiftDetected ||
        !targetsConfigured ||
        !timeBindingApplied,
    },
  };
};

export interface ConflictPrecedenceResult {
  appliedConflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  suppressedCaveats: SuppressedCaveat[];
}

export const resolveConflictPrecedence = (params: {
  hasUnresolvedConflicts: boolean;
  hasClinicalAlert: boolean;
  isOverCalories: boolean;
  lateNightCaveatActive: boolean;
  wouldApplyFirstMealLeniency: boolean;
  ramadanFasting: boolean;
  nightShift: boolean;
  advisorTimeOfDay: NormalizedRecommendationInput["advisorTimeOfDay"];
}): ConflictPrecedenceResult => {
  const appliedConflictPrecedence: string[] = [];
  const appliedPrecedenceOrder: string[] = [];
  const suppressedCaveats: SuppressedCaveat[] = [];

  if (params.hasUnresolvedConflicts) {
    appliedPrecedenceOrder.push("p1_p2_needs_confirmation");
    appliedConflictPrecedence.push("p1_p2_needs_confirmation > lower_tiers");
  }
  if (params.hasClinicalAlert) appliedPrecedenceOrder.push("clinical_guardrails");
  if (params.isOverCalories) {
    appliedPrecedenceOrder.push("over_budget_goal_guardrails");
  }
  if (params.lateNightCaveatActive) {
    appliedPrecedenceOrder.push("late_night_caveat");
  }
  if (params.wouldApplyFirstMealLeniency) {
    appliedPrecedenceOrder.push("first_meal_partial_day_framing");
  }

  const hasLowerTier =
    params.isOverCalories ||
    params.lateNightCaveatActive ||
    params.wouldApplyFirstMealLeniency;
  if (params.hasClinicalAlert && hasLowerTier) {
    appliedConflictPrecedence.push("clinical_guardrails > lower_tiers");
  }
  if (params.isOverCalories && params.lateNightCaveatActive) {
    appliedConflictPrecedence.push("over_budget > late_night_caveat");
  }
  if (params.isOverCalories && params.wouldApplyFirstMealLeniency) {
    appliedConflictPrecedence.push("over_budget > first_meal_leniency");
    suppressedCaveats.push({
      id: "first_meal_leniency",
      reason: "Daily calorie budget exceeded on logged meals",
      supersededBy: "over_budget_goal_guardrails",
    });
  } else if (
    params.lateNightCaveatActive &&
    params.wouldApplyFirstMealLeniency
  ) {
    appliedConflictPrecedence.push("late_night_caveat > first_meal_leniency");
    suppressedCaveats.push({
      id: "first_meal_leniency_for_late_meal",
      reason: "Late-night meal caveat overrides first-meal leniency",
      supersededBy: "late_night_caveat",
    });
  }

  const isEveningOrLate =
    params.advisorTimeOfDay === "late_night" ||
    params.advisorTimeOfDay === "evening";
  if (params.ramadanFasting && isEveningOrLate) {
    suppressedCaveats.push({
      id: "late_night_circadian",
      reason: "Ramadan fasting schedule active",
      supersededBy: "ramadan_fasting_context",
    });
  }
  if (params.nightShift && isEveningOrLate) {
    suppressedCaveats.push({
      id: "late_night_circadian",
      reason: "Night-shift chronotype schedule active",
      supersededBy: "night_shift_context",
    });
  }

  return { appliedConflictPrecedence, appliedPrecedenceOrder, suppressedCaveats };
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
  if (
    !input.timeBindingApplied ||
    input.lifestyleFlags.ramadanFasting ||
    input.lifestyleFlags.nightShift ||
    totalFoodItems === 0
  ) {
    return false;
  }

  const eveningThreshold = Math.max(
    TIMING_AND_PACING_THRESHOLDS.eveningHeavyKcalFloor,
    caloriesTarget * TIMING_AND_PACING_THRESHOLDS.eveningHeavyPctOfTarget,
  );
  const lateWindow =
    input.advisorTimeOfDay === "late_night" ||
    (input.advisorTimeOfDay === "evening" &&
      lateMealCalories >= eveningThreshold) ||
    input.lifestyleFlags.heavyLateDinnerNote;
  if (!lateWindow) return false;

  const heavyMealThreshold = Math.max(
    TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
    caloriesTarget * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
  );
  return (
    lateMealCalories >= heavyMealThreshold ||
    lateMealFat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams ||
    input.clinicalFlags.giRefluxOrIbs ||
    input.lifestyleFlags.poorSleep
  );
};

export const buildTargetsAndMicroBuckets = (params: {
  input: NormalizedRecommendationInput;
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  fiberConsumed: number;
  foodQualitySummary: FoodQualitySummary;
}): {
  waterTargetMl: number;
  caffeineLimitMg: number;
  targetsSnapshot: TargetsSnapshot;
  evaluatedMicrosCount: number;
  microOptimalCount: number;
  microCriticalLow: MicronutrientAnalyzedItem[];
  microAttentionLow: MicronutrientAnalyzedItem[];
  microCriticalHighCount: number;
  microHigh: MicronutrientAnalyzedItem[];
} => {
  const { input, foodQualitySummary } = params;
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
    caloriesConsumed: Math.round(params.caloriesConsumed),
    proteinTarget: Math.round(input.activeTargets.proteinGrams),
    proteinConsumed: Math.round(params.proteinConsumed),
    carbsTarget: Math.round(input.activeTargets.carbsGrams),
    carbsConsumed: Math.round(params.carbsConsumed),
    fatTarget: Math.round(input.activeTargets.fatGrams),
    fatConsumed: Math.round(params.fatConsumed),
    fiberTarget: Math.round(fiberTarget),
    fiberConsumed: Math.round(params.fiberConsumed),
    waterTargetMl,
    waterConsumedMl: Math.round(input.waterMl),
    caffeineMg: foodQualitySummary.caffeineMg,
    caffeineLimitMg,
  };
  const microCriticalLow: MicronutrientAnalyzedItem[] = [];
  const microAttentionLow: MicronutrientAnalyzedItem[] = [];
  const microHigh: MicronutrientAnalyzedItem[] = [];
  let evaluatedMicrosCount = 0;
  let microOptimalCount = 0;
  let microCriticalHighCount = 0;
  for (const item of input.micronutrientAnalysis.items) {
    if (item.status === "no_data") continue;

    evaluatedMicrosCount += 1;
    if (item.status === "optimal") microOptimalCount += 1;
    if (item.status === "critical_low") microCriticalLow.push(item);
    if (item.status === "attention_low") microAttentionLow.push(item);
    if (item.status === "critical_high") microCriticalHighCount += 1;
    if (item.status === "critical_high" || item.status === "attention_high") {
      microHigh.push(item);
    }
  }

  return {
    waterTargetMl,
    caffeineLimitMg,
    targetsSnapshot,
    evaluatedMicrosCount,
    microOptimalCount,
    microCriticalLow,
    microAttentionLow,
    microCriticalHighCount,
    microHigh,
  };
};

export const evaluateDailyThresholdFlags = (params: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  targetsConfigured: boolean;
  budgetState: BudgetState;
  waterTargetMl: number;
}) => {
  const {
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsConfigured,
    budgetState,
    waterTargetMl,
  } = params;
  const hasFood = foodQualitySummary.totalFoodItems > 0;
  const caloriesOver = targetsConfigured
    ? targetsSnapshot.caloriesConsumed - targetsSnapshot.caloriesTarget
    : 0;
  const isOverCalories =
    targetsConfigured &&
    hasFood &&
    (budgetState === "over_budget" ||
      caloriesOver >= 150 ||
      (input.nutritionState.profile.goal !== "bulk" && caloriesOver > 0));
  const proteinOver =
    targetsSnapshot.proteinConsumed - targetsSnapshot.proteinTarget;
  const isOverProtein =
    hasFood &&
    ((input.clinicalFlags.kidneyCaution &&
      proteinOver >= 15 &&
      targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.15) ||
      (proteinOver >= 25 &&
        targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.35));
  const isOverWater =
    input.waterMl >= 4500 ||
    (input.waterMl > waterTargetMl * 1.45 && input.waterMl >= 3800);
  const sodiumLimit =
    input.clinicalFlags.hypertension || input.clinicalFlags.heartFailure
      ? 1500
      : 2300;
  const isOverSodium = foodQualitySummary.sodiumMg > sodiumLimit;
  const isPastDay = input.timeOfDayPhase === "past_day";
  const isLatePhase =
    input.timeOfDayPhase === "evening" ||
    input.timeOfDayPhase === "night" ||
    isPastDay;
  const severeUndereating =
    input.timeBindingApplied &&
    hasFood &&
    isLatePhase &&
    targetsSnapshot.caloriesConsumed > 0 &&
    targetsSnapshot.caloriesConsumed <
      Math.min(1100, targetsSnapshot.caloriesTarget * 0.45);
  const alcoholLogged = foodQualitySummary.alcoholG > 0;
  const hasClinicalAlert =
    input.clinicalFlags.hasAnyClinicalNote ||
    input.nutritionState.profile.physiologicalStatus !== "standard" ||
    input.userAge < 18 ||
    alcoholLogged ||
    isOverWater;

  return {
    caloriesOver,
    isOverCalories,
    proteinOver,
    isOverProtein,
    isOverWater,
    sodiumLimit,
    isOverSodium,
    isPastDay,
    severeUndereating,
    alcoholLogged,
    hasClinicalAlert,
  };
};

export const assembleDailyAdvisorContext = (params: {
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
}): DailyAdvisorContext => {
  const { input, mealTimeline, targetsConfigured } = params;
  const latestEntry =
    mealTimeline.entries.length > 0
      ? mealTimeline.entries[mealTimeline.entries.length - 1]
      : null;
  const stateFlags: AdvisorStateFlags = {
    lateCaffeineFlag: input.lateCaffeine,
    ramadanFasting: input.lifestyleFlags.ramadanFasting,
    nightShift: input.lifestyleFlags.nightShift,
    giRefluxOrIbs: input.clinicalFlags.giRefluxOrIbs,
    poorSleep: input.lifestyleFlags.poorSleep,
    lateNightCaveatActive: params.lateNightCaveatActive,
    isFastingPattern: input.lifestyleFlags.isFastingPattern,
  };
  const placeholderSignalCounts: CompactSignalCounts = {
    critical: 0,
    caution: 0,
    info: 0,
    dataGaps: 0,
    unverified: params.dataGapsSummary.unverifiedItemsCount,
  };
  const hasAllRemaining =
    targetsConfigured &&
    params.remainingCalories !== null &&
    params.remainingProtein !== null &&
    params.remainingCarbs !== null &&
    params.remainingFat !== null;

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
    targetsConfigured,
    remainingCalories: params.remainingCalories,
    remainingMacros: hasAllRemaining
      ? {
          calories: params.remainingCalories as number,
          protein: params.remainingProtein as number,
          carbs: params.remainingCarbs as number,
          fat: params.remainingFat as number,
        }
      : null,
    remainingProtein: params.remainingProtein,
    remainingCarbs: params.remainingCarbs,
    remainingFat: params.remainingFat,
    remainingBudgetRatio: params.remainingBudgetRatio,
    budgetState: params.budgetState,
    expectedRemainingMeals: params.expectedRemainingMeals,
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    detectedTimezoneOffsets: mealTimeline.detectedTimezoneOffsets,
    appliedConflictPrecedence: params.precedence.appliedConflictPrecedence,
    appliedPrecedenceOrder: params.precedence.appliedPrecedenceOrder,
    suppressedCaveats: params.precedence.suppressedCaveats,
    dataGapsSummary: params.dataGapsSummary,
    sourceBasisCaveats: params.sourceBasisCaveats,
    signalCounts: placeholderSignalCounts,
    stateFlags,
    circadianSchedule: input.timeBindingApplied ? input.circadianSchedule : null,
    hoursUntilBedtime:
      input.timeBindingApplied && !input.lifestyleFlags.nightShift
        ? input.hoursUntilBedtime
        : null,
    unmappedInputs: input.unmappedInputs,
    ...(input.liveMealContext !== undefined
      ? { liveMealContext: input.liveMealContext }
      : {}),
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
