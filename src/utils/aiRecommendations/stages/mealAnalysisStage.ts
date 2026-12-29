import { MealTime } from "@/src/screens/home/types";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import {
  buildMealTimeline,
  deriveBudgetState,
  deriveMealTimingSignals,
  resolveEvaluationScope,
  type RawTimelineSlotInput,
} from "../contextExtractors";
import {
  analyzeFoodLogHistory,
  summarizeFoodQuality,
} from "../foodQualityAnalyzer";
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
  aggregateMealsAndImpacts,
  type MealAggregationResult,
} from "./mealAnalysisAggregation";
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
  if (input.timeOfDayPhase === "past_day") return 0;
  if (budgetState === "over_budget") return 0;
  if (input.advisorTimeOfDay === "late_night") return 0;
  if (input.advisorTimeOfDay === "evening") {
    return Math.min(1, remainingConfiguredMainSlots);
  }
  return remainingConfiguredMainSlots;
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

const isSingleMealLateNight = ({
  agg,
  input,
}: {
  agg: MealAggregationResult;
  input: NormalizedRecommendationInput;
}): boolean => {
  if (agg.lateWindowCalories !== 0) return false;
  if (agg.anyFoodHasExplicitLoggedAt) return false;
  if (!input.timeBindingApplied) return false;
  if (input.advisorTimeOfDay !== "late_night") return false;
  return agg.loggedMealSlots.size === 1;
};

const resolveLateMealTotals = ({
  agg,
  input,
}: {
  agg: MealAggregationResult;
  input: NormalizedRecommendationInput;
}) => {
  if (isSingleMealLateNight({ agg, input })) {
    return {
      lateMealCalories: agg.caloriesConsumed,
      lateMealFat: agg.fatConsumed,
    };
  }
  return {
    lateMealCalories: agg.lateWindowCalories,
    lateMealFat: agg.lateWindowFat,
  };
};

const isTargetsConfigured = (input: NormalizedRecommendationInput): boolean => {
  const profile = input.nutritionState.profile;
  if (profile.weightKg <= 0) return false;
  if (profile.heightCm <= 0) return false;
  const targetCalories = input.activeTargets.targetCalories;
  return Number.isFinite(targetCalories) && targetCalories > 0;
};

const resolveStageScope = ({
  input,
  agg,
  configuredMainSlots,
  targetsSnapshot,
}: {
  input: NormalizedRecommendationInput;
  agg: MealAggregationResult;
  configuredMainSlots: MealTime[];
  targetsSnapshot: TargetsSnapshot;
}) => {
  const loggedMealsCount = agg.loggedMealSlots.size;
  const isFirstMealOfDay = loggedMealsCount === 1;
  const evaluationScope = resolveEvaluationScope({
    loggedMealsCount,
    timeOfDayPhase: input.timeOfDayPhase,
    timeBindingApplied: input.timeBindingApplied,
    configuredMealsPerDay: input.nutritionState.profile.mealsPerDay,
  });
  const verdictMode = resolveVerdictMode(evaluationScope);
  const targetsConfigured = isTargetsConfigured(input);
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
  return {
    loggedMealsCount,
    isFirstMealOfDay,
    evaluationScope,
    verdictMode,
    targetsConfigured,
    remainingBudgetRatio,
    budgetState,
    expectedRemainingMeals,
  };
};

const shouldApplyFirstMealLeniency = ({
  input,
  flags,
  foodQualitySummary,
  isFirstMealOfDay,
  loggedMealsCount,
}: {
  input: NormalizedRecommendationInput;
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
  foodQualitySummary: FoodQualitySummary;
  isFirstMealOfDay: boolean;
  loggedMealsCount: number;
}): boolean => {
  if (flags.isPastDay) return false;
  if (foodQualitySummary.totalFoodItems <= 0) return false;
  if (isFirstMealOfDay) return true;
  if (loggedMealsCount < 2) return true;
  return input.advisorTimeOfDay === "morning";
};

interface TimingFlagsInput {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  targetsConfigured: boolean;
  budgetState: BudgetState;
  waterTargetMl: number;
  isFirstMealOfDay: boolean;
  loggedMealsCount: number;
  lateMealCalories: number;
  lateMealFat: number;
}

const resolveTimingAndFlags = ({
  input,
  targetsSnapshot,
  foodQualitySummary,
  targetsConfigured,
  budgetState,
  waterTargetMl,
  isFirstMealOfDay,
  loggedMealsCount,
}: TimingFlagsInput) => {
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
  const wouldApplyFirstMealLeniency = shouldApplyFirstMealLeniency({
    input,
    flags,
    foodQualitySummary,
    isFirstMealOfDay,
    loggedMealsCount,
  });
  return {
    firstMealLocalTime,
    hoursSinceLastMeal,
    flags,
    wouldApplyFirstMealLeniency,
  };
};

const resolveLateNightAndPrecedence = ({
  input,
  targetsSnapshot,
  foodQualitySummary,
  lateMealCalories,
  lateMealFat,
  flags,
  wouldApplyFirstMealLeniency,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  lateMealCalories: number;
  lateMealFat: number;
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
  wouldApplyFirstMealLeniency: boolean;
}) => {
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
  return { lateNightCaveatActive, precedence };
};

const resolveTimingFlagsAndPrecedence = (params: TimingFlagsInput) => {
  const timing = resolveTimingAndFlags(params);
  const precedence = resolveLateNightAndPrecedence({
    input: params.input,
    targetsSnapshot: params.targetsSnapshot,
    foodQualitySummary: params.foodQualitySummary,
    lateMealCalories: params.lateMealCalories,
    lateMealFat: params.lateMealFat,
    flags: timing.flags,
    wouldApplyFirstMealLeniency: timing.wouldApplyFirstMealLeniency,
  });
  return { ...timing, ...precedence };
};

const buildBaseScoreParams = ({
  input,
  targetsSnapshot,
  foodQualitySummary,
  targetsAndMicros,
  scope,
  waterTargetMl,
  lateMealCalories,
  lateMealFat,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  targetsAndMicros: ReturnType<typeof buildTargetsAndMicroBuckets>;
  scope: ReturnType<typeof resolveStageScope>;
  waterTargetMl: number;
  lateMealCalories: number;
  lateMealFat: number;
}): Omit<ScoreBreakdownParams, "spacingPattern" | "pacingStatus"> => {
  const eveningWorkout =
    input.sportContext.hasTrainingToday &&
    input.sportContext.workoutTiming === "evening";
  const missedTraining =
    input.sportContext.adherenceStatus === "missed" &&
    Boolean(input.dayEntry?.hasTraining);
  return {
    timeOfDayPhase: input.timeOfDayPhase,
    timeOfDay: input.advisorTimeOfDay,
    timeBindingApplied: input.timeBindingApplied,
    targets: targetsSnapshot,
    budgetState: scope.budgetState,
    remainingBudgetRatio: scope.remainingBudgetRatio,
    expectedRemainingMeals: scope.expectedRemainingMeals,
    isFirstMealOfDay: scope.isFirstMealOfDay,
    lateMealCalories,
    lateMealFat,
    userGoal: input.nutritionState.profile.goal,
    eveningWorkout,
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
    missedTraining,
    hypertension: input.clinicalFlags.hypertension,
    dyslipidemia: input.clinicalFlags.dyslipidemia,
    diabetesOrIR: input.clinicalFlags.diabetesOrInsulinResistance,
  };
};

const buildRawMealTimeline = ({
  input,
  targetsSnapshot,
  scope,
  lateNightCaveatActive,
  slotAggregates,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  scope: ReturnType<typeof resolveStageScope>;
  lateNightCaveatActive: boolean;
  slotAggregates: Map<MealTime, RawTimelineSlotInput>;
}) =>
  buildMealTimeline({
    slots: Array.from(slotAggregates.values()),
    timeBindingApplied: input.timeBindingApplied,
    timeOfDayPhase: input.timeOfDayPhase,
    localTime: input.localTime,
    timezone: input.resolvedTimezone,
    caloriesTarget: targetsSnapshot.caloriesTarget,
    targetsConfigured: scope.targetsConfigured,
    budgetState: scope.budgetState,
    remainingBudgetRatio: scope.remainingBudgetRatio,
    lateNightCaveatActive,
    circadianSchedule: input.circadianSchedule,
    nightShift: input.lifestyleFlags.nightShift,
  });

const buildTimelineAndScore = ({
  input,
  targetsSnapshot,
  foodQualitySummary,
  targetsAndMicros,
  scope,
  flags,
  rawFoodImpacts,
  wouldApplyFirstMealLeniency,
  lateNightCaveatActive,
  lateMealCalories,
  lateMealFat,
  waterTargetMl,
  slotAggregates,
}: {
  input: NormalizedRecommendationInput;
  targetsSnapshot: TargetsSnapshot;
  foodQualitySummary: FoodQualitySummary;
  targetsAndMicros: ReturnType<typeof buildTargetsAndMicroBuckets>;
  scope: ReturnType<typeof resolveStageScope>;
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
  rawFoodImpacts: AnalyzedFoodImpact[];
  wouldApplyFirstMealLeniency: boolean;
  lateNightCaveatActive: boolean;
  lateMealCalories: number;
  lateMealFat: number;
  waterTargetMl: number;
  slotAggregates: Map<MealTime, RawTimelineSlotInput>;
}) => {
  const rawMealTimeline = buildRawMealTimeline({
    input,
    targetsSnapshot,
    scope,
    lateNightCaveatActive,
    slotAggregates,
  });
  const foodImpacts = attachTimelineToFoodImpacts(
    rawFoodImpacts,
    rawMealTimeline,
  );
  const suppressDayVerdict =
    wouldApplyFirstMealLeniency && !flags.isOverCalories;
  const baseScoreParams = buildBaseScoreParams({
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsAndMicros,
    scope,
    waterTargetMl,
    lateMealCalories,
    lateMealFat,
  });
  const { mealTimeline, scoreBreakdown } = computeDayFitScoreAndTimeline({
    suppressDayVerdict,
    rawMealTimeline,
    baseScoreParams,
  });
  return {
    rawMealTimeline,
    foodImpacts,
    suppressDayVerdict,
    mealTimeline,
    scoreBreakdown,
  };
};

const resolveIsEarlyInDay = ({
  input,
  flags,
}: {
  input: NormalizedRecommendationInput;
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
}): boolean => {
  if (!input.timeBindingApplied) return false;
  if (flags.isPastDay) return false;
  return (
    input.advisorTimeOfDay === "morning" ||
    input.advisorTimeOfDay === "afternoon"
  );
};

const resolveRecoveryCheckinLogged = ({
  input,
  foodQualitySummary,
}: {
  input: NormalizedRecommendationInput;
  foodQualitySummary: FoodQualitySummary;
}): boolean => {
  if (input.sleepHours !== null) return true;
  if (input.sleepQuality !== null) return true;
  if (input.lifestyleFlags.poorSleep) return true;
  if (input.lifestyleFlags.highStress) return true;
  if (input.lateCaffeine) return true;
  return foodQualitySummary.caffeineMg > 0;
};

const resolveNonMealState = ({
  input,
  foodImpacts,
  foodQualitySummary,
  caloriesConsumed,
}: {
  input: NormalizedRecommendationInput;
  foodImpacts: AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  caloriesConsumed: number;
}) => {
  const supplementsLoggedCount = foodImpacts.filter(
    (item) => item.qualityTier === "supplement",
  ).length;
  const hasRecovery = resolveRecoveryCheckinLogged({ input, foodQualitySummary });
  const hasNoMealsYet =
    foodQualitySummary.totalFoodItems === 0 || caloriesConsumed <= 0;
  const nonMealKind = classifyNonMealKind({
    hasWater: input.waterMl > 0,
    hasSupplements: supplementsLoggedCount > 0,
    hasRecovery,
  });
  return { hasNoMealsYet, nonMealKind };
};

const buildDerivedContext = ({
  input,
  flags,
  scope,
  targetsSnapshot,
  foodImpacts,
  foodQualitySummary,
  timing,
  mealTimeline,
  suppressDayVerdict,
  lateNightCaveatActive,
}: {
  input: NormalizedRecommendationInput;
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
  scope: ReturnType<typeof resolveStageScope>;
  targetsSnapshot: TargetsSnapshot;
  foodImpacts: AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  timing: ReturnType<typeof resolveTimingFlagsAndPrecedence>;
  mealTimeline: MealTimelineSummary;
  suppressDayVerdict: boolean;
  lateNightCaveatActive: boolean;
}) => {
  const isEarlyInDay = resolveIsEarlyInDay({ input, flags });
  const remaining = buildRemainingMacros(
    scope.targetsConfigured,
    targetsSnapshot,
  );
  const { sourceBasisCaveats, dataGapsSummary } = buildSourceBasisAndDataGaps({
    foodImpacts,
    foodQualitySummary,
    mealTimeline,
    targetsConfigured: scope.targetsConfigured,
    timeBindingApplied: input.timeBindingApplied,
  });
  const dailyContext = assembleDailyAdvisorContext({
    input,
    evaluationScope: scope.evaluationScope,
    verdictMode: scope.verdictMode,
    firstMealLocalTime: timing.firstMealLocalTime,
    hoursSinceLastMeal: timing.hoursSinceLastMeal,
    loggedMealsCount: scope.loggedMealsCount,
    mealTimeline,
    isFirstMealOfDay: scope.isFirstMealOfDay,
    isEarlyInDay,
    suppressDayVerdict,
    targetsConfigured: scope.targetsConfigured,
    ...remaining,
    remainingBudgetRatio: scope.remainingBudgetRatio,
    budgetState: scope.budgetState,
    expectedRemainingMeals: scope.expectedRemainingMeals,
    precedence: timing.precedence,
    dataGapsSummary,
    sourceBasisCaveats,
    lateNightCaveatActive,
  });
  return { isEarlyInDay, remaining, sourceBasisCaveats, dataGapsSummary, dailyContext };
};

const prepareMealAnalysisState = (input: NormalizedRecommendationInput) => {
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    input.nutritionState.profile.mealsPerDay,
    input.nutritionState.profile.mainMealOrder,
  );
  const agg = aggregateMealsAndImpacts(input, configuredMainSlots);
  const { lateMealCalories, lateMealFat } = resolveLateMealTotals({
    agg,
    input,
  });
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
  const scope = resolveStageScope({
    input,
    agg,
    configuredMainSlots,
    targetsSnapshot,
  });
  return {
    configuredMainSlots,
    agg,
    lateMealCalories,
    lateMealFat,
    foodQualitySummary,
    historyInsights,
    targetsAndMicros,
    targetsSnapshot,
    waterTargetMl,
    caffeineLimitMg,
    scope,
  };
};

const assembleMealAnalysisStage = ({
  state,
  timing,
  input,
  timeline,
  derived,
  nonMealState,
}: {
  input: NormalizedRecommendationInput;
  state: ReturnType<typeof prepareMealAnalysisState>;
  timing: ReturnType<typeof resolveTimingFlagsAndPrecedence>;
  timeline: ReturnType<typeof buildTimelineAndScore>;
  derived: ReturnType<typeof buildDerivedContext>;
  nonMealState: ReturnType<typeof resolveNonMealState>;
}): StageContext => {
  const {
    configuredMainSlots,
    agg,
    lateMealCalories,
    lateMealFat,
    foodQualitySummary,
    historyInsights,
    targetsAndMicros,
    targetsSnapshot,
    waterTargetMl,
    caffeineLimitMg,
    scope,
  } = state;
  return {
    ...buildStageCoreFields({
      input,
      agg,
      foodImpacts: timeline.foodImpacts,
      foodQualitySummary,
      historyInsights,
      targetsSnapshot,
      lateMealCalories,
      lateMealFat,
      configuredMainSlots,
    }),
    ...buildStageScopeFields({
      scope,
      remaining: derived.remaining,
      waterTargetMl,
      caffeineLimitMg,
      isEarlyInDay: derived.isEarlyInDay,
      isPastDay: timing.flags.isPastDay,
    }),
    ...buildStageThresholdFields({
      flags: timing.flags,
      lateNightCaveatActive: timing.lateNightCaveatActive,
      suppressDayVerdict: timeline.suppressDayVerdict,
      hasNoMealsYet: nonMealState.hasNoMealsYet,
      nonMealKind: nonMealState.nonMealKind,
    }),
    ...buildStageTimelineFields({
      targetsAndMicros,
      mealTimeline: timeline.mealTimeline,
      scoreBreakdown: timeline.scoreBreakdown,
    }),
    ...buildStageTailFields({
      dailyContext: derived.dailyContext,
      precedence: timing.precedence,
      dataGapsSummary: derived.dataGapsSummary,
      sourceBasisCaveats: derived.sourceBasisCaveats,
    }),
  };
};

export const runMealAnalysisStage = (
  input: NormalizedRecommendationInput,
): StageContext => {
  const state = prepareMealAnalysisState(input);
  const { agg, foodQualitySummary, targetsAndMicros, targetsSnapshot, scope } =
    state;
  const timing = resolveTimingFlagsAndPrecedence({
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsConfigured: scope.targetsConfigured,
    budgetState: scope.budgetState,
    waterTargetMl: state.waterTargetMl,
    isFirstMealOfDay: scope.isFirstMealOfDay,
    loggedMealsCount: scope.loggedMealsCount,
    lateMealCalories: state.lateMealCalories,
    lateMealFat: state.lateMealFat,
  });
  const timeline = buildTimelineAndScore({
    input,
    targetsSnapshot,
    foodQualitySummary,
    targetsAndMicros,
    scope,
    flags: timing.flags,
    rawFoodImpacts: agg.foodImpacts,
    wouldApplyFirstMealLeniency: timing.wouldApplyFirstMealLeniency,
    lateNightCaveatActive: timing.lateNightCaveatActive,
    lateMealCalories: state.lateMealCalories,
    lateMealFat: state.lateMealFat,
    waterTargetMl: state.waterTargetMl,
    slotAggregates: agg.slotAggregates,
  });
  const derived = buildDerivedContext({
    input,
    flags: timing.flags,
    scope,
    targetsSnapshot,
    foodImpacts: timeline.foodImpacts,
    foodQualitySummary,
    timing,
    mealTimeline: timeline.mealTimeline,
    suppressDayVerdict: timeline.suppressDayVerdict,
    lateNightCaveatActive: timing.lateNightCaveatActive,
  });
  const nonMealState = resolveNonMealState({
    input,
    foodImpacts: timeline.foodImpacts,
    foodQualitySummary,
    caloriesConsumed: agg.caloriesConsumed,
  });
  return assembleMealAnalysisStage({
    input,
    state,
    timing,
    timeline,
    derived,
    nonMealState,
  });
};

const buildStageCoreFields = ({
  input,
  agg,
  foodImpacts,
  foodQualitySummary,
  historyInsights,
  targetsSnapshot,
  lateMealCalories,
  lateMealFat,
  configuredMainSlots,
}: {
  input: NormalizedRecommendationInput;
  agg: MealAggregationResult;
  foodImpacts: AnalyzedFoodImpact[];
  foodQualitySummary: FoodQualitySummary;
  historyInsights: FoodHistoryInsights;
  targetsSnapshot: TargetsSnapshot;
  lateMealCalories: number;
  lateMealFat: number;
  configuredMainSlots: MealTime[];
}) => ({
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
});

const buildStageScopeFields = ({
  scope,
  remaining,
  waterTargetMl,
  caffeineLimitMg,
  isEarlyInDay,
  isPastDay,
}: {
  scope: ReturnType<typeof resolveStageScope>;
  remaining: ReturnType<typeof buildRemainingMacros>;
  waterTargetMl: number;
  caffeineLimitMg: number;
  isEarlyInDay: boolean;
  isPastDay: boolean;
}) => ({
  loggedMealsCount: scope.loggedMealsCount,
  isFirstMealOfDay: scope.isFirstMealOfDay,
  isEarlyInDay,
  isPastDay,
  evaluationScope: scope.evaluationScope,
  verdictMode: scope.verdictMode,
  targetsConfigured: scope.targetsConfigured,
  remainingBudgetRatio: scope.remainingBudgetRatio,
  budgetState: scope.budgetState,
  expectedRemainingMeals: scope.expectedRemainingMeals,
  ...remaining,
  waterTargetMl,
  caffeineLimitMg,
});

const buildStageThresholdFields = ({
  flags,
  lateNightCaveatActive,
  suppressDayVerdict,
  hasNoMealsYet,
  nonMealKind,
}: {
  flags: ReturnType<typeof evaluateDailyThresholdFlags>;
  lateNightCaveatActive: boolean;
  suppressDayVerdict: boolean;
  hasNoMealsYet: boolean;
  nonMealKind: NonMealKind;
}) => ({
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
  hasNoMealsYet,
  nonMealKind,
});

const buildStageTimelineFields = ({
  targetsAndMicros,
  mealTimeline,
  scoreBreakdown,
}: {
  targetsAndMicros: ReturnType<typeof buildTargetsAndMicroBuckets>;
  mealTimeline: MealTimelineSummary;
  scoreBreakdown: ScoreBreakdown;
}) => ({
  microCriticalLow: targetsAndMicros.microCriticalLow,
  microAttentionLow: targetsAndMicros.microAttentionLow,
  microHigh: targetsAndMicros.microHigh,
  mealTimeline,
  scoreBreakdown,
});

const buildStageTailFields = ({
  dailyContext,
  precedence,
  dataGapsSummary,
  sourceBasisCaveats,
}: {
  dailyContext: DailyAdvisorContext;
  precedence: ReturnType<typeof resolveConflictPrecedence>;
  dataGapsSummary: DataGapSummary;
  sourceBasisCaveats: SourceBasisCaveat[];
}) => ({
  dailyContext,
  appliedConflictPrecedence: precedence.appliedConflictPrecedence,
  appliedPrecedenceOrder: precedence.appliedPrecedenceOrder,
  initialSuppressedCaveats: precedence.suppressedCaveats,
  dataGapsSummary,
  sourceBasisCaveats,
});
