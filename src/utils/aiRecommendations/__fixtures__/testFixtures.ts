import i18n from "@/src/i18n";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { IntegratedNutritionPlan, NutritionSystemState } from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";
import {
  localizeAIRecommendation,
  type AIRecommendation,
  type FoodReferenceLookupProvider,
  type StructuredAIRecommendation,
  type TranslateFn,
} from "@/src/utils/aiRecommendations";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";

export type TestFoodOverrides = Partial<Food> & {
  ingredients_text?: string;
  additionalNutrients?: { id: number; amount: number }[];
};

export interface TestInputOptions {
  date?: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  meals?: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  waterMl?: number;
  foodHistory?: FoodLogHistoryEntry[];
  mutateState?: (state: NutritionSystemState) => void;
  referenceLookup?: FoodReferenceLookupProvider;
}

export const createEmptyTestMeals = (): Record<MealTime, Food[]> =>
  createEmptyMealsByTime<Food>();

export const makeTestFood = (
  overrides: TestFoodOverrides,
  defaultWweiaCategory = 11,
): Food => ({
  id: overrides.id ?? `food-${Math.random().toString(36).slice(2, 7)}`,
  name: overrides.name ?? "Sample Food",
  name_en: overrides.name_en ?? overrides.name ?? "Sample Food",
  name_ar: overrides.name_ar ?? "طعام تجريبي",
  foodName: overrides.foodName ?? overrides.name ?? "Sample Food",
  food_code: overrides.food_code ?? "1",
  category_description: overrides.category_description ?? "",
  main_food_description:
    overrides.main_food_description ?? overrides.name ?? "Sample Food",
  highResImage: overrides.highResImage ?? "",
  imageName: overrides.imageName ?? "",
  lowResImage: overrides.lowResImage ?? "",
  carbohydrate: overrides.carbohydrate ?? 10,
  protein: overrides.protein ?? 10,
  total_fat: overrides.total_fat ?? 3,
  fatty_acids: overrides.fatty_acids ?? 1,
  cholesterol: overrides.cholesterol ?? 0,
  energy: overrides.energy ?? 120,
  sugars_total: overrides.sugars_total ?? 1,
  fiber_total: overrides.fiber_total ?? 2,
  sodium: overrides.sodium ?? 50,
  potassium: overrides.potassium ?? 250,
  calcium: overrides.calcium ?? 40,
  iron: overrides.iron ?? 1.2,
  magnesium: overrides.magnesium ?? 20,
  phosphorus: overrides.phosphorus ?? 40,
  selenium: overrides.selenium ?? 5,
  zinc: overrides.zinc ?? 0.5,
  vitamin_a: overrides.vitamin_a ?? 0,
  vitamin_b_12: overrides.vitamin_b_12 ?? 0,
  vitamin_c: overrides.vitamin_c ?? 8,
  vitamin_d: overrides.vitamin_d ?? 0,
  vitamin_e: overrides.vitamin_e ?? 0,
  vitamin_k: overrides.vitamin_k ?? 0,
  water: overrides.water ?? 50,
  caffeine: overrides.caffeine ?? 0,
  alcohol: overrides.alcohol ?? 0,
  wweia_category_number: overrides.wweia_category_number ?? defaultWweiaCategory,
  category_id: overrides.category_id,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

export const buildTestRecommendationInput = (options: TestInputOptions = {}) => {
  const date = options.date ?? "2026-12-18";
  const now = options.now === undefined ? new Date(`${date}T13:30:00`) : options.now;
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  options.mutateState?.(state);
  const plan: IntegratedNutritionPlan = computeIntegratedNutritionPlan(state);
  const waterMl = options.waterMl ?? 1200;
  const microAnalysis = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });

  return {
    date,
    now,
    timezone: options.timezone,
    timeVerified: options.timeVerified,
    meals: options.meals ?? createEmptyTestMeals(),
    mealTimestamps: options.mealTimestamps,
    waterMl,
    foodHistory: options.foodHistory ?? [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: microAnalysis,
    dailyLogs: [],
    referenceLookup: options.referenceLookup,
  };
};

export const makeFixedTranslator = (lang: "en" | "ar"): TranslateFn => {
  const fixed = i18n.getFixedT(lang);
  return (key, options) => (options ? String(fixed(key, options)) : String(fixed(key)));
};

export const localizeForTest = (
  structured: StructuredAIRecommendation,
  lang: "en" | "ar",
): AIRecommendation =>
  localizeAIRecommendation(structured, makeFixedTranslator(lang), lang);

export const assertNoLocalizationLeaks = (values: readonly string[]): void => {
  for (const str of values) {
    expect(str).not.toMatch(/\{\{[^{}]*\}\}/);
    expect(str).not.toContain("aiRecommendation.");
  }
};

export const collectLocalizedCopyStrings = (localized: AIRecommendation): string[] => [
  localized.comments,
  localized.suggestions,
  localized.historySummary,
  ...localized.activeScenarios.map((s) => s.title),
  ...localized.recommendations.flatMap((r) => [r.title, r.body, r.actionTip]),
  ...localized.foodImpacts.flatMap((f) => [
    f.name,
    f.lookupNote,
    f.personalImpact,
    ...f.qualityReasons,
  ]),
];
