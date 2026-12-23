import { MealTime, type Food } from "@/src/screens/home/types";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import { isHourInPersonalDinnerBuffer } from "../circadianProfile";
import {
  buildMealTimeline,
  deriveBudgetState,
  deriveMealTimingSignals,
  getClockPartsInTimezone,
  resolveEvaluationScope,
  type RawTimelineSlotInput,
} from "../contextExtractors";
import { TIMING_AND_PACING_THRESHOLDS } from "../contracts";
import {
  analyzeFoodLogHistory,
  evaluateFoodImpactForUser,
  summarizeFoodQuality,
} from "../foodQualityAnalyzer";
import {
  isLegacySupplementFood,
  resolveEffectiveFoodTimestamp,
} from "../adapters/legacyAdapter";
import type { NormalizedRecommendationInput } from "../inputs";
import {
  resolveCaffeineLimitMg,
  resolveClinicalWaterTargetMl,
  round1,
} from "../primitives";
import {
  applyDayVerdictSuppression,
  computeScoreBreakdown,
  type ScoreBreakdownParams,
} from "../scoring";
import type {
  AdvisorStateFlags,
  AnalyzedFoodImpact,
  BudgetState,
  CompactSignalCounts,
  DailyAdvisorContext,
  DailyScenarioBadge,
  DataGapSummary,
  EvaluationScope,
  FoodHistoryInsights,
  FoodQualitySummary,
  MealTimelineSummary,
  RecommendationActionItem,
  ScoreBreakdown,
  SourceBasisCaveat,
  SuppressedCaveat,
  TargetsSnapshot,
  UsdaSourceDataType,
  VerdictMode,
} from "../types";

export interface StagePatch {
  activeScenarios: readonly DailyScenarioBadge[];
  recommendations: readonly RecommendationActionItem[];
  suppressedCaveats: readonly SuppressedCaveat[];
}

export const EMPTY_STAGE_PATCH: StagePatch = {
  activeScenarios: [],
  recommendations: [],
  suppressedCaveats: [],
};

export const mergeStagePatches = (
  patches: readonly StagePatch[],
): {
  activeScenarios: DailyScenarioBadge[];
  recommendations: RecommendationActionItem[];
  suppressedCaveats: SuppressedCaveat[];
} => ({
  activeScenarios: patches.flatMap((p) => p.activeScenarios),
  recommendations: patches.flatMap((p) => p.recommendations),
  suppressedCaveats: patches.flatMap((p) => p.suppressedCaveats),
});

export type NonMealKind =
  | "water_only"
  | "supplements_only"
  | "recovery_only"
  | "non_meal_partial"
  | "empty";

export interface StageContext {
  input: NormalizedRecommendationInput;
  foodImpacts: AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  historyInsights: FoodHistoryInsights;
  targetsSnapshot: TargetsSnapshot;
  caloriesConsumed: number;
  proteinConsumed: number;
  fiberConsumed: number;
  breakfastCalories: number;
  lunchCalories: number;
  dinnerCalories: number;
  lateMealCalories: number;
  lateMealFat: number;
  mealCaloriesBySlot: Map<MealTime, number>;
  configuredMainSlots: MealTime[];
  loggedMealsCount: number;
  isFirstMealOfDay: boolean;
  isEarlyInDay: boolean;
  isPastDay: boolean;
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  targetsConfigured: boolean;
  remainingBudgetRatio: number | null;
  budgetState: BudgetState;
  expectedRemainingMeals: number;
  remainingCalories: number | null;
  remainingProtein: number | null;
  remainingCarbs: number | null;
  remainingFat: number | null;
  waterTargetMl: number;
  caffeineLimitMg: number;
  caloriesOver: number;
  isOverCalories: boolean;
  isMeaningfullyOverCalories: boolean;
  proteinOver: number;
  isOverProtein: boolean;
  isOverWater: boolean;
  sodiumLimit: number;
  isOverSodium: boolean;
  severeUndereating: boolean;
  alcoholLogged: boolean;
  lateNightCaveatActive: boolean;
  suppressDayVerdict: boolean;
  hasNoMealsYet: boolean;
  nonMealKind: NonMealKind;
  microCriticalLow: MicronutrientAnalyzedItem[];
  microAttentionLow: MicronutrientAnalyzedItem[];
  microHigh: MicronutrientAnalyzedItem[];
  mealTimeline: MealTimelineSummary;
  scoreBreakdown: ScoreBreakdown;
  dailyContext: DailyAdvisorContext;
  appliedConflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  initialSuppressedCaveats: SuppressedCaveat[];
  dataGapsSummary: DataGapSummary;
  sourceBasisCaveats: SourceBasisCaveat[];
}

const MEAL_TIME_ORDER: readonly MealTime[] = [
  MealTime.Breakfast,
  MealTime.Lunch,
  MealTime.Dinner,
  MealTime.Meal4,
  MealTime.Meal5,
  MealTime.Meal6,
  MealTime.Snack,
  MealTime.QuickMeal,
  MealTime.PreWorkout,
  MealTime.PostWorkout,
  MealTime.Drink,
  MealTime.Supplements,
];

const SOURCE_CAVEAT_META: Record<
  UsdaSourceDataType,
  { noteKey: string; affectsPrecision: boolean }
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

interface MealAggregationResult {
  foodImpacts: AnalyzedFoodImpact[];
  caloriesConsumed: number;
  proteinConsumed: number;
  carbsConsumed: number;
  fatConsumed: number;
  fiberConsumed: number;
  breakfastCalories: number;
  lunchCalories: number;
  dinnerCalories: number;
  lateWindowCalories: number;
  lateWindowFat: number;
  anyFoodHasExplicitLoggedAt: boolean;
  mealCaloriesBySlot: Map<MealTime, number>;
  slotAggregates: Map<MealTime, RawTimelineSlotInput>;
  loggedMealSlots: Set<MealTime>;
}

const isEarlierSlotEntry = (
  existing: RawTimelineSlotInput,
  itemTsMs: number | null,
  itemId: string,
): boolean => {
  if (itemTsMs === null) return false;
  if (existing.timestampMs === null) return true;
  if (itemTsMs < existing.timestampMs) return true;
  return (
    itemTsMs === existing.timestampMs &&
    Boolean(itemId) &&
    (!existing.mealId || itemId.localeCompare(existing.mealId) < 0)
  );
};

const mergeSlotAggregate = (
  existing: RawTimelineSlotInput | undefined,
  mealTime: MealTime,
  analyzed: AnalyzedFoodImpact,
  food: Food,
  slotTsRaw: string | undefined,
): RawTimelineSlotInput => {
  const ts = resolveEffectiveFoodTimestamp(food, slotTsRaw);
  const itemId = String(food.id ?? food.name ?? "");
  if (!existing) {
    return {
      mealTime,
      mealId: itemId || null,
      loggedAt: ts.effectiveFoodTs ?? null,
      rawTimestamps: ts.rawTsList,
      calories: analyzed.nutrients.calories,
      protein: analyzed.nutrients.protein,
      carbs: analyzed.nutrients.carbs,
      fat: analyzed.nutrients.fat,
      timestampIso: ts.itemTsIso,
      timestampMs: ts.itemTsMs,
    };
  }

  const shouldReplaceTime = isEarlierSlotEntry(existing, ts.itemTsMs, itemId);
  const shouldReplaceId =
    Boolean(itemId) &&
    (!existing.mealId || itemId.localeCompare(existing.mealId) < 0);

  return {
    ...existing,
    calories: existing.calories + analyzed.nutrients.calories,
    protein: existing.protein + analyzed.nutrients.protein,
    carbs: existing.carbs + analyzed.nutrients.carbs,
    fat: existing.fat + analyzed.nutrients.fat,
    rawTimestamps: [...(existing.rawTimestamps ?? []), ...ts.rawTsList],
    timestampMs: shouldReplaceTime ? ts.itemTsMs : existing.timestampMs,
    timestampIso: shouldReplaceTime ? ts.itemTsIso : existing.timestampIso,
    loggedAt: shouldReplaceTime
      ? (ts.effectiveFoodTs ?? existing.loggedAt ?? null)
      : existing.loggedAt,
    mealId:
      shouldReplaceTime && itemId
        ? itemId
        : shouldReplaceId
          ? itemId
          : existing.mealId,
  };
};

const isFoodInLateWindow = (
  mealTime: MealTime,
  hasValidLoggedAt: boolean,
  parsedLoggedAt: number,
  input: NormalizedRecommendationInput,
): boolean => {
  if (mealTime === MealTime.Dinner) return true;
  if (input.lifestyleFlags.nightShift || !hasValidLoggedAt) return false;
  const loggedClock = getClockPartsInTimezone(
    new Date(parsedLoggedAt),
    input.resolvedTimezone,
  );
  return (
    loggedClock !== null &&
    isHourInPersonalDinnerBuffer(
      loggedClock.hour + loggedClock.minute / 60,
      input.circadianSchedule,
    )
  );
};

const aggregateMealsAndImpacts = (
  input: NormalizedRecommendationInput,
): MealAggregationResult => {
  const foodContext = {
    state: input.nutritionState,
    clinical: input.clinicalFlags,
    sport: input.sportContext,
    menstrualPhase: input.menstrualPhase,
    poorSleep: input.lifestyleFlags.poorSleep,
    lateCaffeine: input.lateCaffeine,
    referenceLookup: input.referenceLookup,
  };

  const foodImpacts: AnalyzedFoodImpact[] = [];
  const mealCaloriesBySlot = new Map<MealTime, number>();
  const slotAggregates = new Map<MealTime, RawTimelineSlotInput>();
  const loggedMealSlots = new Set<MealTime>();
  let caloriesConsumed = 0;
  let proteinConsumed = 0;
  let carbsConsumed = 0;
  let fatConsumed = 0;
  let fiberConsumed = 0;
  let breakfastCalories = 0;
  let lunchCalories = 0;
  let dinnerCalories = 0;
  let lateWindowCalories = 0;
  let lateWindowFat = 0;
  let anyFoodHasExplicitLoggedAt = false;

  for (const mt of MEAL_TIME_ORDER) {
    const list: Food[] = input.meals[mt] ?? [];
    for (const food of list) {
      const analyzed = evaluateFoodImpactForUser(
        food,
        mt,
        foodContext,
        input.language,
      );
      foodImpacts.push(analyzed);

      if (isLegacySupplementFood(food, mt)) continue;

      const slotTsRaw = input.mealTimestamps?.[mt];
      const ts = resolveEffectiveFoodTimestamp(food, slotTsRaw);
      if (ts.hasValidLoggedAt) anyFoodHasExplicitLoggedAt = true;

      loggedMealSlots.add(mt);
      caloriesConsumed += analyzed.nutrients.calories;
      proteinConsumed += analyzed.nutrients.protein;
      carbsConsumed += analyzed.nutrients.carbs;
      fatConsumed += analyzed.nutrients.fat;
      fiberConsumed += analyzed.nutrients.fiber;

      mealCaloriesBySlot.set(
        mt,
        (mealCaloriesBySlot.get(mt) ?? 0) + analyzed.nutrients.calories,
      );
      if (mt === MealTime.Breakfast) breakfastCalories += analyzed.nutrients.calories;
      else if (mt === MealTime.Lunch) lunchCalories += analyzed.nutrients.calories;
      else if (mt === MealTime.Dinner) dinnerCalories += analyzed.nutrients.calories;

      slotAggregates.set(
        mt,
        mergeSlotAggregate(slotAggregates.get(mt), mt, analyzed, food, slotTsRaw),
      );

      if (isFoodInLateWindow(mt, ts.hasValidLoggedAt, ts.parsedLoggedAt, input)) {
        lateWindowCalories += analyzed.nutrients.calories;
        lateWindowFat += analyzed.nutrients.fat;
      }
    }
  }

  return {
    foodImpacts,
    caloriesConsumed,
    proteinConsumed,
    carbsConsumed,
    fatConsumed,
    fiberConsumed,
    breakfastCalories,
    lunchCalories,
    dinnerCalories,
    lateWindowCalories,
    lateWindowFat,
    anyFoodHasExplicitLoggedAt,
    mealCaloriesBySlot,
    slotAggregates,
    loggedMealSlots,
  };
};

const classifyNonMealKind = (
  hasWater: boolean,
  hasSupplements: boolean,
  hasRecovery: boolean,
): NonMealKind => {
  if (hasWater && !hasSupplements && !hasRecovery) return "water_only";
  if (hasSupplements && !hasWater && !hasRecovery) return "supplements_only";
  if (hasRecovery && !hasWater && !hasSupplements) return "recovery_only";
  if (hasWater || hasSupplements || hasRecovery) return "non_meal_partial";
  return "empty";
};

const buildSourceBasisAndDataGaps = (
  foodImpacts: readonly AnalyzedFoodImpact[],
  foodQualitySummary: FoodQualitySummary,
  mealTimeline: MealTimelineSummary,
  targetsConfigured: boolean,
  timeBindingApplied: boolean,
): { sourceBasisCaveats: SourceBasisCaveat[]; dataGapsSummary: DataGapSummary } => {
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
    if (
      impact.nutrients.calories > 50 &&
      impact.nutrients.fiber === 0 &&
      impact.nutrients.sodiumMg === 0 &&
      impact.nutrients.potassiumMg === 0
    ) {
      loqGapCount += 1;
    }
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
    (e) => !e.timestampVerified,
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

interface ConflictPrecedenceResult {
  appliedConflictPrecedence: string[];
  appliedPrecedenceOrder: string[];
  suppressedCaveats: SuppressedCaveat[];
}

const resolveConflictPrecedence = (params: {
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
  if (params.isOverCalories) appliedPrecedenceOrder.push("over_budget_goal_guardrails");
  if (params.lateNightCaveatActive) appliedPrecedenceOrder.push("late_night_caveat");
  if (params.wouldApplyFirstMealLeniency) {
    appliedPrecedenceOrder.push("first_meal_partial_day_framing");
  }

  if (
    params.hasClinicalAlert &&
    (params.isOverCalories ||
      params.lateNightCaveatActive ||
      params.wouldApplyFirstMealLeniency)
  ) {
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
  }
  if (
    !params.isOverCalories &&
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

const isLateNightCaveatTriggered = (
  input: NormalizedRecommendationInput,
  totalFoodItems: number,
  lateMealCalories: number,
  lateMealFat: number,
  caloriesTarget: number,
): boolean => {
  if (
    !input.timeBindingApplied ||
    input.lifestyleFlags.ramadanFasting ||
    input.lifestyleFlags.nightShift ||
    totalFoodItems === 0
  ) {
    return false;
  }
  const lateWindow =
    input.advisorTimeOfDay === "late_night" ||
    (input.advisorTimeOfDay === "evening" &&
      lateMealCalories >=
        Math.max(
          TIMING_AND_PACING_THRESHOLDS.eveningHeavyKcalFloor,
          caloriesTarget * TIMING_AND_PACING_THRESHOLDS.eveningHeavyPctOfTarget,
        )) ||
    input.lifestyleFlags.heavyLateDinnerNote;
  if (!lateWindow) return false;

  return (
    lateMealCalories >=
      Math.max(
        TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
        caloriesTarget * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
      ) ||
    lateMealFat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams ||
    input.clinicalFlags.giRefluxOrIbs ||
    input.lifestyleFlags.poorSleep
  );
};

const buildTargetsAndMicroBuckets = (
  input: NormalizedRecommendationInput,
  agg: MealAggregationResult,
  foodQualitySummary: FoodQualitySummary,
) => {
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
    caloriesConsumed: Math.round(agg.caloriesConsumed),
    proteinTarget: Math.round(input.activeTargets.proteinGrams),
    proteinConsumed: Math.round(agg.proteinConsumed),
    carbsTarget: Math.round(input.activeTargets.carbsGrams),
    carbsConsumed: Math.round(agg.carbsConsumed),
    fatTarget: Math.round(input.activeTargets.fatGrams),
    fatConsumed: Math.round(agg.fatConsumed),
    fiberTarget: Math.round(fiberTarget),
    fiberConsumed: Math.round(agg.fiberConsumed),
    waterTargetMl,
    waterConsumedMl: Math.round(input.waterMl),
    caffeineMg: foodQualitySummary.caffeineMg,
    caffeineLimitMg,
  };
  const evaluatedMicros = input.micronutrientAnalysis.items.filter(
    (item) => item.status !== "no_data",
  );
  return {
    waterTargetMl,
    caffeineLimitMg,
    targetsSnapshot,
    evaluatedMicrosCount: evaluatedMicros.length,
    microOptimalCount: evaluatedMicros.filter((i) => i.status === "optimal").length,
    microCriticalLow: evaluatedMicros.filter((i) => i.status === "critical_low"),
    microAttentionLow: evaluatedMicros.filter((i) => i.status === "attention_low"),
    microCriticalHighCount: evaluatedMicros.filter(
      (i) => i.status === "critical_high",
    ).length,
    microHigh: evaluatedMicros.filter(
      (i) => i.status === "critical_high" || i.status === "attention_high",
    ),
  };
};

const evaluateDailyThresholdFlags = (
  input: NormalizedRecommendationInput,
  targetsSnapshot: TargetsSnapshot,
  foodQualitySummary: FoodQualitySummary,
  targetsConfigured: boolean,
  budgetState: BudgetState,
  waterTargetMl: number,
) => {
  const caloriesOver = targetsConfigured
    ? targetsSnapshot.caloriesConsumed - targetsSnapshot.caloriesTarget
    : 0;
  const isOverCalories =
    targetsConfigured &&
    foodQualitySummary.totalFoodItems > 0 &&
    (budgetState === "over_budget" ||
      caloriesOver >= 150 ||
      (input.nutritionState.profile.goal !== "bulk" && caloriesOver > 0));
  const proteinOver =
    targetsSnapshot.proteinConsumed - targetsSnapshot.proteinTarget;
  const isOverProtein =
    foodQualitySummary.totalFoodItems > 0 &&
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
  const severeUndereating =
    input.timeBindingApplied &&
    foodQualitySummary.totalFoodItems > 0 &&
    (input.timeOfDayPhase === "evening" ||
      input.timeOfDayPhase === "night" ||
      isPastDay) &&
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

const assembleDailyAdvisorContext = (params: {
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

const attachTimelineToFoodImpacts = (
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
      mealSequenceIndex: attachSequence ? (entry?.mealSequenceIndex ?? null) : null,
      timestampLocal: attachSequence ? (entry?.timestampLocal ?? null) : null,
    };
  });
};

export const runMealAnalysisStage = (
  input: NormalizedRecommendationInput,
): StageContext => {
  const agg = aggregateMealsAndImpacts(input);
  const useWholeDayAsLate =
    agg.lateWindowCalories === 0 &&
    !agg.anyFoodHasExplicitLoggedAt &&
    input.timeBindingApplied &&
    input.advisorTimeOfDay === "late_night" &&
    agg.loggedMealSlots.size === 1;
  const lateMealCalories = useWholeDayAsLate
    ? agg.caloriesConsumed
    : agg.lateWindowCalories;
  const lateMealFat = useWholeDayAsLate ? agg.fatConsumed : agg.lateWindowFat;

  const foodQualitySummary = summarizeFoodQuality(agg.foodImpacts);
  const historyInsights = analyzeFoodLogHistory(
    input.foodHistory,
    input.referenceDateKey ?? "",
    input.language,
  );
  const targetsAndMicros = buildTargetsAndMicroBuckets(
    input,
    agg,
    foodQualitySummary,
  );
  const { targetsSnapshot, waterTargetMl, caffeineLimitMg } = targetsAndMicros;

  const loggedMealsCount = agg.loggedMealSlots.size;
  const isFirstMealOfDay = loggedMealsCount === 1;
  const evaluationScope = resolveEvaluationScope({
    loggedMealsCount,
    timeOfDayPhase: input.timeOfDayPhase,
    timeBindingApplied: input.timeBindingApplied,
    configuredMealsPerDay: input.nutritionState.profile.mealsPerDay,
  });
  const verdictMode: VerdictMode =
    evaluationScope === "day_plan"
      ? "opening_plan"
      : evaluationScope === "partial_day"
        ? "provisional"
        : "full_day";
  const targetsConfigured =
    input.nutritionState.profile.weightKg > 0 &&
    input.nutritionState.profile.heightCm > 0 &&
    Number.isFinite(input.activeTargets.targetCalories) &&
    input.activeTargets.targetCalories > 0;

  const configuredMainSlots = resolveConfiguredMainMealSlots(
    input.nutritionState.profile.mealsPerDay,
    input.nutritionState.profile.mainMealOrder,
  );
  const remainingConfiguredMainSlots = configuredMainSlots.filter(
    (slot) => (agg.mealCaloriesBySlot.get(slot) ?? 0) === 0,
  ).length;
  const { remainingBudgetRatio, budgetState } = deriveBudgetState(
    targetsSnapshot.caloriesTarget,
    targetsSnapshot.caloriesConsumed,
    input.nutritionState.profile.goal,
    targetsConfigured,
  );
  const expectedRemainingMeals =
    input.timeOfDayPhase === "past_day" ||
    budgetState === "over_budget" ||
    input.advisorTimeOfDay === "late_night"
      ? 0
      : input.advisorTimeOfDay === "evening"
        ? Math.min(1, remainingConfiguredMainSlots)
        : remainingConfiguredMainSlots;

  const { firstMealLocalTime, hoursSinceLastMeal } = deriveMealTimingSignals({
    meals: input.meals,
    mealTimestamps: input.mealTimestamps,
    now: input.validNow,
    timezone: input.resolvedTimezone,
    timeBindingApplied: input.timeBindingApplied,
  });
  const flags = evaluateDailyThresholdFlags(
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsConfigured,
    budgetState,
    waterTargetMl,
  );
  const wouldApplyFirstMealLeniency =
    !flags.isPastDay &&
    foodQualitySummary.totalFoodItems > 0 &&
    (isFirstMealOfDay ||
      loggedMealsCount < 2 ||
      input.advisorTimeOfDay === "morning");
  const lateNightCaveatActive = isLateNightCaveatTriggered(
    input,
    foodQualitySummary.totalFoodItems,
    lateMealCalories,
    lateMealFat,
    targetsSnapshot.caloriesTarget,
  );
  const precedence = resolveConflictPrecedence({
    hasUnresolvedConflicts: input.unresolvedConflicts.length > 0,
    hasClinicalAlert: flags.hasClinicalAlert,
    isOverCalories: flags.isOverCalories,
    lateNightCaveatActive,
    wouldApplyFirstMealLeniency,
    ramadanFasting: input.lifestyleFlags.ramadanFasting,
    nightShift: input.lifestyleFlags.nightShift,
    advisorTimeOfDay: input.advisorTimeOfDay,
  });

  const rawMealTimeline = buildMealTimeline({
    slots: Array.from(agg.slotAggregates.values()),
    timeBindingApplied: input.timeBindingApplied,
    timeOfDayPhase: input.timeOfDayPhase,
    localTime: input.localTime,
    timezone: input.resolvedTimezone,
    caloriesTarget: targetsSnapshot.caloriesTarget,
    targetsConfigured,
    budgetState,
    remainingBudgetRatio,
    lateNightCaveatActive,
    circadianSchedule: input.circadianSchedule,
    nightShift: input.lifestyleFlags.nightShift,
  });
  const foodImpacts = attachTimelineToFoodImpacts(
    agg.foodImpacts,
    rawMealTimeline,
  );
  const suppressDayVerdict =
    wouldApplyFirstMealLeniency && !flags.isOverCalories;

  const baseScoreParams: Omit<
    ScoreBreakdownParams,
    "spacingPattern" | "pacingStatus"
  > = {
    timeOfDayPhase: input.timeOfDayPhase,
    timeOfDay: input.advisorTimeOfDay,
    timeBindingApplied: input.timeBindingApplied,
    targets: targetsSnapshot,
    budgetState,
    remainingBudgetRatio,
    expectedRemainingMeals,
    isFirstMealOfDay,
    lateMealCalories,
    lateMealFat,
    userGoal: input.nutritionState.profile.goal,
    eveningWorkout:
      input.sportContext.hasTrainingToday &&
      input.sportContext.workoutTiming === "evening",
    giRefluxOrIbs: input.clinicalFlags.giRefluxOrIbs,
    nightShift: input.lifestyleFlags.nightShift,
    ramadanFasting: input.lifestyleFlags.ramadanFasting,
    heavyLateDinnerNote: input.lifestyleFlags.heavyLateDinnerNote,
    foodCount: foodQualitySummary.totalFoodItems,
    foodSummary: foodQualitySummary,
    micronutrientItemsCount: targetsAndMicros.evaluatedMicrosCount,
    microOptimalCount: targetsAndMicros.microOptimalCount,
    microAttentionLow: targetsAndMicros.microAttentionLow.length,
    microCriticalLow: targetsAndMicros.microCriticalLow.length,
    microCriticalHigh: targetsAndMicros.microCriticalHighCount,
    waterTargetMl,
    waterConsumedMl: input.waterMl,
    dailySweatMinutes: input.sportContext.dailySweatMinutes,
    sleepHours: input.sleepHours,
    sleepQuality: input.sleepQuality,
    poorSleep: input.lifestyleFlags.poorSleep,
    lateCaffeine: input.lateCaffeine,
    highStress: input.lifestyleFlags.highStress,
    missedTraining:
      input.sportContext.adherenceStatus === "missed" &&
      Boolean(input.dayEntry?.hasTraining),
    hypertension: input.clinicalFlags.hypertension,
    dyslipidemia: input.clinicalFlags.dyslipidemia,
    diabetesOrIR: input.clinicalFlags.diabetesOrInsulinResistance,
  };
  const baselineScore = computeScoreBreakdown({
    ...baseScoreParams,
    spacingPattern: "none",
    pacingStatus: "on_pace",
  });
  const rawScore = computeScoreBreakdown({
    ...baseScoreParams,
    spacingPattern: rawMealTimeline.spacingPattern,
    pacingStatus: rawMealTimeline.pacingStatus,
  });
  const dayFitDelta =
    baselineScore.overall !== null && rawScore.overall !== null
      ? round1(rawScore.overall - baselineScore.overall)
      : 0;
  const mealTimeline: MealTimelineSummary = {
    ...rawMealTimeline,
    dayFitDelta,
    dayFitAdjusted: dayFitDelta !== 0,
  };

  const isEarlyInDay =
    input.timeBindingApplied &&
    !flags.isPastDay &&
    (input.advisorTimeOfDay === "morning" ||
      input.advisorTimeOfDay === "afternoon");
  const remainingCalories = targetsConfigured
    ? Math.max(0, targetsSnapshot.caloriesTarget - targetsSnapshot.caloriesConsumed)
    : null;
  const remainingProtein = targetsConfigured
    ? Math.max(0, targetsSnapshot.proteinTarget - targetsSnapshot.proteinConsumed)
    : null;
  const remainingCarbs = targetsConfigured
    ? Math.max(0, targetsSnapshot.carbsTarget - targetsSnapshot.carbsConsumed)
    : null;
  const remainingFat = targetsConfigured
    ? Math.max(0, targetsSnapshot.fatTarget - targetsSnapshot.fatConsumed)
    : null;
  const { sourceBasisCaveats, dataGapsSummary } = buildSourceBasisAndDataGaps(
    foodImpacts,
    foodQualitySummary,
    mealTimeline,
    targetsConfigured,
    input.timeBindingApplied,
  );
  const dailyContext = assembleDailyAdvisorContext({
    input,
    evaluationScope,
    verdictMode,
    firstMealLocalTime,
    hoursSinceLastMeal,
    loggedMealsCount,
    mealTimeline,
    isFirstMealOfDay,
    isEarlyInDay,
    suppressDayVerdict,
    targetsConfigured,
    remainingCalories,
    remainingProtein,
    remainingCarbs,
    remainingFat,
    remainingBudgetRatio,
    budgetState,
    expectedRemainingMeals,
    precedence,
    dataGapsSummary,
    sourceBasisCaveats,
    lateNightCaveatActive,
  });

  const supplementsLoggedCount = foodImpacts.filter(
    (item) => item.qualityTier === "supplement",
  ).length;
  const hasRecoveryCheckinLogged =
    input.sleepHours !== null ||
    input.sleepQuality !== null ||
    input.lifestyleFlags.poorSleep ||
    input.lifestyleFlags.highStress ||
    input.lateCaffeine ||
    foodQualitySummary.caffeineMg > 0;

  return {
    input,
    foodImpacts,
    foodQualitySummary,
    historyInsights,
    targetsSnapshot,
    caloriesConsumed: agg.caloriesConsumed,
    proteinConsumed: agg.proteinConsumed,
    fiberConsumed: agg.fiberConsumed,
    breakfastCalories: agg.breakfastCalories,
    lunchCalories: agg.lunchCalories,
    dinnerCalories: agg.dinnerCalories,
    lateMealCalories,
    lateMealFat,
    mealCaloriesBySlot: agg.mealCaloriesBySlot,
    configuredMainSlots,
    loggedMealsCount,
    isFirstMealOfDay,
    isEarlyInDay,
    isPastDay: flags.isPastDay,
    evaluationScope,
    verdictMode,
    targetsConfigured,
    remainingBudgetRatio,
    budgetState,
    expectedRemainingMeals,
    remainingCalories,
    remainingProtein,
    remainingCarbs,
    remainingFat,
    waterTargetMl,
    caffeineLimitMg,
    caloriesOver: flags.caloriesOver,
    isOverCalories: flags.isOverCalories,
    isMeaningfullyOverCalories: flags.isOverCalories,
    proteinOver: flags.proteinOver,
    isOverProtein: flags.isOverProtein,
    isOverWater: flags.isOverWater,
    sodiumLimit: flags.sodiumLimit,
    isOverSodium: flags.isOverSodium,
    severeUndereating: flags.severeUndereating,
    alcoholLogged: flags.alcoholLogged,
    lateNightCaveatActive,
    suppressDayVerdict,
    hasNoMealsYet:
      foodQualitySummary.totalFoodItems === 0 || agg.caloriesConsumed <= 0,
    nonMealKind: classifyNonMealKind(
      input.waterMl > 0,
      supplementsLoggedCount > 0,
      hasRecoveryCheckinLogged,
    ),
    microCriticalLow: targetsAndMicros.microCriticalLow,
    microAttentionLow: targetsAndMicros.microAttentionLow,
    microHigh: targetsAndMicros.microHigh,
    mealTimeline,
    scoreBreakdown: applyDayVerdictSuppression(rawScore, suppressDayVerdict),
    dailyContext,
    appliedConflictPrecedence: precedence.appliedConflictPrecedence,
    appliedPrecedenceOrder: precedence.appliedPrecedenceOrder,
    initialSuppressedCaveats: precedence.suppressedCaveats,
    dataGapsSummary,
    sourceBasisCaveats,
  };
};
