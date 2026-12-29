import { MealTime, type Food } from "@/src/screens/home/types";
import type {
  IntegratedNutritionPlan,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type {
  RecommendationEngineInput,
  StructuredAIRecommendation,
} from "@/src/utils/aiRecommendations/types";

export type ScenarioInputOptions = {
  date?: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  meals?: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  waterMl?: number;
  foodHistory?: FoodLogHistoryEntry[];
  liveMealContext?: RecommendationEngineInput["liveMealContext"];
  omitDailyLogs?: boolean;
  referenceLookup?: RecommendationEngineInput["referenceLookup"];
};

export type ScenarioEntry = [
  string,
  () => RecommendationEngineInput,
  string?,
];

export const FIXED_DATE = "2026-12-18";

export const makeFood = (overrides: Partial<Food>): Food => ({
  id: overrides.id ?? "food-fixed-1",
  name: overrides.name ?? "Grilled Chicken",
  name_en: overrides.name_en ?? overrides.name ?? "Grilled Chicken",
  name_ar: overrides.name_ar ?? "دجاج مشوي",
  foodName: overrides.foodName ?? overrides.name ?? "Grilled Chicken",
  food_code: overrides.food_code ?? "1",
  category_description: overrides.category_description ?? "",
  main_food_description:
    overrides.main_food_description ?? overrides.name ?? "Grilled Chicken",
  highResImage: "",
  imageName: "",
  lowResImage: "",
  carbohydrate: overrides.carbohydrate ?? 10,
  protein: overrides.protein ?? 25,
  total_fat: overrides.total_fat ?? 6,
  fatty_acids: overrides.fatty_acids ?? 1.5,
  cholesterol: overrides.cholesterol ?? 50,
  energy: overrides.energy ?? 220,
  sugars_total: overrides.sugars_total ?? 1,
  fiber_total: overrides.fiber_total ?? 2,
  sodium: overrides.sodium ?? 180,
  potassium: overrides.potassium ?? 350,
  calcium: overrides.calcium ?? 40,
  iron: overrides.iron ?? 1.2,
  magnesium: overrides.magnesium ?? 30,
  phosphorus: overrides.phosphorus ?? 120,
  selenium: overrides.selenium ?? 15,
  zinc: overrides.zinc ?? 1.2,
  vitamin_a: overrides.vitamin_a ?? 20,
  vitamin_b_12: overrides.vitamin_b_12 ?? 0.4,
  vitamin_c: overrides.vitamin_c ?? 5,
  vitamin_d: overrides.vitamin_d ?? 0.5,
  vitamin_e: overrides.vitamin_e ?? 0.3,
  vitamin_k: overrides.vitamin_k ?? 5,
  water: overrides.water ?? 60,
  caffeine: overrides.caffeine ?? 0,
  alcohol: overrides.alcohol ?? 0,
  wweia_category_number: overrides.wweia_category_number ?? 11,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

export const emptyMeals = (): Record<MealTime, Food[]> =>
  createEmptyMealsByTime<Food>();

const pickOverride = <K extends keyof ScenarioInputOptions>(
  overrides: ScenarioInputOptions | undefined,
  key: K,
  fallback: ScenarioInputOptions[K],
): ScenarioInputOptions[K] =>
  overrides && key in overrides ? overrides[key] : fallback;

const pickRequiredOverride = <K extends "meals" | "foodHistory">(
  overrides: ScenarioInputOptions | undefined,
  key: K,
  fallback: NonNullable<ScenarioInputOptions[K]>,
): NonNullable<ScenarioInputOptions[K]> =>
  (overrides?.[key] ?? fallback) as NonNullable<ScenarioInputOptions[K]>;

const buildStateAndPlan = (
  date: string,
  mutateState?: (state: NutritionSystemState) => void,
): { state: NutritionSystemState; plan: IntegratedNutritionPlan } => {
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  if (mutateState) mutateState(state);
  return { state, plan: computeIntegratedNutritionPlan(state) };
};

const buildBaseInput = (params: {
  date: string;
  now: Date | null | undefined;
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  microAnalysis: ReturnType<typeof analyzeMicronutrients>;
  waterMl: number;
  overrides?: ScenarioInputOptions;
}): RecommendationEngineInput => {
  const overrides = params.overrides;
  const base: RecommendationEngineInput = {
    date: params.date,
    now: params.now,
    timezone: pickOverride(overrides, "timezone", "UTC"),
    timeVerified: pickOverride(overrides, "timeVerified", true),
    meals: pickRequiredOverride(overrides, "meals", emptyMeals()),
    mealTimestamps: overrides?.mealTimestamps,
    waterMl: params.waterMl,
    foodHistory: pickRequiredOverride(overrides, "foodHistory", []),
    nutritionState: params.state,
    nutritionPlan: params.plan,
    micronutrientAnalysis: params.microAnalysis,
    liveMealContext: overrides?.liveMealContext,
    referenceLookup: overrides?.referenceLookup,
  };
  if (overrides?.omitDailyLogs !== true) {
    base.dailyLogs = [];
  }
  return base;
};

export const buildInput = (
  mutateState?: (state: NutritionSystemState) => void,
  overrides?: ScenarioInputOptions,
): RecommendationEngineInput => {
  const date = overrides?.date ?? FIXED_DATE;
  const now = pickOverride(overrides, "now", new Date(`${date}T13:30:00Z`));
  const { state, plan } = buildStateAndPlan(date, mutateState);
  const waterMl = overrides?.waterMl ?? 1200;
  const microAnalysis = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });
  return buildBaseInput({
    date,
    now,
    state,
    plan,
    microAnalysis,
    waterMl,
    overrides,
  });
};

const extractDailyContextSummary = (rec: StructuredAIRecommendation) => ({
  evaluationScope: rec.dailyContext.evaluationScope,
  verdictMode: rec.dailyContext.verdictMode,
  timeBindingApplied: rec.dailyContext.timeBindingApplied,
  timeBasis: rec.dailyContext.timeBasis,
  timeOfDay: rec.dailyContext.timeOfDay,
  localTime: rec.dailyContext.localTime,
  timezone: rec.dailyContext.timezone,
  loggedMealsCount: rec.dailyContext.loggedMealsCount,
  isFirstMealOfDay: rec.dailyContext.isFirstMealOfDay,
  isEarlyInDay: rec.dailyContext.isEarlyInDay,
  suppressDayVerdict: rec.dailyContext.suppressDayVerdict,
  targetsConfigured: rec.dailyContext.targetsConfigured,
  remainingCalories: rec.dailyContext.remainingCalories,
  remainingMacros: rec.dailyContext.remainingMacros,
  remainingBudgetRatio: rec.dailyContext.remainingBudgetRatio,
  budgetState: rec.dailyContext.budgetState,
  expectedRemainingMeals: rec.dailyContext.expectedRemainingMeals,
  appliedConflictPrecedence: rec.dailyContext.appliedConflictPrecedence,
  appliedPrecedenceOrder: rec.dailyContext.appliedPrecedenceOrder,
  suppressedCaveats: rec.dailyContext.suppressedCaveats,
  dataGapsSummary: rec.dailyContext.dataGapsSummary,
  sourceBasisCaveats: rec.dailyContext.sourceBasisCaveats,
  signalCounts: rec.dailyContext.signalCounts,
  stateFlags: rec.dailyContext.stateFlags,
  unmappedInputs: rec.dailyContext.unmappedInputs,
  pacingStatus: rec.dailyContext.mealTimeline.pacingStatus,
  spacingPattern: rec.dailyContext.mealTimeline.spacingPattern,
  dayFitDelta: rec.dailyContext.mealTimeline.dayFitDelta,
  dayFitAdjusted: rec.dailyContext.mealTimeline.dayFitAdjusted,
});

const extractDiagnosticsSummary = (rec: StructuredAIRecommendation) => ({
  evaluationScope: rec.diagnostics.evaluationScope,
  verdictMode: rec.diagnostics.verdictMode,
  timeBindingApplied: rec.diagnostics.timeBindingApplied,
  budgetState: rec.diagnostics.budgetState,
  groundingStatus: rec.diagnostics.groundingStatus,
  lookupFailureCount: rec.diagnostics.lookupFailureCount,
  unverifiedItemsCount: rec.diagnostics.unverifiedItemsCount,
  conflictPrecedence: rec.diagnostics.conflictPrecedence,
  appliedPrecedenceOrder: rec.diagnostics.appliedPrecedenceOrder,
  dayFitDelta: rec.diagnostics.dayFitDelta,
  unmappedInputs: rec.diagnostics.unmappedInputs,
  surfaceScope: rec.diagnostics.surfaceScope,
});

export const extractComparableProjection = (
  rec: StructuredAIRecommendation,
) => ({
  date: rec.date,
  dayOfWeek: rec.dayOfWeek,
  timeOfDayPhase: rec.timeOfDayPhase,
  evaluationScope: rec.evaluationScope,
  schemaVersion: rec.schemaVersion,
  taxonomyVersion: rec.taxonomyVersion,
  rulesetVersion: rec.rulesetVersion,
  goal: rec.goal,
  healthinessPoint: rec["healthiness-point"],
  scoreBreakdown: rec.scoreBreakdown,
  commentsRef: rec.commentsRef,
  sequenceFactRef: rec.sequenceFactRef,
  suggestionsRef: rec.suggestionsRef,
  extraCommentRefs: rec.extraCommentRefs,
  activeScenarios: rec.activeScenarios,
  recommendations: rec.recommendations,
  targetsSnapshot: rec.targetsSnapshot,
  inputsActiveCount: rec.inputsActiveCount,
  foodQualitySummary: rec.foodQualitySummary,
  foodImpactTimeline: rec.foodImpacts.map((fi) => ({
    id: fi.id,
    mealTime: fi.mealTime,
    qualityTier: fi.qualityTier,
    mealSequenceIndex: fi.mealSequenceIndex,
    timestampLocal: fi.timestampLocal,
    personalImpact: fi.personalImpact,
  })),
  dailyContextSummary: extractDailyContextSummary(rec),
  diagnosticsSummary: extractDiagnosticsSummary(rec),
  stateSummary: rec.stateSummary,
  historyInsights: rec.historyInsights,
  liveMealContext: rec.liveMealContext,
});
