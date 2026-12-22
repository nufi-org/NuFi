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
  clearReferenceLookupCache,
  generateStructuredAIRecommendation,
  getReferenceLookupCacheSize,
  localizeAIRecommendation,
  lookupFoodClassification,
  REF_FAO_NOVA_2019,
  REF_FAO_WHO,
  resolveWithExternalLookupCache,
  type FoodReferenceLookupProvider,
} from "@/src/utils/aiRecommendations";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/src/storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => store.get(key)),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn((key: string) => {
        store.delete(key);
      }),
    },
  };
});

type TestFoodOverrides = Partial<Food> & {
  ingredients_text?: string;
  additionalNutrients?: { id: number; amount: number }[];
};

const makeFood = (overrides: TestFoodOverrides): Food => ({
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
  wweia_category_number: overrides.wweia_category_number ?? 0,
  category_id: overrides.category_id,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

const buildInput = (
  meals: Record<MealTime, Food[]>,
  options?: {
    date?: string;
    now?: Date | null;
    timezone?: string | null;
    timeVerified?: boolean;
    mealTimestamps?: Partial<Record<MealTime, string>>;
    waterMl?: number;
    mutateState?: (state: NutritionSystemState) => void;
    referenceLookup?: FoodReferenceLookupProvider;
  },
) => {
  const date = options?.date ?? "2026-12-18";
  const now =
    options?.now === undefined ? new Date(`${date}T08:00:00`) : options.now;
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  options?.mutateState?.(state);
  const plan: IntegratedNutritionPlan = computeIntegratedNutritionPlan(state);
  const waterMl = options?.waterMl ?? 400;
  const microAnalysis = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });

  return {
    date,
    now,
    timezone: options?.timezone,
    timeVerified: options?.timeVerified,
    meals,
    mealTimestamps: options?.mealTimestamps,
    waterMl,
    foodHistory: [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: microAnalysis,
    dailyLogs: [],
    referenceLookup: options?.referenceLookup,
  };
};

describe("Lookup-First Food Reference & Time-Aware Advisor Guardrails", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });
  it("classifies plain cottage cheese as context_dependent NOVA 3 (FAO 2019), not ultra-processed, with positives", () => {
    const cottage = makeFood({
      id: "cottage-plain",
      name: "Plain Cottage Cheese",
      name_en: "Plain Cottage Cheese",
      name_ar: "جبن قريش سادة",
      category_id: 1,
      energy: 180,
      protein: 22,
      carbohydrate: 6,
      total_fat: 8,
      fatty_acids: 4,
      sodium: 480,
      calcium: 160,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Breakfast] = [cottage];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, { now: new Date("2026-12-18T19:30:00") }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "cottage-plain")!;

    expect(impact.lookupStatus).toBe("context_dependent");
    expect(impact.novaGroup).toBe(3);
    expect(impact.lookupSource).toBe(REF_FAO_NOVA_2019);
    expect(impact.qualityTier).toBe("context_dependent");
    expect(impact.qualityTier).not.toBe("ultra_processed_limit");
    expect(impact.impactTone).toBe("positive");
    expect(impact.positiveHighlightRefs.some((r) => r.key.includes("protein") || r.key.includes("leanProtein"))).toBe(true);
    expect(impact.positiveHighlightRefs.some((r) => r.key.includes("calciumSupport"))).toBe(true);
    expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
    expect(rec.foodQualitySummary.contextDependentCount).toBe(1);
    expect(rec.foodQualitySummary.processedCaloriesPct).toBe(0);
    expect(rec.foodQualitySummary.moderateCaloriesPct).toBe(100);
    expect(
      rec.foodQualitySummary.wholeCaloriesPct +
        rec.foodQualitySummary.moderateCaloriesPct +
        rec.foodQualitySummary.processedCaloriesPct +
        rec.foodQualitySummary.unverifiedCaloriesPct,
    ).toBe(100);
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);
  });

  it("flags cottage cheese as NOVA 4 only when industrial additives are present in ingredients", () => {
    const result = lookupFoodClassification({
      name: "Commercial Cottage Cheese",
      categoryId: 26,
      ingredientsText: "Cultured milk, modified starch, guar gum, artificial flavor",
    });
    expect(result.lookupStatus).toBe("verified");
    expect(result.novaGroup).toBe(4);
    expect(result.sourceName).toBe(REF_FAO_NOVA_2019);
  });

  it("distinguishes homemade fried potatoes from industrial fast-food fries and separates oil note", () => {
    const homemadeFries = makeFood({
      id: "fries-home",
      name: "Homemade Fried Potatoes",
      name_en: "Homemade Fried Potatoes",
      name_ar: "بطاطس مقلية بيتي",
      category_id: 11,
      energy: 310,
      protein: 4,
      carbohydrate: 42,
      total_fat: 14,
      fatty_acids: 2,
      potassium: 520,
      sodium: 210,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [homemadeFries];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, { now: new Date("2026-12-18T14:00:00") }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "fries-home")!;

    expect(impact.lookupStatus).toBe("verified");
    expect(impact.novaGroup).toBe(1);
    expect(impact.lookupSource).toBe(REF_FAO_WHO);
    expect(impact.qualityTier).toBe("balanced_moderate");
    expect(impact.qualityTier).not.toBe("ultra_processed_limit");
    expect(impact.cookingAndNutrientNoteRefs.some((r) => r.key.includes("homemadeFryingFatNote"))).toBe(true);
    expect(impact.positiveHighlightRefs.some((r) => r.key.includes("potassiumRich") || r.key.includes("wholeBaseEnergy"))).toBe(true);
    expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);

    // Industrial/fast-food fries (category 21) remain verified NOVA 4
    const fastFoodFries = lookupFoodClassification({
      name: "Fast Food French Fries",
      categoryId: 21,
    });
    expect(fastFoodFries.lookupStatus).toBe("verified");
    expect(fastFoodFries.novaGroup).toBe(4);
  });

  it("preserves nuance for unspecified fried potatoes without forcing ultra-processed classification", () => {
    const unspecifiedFries = makeFood({
      id: "fries-unspecified",
      name: "بطاطس مقلية",
      name_en: "Fried Potatoes",
      name_ar: "بطاطس مقلية",
      category_id: 11,
      energy: 340,
      protein: 4,
      carbohydrate: 46,
      total_fat: 16,
      fatty_acids: 3,
      potassium: 480,
      sodium: 290,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [unspecifiedFries];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, { now: new Date("2026-12-18T14:00:00") }),
      "ar",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "fries-unspecified")!;

    expect(impact.lookupStatus).toBe("context_dependent");
    expect(impact.novaGroup).toBeNull();
    expect(impact.qualityTier).toBe("context_dependent");
    expect(impact.qualityTier).not.toBe("ultra_processed_limit");
    expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);
  });

  it("returns unverified_lookup with null novaGroup and null sourceName for unknown foods (no fabricated citations)", () => {
    const mysteryFood = makeFood({
      id: "mystery-1",
      name: "Zyxq Mystery Dish",
      name_en: "Zyxq Mystery Dish",
      name_ar: "طبق غامض غير معروف",
      category_id: undefined,
      wweia_category_number: 0,
      energy: 250,
      protein: 8,
      carbohydrate: 30,
      total_fat: 10,
      sodium: 220,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [mysteryFood];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, { now: new Date("2026-12-18T19:00:00") }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "mystery-1")!;

    expect(impact.lookupStatus).toBe("unverified_lookup");
    expect(impact.novaGroup).toBeNull();
    expect(impact.lookupSource).toBeNull();
    expect(impact.qualityTier).toBe("unverified");
    expect(rec.foodQualitySummary.unverifiedCount).toBe(1);
    expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
    expect(rec.foodQualitySummary.processedCaloriesPct).toBe(0);
    expect(rec.foodQualitySummary.unverifiedCaloriesPct).toBe(100);
    expect(
      rec.foodQualitySummary.wholeCaloriesPct +
        rec.foodQualitySummary.moderateCaloriesPct +
        rec.foodQualitySummary.processedCaloriesPct +
        rec.foodQualitySummary.unverifiedCaloriesPct,
    ).toBe(100);
  });

  it("supports an injected external referenceLookup provider hook", () => {
    const food = makeFood({
      id: "ext-1",
      name: "Custom Branded Item",
      name_en: "Custom Branded Item",
      category_id: undefined,
      wweia_category_number: 0,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [food];

    const mockProvider: FoodReferenceLookupProvider = () => ({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: "USDA FoodData Central #123456",
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      cookingMethodFlag: null,
    });

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T19:00:00"),
        referenceLookup: mockProvider,
      }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "ext-1")!;
    expect(impact.lookupStatus).toBe("verified");
    expect(impact.novaGroup).toBe(1);
    expect(impact.lookupSource).toBe("USDA FoodData Central #123456");
    expect(impact.qualityTier).toBe("whole_nutrient_dense");
  });

  it("suppresses final day verdicts on the first morning meal and frames remaining targets cleanly in EN and AR", () => {
    const breakfast = makeFood({
      id: "eggs-1",
      name: "Boiled Eggs",
      name_en: "Boiled Eggs",
      name_ar: "بيض مسلوق",
      category_id: 1,
      energy: 155,
      protein: 13,
      carbohydrate: 1,
      total_fat: 11,
      fatty_acids: 3.3,
      sodium: 124,
    });
    const morningMeals = createEmptyMealsByTime<Food>();
    morningMeals[MealTime.Breakfast] = [breakfast];

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(morningMeals, { now: new Date("2026-12-18T08:00:00") }),
        lang,
      );

      expect(rec.dailyContext.localTime).toBe("08:00");
      expect(rec.dailyContext.timeOfDay).toBe("morning");
      expect(rec.dailyContext.loggedMealsCount).toBe(1);
      expect(rec.dailyContext.isFirstMealOfDay).toBe(true);
      expect(rec.dailyContext.isEarlyInDay).toBe(true);
      expect(rec.dailyContext.suppressDayVerdict).toBe(true);
      expect(rec.dailyContext.remainingCalories).toBeGreaterThan(0);
      expect(rec.scoreBreakdown.overall).toBeNull();
      expect(rec.scoreBreakdown.macroAlignment).toBeNull();
      expect(rec["healthiness-point"]).toBeNull();
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.earlyDayMealFocus");

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      expect(localized.comments).not.toMatch(/\{\{.*?\}\}/);
      expect(localized.comments).not.toContain("aiRecommendation.");
      expect(localized.foodImpacts[0].lookupNote).not.toMatch(/\{\{.*?\}\}/);
      expect(localized.foodImpacts[0].lookupNote).not.toContain("aiRecommendation.");
    }

    // With 2 distinct meals logged in the evening, day verdict scoring is enabled again
    const twoMeals = createEmptyMealsByTime<Food>();
    twoMeals[MealTime.Breakfast] = [breakfast];
    twoMeals[MealTime.Dinner] = [
      makeFood({
        id: "salmon-dinner",
        name: "Wild Baked Salmon",
        name_en: "Wild Baked Salmon",
        category_id: 15,
        energy: 320,
        protein: 36,
        carbohydrate: 0,
        total_fat: 18,
      }),
    ];
    const eveningRec = generateStructuredAIRecommendation(
      buildInput(twoMeals, { now: new Date("2026-12-18T19:30:00"), waterMl: 1800 }),
      "en",
    );
    expect(eveningRec.dailyContext.timeOfDay).toBe("evening");
    expect(eveningRec.dailyContext.loggedMealsCount).toBe(2);
    expect(eveningRec.dailyContext.suppressDayVerdict).toBe(false);
    expect(typeof eveningRec.scoreBreakdown.overall).toBe("number");
    expect(typeof eveningRec["healthiness-point"]).toBe("number");
  });

  it("(a) differentiates identical heavy high-fat meal at 09:00 vs 23:00 and spares light late-night snacks", () => {
    const heavySteakPlate = makeFood({
      id: "heavy-steak",
      name: "Ribeye Steak & Butter Mash",
      name_en: "Ribeye Steak & Butter Mash",
      category_id: 13,
      energy: 950,
      protein: 52,
      carbohydrate: 58,
      total_fat: 48,
      fatty_acids: 18,
      sodium: 780,
    });

    const morningMeals = createEmptyMealsByTime<Food>();
    morningMeals[MealTime.Breakfast] = [heavySteakPlate];
    const rec9am = generateStructuredAIRecommendation(
      buildInput(morningMeals, {
        now: new Date("2026-12-18T09:00:00"),
        waterMl: 1200,
      }),
      "en",
    );

    const nightMeals = createEmptyMealsByTime<Food>();
    nightMeals[MealTime.Dinner] = [heavySteakPlate];
    const rec11pm = generateStructuredAIRecommendation(
      buildInput(nightMeals, {
        now: new Date("2026-12-18T23:00:00"),
        waterMl: 1200,
      }),
      "en",
    );

    expect(rec9am.dailyContext.timeOfDay).toBe("morning");
    expect(rec9am.dailyContext.timeBindingApplied).toBe(true);
    expect(rec9am.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
    expect(rec9am.activeScenarios.some((s) => s.id === "late_heavy_meal")).toBe(false);

    expect(rec11pm.dailyContext.timeOfDay).toBe("late_night");
    expect(rec11pm.dailyContext.timeBindingApplied).toBe(true);
    expect(rec11pm.recommendations.some((r) => r.id === "late_night_circadian")).toBe(true);
    expect(rec11pm.activeScenarios.some((s) => s.id === "late_heavy_meal")).toBe(true);
    expect(rec11pm.dailyContext.appliedConflictPrecedence).toContain(
      "late_night_caveat > first_meal_leniency",
    );
    expect(rec11pm.dailyContext.suppressDayVerdict).toBe(true);
    expect(rec11pm.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      rec9am.scoreBreakdown.recoveryAndTiming!,
    );

    // A light low-fat snack at 23:00 must NOT falsely trigger late_night_circadian
    const lightSnack = makeFood({
      id: "light-yogurt",
      name: "Plain Yogurt",
      name_en: "Plain Yogurt",
      category_id: 1,
      energy: 140,
      protein: 14,
      carbohydrate: 12,
      total_fat: 3,
      fatty_acids: 1.5,
      sodium: 70,
    });
    const lightNightMeals = createEmptyMealsByTime<Food>();
    lightNightMeals[MealTime.Dinner] = [lightSnack];
    const recLightNight = generateStructuredAIRecommendation(
      buildInput(lightNightMeals, {
        now: new Date("2026-12-18T23:00:00"),
        waterMl: 1800,
      }),
      "en",
    );
    expect(recLightNight.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
    expect(recLightNight.scoreBreakdown.recoveryAndTiming).toBe(
      rec9am.scoreBreakdown.recoveryAndTiming,
    );
  });

  it("(b) treats a 15:00 late first meal with remaining budget as late_first_meal_pacing instead of skipped breakfast", () => {
    const firstLunch = makeFood({
      id: "late-first-chicken",
      name: "Grilled Chicken Salad Bowl",
      name_en: "Grilled Chicken Salad Bowl",
      category_id: 5,
      energy: 520,
      protein: 45,
      carbohydrate: 36,
      total_fat: 18,
      fiber_total: 7,
      sodium: 340,
      loggedAt: "2026-12-18T14:30:00",
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [firstLunch];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T15:00:00"),
        waterMl: 1100,
      }),
      "en",
    );

    expect(rec.dailyContext.loggedMealsCount).toBe(1);
    expect(rec.dailyContext.isFirstMealOfDay).toBe(true);
    expect(rec.dailyContext.firstMealLocalTime).toBe("14:30");
    expect(rec.dailyContext.hoursSinceLastMeal).toBe(0.5);
    expect(rec.dailyContext.budgetState).toBe("within_budget");
    expect(rec.dailyContext.remainingBudgetRatio).toBeGreaterThan(0.5);
    expect(rec.dailyContext.suppressDayVerdict).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "late_first_meal_pacing")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);
  });

  it("(c) enforces over_budget precedence over late_night_caveat and first_meal_leniency", () => {
    const giantFeast = makeFood({
      id: "giant-feast",
      name: "Giant Restaurant Combo",
      name_en: "Giant Restaurant Combo",
      category_id: 21,
      energy: 2850,
      protein: 90,
      carbohydrate: 280,
      total_fat: 135,
      fatty_acids: 44,
      sodium: 3100,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Dinner] = [giantFeast];

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T22:30:00"),
        waterMl: 1400,
      }),
      "en",
    );

    expect(rec.dailyContext.budgetState).toBe("over_budget");
    expect(rec.dailyContext.remainingBudgetRatio).toBeLessThan(0);
    expect(rec.dailyContext.suppressDayVerdict).toBe(false);
    expect(rec.scoreBreakdown.overall).not.toBeNull();
    expect(rec.dailyContext.appliedConflictPrecedence).toContain(
      "over_budget > late_night_caveat",
    );
    expect(rec.dailyContext.appliedConflictPrecedence).toContain(
      "over_budget > first_meal_leniency",
    );
    expect(rec.recommendations[0].id).toBe("calorie_surplus_alert");
    expect(rec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(true);
  });

  it("(d) degrades cleanly when timestamp or timezone is missing/invalid without inferring morning or night", () => {
    const breakfast = makeFood({
      id: "eggs-unverified",
      name: "Boiled Eggs",
      name_en: "Boiled Eggs",
      category_id: 1,
      energy: 210,
      protein: 18,
      carbohydrate: 2,
      total_fat: 14,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Breakfast] = [breakfast];

    const missingNowRec = generateStructuredAIRecommendation(
      buildInput(meals, { now: null, waterMl: 800 }),
      "en",
    );
    const badTzRec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T14:00:00"),
        timezone: "Invalid/FakeZone",
        waterMl: 800,
      }),
      "ar",
    );

    for (const rec of [missingNowRec, badTzRec]) {
      expect(rec.dailyContext.timeBindingApplied).toBe(false);
      expect(rec.dailyContext.timeBasis).toBe("time_unverified");
      expect(rec.dailyContext.timeOfDay).toBe("unverified");
      expect(rec.timeOfDayPhase).toBe("unverified");
      expect(rec.dailyContext.localTime).toBeNull();
      expect(rec.dailyContext.firstMealLocalTime).toBeNull();
      expect(rec.dailyContext.hoursSinceLastMeal).toBeNull();
      expect(rec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "late_first_meal_pacing")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(false);
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.timeUnverifiedMealFocus");
    }

    const arT = i18n.getFixedT("ar");
    const localizedAr = localizeAIRecommendation(
      badTzRec,
      (k, p) => (p ? String(arT(k, p)) : String(arT(k))),
      "ar",
    );
    expect(localizedAr.comments).not.toMatch(/\{\{.*?\}\}/);
    expect(localizedAr.comments).not.toContain("null");
    expect(localizedAr.comments).not.toContain("aiRecommendation.");
  });

  it("(e) separates processing sourceType from nutrient provenance, caches external lookups, and handles 429 rate-limit fallback safely", () => {
    const food = makeFood({
      id: "usda-1234",
      name: "Grilled Chicken Breast",
      name_en: "Grilled Chicken Breast",
      food_source: "foundation",
      category_id: 5,
      energy: 220,
      protein: 40,
      carbohydrate: 0,
      total_fat: 5,
      sodium: 90,
      potassium: 380,
      fiber_total: 0,
    });
    const meals = createEmptyMealsByTime<Food>();
    meals[MealTime.Lunch] = [food];

    const calls: string[] = [];
    const countingProvider: FoodReferenceLookupProvider = (q) => {
      calls.push(q.name);
      return {
        lookupStatus: "verified",
        novaGroup: 1,
        sourceName: "Open Food Facts NOVA",
        sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
        isContextDependent: false,
        sourceType: "external_provider",
        matchConfidence: "high",
      };
    };

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: countingProvider,
      }),
      "en",
    );
    const impact = rec.foodImpacts[0];
    expect(impact.sourceType).toBe("external_provider");
    expect(impact.matchConfidence).toBe("high");
    expect(impact.nutrientSourceType).toBe("usda_fdc");
    expect(impact.nutrientMatchConfidence).toBe("high");
    expect(impact.lookupErrorReason).toBeNull();
    expect(getReferenceLookupCacheSize()).toBe(1);

    // Second engine run on the same food hits in-memory cache without re-invoking provider
    generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: countingProvider,
      }),
      "en",
    );
    expect(calls).toHaveLength(1);

    const cachedRes = resolveWithExternalLookupCache(countingProvider, {
      name: `${food.name_en} ${food.name_ar}`,
      categoryId: 5,
      dataType: "foundation",
    });
    expect(calls).toHaveLength(1);
    expect(cachedRes?.fromCache).toBe(true);

    // Simulated 429 rate-limit error degrades safely to unverified_lookup with rate_limited reason
    const rateLimitedProvider: FoodReferenceLookupProvider = () => {
      throw new Error("HTTP 429 Too Many Requests: rate limit exceeded");
    };
    const rateLimitedRec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: rateLimitedProvider,
      }),
      "en",
    );
    clearReferenceLookupCache();
    // Note: first lookup above populated cache for "Grilled Chicken Breast"; test rate limit on fresh item
    const freshMeals = createEmptyMealsByTime<Food>();
    freshMeals[MealTime.Lunch] = [
      makeFood({
        id: "rate-limited-item",
        name: "Artisan Granola Bar",
        name_en: "Artisan Granola Bar",
        category_id: 23,
      }),
    ];
    const rateLimitedFreshRec = generateStructuredAIRecommendation(
      buildInput(freshMeals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: rateLimitedProvider,
      }),
      "en",
    );
    expect(rateLimitedRec).toBeDefined();
    const failedImpact = rateLimitedFreshRec.foodImpacts[0];
    expect(failedImpact.lookupStatus).toBe("unverified_lookup");
    expect(failedImpact.groundingStatus).toBe("unverified");
    expect(failedImpact.sourceType).toBe("unverified");
    expect(failedImpact.novaGroup).toBeNull();
    expect(failedImpact.lookupSource).toBeNull();
    expect(failedImpact.lookupErrorReason).toBe("rate_limited");
    expect(rateLimitedFreshRec.evaluationScope).toBe("partial_day");
    expect(rateLimitedFreshRec.diagnostics.lookupFailureCount).toBe(1);
    expect(rateLimitedFreshRec.diagnostics.verdictMode).toBe("provisional");
  });

  it("(f) emits day_plan at 9 AM with 0 meals, maps groundingStatus cleanly, and omits fabricated targets when unconfigured", () => {
    // (a) 0 meals at 9 AM -> day_plan (opening plan, never not_evaluated_yet / لم يُقيّم بعد)
    const emptyMorning = createEmptyMealsByTime<Food>();
    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(emptyMorning, {
          now: new Date("2026-12-18T09:00:00"),
          timezone: "UTC",
          waterMl: 0,
        }),
        lang,
      );
      expect(rec.evaluationScope).toBe("day_plan");
      expect(rec.dailyContext.evaluationScope).toBe("day_plan");
      expect(rec.dailyContext.verdictMode).toBe("opening_plan");
      expect(rec.diagnostics.evaluationScope).toBe("day_plan");
      expect(rec.scoreBreakdown.overall).toBeNull();
      expect(rec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "strong_daily_alignment")).toBe(false);

      const recWithWater = generateStructuredAIRecommendation(
        buildInput(emptyMorning, {
          now: new Date("2026-12-18T09:00:00"),
          timezone: "UTC",
          waterMl: 300,
        }),
        lang,
      );
      expect(recWithWater.evaluationScope).toBe("day_plan");
      expect(recWithWater.dailyContext.verdictMode).toBe("opening_plan");
      expect(recWithWater.scoreBreakdown.macroAlignment).toBeNull();
      expect(recWithWater.scoreBreakdown.foodQuality).toBeNull();

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      expect(localized.comments).not.toMatch(/not[_\s]?(evaluated|rated)[_\s]?yet|لم\s*يُ?قي[َّ]?م\s*بعد/i);
      expect(localized.comments).not.toMatch(/\{\{.*?\}\}/);
      expect(localized.suggestions).not.toMatch(/\{\{.*?\}\}/);
    }

    // (b) 0 meals with missing timestamp/timezone -> day_plan + opening plan (no morning/night inference)
    const unverifiedEmpty = generateStructuredAIRecommendation(
      buildInput(emptyMorning, { now: null, waterMl: 0 }),
      "en",
    );
    expect(unverifiedEmpty.evaluationScope).toBe("day_plan");
    expect(unverifiedEmpty.dailyContext.timeBindingApplied).toBe(false);
    expect(unverifiedEmpty.dailyContext.timeBasis).toBe("time_unverified");
    expect(unverifiedEmpty.recommendations[0].id).toBe("day_plan_unverified_time");
    expect(unverifiedEmpty.recommendations.some((r) => r.id === "strong_daily_alignment")).toBe(false);

    // (c) Unconfigured targets (weight=0, height=0) -> qualitative guidance, no fabricated kcal/budget
    const unconfiguredRec = generateStructuredAIRecommendation(
      buildInput(emptyMorning, {
        now: new Date("2026-12-18T09:00:00"),
        waterMl: 0,
        mutateState: (s) => {
          s.profile.weightKg = 0;
          s.profile.heightCm = 0;
        },
      }),
      "en",
    );
    expect(unconfiguredRec.dailyContext.targetsConfigured).toBe(false);
    expect(unconfiguredRec.dailyContext.budgetState).toBe("unconfigured");
    expect(unconfiguredRec.diagnostics.remainingBudgetRatio).toBeNull();
    expect(unconfiguredRec.commentsRef.key).toBe("aiRecommendation.summary.noFoodQualitative");
    expect(unconfiguredRec.recommendations[0].body.key).toBe(
      "aiRecommendation.recs.morningStartQualitativeBody",
    );

    // (d) Single meal always remains partial_day even when over budget at 22:30
    const feastMeals = createEmptyMealsByTime<Food>();
    feastMeals[MealTime.Dinner] = [
      makeFood({
        id: "single-feast",
        name: "Giant Restaurant Combo",
        name_en: "Giant Restaurant Combo",
        category_id: 21,
        energy: 2850,
        protein: 90,
        carbohydrate: 280,
        total_fat: 135,
        sodium: 3100,
      }),
    ];
    const singleOverRec = generateStructuredAIRecommendation(
      buildInput(feastMeals, { now: new Date("2026-12-18T22:30:00"), waterMl: 1000 }),
      "en",
    );
    expect(singleOverRec.evaluationScope).toBe("partial_day");
    expect(singleOverRec.dailyContext.verdictMode).toBe("provisional");
    expect(singleOverRec.dailyContext.budgetState).toBe("over_budget");
    expect(singleOverRec.dailyContext.suppressDayVerdict).toBe(false);

    // (e) GroundingStatus across verified, ambiguous, low_confidence, and unverified
    const mixedMeals = createEmptyMealsByTime<Food>();
    mixedMeals[MealTime.Lunch] = [
      makeFood({
        id: "g-verified",
        name: "Boiled Eggs",
        name_en: "Boiled Eggs",
        category_id: 1,
      }),
      makeFood({
        id: "g-ambiguous",
        name: "Plain Cottage Cheese",
        name_en: "Plain Cottage Cheese",
        category_id: 1,
      }),
      makeFood({
        id: "g-unverified",
        name: "Zyxq Unknown Dish",
        name_en: "Zyxq Unknown Dish",
        category_id: undefined,
        wweia_category_number: 0,
      }),
    ];
    const mixedRec = generateStructuredAIRecommendation(
      buildInput(mixedMeals, { now: new Date("2026-12-18T13:00:00") }),
      "en",
    );
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-verified")?.groundingStatus).toBe("verified");
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-ambiguous")?.groundingStatus).toBe("ambiguous");
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-unverified")?.groundingStatus).toBe("unverified");
    expect(mixedRec.foodQualitySummary.groundingStatus).toBe("low_confidence");

    const lowConfProvider: FoodReferenceLookupProvider = () => ({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: "Approximate Category Match",
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      matchConfidence: "low",
    });
    const lowConfRec = generateStructuredAIRecommendation(
      buildInput(
        {
          ...createEmptyMealsByTime<Food>(),
          [MealTime.Lunch]: [
            makeFood({ id: "g-low", name: "Homemade Lentil Soup", name_en: "Homemade Lentil Soup" }),
          ],
        },
        { now: new Date("2026-12-18T13:00:00"), referenceLookup: lowConfProvider },
      ),
      "en",
    );
    expect(lowConfRec.foodImpacts[0].groundingStatus).toBe("low_confidence");
    expect(lowConfRec.foodQualitySummary.lowConfidenceCount).toBe(1);
    expect(lowConfRec.foodQualitySummary.groundingStatus).toBe("low_confidence");
  });

  it("(g) couples mealSequenceIndex, mealSpacingHours, and cumulativeCaloriesSoFar to day-fit scoring and cites concrete sequence facts", () => {
    const tEn = i18n.getFixedT("en");
    const loc = (rec: ReturnType<typeof generateStructuredAIRecommendation>) =>
      localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tEn(k, p)) : String(tEn(k))),
        "en",
      );

    // 1. Meal 1 of 1 at 10:10 vs. missing timestamps
    const oneMeal = createEmptyMealsByTime<Food>();
    oneMeal[MealTime.Breakfast] = [
      makeFood({
        id: "seq-chicken",
        name: "Grilled Chicken Salad",
        name_en: "Grilled Chicken Salad",
        category_id: 1,
        energy: 420,
        protein: 40,
        carbohydrate: 24,
        total_fat: 14,
        fiber_total: 6,
        sodium: 380,
        loggedAt: "2026-12-18T10:10:00Z",
      }),
    ];
    const singleRec = generateStructuredAIRecommendation(
      buildInput(oneMeal, {
        now: new Date("2026-12-18T10:30:00Z"),
        timezone: "UTC",
        waterMl: 400,
      }),
      "en",
    );
    expect(singleRec.dailyContext.mealSequenceIndex).toBe(1);
    expect(singleRec.dailyContext.mealTimestampsLocal).toEqual(["10:10"]);
    expect(singleRec.dailyContext.remainingDayFraction).toBeCloseTo(0.78, 1);
    expect(singleRec.diagnostics.sequenceVerified).toBe(true);
    expect(singleRec.recommendations.some((r) => r.id === "early_light_density_need")).toBe(true);
    const singleLoc = loc(singleRec);
    expect(singleLoc.sequenceFact).toContain("Meal 1 of 1 at 10:10");
    expect(singleLoc.comments).toContain("Meal 1 of 1 at 10:10");

    // Missing timestamps -> explicitly state sequence/time pacing could not be verified
    const untimestamped = createEmptyMealsByTime<Food>();
    untimestamped[MealTime.Breakfast] = [
      makeFood({
        id: "seq-no-ts",
        name: "Grilled Chicken Salad",
        name_en: "Grilled Chicken Salad",
        category_id: 1,
        energy: 420,
        protein: 40,
        carbohydrate: 24,
        total_fat: 14,
        sodium: 380,
      }),
    ];
    const noTsRec = generateStructuredAIRecommendation(
      buildInput(untimestamped, {
        now: new Date("2026-12-18T10:30:00Z"),
        timezone: "UTC",
      }),
      "en",
    );
    expect(noTsRec.diagnostics.sequenceVerified).toBe(false);
    expect(loc(noTsRec).sequenceFact.toLowerCase()).toContain("could not be verified");

    // 2. Changing ONLY mealSpacingHours (same 2 meals, same total kcal/macros)
    const buildTwoMeals = (firstIso: string, secondIso: string) => {
      const m = createEmptyMealsByTime<Food>();
      m[MealTime.Breakfast] = [
        makeFood({
          id: "sp-1",
          name: "Oats and Yogurt",
          name_en: "Oats and Yogurt",
          category_id: 1,
          energy: 450,
          protein: 28,
          carbohydrate: 54,
          total_fat: 12,
          fiber_total: 7,
          sodium: 200,
          loggedAt: firstIso,
        }),
      ];
      m[MealTime.Lunch] = [
        makeFood({
          id: "sp-2",
          name: "Grilled Chicken Salad",
          name_en: "Grilled Chicken Salad",
          category_id: 1,
          energy: 500,
          protein: 42,
          carbohydrate: 36,
          total_fat: 16,
          fiber_total: 6,
          sodium: 450,
          loggedAt: secondIso,
        }),
      ];
      return m;
    };

    const clusteredRec = generateStructuredAIRecommendation(
      buildInput(buildTwoMeals("2026-12-18T11:00:00Z", "2026-12-18T11:45:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );
    const balancedRec = generateStructuredAIRecommendation(
      buildInput(buildTwoMeals("2026-12-18T08:30:00Z", "2026-12-18T13:30:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );
    const longGapRec = generateStructuredAIRecommendation(
      buildInput(buildTwoMeals("2026-12-18T07:30:00Z", "2026-12-18T17:30:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );

    expect(clusteredRec.dailyContext.mealTimeline.spacingPattern).toBe("clustered");
    expect(balancedRec.dailyContext.mealTimeline.spacingPattern).toBe("balanced");
    expect(longGapRec.dailyContext.mealTimeline.spacingPattern).toBe("long_gap");
    expect(clusteredRec.dailyContext.mealSpacingHours).toEqual([0.8]);
    expect(balancedRec.dailyContext.mealSpacingHours).toEqual([5]);
    expect(longGapRec.dailyContext.mealSpacingHours).toEqual([10]);
    expect(clusteredRec.recommendations.some((r) => r.id === "meal_spacing_clustered")).toBe(true);
    expect(balancedRec.recommendations.some((r) => r.id === "meal_spacing_clustered")).toBe(false);
    expect(balancedRec.recommendations.some((r) => r.id === "meal_spacing_long_gap")).toBe(false);
    expect(longGapRec.recommendations.some((r) => r.id === "meal_spacing_long_gap")).toBe(true);
    expect(clusteredRec.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      balancedRec.scoreBreakdown.recoveryAndTiming!,
    );
    expect(longGapRec.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      balancedRec.scoreBreakdown.recoveryAndTiming!,
    );
    expect(loc(balancedRec).sequenceFact).toContain("Meal 2 of 2 at 13:30 after a 5h gap");

    // 3. Changing ONLY mealSequenceIndex: same Grilled Chicken Salad as 1st meal vs 2nd meal (after light lunch)
    const sameFoodAsSecond = balancedRec;
    expect(sameFoodAsSecond.dailyContext.mealSequenceIndex).toBe(2);
    expect(singleRec.dailyContext.mealSequenceIndex).toBe(1);
    expect(loc(sameFoodAsSecond).sequenceFact).not.toBe(loc(singleRec).sequenceFact);

    // 4. Changing ONLY cumulativeCaloriesSoFar before the exact same evening chicken dinner
    const buildEveningWithPrior = (priorCalories: number) => {
      const m = createEmptyMealsByTime<Food>();
      m[MealTime.Lunch] = [
        makeFood({
          id: "prior-meal",
          name: "Chicken Rice Bowl",
          name_en: "Chicken Rice Bowl",
          category_id: 1,
          energy: priorCalories,
          protein: 50,
          carbohydrate: 80,
          total_fat: 18,
          fiber_total: 6,
          sodium: 500,
          loggedAt: "2026-12-18T13:00:00Z",
        }),
      ];
      m[MealTime.Dinner] = [
        makeFood({
          id: "shared-dinner",
          name: "Grilled Chicken Salad",
          name_en: "Grilled Chicken Salad",
          category_id: 1,
          energy: 520,
          protein: 44,
          carbohydrate: 30,
          total_fat: 18,
          fiber_total: 7,
          sodium: 420,
          loggedAt: "2026-12-18T20:00:00Z",
        }),
      ];
      return m;
    };

    const lowCumRec = generateStructuredAIRecommendation(
      buildInput(buildEveningWithPrior(450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );
    const highCumRec = generateStructuredAIRecommendation(
      buildInput(buildEveningWithPrior(1450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );

    expect(lowCumRec.dailyContext.mealTimeline.pacingStatus).toBe("on_pace");
    expect(highCumRec.dailyContext.mealTimeline.pacingStatus).toBe("late_low_budget");
    expect(highCumRec.dailyContext.cumulativeCaloriesSoFar).toBeGreaterThan(
      lowCumRec.dailyContext.cumulativeCaloriesSoFar,
    );
    expect(highCumRec.recommendations.some((r) => r.id === "late_low_budget_fit")).toBe(true);
    expect(highCumRec.scoreBreakdown.overall!).toBeLessThan(
      lowCumRec.scoreBreakdown.overall!,
    );
    expect(highCumRec.diagnostics.dayFitDelta).toBeLessThan(0);
    // Meal-level groundingStatus remains completely separate from day-fit downgrade
    expect(
      highCumRec.foodImpacts.find((f) => f.id === "shared-dinner")?.groundingStatus,
    ).toBe("verified");
    expect(
      lowCumRec.foodImpacts.find((f) => f.id === "shared-dinner")?.groundingStatus,
    ).toBe("verified");

    // 5. Front-loaded before evening (>=70% consumed while remainingDayFraction >= 0.25)
    const frontLoadedMeals = createEmptyMealsByTime<Food>();
    frontLoadedMeals[MealTime.Breakfast] = [
      makeFood({
        id: "fl-1",
        name: "Steak and Eggs",
        name_en: "Steak and Eggs",
        category_id: 1,
        energy: 850,
        protein: 52,
        carbohydrate: 40,
        total_fat: 48,
        sodium: 700,
        loggedAt: "2026-12-18T09:00:00Z",
      }),
    ];
    frontLoadedMeals[MealTime.Lunch] = [
      makeFood({
        id: "fl-2",
        name: "Chicken Rice Bowl",
        name_en: "Chicken Rice Bowl",
        category_id: 1,
        energy: 800,
        protein: 46,
        carbohydrate: 85,
        total_fat: 26,
        sodium: 700,
        loggedAt: "2026-12-18T14:00:00Z",
      }),
    ];
    const frontRec = generateStructuredAIRecommendation(
      buildInput(frontLoadedMeals, {
        now: new Date("2026-12-18T15:30:00Z"),
        timezone: "UTC",
        waterMl: 1400,
      }),
      "en",
    );
    expect(frontRec.dailyContext.mealTimeline.pacingStatus).toBe("front_loaded");
    expect(frontRec.recommendations.some((r) => r.id === "budget_front_loaded")).toBe(true);
    expect(loc(frontRec).sequenceFact).toContain("before evening");
  });

  it("accounts for 100% of logged meal calories across whole, moderate/mixed, processed, and pending-classification buckets", () => {
    const mixedDayMeals = createEmptyMealsByTime<Food>();
    mixedDayMeals[MealTime.Breakfast] = [
      makeFood({
        id: "whole-oats",
        name: "Fresh Apple",
        name_en: "Fresh Apple",
        category_id: 9,
        energy: 350,
        protein: 1,
        carbohydrate: 90,
        total_fat: 1,
        fiber_total: 12,
        sodium: 5,
      }),
    ];
    mixedDayMeals[MealTime.Lunch] = [
      makeFood({
        id: "moderate-cottage",
        name: "Plain Cottage Cheese",
        name_en: "Plain Cottage Cheese",
        category_id: 26,
        energy: 650,
        protein: 65,
        carbohydrate: 18,
        total_fat: 25,
        sodium: 300,
      }),
    ];
    mixedDayMeals[MealTime.Dinner] = [
      makeFood({
        id: "mystery-dish",
        name: "Unlisted Local Dish",
        name_en: "Unlisted Local Dish",
        category_id: undefined,
        wweia_category_number: 0,
        energy: 333,
        protein: 12,
        carbohydrate: 40,
        total_fat: 12,
        sodium: 200,
      }),
    ];

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(mixedDayMeals, {
          now: new Date("2026-12-18T20:00:00Z"),
          timezone: "UTC",
          waterMl: 1800,
        }),
        lang,
      );
      const fq = rec.foodQualitySummary;
      const totalPct =
        fq.wholeCaloriesPct +
        fq.moderateCaloriesPct +
        fq.processedCaloriesPct +
        fq.unverifiedCaloriesPct;
      expect(totalPct).toBe(100);
      expect(fq.wholeCaloriesPct).toBeGreaterThan(0);
      expect(fq.moderateCaloriesPct).toBeGreaterThan(0);
      expect(fq.unverifiedCaloriesPct).toBeGreaterThan(0);
      expect(fq.processedCaloriesPct).toBe(0);
      expect(rec.commentsRef.key).toBe(
        "aiRecommendation.summary.loggedOverviewWithUnverified",
      );

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      expect(localized.comments).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
      expect(localized.comments).toContain(`${fq.wholeCaloriesPct}%`);
      expect(localized.comments).toContain(`${fq.moderateCaloriesPct}%`);
      expect(localized.comments).toContain(`${fq.unverifiedCaloriesPct}%`);
    }

    // Without unverified foods, uses loggedOverview (3 clean buckets summing to 100%)
    const verifiedMeals = createEmptyMealsByTime<Food>();
    verifiedMeals[MealTime.Breakfast] = mixedDayMeals[MealTime.Breakfast];
    verifiedMeals[MealTime.Lunch] = mixedDayMeals[MealTime.Lunch];
    const verifiedRec = generateStructuredAIRecommendation(
      buildInput(verifiedMeals, {
        now: new Date("2026-12-18T20:00:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "ar",
    );
    expect(verifiedRec.foodQualitySummary.unverifiedCaloriesPct).toBe(0);
    expect(
      verifiedRec.foodQualitySummary.wholeCaloriesPct +
        verifiedRec.foodQualitySummary.moderateCaloriesPct +
        verifiedRec.foodQualitySummary.processedCaloriesPct,
    ).toBe(100);
    expect(verifiedRec.commentsRef.key).toBe(
      "aiRecommendation.summary.loggedOverview",
    );
    const tAr = i18n.getFixedT("ar");
    const localizedAr = localizeAIRecommendation(
      verifiedRec,
      (k, p) => (p ? String(tAr(k, p)) : String(tAr(k))),
      "ar",
    );
    expect(localizedAr.comments).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
    expect(localizedAr.comments).toContain(
      `${verifiedRec.foodQualitySummary.wholeCaloriesPct}%`,
    );
    expect(localizedAr.comments).toContain(
      `${verifiedRec.foodQualitySummary.moderateCaloriesPct}%`,
    );
  });
});
