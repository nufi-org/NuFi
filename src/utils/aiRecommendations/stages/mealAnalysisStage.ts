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
import { round1 } from "../primitives";
import {
  applyDayVerdictSuppression,
  computeScoreBreakdown,
  type ScoreBreakdownParams,
} from "../scoring";
import type {
  AnalyzedFoodImpact,
  BudgetState,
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
  VerdictMode,
} from "../types";
import {
  assembleDailyAdvisorContext,
  attachTimelineToFoodImpacts,
  buildSourceBasisAndDataGaps,
  buildTargetsAndMicroBuckets,
  classifyNonMealKind,
  evaluateDailyThresholdFlags,
  isLateNightCaveatTriggered,
  resolveConflictPrecedence,
  type NonMealKind,
} from "./mealAnalysisHelpers";

export type { NonMealKind };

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

interface SlotMergeInput {
  existing: RawTimelineSlotInput | undefined;
  mealTime: MealTime;
  analyzed: AnalyzedFoodImpact;
  food: Food;
  slotTsRaw: string | undefined;
}

const mergeSlotAggregate = ({
  existing,
  mealTime,
  analyzed,
  food,
  slotTsRaw,
}: SlotMergeInput): RawTimelineSlotInput => {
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

const recordNonSupplementFood = (
  agg: MealAggregationResult,
  input: NormalizedRecommendationInput,
  mealTime: MealTime,
  food: Food,
  analyzed: AnalyzedFoodImpact,
): void => {
  const slotTsRaw = input.mealTimestamps?.[mealTime];
  const ts = resolveEffectiveFoodTimestamp(food, slotTsRaw);
  if (ts.hasValidLoggedAt) agg.anyFoodHasExplicitLoggedAt = true;

  agg.loggedMealSlots.add(mealTime);
  agg.caloriesConsumed += analyzed.nutrients.calories;
  agg.proteinConsumed += analyzed.nutrients.protein;
  agg.carbsConsumed += analyzed.nutrients.carbs;
  agg.fatConsumed += analyzed.nutrients.fat;
  agg.fiberConsumed += analyzed.nutrients.fiber;

  agg.mealCaloriesBySlot.set(
    mealTime,
    (agg.mealCaloriesBySlot.get(mealTime) ?? 0) + analyzed.nutrients.calories,
  );
  if (mealTime === MealTime.Breakfast) {
    agg.breakfastCalories += analyzed.nutrients.calories;
  } else if (mealTime === MealTime.Lunch) {
    agg.lunchCalories += analyzed.nutrients.calories;
  } else if (mealTime === MealTime.Dinner) {
    agg.dinnerCalories += analyzed.nutrients.calories;
  }

  agg.slotAggregates.set(
    mealTime,
    mergeSlotAggregate({
      existing: agg.slotAggregates.get(mealTime),
      mealTime,
      analyzed,
      food,
      slotTsRaw,
    }),
  );

  if (isFoodInLateWindow(mealTime, ts.hasValidLoggedAt, ts.parsedLoggedAt, input)) {
    agg.lateWindowCalories += analyzed.nutrients.calories;
    agg.lateWindowFat += analyzed.nutrients.fat;
  }
};

const aggregateMealsAndImpacts = (
  input: NormalizedRecommendationInput,
  configuredMainSlots: readonly MealTime[],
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
  const agg: MealAggregationResult = {
    foodImpacts: [],
    caloriesConsumed: 0,
    proteinConsumed: 0,
    carbsConsumed: 0,
    fatConsumed: 0,
    fiberConsumed: 0,
    breakfastCalories: 0,
    lunchCalories: 0,
    dinnerCalories: 0,
    lateWindowCalories: 0,
    lateWindowFat: 0,
    anyFoodHasExplicitLoggedAt: false,
    mealCaloriesBySlot: new Map<MealTime, number>(),
    slotAggregates: new Map<MealTime, RawTimelineSlotInput>(),
    loggedMealSlots: new Set<MealTime>(),
  };

  const configuredSet = new Set<MealTime>(configuredMainSlots);
  const iterationOrder: MealTime[] = [
    ...configuredMainSlots,
    ...MEAL_TIME_ORDER.filter((slot) => !configuredSet.has(slot)),
  ];

  for (const mt of iterationOrder) {
    for (const food of input.meals[mt] ?? []) {
      const analyzed = evaluateFoodImpactForUser(
        food,
        mt,
        foodContext,
        input.language,
      );
      agg.foodImpacts.push(analyzed);
      if (!isLegacySupplementFood(food, mt)) {
        recordNonSupplementFood(agg, input, mt, food, analyzed);
      }
    }
  }
  return agg;
};

const resolveVerdictMode = (evaluationScope: EvaluationScope): VerdictMode => {
  if (evaluationScope === "day_plan") return "opening_plan";
  if (evaluationScope === "partial_day") return "provisional";
  return "full_day";
};

const resolveExpectedRemainingMeals = (
  input: NormalizedRecommendationInput,
  budgetState: BudgetState,
  remainingConfiguredMainSlots: number,
): number => {
  if (
    input.timeOfDayPhase === "past_day" ||
    budgetState === "over_budget" ||
    input.advisorTimeOfDay === "late_night"
  ) {
    return 0;
  }
  return input.advisorTimeOfDay === "evening"
    ? Math.min(1, remainingConfiguredMainSlots)
    : remainingConfiguredMainSlots;
};

const buildRemainingMacros = (
  targetsConfigured: boolean,
  targetsSnapshot: TargetsSnapshot,
) => ({
  remainingCalories: targetsConfigured
    ? Math.max(0, targetsSnapshot.caloriesTarget - targetsSnapshot.caloriesConsumed)
    : null,
  remainingProtein: targetsConfigured
    ? Math.max(0, targetsSnapshot.proteinTarget - targetsSnapshot.proteinConsumed)
    : null,
  remainingCarbs: targetsConfigured
    ? Math.max(0, targetsSnapshot.carbsTarget - targetsSnapshot.carbsConsumed)
    : null,
  remainingFat: targetsConfigured
    ? Math.max(0, targetsSnapshot.fatTarget - targetsSnapshot.fatConsumed)
    : null,
});

const computeDayFitScoreAndTimeline = (params: {
  baseScoreParams: Omit<ScoreBreakdownParams, "spacingPattern" | "pacingStatus">;
  rawMealTimeline: MealTimelineSummary;
  suppressDayVerdict: boolean;
}): { mealTimeline: MealTimelineSummary; scoreBreakdown: ScoreBreakdown } => {
  const { baseScoreParams, rawMealTimeline, suppressDayVerdict } = params;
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
  return {
    mealTimeline: {
      ...rawMealTimeline,
      dayFitDelta,
      dayFitAdjusted: dayFitDelta !== 0,
    },
    scoreBreakdown: applyDayVerdictSuppression(rawScore, suppressDayVerdict),
  };
};

export const runMealAnalysisStage = (
  input: NormalizedRecommendationInput,
): StageContext => {
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    input.nutritionState.profile.mealsPerDay,
    input.nutritionState.profile.mainMealOrder,
  );
  const agg = aggregateMealsAndImpacts(input, configuredMainSlots);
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
  const targetsAndMicros = buildTargetsAndMicroBuckets({
    input,
    caloriesConsumed: agg.caloriesConsumed,
    proteinConsumed: agg.proteinConsumed,
    carbsConsumed: agg.carbsConsumed,
    fatConsumed: agg.fatConsumed,
    fiberConsumed: agg.fiberConsumed,
    foodQualitySummary,
  });
  const { targetsSnapshot, waterTargetMl, caffeineLimitMg } = targetsAndMicros;

  const loggedMealsCount = agg.loggedMealSlots.size;
  const isFirstMealOfDay = loggedMealsCount === 1;
  const evaluationScope = resolveEvaluationScope({
    loggedMealsCount,
    timeOfDayPhase: input.timeOfDayPhase,
    timeBindingApplied: input.timeBindingApplied,
    configuredMealsPerDay: input.nutritionState.profile.mealsPerDay,
  });
  const verdictMode = resolveVerdictMode(evaluationScope);
  const targetsConfigured =
    input.nutritionState.profile.weightKg > 0 &&
    input.nutritionState.profile.heightCm > 0 &&
    Number.isFinite(input.activeTargets.targetCalories) &&
    input.activeTargets.targetCalories > 0;
  const remainingConfiguredMainSlots = configuredMainSlots.filter(
    (slot) => (agg.mealCaloriesBySlot.get(slot) ?? 0) === 0,
  ).length;
  const { remainingBudgetRatio, budgetState } = deriveBudgetState(
    targetsSnapshot.caloriesTarget,
    targetsSnapshot.caloriesConsumed,
    input.nutritionState.profile.goal,
    targetsConfigured,
  );
  const expectedRemainingMeals = resolveExpectedRemainingMeals(
    input,
    budgetState,
    remainingConfiguredMainSlots,
  );

  const { firstMealLocalTime, hoursSinceLastMeal } = deriveMealTimingSignals({
    meals: input.meals,
    mealTimestamps: input.mealTimestamps,
    now: input.validNow,
    timezone: input.resolvedTimezone,
    timeBindingApplied: input.timeBindingApplied,
  });
  const flags = evaluateDailyThresholdFlags({
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsConfigured,
    budgetState,
    waterTargetMl,
  });
  const wouldApplyFirstMealLeniency =
    !flags.isPastDay &&
    foodQualitySummary.totalFoodItems > 0 &&
    (isFirstMealOfDay ||
      loggedMealsCount < 2 ||
      input.advisorTimeOfDay === "morning");
  const lateNightCaveatActive = isLateNightCaveatTriggered({
    input,
    totalFoodItems: foodQualitySummary.totalFoodItems,
    lateMealCalories,
    lateMealFat,
    caloriesTarget: targetsSnapshot.caloriesTarget,
  });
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

  const { mealTimeline, scoreBreakdown } = computeDayFitScoreAndTimeline({
    suppressDayVerdict,
    rawMealTimeline,
    baseScoreParams: {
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
    },
  });

  const isEarlyInDay =
    input.timeBindingApplied &&
    !flags.isPastDay &&
    (input.advisorTimeOfDay === "morning" ||
      input.advisorTimeOfDay === "afternoon");
  const remaining = buildRemainingMacros(targetsConfigured, targetsSnapshot);
  const { sourceBasisCaveats, dataGapsSummary } = buildSourceBasisAndDataGaps({
    foodImpacts,
    foodQualitySummary,
    mealTimeline,
    targetsConfigured,
    timeBindingApplied: input.timeBindingApplied,
  });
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
    ...remaining,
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
    ...remaining,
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
    nonMealKind: classifyNonMealKind({
      hasWater: input.waterMl > 0,
      hasSupplements: supplementsLoggedCount > 0,
      hasRecovery: hasRecoveryCheckinLogged,
    }),
    microCriticalLow: targetsAndMicros.microCriticalLow,
    microAttentionLow: targetsAndMicros.microAttentionLow,
    microHigh: targetsAndMicros.microHigh,
    mealTimeline,
    scoreBreakdown,
    dailyContext,
    appliedConflictPrecedence: precedence.appliedConflictPrecedence,
    appliedPrecedenceOrder: precedence.appliedPrecedenceOrder,
    initialSuppressedCaveats: precedence.suppressedCaveats,
    dataGapsSummary,
    sourceBasisCaveats,
  };
};
