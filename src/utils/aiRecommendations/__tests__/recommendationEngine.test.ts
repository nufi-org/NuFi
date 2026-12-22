import Storage from "@/src/storage";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { IntegratedNutritionPlan, NutritionSystemState } from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";
import {
  generateStructuredAIRecommendation,
  localizeAIRecommendation,
} from "@/src/utils/aiRecommendations";
import { fetchAiRecommendation } from "@/src/utils/services";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import i18n from "@/src/i18n";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/src/storage", () => {
  const globalBag = globalThis as { __aiRecMockStorage?: Map<string, string> };
  if (!globalBag.__aiRecMockStorage) {
    globalBag.__aiRecMockStorage = new Map<string, string>();
  }
  const store = globalBag.__aiRecMockStorage;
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

const getMockStorage = () =>
  (globalThis as unknown as { __aiRecMockStorage: Map<string, string> })
    .__aiRecMockStorage;

type TestFoodOverrides = Partial<Food> & {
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
  wweia_category_number: overrides.wweia_category_number ?? 11,
  category_id: overrides.category_id,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

const emptyMeals = (): Record<MealTime, Food[]> => createEmptyMealsByTime<Food>();

const buildInput = (
  mutateState?: (state: NutritionSystemState) => void,
  overrides?: {
    date?: string;
    now?: Date;
    meals?: Record<MealTime, Food[]>;
    waterMl?: number;
    foodHistory?: FoodLogHistoryEntry[];
    timezone?: string | null;
    timeVerified?: boolean;
  },
) => {
  const date = overrides?.date ?? "2026-12-18";
  const now = overrides?.now ?? new Date(`${date}T13:30:00`);
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  if (mutateState) mutateState(state);
  const plan: IntegratedNutritionPlan = computeIntegratedNutritionPlan(state);
  const waterMl = overrides?.waterMl ?? 1200;
  const microAnalysis = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });

  return {
    date,
    now,
    timezone: overrides?.timezone,
    timeVerified: overrides?.timeVerified,
    meals: overrides?.meals ?? emptyMeals(),
    waterMl,
    foodHistory: overrides?.foodHistory ?? [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: microAnalysis,
    dailyLogs: [],
  };
};

describe("Evidence-Based AI Recommendation Engine", () => {
  beforeEach(() => {
    getMockStorage().clear();
    jest.clearAllMocks();
  });

  it("returns null scores for unlogged days and scores only logged pillars", () => {
    const emptyInput = buildInput(undefined, {
      date: "2026-12-18",
      now: new Date("2026-12-18T14:00:00"),
      waterMl: 0,
    });
    const emptyRec = generateStructuredAIRecommendation(emptyInput, "en");
    expect(emptyRec.scoreBreakdown.overall).toBeNull();
    expect(emptyRec["healthiness-point"]).toBeNull();
    expect(emptyRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(emptyRec.scoreBreakdown.foodQuality).toBeNull();
    expect(emptyRec.scoreBreakdown.hydration).toBeNull();
    expect(emptyRec.scoreBreakdown.micronutrients).toBeNull();
    expect(emptyRec.scoreBreakdown.recoveryAndTiming).toBeNull();

    const waterOnlyInput = buildInput(undefined, {
      date: "2026-12-18",
      now: new Date("2026-12-18T14:00:00"),
      waterMl: 1200,
    });
    const waterOnlyRec = generateStructuredAIRecommendation(waterOnlyInput, "en");
    expect(waterOnlyRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.foodQuality).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.micronutrients).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.recoveryAndTiming).toBeNull();
    expect(typeof waterOnlyRec.scoreBreakdown.hydration).toBe("number");
    expect(waterOnlyRec.scoreBreakdown.overall).toBeNull();
    expect(waterOnlyRec["healthiness-point"]).toBeNull();
    expect(
      waterOnlyRec.activeScenarios.some((s) => s.id === "water_only_day"),
    ).toBe(true);
    expect(
      waterOnlyRec.recommendations.some((r) => r.id === "water_only_status"),
    ).toBe(true);
  });

  it("never emits an overall daily nutrition score for water-only, recovery-only, supplements-only, partial non-meal, or zero-calorie drink days", () => {
    // 1. Water-only reaching full hydration target (would previously score 10/10!)
    const fullWaterRec = generateStructuredAIRecommendation(
      buildInput(undefined, {
        date: "2026-12-18",
        now: new Date("2026-12-18T14:00:00"),
        waterMl: 3000,
      }),
      "en",
    );
    expect(fullWaterRec.scoreBreakdown.hydration).toBe(10);
    expect(fullWaterRec.scoreBreakdown.overall).toBeNull();
    expect(fullWaterRec["healthiness-point"]).toBeNull();
    expect(fullWaterRec.commentsRef.key).toBe("aiRecommendation.summary.waterOnly");

    // 2. Sleep / recovery-only with no meals
    const recoveryOnlyRec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 8;
          s.weeklySchedule.friday.executionLog.sleepQuality = 4;
        },
        {
          date: "2026-12-18",
          now: new Date("2026-12-18T14:00:00"),
          waterMl: 0,
        },
      ),
      "en",
    );
    expect(typeof recoveryOnlyRec.scoreBreakdown.recoveryAndTiming).toBe("number");
    expect(recoveryOnlyRec.scoreBreakdown.overall).toBeNull();
    expect(
      recoveryOnlyRec.activeScenarios.some((s) => s.id === "recovery_only_day"),
    ).toBe(true);

    // 3. Supplements-only with no meals
    const suppMeals = emptyMeals();
    suppMeals[MealTime.Supplements] = [
      makeFood({
        id: "supp-vit-d",
        name: "Vitamin D3 Supplement",
        name_en: "Vitamin D3 Supplement",
        energy: 0,
        protein: 0,
        carbohydrate: 0,
        total_fat: 0,
        vitamin_d: 25,
      }),
    ];
    const suppOnlyRec = generateStructuredAIRecommendation(
      buildInput(undefined, {
        date: "2026-12-18",
        now: new Date("2026-12-18T14:00:00"),
        meals: suppMeals,
        waterMl: 0,
      }),
      "en",
    );
    expect(suppOnlyRec.scoreBreakdown.overall).toBeNull();
    expect(
      suppOnlyRec.activeScenarios.some((s) => s.id === "supplements_only_day"),
    ).toBe(true);

    // 4. Water + sleep combined (non-meal partial)
    const partialNonMealRec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 7.5;
        },
        {
          date: "2026-12-18",
          now: new Date("2026-12-18T14:00:00"),
          waterMl: 1200,
        },
      ),
      "en",
    );
    expect(typeof partialNonMealRec.scoreBreakdown.hydration).toBe("number");
    expect(typeof partialNonMealRec.scoreBreakdown.recoveryAndTiming).toBe("number");
    expect(partialNonMealRec.scoreBreakdown.overall).toBeNull();
    expect(
      partialNonMealRec.activeScenarios.some((s) => s.id === "non_meal_partial_day"),
    ).toBe(true);

    // 5. Zero-calorie drink logged via Add Drink slot (e.g., plain water)
    const zeroCalDrinkMeals = emptyMeals();
    zeroCalDrinkMeals[MealTime.Drink] = [
      makeFood({
        id: "plain-water-drink",
        name: "Water",
        name_en: "Water",
        category_id: 14,
        energy: 0,
        protein: 0,
        carbohydrate: 0,
        total_fat: 0,
        water: 250,
      }),
    ];
    const zeroCalRec = generateStructuredAIRecommendation(
      buildInput(undefined, {
        date: "2026-12-18",
        now: new Date("2026-12-18T14:00:00"),
        meals: zeroCalDrinkMeals,
        waterMl: 500,
      }),
      "en",
    );
    expect(zeroCalRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(zeroCalRec.scoreBreakdown.foodQuality).toBeNull();
    expect(zeroCalRec.scoreBreakdown.overall).toBeNull();
    expect(
      zeroCalRec.activeScenarios.some((s) => s.id === "water_only_day"),
    ).toBe(true);

    // Localized copy has zero missing keys or unresolved placeholders in AR and EN
    for (const lang of ["en", "ar"] as const) {
      const tFn = i18n.getFixedT(lang);
      const translate = (k: string, p?: Record<string, unknown>) =>
        p ? String(tFn(k, p)) : String(tFn(k));
      for (const rec of [
        fullWaterRec,
        recoveryOnlyRec,
        suppOnlyRec,
        partialNonMealRec,
      ]) {
        const localized = localizeAIRecommendation(rec, translate, lang);
        expect(localized.comments).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
        expect(localized.suggestions).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
        for (const badge of localized.activeScenarios) {
          expect(badge.title).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
        }
      }
    }
  });

  it("handles morning vs afternoon unlogged timing appropriately", () => {
    const morningInput = buildInput(undefined, {
      date: "2026-12-18",
      now: new Date("2026-12-18T08:15:00"),
      waterMl: 500,
    });
    const morningRec = generateStructuredAIRecommendation(morningInput, "en");
    expect(morningRec.timeOfDayPhase).toBe("morning");
    expect(morningRec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
    expect(morningRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(morningRec.scoreBreakdown.foodQuality).toBeNull();
    expect(morningRec.scoreBreakdown.micronutrients).toBeNull();
    expect(morningRec.scoreBreakdown.recoveryAndTiming).toBeNull();
    expect(typeof morningRec.scoreBreakdown.hydration).toBe("number");

    const afternoonInput = buildInput(undefined, {
      date: "2026-12-18",
      now: new Date("2026-12-18T17:00:00"),
      waterMl: 400,
    });
    const afternoonRec = generateStructuredAIRecommendation(afternoonInput, "en");
    expect(afternoonRec.timeOfDayPhase).toBe("afternoon");
    expect(afternoonRec.recommendations.some((r) => r.id === "midday_missed_meals")).toBe(true);
    expect(afternoonRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(afternoonRec.scoreBreakdown.foodQuality).toBeNull();
    expect(afternoonRec.scoreBreakdown.micronutrients).toBeNull();
    expect(afternoonRec.scoreBreakdown.recoveryAndTiming).toBeNull();
    expect(afternoonRec.scoreBreakdown.hydration!).toBeLessThan(
      morningRec.scoreBreakdown.hydration!,
    );
  });

  it("differentiates food quality (whole salmon/oats vs ultra-processed burger/soda) and personal user impact", () => {
    const burger = makeFood({
      id: "burger-1",
      name: "Double Cheeseburger & Fries",
      name_en: "Double Cheeseburger & Fries",
      category_id: 21,
      energy: 780,
      protein: 28,
      carbohydrate: 62,
      total_fat: 45,
      fatty_acids: 16,
      sugars_total: 14,
      fiber_total: 1,
      sodium: 1380,
    });
    const soda = makeFood({
      id: "soda-1",
      name: "Cola Soda",
      name_en: "Cola Soda",
      category_id: 14,
      energy: 150,
      protein: 0,
      carbohydrate: 39,
      total_fat: 0,
      fatty_acids: 0,
      sugars_total: 39,
      fiber_total: 0,
      sodium: 45,
    });
    const salmon = makeFood({
      id: "salmon-1",
      name: "Wild Baked Salmon",
      name_en: "Wild Baked Salmon",
      category_id: 15,
      energy: 280,
      protein: 34,
      carbohydrate: 0,
      total_fat: 15,
      fatty_acids: 2.5,
      fiber_total: 0,
      sugars_total: 0,
      sodium: 85,
      potassium: 540,
      vitamin_d: 14,
      additionalNutrients: [{ id: 1278, amount: 1.2 }],
    });

    const meals = emptyMeals();
    meals[MealTime.Lunch] = [burger, soda];
    meals[MealTime.Dinner] = [salmon];

    // User 1: Hypertension + Diabetes
    const clinicalInput = buildInput(
      (s) => {
        s.profile.healthConditions = "Type 2 Diabetes and Hypertension";
        s.profile.physiologicalStatus = "medical_condition";
      },
      { meals, now: new Date("2026-12-18T20:00:00") },
    );
    const clinicalRec = generateStructuredAIRecommendation(clinicalInput, "en");

    const burgerImpactClinical = clinicalRec.foodImpacts.find((f) => f.id === "burger-1")!;
    const sodaImpactClinical = clinicalRec.foodImpacts.find((f) => f.id === "soda-1")!;
    const salmonImpactClinical = clinicalRec.foodImpacts.find((f) => f.id === "salmon-1")!;

    expect(burgerImpactClinical.qualityTier).toBe("ultra_processed_limit");
    expect(burgerImpactClinical.impactTone).toBe("caution");
    expect(burgerImpactClinical.personalImpact.key).toBe(
      "aiRecommendation.foodImpacts.hypertensionSodiumCaution",
    );
    expect(sodaImpactClinical.personalImpact.key).toBe(
      "aiRecommendation.foodImpacts.diabetesGlycemicCaution",
    );
    expect(salmonImpactClinical.qualityTier).toBe("whole_nutrient_dense");
    expect(salmonImpactClinical.impactTone).toBe("positive");

    expect(clinicalRec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(true);
    expect(clinicalRec.recommendations.some((r) => r.id === "clinical_diabetes_guide")).toBe(true);
    expect(clinicalRec.recommendations.some((r) => r.id === "sodium_high_balance")).toBe(true);
  });

  it("adapts across sport discipline, missed workouts, poor sleep, and late caffeine", () => {
    const eveningEspresso = makeFood({
      id: "espresso-late",
      name: "Espresso",
      name_en: "Espresso",
      category_id: 14,
      energy: 15,
      protein: 0,
      carbohydrate: 2,
      total_fat: 0,
      caffeine: 140,
    });
    const meals = emptyMeals();
    meals[MealTime.Dinner] = [eveningEspresso];

    // Friday is 2026-12-18
    const athleteInput = buildInput(
      (s) => {
        s.weeklySchedule.friday.hasTraining = true;
        s.weeklySchedule.friday.exertionTier = "high";
        s.weeklySchedule.friday.sportType = "Long marathon running";
        s.weeklySchedule.friday.trainingDurationMinutes = 90;
        s.weeklySchedule.friday.executionLog.sleepHours = 5.5;
        s.weeklySchedule.friday.executionLog.stateTags = ["poor_sleep", "high_stress"];
      },
      {
        date: "2026-12-18",
        now: new Date("2026-12-18T19:30:00"),
        meals,
        waterMl: 900,
      },
    );

    const rec = generateStructuredAIRecommendation(athleteInput, "en");
    expect(rec.sportContext.discipline).toBe("endurance");
    expect(rec.recommendations.some((r) => r.id === "sport_endurance_fuel")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "poor_sleep_regulation")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "caffeine_timing_limit")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "hydration_action")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "stress_symptom_care")).toBe(true);
  });

  it("enforces pregnancy safety guardrails and renal bounds when logged", () => {
    const pregnantInput = buildInput((s) => {
      s.profile.sex = "female";
      s.profile.physiologicalStatus = "pregnant";
      s.profile.goal = "cut";
      s.profile.healthConditions = "CKD stage 2 kidney monitor";
    });
    const rec = generateStructuredAIRecommendation(pregnantInput, "en");
    expect(rec.targetsSnapshot.caffeineLimitMg).toBe(200);
    expect(rec.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2700);
    expect(rec.recommendations.some((r) => r.id === "pregnancy_support")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(true);
  });

  it("analyzes 14-day food log history patterns and localizes into Arabic cleanly", async () => {
    const history: FoodLogHistoryEntry[] = [
      {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_en: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
        categoryId: 21,
        day: "2026-12-16",
        timestamp: "2026-12-16T14:00:00Z",
        mealTime: MealTime.Lunch,
        mealOrder: 1,
        energy: 400,
        protein: 15,
        carbohydrate: 45,
        fat: 18,
      },
      {
        foodId: "p2",
        name: "Cola",
        name_en: "Cola",
        name_ar: "كولا",
        categoryId: 14,
        day: "2026-12-16",
        timestamp: "2026-12-16T14:05:00Z",
        mealTime: MealTime.Lunch,
        mealOrder: 2,
        energy: 150,
        protein: 0,
        carbohydrate: 39,
        fat: 0,
      },
      {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_en: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
        categoryId: 21,
        day: "2026-12-17",
        timestamp: "2026-12-17T18:00:00Z",
        mealTime: MealTime.Dinner,
        mealOrder: 1,
        energy: 400,
        protein: 15,
        carbohydrate: 45,
        fat: 18,
      },
      {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_en: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
        categoryId: 21,
        day: "2026-12-18",
        timestamp: "2026-12-18T13:00:00Z",
        mealTime: MealTime.Lunch,
        mealOrder: 1,
        energy: 400,
        protein: 15,
        carbohydrate: 45,
        fat: 18,
      },
    ];

    const input = buildInput(undefined, {
      date: "2026-12-18",
      foodHistory: history,
    });
    const structured = generateStructuredAIRecommendation(input, "ar");
    expect(structured.historyInsights.recentDaysCount).toBe(3);
    expect(structured.historyInsights.ultraProcessedSharePct).toBeGreaterThanOrEqual(75);
    expect(structured.recommendations.some((r) => r.id === "history_processed_pattern")).toBe(true);

    const arT = i18n.getFixedT("ar");
    const localizedAr = localizeAIRecommendation(
      structured,
      (k, p) => (p ? String(arT(k, p)) : String(arT(k))),
      "ar",
    );
    expect(localizedAr.comments).not.toContain("aiRecommendation.");
    expect(localizedAr.suggestions).not.toContain("aiRecommendation.");
    expect(localizedAr.historySummary).toContain("3");

    // End-to-end service integration check
    Storage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m-test-1",
          day: "2026-12-18",
          createdAt: "2026-12-18T12:00:00Z",
          mealTime: MealTime.Lunch,
          food: [
            makeFood({
              id: "chicken-1",
              name: "Grilled Chicken Breast",
              name_en: "Grilled Chicken Breast",
              name_ar: "صدر دجاج مشوي",
              category_id: 5,
              energy: 220,
              protein: 40,
              carbohydrate: 0,
              total_fat: 5,
              fatty_acids: 1.3,
              sodium: 90,
            }),
          ],
        },
      ]),
    );
    Storage.setItem(
      "WATER_INTAKES",
      JSON.stringify([{ createdAt: "2026-12-18T11:00:00Z", day: "2026-12-18", ml: 1500 }]),
    );

    const serviceResult = await fetchAiRecommendation("2026-12-18", {
      language: "ar",
      now: new Date("2026-12-18T13:30:00"),
    });
    expect(serviceResult.foodImpacts).toHaveLength(1);
    expect(serviceResult.foodImpacts[0].name).toBe("صدر دجاج مشوي");
    expect(serviceResult.targetsSnapshot.waterConsumedMl).toBe(1500);
    expect(serviceResult.dailyContext.isFirstMealOfDay).toBe(true);
    expect(serviceResult.dailyContext.suppressDayVerdict).toBe(true);
    expect(serviceResult["healthiness-point"]).toBeNull();
  });

  it("never leaves unresolved {{placeholder}} tokens in localized output across scenarios in en and ar", () => {
    const donut = makeFood({
      id: "donut-heavy",
      name: "Pillsbury Cinnamon Roll",
      name_en: "Pillsbury Cinnamon Roll",
      name_ar: "لفائف القرفة بالسكر",
      category_id: 21,
      energy: 1400,
      protein: 14,
      carbohydrate: 220,
      sugars_total: 110,
      fiber_total: 2,
      total_fat: 55,
      fatty_acids: 24,
      sodium: 2900,
      additionalNutrients: [{ id: 1257, amount: 4.5 }],
    });

    const input = buildInput(
      (state) => {
        state.weeklySchedule.friday.executionLog.sleepHours = 4.5;
        state.weeklySchedule.friday.executionLog.stateTags = [
          "poor_sleep",
          "high_stress",
        ];
        state.profile.goal = "cut";
        state.profile.healthConditions =
          "hypertension, dyslipidemia, insulin resistance";
      },
      {
        date: "2026-12-18",
        now: new Date("2026-12-18T22:15:00"),
        meals: {
          ...emptyMeals(),
          [MealTime.Dinner]: [donut, { ...donut, id: "donut-heavy-2" }],
        },
        waterMl: 300,
      },
    );

    for (const lang of ["en", "ar"] as const) {
      const structured = generateStructuredAIRecommendation(input, lang);
      expect(
        structured.recommendations.some((r) => r.id === "who_fats_quality"),
      ).toBe(true);
      expect(
        structured.recommendations.some((r) => r.id === "who_free_sugar_limit"),
      ).toBe(true);
      expect(
        structured.recommendations.some((r) => r.id === "poor_sleep_regulation"),
      ).toBe(true);
      expect(
        structured.recommendations.some((r) => r.id === "sodium_high_balance"),
      ).toBe(true);

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        structured,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );

      const allStrings = [
        localized.comments,
        localized.suggestions,
        localized.historySummary,
        ...localized.activeScenarios.map((s) => s.title),
        ...localized.recommendations.flatMap((r) => [r.title, r.body, r.actionTip]),
        ...localized.foodImpacts.flatMap((f) => [
          f.name,
          f.personalImpact,
          ...f.qualityReasons,
        ]),
      ];

      for (const str of allStrings) {
        expect(str).not.toMatch(/\{\{.*?\}\}/);
        expect(str).not.toContain("aiRecommendation.");
      }
    }
  });

  it("prioritizes calm reset advice and suppresses eat-more/balanced-plate advice when daily calories are exceeded", () => {
    const heavyFeast = makeFood({
      id: "feast-1",
      name: "Large Restaurant Feast",
      name_en: "Large Restaurant Feast",
      name_ar: "وجبة مطعم كبيرة",
      category_id: 21,
      energy: 1650,
      protein: 55,
      carbohydrate: 170,
      total_fat: 80,
      fatty_acids: 24,
      sugars_total: 40,
      fiber_total: 4,
      sodium: 2700,
    });
    const meals = emptyMeals();
    meals[MealTime.Lunch] = [heavyFeast];
    meals[MealTime.Dinner] = [{ ...heavyFeast, id: "feast-2" }];

    const input = buildInput(
      (s) => {
        s.profile.goal = "maintain";
        s.weeklySchedule.friday.hasTraining = true;
        s.weeklySchedule.friday.sportType = "Crossfit mixed conditioning";
        s.weeklySchedule.friday.trainingDurationMinutes = 60;
      },
      { date: "2026-12-18", meals, now: new Date("2026-12-18T19:00:00"), waterMl: 1400 },
    );

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(input, lang);
      expect(rec.activeScenarios.some((s) => s.id === "calorie_limit_exceeded")).toBe(true);
      expect(rec.recommendations[0].id).toBe("calorie_surplus_alert");
      expect(rec.suggestionsRef.key).toBe("aiRecommendation.recs.calorieSurplusAction");
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.loggedOverCalories");

      // Contradictory "eat more / build a balanced plate" recommendations must be suppressed
      expect(rec.recommendations.some((r) => r.id.startsWith("sport_"))).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "fiber_produce_gap")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "protein_gap")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "bulk_calorie_under")).toBe(false);
      expect(rec.recommendations.some((r) => r.id.startsWith("micro_gap_"))).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "micro_high_sodium")).toBe(false);
      expect(
        rec.extraCommentRefs.some(
          (ref) => ref.key === "aiRecommendation.recs.calorieSurplusBody",
        ),
      ).toBe(false);

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      expect(localized.suggestions).not.toMatch(/\{\{.*?\}\}/);
      expect(localized.comments).not.toMatch(/\{\{.*?\}\}/);
      if (lang === "en") {
        expect(localized.recommendations[0].body.toLowerCase()).toContain("do not skip meals");
      } else {
        expect(localized.recommendations[0].body).toContain("لا تجوّع نفسك");
      }
    }
  });

  it("handles excessive protein and overhydration limits safely", () => {
    const chicken = makeFood({
      id: "chicken-xl",
      name: "Chicken Breast Pack",
      name_en: "Chicken Breast Pack",
      category_id: 5,
      energy: 950,
      protein: 210,
      carbohydrate: 0,
      total_fat: 12,
      fatty_acids: 3,
      sodium: 350,
    });
    const meals = emptyMeals();
    meals[MealTime.Lunch] = [chicken];

    const overInput = buildInput(
      (s) => {
        s.profile.goal = "maintain";
        s.profile.healthConditions = "CKD stage 2 kidney monitor";
      },
      { date: "2026-12-18", meals, waterMl: 5200 },
    );

    const rec = generateStructuredAIRecommendation(overInput, "en");
    expect(rec.activeScenarios.some((s) => s.id === "protein_exceeded")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "protein_limit_exceeded")).toBe(true);
    expect(rec.activeScenarios.some((s) => s.id === "overhydration_alert")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "water_limit_exceeded")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
    // Water excess & kidney safety rank ahead of general advice
    expect(["clinical_kidney_guard", "water_limit_exceeded"]).toContain(
      rec.recommendations[0].id,
    );
  });

  it("tailors protein, vitamin D, omega-3 history, and checklist advice for vegan users", () => {
    const veganLunch = makeFood({
      id: "rice-bowl",
      name: "White Rice Bowl",
      name_en: "White Rice Bowl",
      name_ar: "طبق أرز أبيض",
      category_id: 20,
      energy: 420,
      protein: 8,
      carbohydrate: 90,
      total_fat: 2,
      fiber_total: 2,
      sodium: 120,
    });
    const meals = emptyMeals();
    meals[MealTime.Lunch] = [veganLunch];

    const history: FoodLogHistoryEntry[] = Array.from({ length: 6 }, (_, i) => ({
      foodId: `h-${i}`,
      name: "Lentil Soup",
      name_en: "Lentil Soup",
      name_ar: "شوربة عدس",
      categoryId: 16,
      day: i < 3 ? "2026-12-16" : "2026-12-17",
      timestamp: `2026-12-${i < 3 ? "16" : "17"}T13:00:00Z`,
      mealTime: MealTime.Lunch,
      mealOrder: i + 1,
      energy: 250,
      protein: 14,
      carbohydrate: 40,
      fat: 3,
    }));

    const veganInput = buildInput(
      (s) => {
        s.profile.foodSources.dietaryPattern = "vegan";
        s.profile.sunExposure = "minimal";
      },
      {
        date: "2026-12-18",
        now: new Date("2026-12-18T17:00:00"),
        meals,
        waterMl: 1800,
        foodHistory: history,
      },
    );

    const rec = generateStructuredAIRecommendation(veganInput, "en");
    expect(rec.activeScenarios.some((s) => s.id === "plant_based_diet")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "plant_based_checklist")).toBe(true);
    expect(
      rec.recommendations.find((r) => r.id === "protein_gap")?.actionTip.key,
    ).toBe("aiRecommendation.recs.proteinGapPlantAction");
    expect(
      rec.recommendations.find((r) => r.id === "sun_vitamin_d")?.actionTip.key,
    ).toBe("aiRecommendation.recs.vitaminDPlantAction");
    expect(
      rec.recommendations.find((r) => r.id === "history_omega3_pattern")?.actionTip.key,
    ).toBe("aiRecommendation.recs.historyOmega3PlantAction");
  });

  it("handles thyroid, GLP-1, warfarin, anemia, gout (without kidney alert), GI/IBS Arabic names, PCOS, and dyslipidemia", () => {
    const friedPotatoesAr = makeFood({
      id: "fries-ar",
      name: "بطاطس مقلية",
      name_en: "Side Dish",
      name_ar: "بطاطس مقلية",
      category_id: 11,
      energy: 360,
      protein: 4,
      carbohydrate: 48,
      total_fat: 18,
      fatty_acids: 4,
      sodium: 340,
    });
    const liverDish = makeFood({
      id: "liver-1",
      name: "Beef Liver",
      name_en: "Beef Liver",
      name_ar: "كبدة بقري",
      category_id: 5,
      energy: 220,
      protein: 28,
      carbohydrate: 5,
      total_fat: 6,
      sodium: 110,
    });
    const meals = emptyMeals();
    meals[MealTime.Lunch] = [friedPotatoesAr, liverDish];

    const multiClinicalInput = buildInput(
      (s) => {
        s.profile.healthConditions =
          "gout, anemia, IBS acid reflux, PCOS, high LDL cholesterol, hypothyroid";
        s.profile.medications = "levothyroxine, ozempic semaglutide, warfarin";
      },
      { date: "2026-12-18", meals, now: new Date("2026-12-18T14:30:00"), waterMl: 1800 },
    );

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(multiClinicalInput, lang);
      // Gout must NOT falsely trigger kidney/CKD warnings
      expect(rec.clinicalFlags.gout).toBe(true);
      expect(rec.clinicalFlags.kidneyCaution).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "gout_prevention")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "thyroid_medication_timing")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "glp1_nutrition_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "warfarin_vitamin_k_consistency")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "anemia_iron_absorption")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "gi_reflux_ibs_timing")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "pcos_metabolic_balance")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "dyslipidemia_heart_habits")).toBe(true);

      // Liver triggers gout caution; Arabic fried potatoes trigger GI caution
      const liverImpact = rec.foodImpacts.find((f) => f.id === "liver-1");
      expect(liverImpact?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.goutTriggerCaution",
      );

      const friesImpact = rec.foodImpacts.find((f) => f.id === "fries-ar");
      expect(friesImpact?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.giIrritationCaution",
      );

      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      for (const s of [
        localized.comments,
        localized.suggestions,
        ...localized.activeScenarios.map((x) => x.title),
        ...localized.recommendations.flatMap((r) => [r.title, r.body, r.actionTip]),
      ]) {
        expect(s).not.toMatch(/\{\{.*?\}\}/);
        expect(s).not.toContain("aiRecommendation.");
      }
    }
  });

  it("enforces life-stage safety (teen cut, older adult, postpartum), alcohol alerts, severe undereating, and low energy", () => {
    const teenInput = buildInput((s) => {
      s.profile.age = 16;
      s.profile.goal = "cut";
    });
    const teenRec = generateStructuredAIRecommendation(teenInput, "en");
    expect(teenRec.targetsSnapshot.caffeineLimitMg).toBe(100);
    expect(teenRec.recommendations[0].id).toBe("teen_growth_safety");

    const olderInput = buildInput((s) => {
      s.profile.age = 70;
      s.weeklySchedule.friday.executionLog.energyLevel = 2;
    });
    const olderRec = generateStructuredAIRecommendation(olderInput, "en");
    expect(olderRec.recommendations.some((r) => r.id === "older_adult_aging_care")).toBe(true);
    expect(olderRec.recommendations.some((r) => r.id === "low_energy_care")).toBe(true);

    const postpartumInput = buildInput((s) => {
      s.profile.sex = "female";
      s.profile.physiologicalStatus = "postpartum";
      s.profile.goal = "cut";
    });
    const postpartumRec = generateStructuredAIRecommendation(postpartumInput, "en");
    expect(postpartumRec.recommendations.some((r) => r.id === "postpartum_support")).toBe(true);

    const wine = makeFood({
      id: "wine-1",
      name: "Red Wine",
      name_en: "Red Wine",
      category_id: 14,
      energy: 125,
      protein: 0,
      carbohydrate: 4,
      total_fat: 0,
      alcohol: 14,
    });
    const wineMeals = emptyMeals();
    wineMeals[MealTime.Dinner] = [wine];

    const pregAlcoholInput = buildInput(
      (s) => {
        s.profile.sex = "female";
        s.profile.physiologicalStatus = "pregnant";
        s.profile.healthConditions = "type 2 diabetes";
      },
      { date: "2026-12-18", meals: wineMeals, now: new Date("2026-12-18T20:00:00"), waterMl: 2000 },
    );
    const pregAlcoholRec = generateStructuredAIRecommendation(pregAlcoholInput, "ar");
    expect(pregAlcoholRec.recommendations.some((r) => r.id === "alcohol_pregnant_alert")).toBe(true);
    expect(pregAlcoholRec.recommendations.some((r) => r.id === "severe_undereating")).toBe(true);
    expect(
      pregAlcoholRec.recommendations.find((r) => r.id === "severe_undereating")?.body.key,
    ).toBe("aiRecommendation.recs.severeUndereatingDiabetesBody");
    expect(["alcohol_pregnant_alert", "severe_undereating"]).toContain(
      pregAlcoholRec.recommendations[0].id,
    );

    const nonPregAlcoholInput = buildInput(undefined, {
      date: "2026-12-18",
      meals: wineMeals,
      now: new Date("2026-12-18T20:00:00"),
      waterMl: 2000,
    });
    const nonPregAlcoholRec = generateStructuredAIRecommendation(nonPregAlcoholInput, "en");
    expect(nonPregAlcoholRec.recommendations.some((r) => r.id === "alcohol_recovery")).toBe(true);
  });

  it("prevents regression bugs: 1 PM coffee, calorie-dense low-fiber junk, overhydration reset copy, and past-day hydration", () => {
    const lunchCoffee = makeFood({
      id: "coffee-lunch",
      name: "Filter Coffee",
      name_en: "Filter Coffee",
      category_id: 14,
      energy: 5,
      protein: 0,
      carbohydrate: 0,
      total_fat: 0,
      caffeine: 90,
    });
    const junkFeast = makeFood({
      id: "junk-feast",
      name: "Mega Pizza Feast",
      name_en: "Mega Pizza Feast",
      category_id: 21,
      energy: 3250,
      protein: 80,
      carbohydrate: 360,
      total_fat: 140,
      fatty_acids: 45,
      sugars_total: 40,
      fiber_total: 10,
      sodium: 3800,
    });

    const meals = emptyMeals();
    meals[MealTime.Lunch] = [lunchCoffee, junkFeast];

    const bugCheckInput = buildInput(
      (s) => {
        s.weeklySchedule.friday.executionLog.mealTimingNotes = "Had coffee at 1:00 PM with lunch";
      },
      { date: "2026-12-18", meals, now: new Date("2026-12-18T19:00:00"), waterMl: 5200 },
    );

    const rec = generateStructuredAIRecommendation(bugCheckInput, "en");
    expect(rec.stateSummary.lateCaffeineFlag).toBe(false);
    const feastImpact = rec.foodImpacts.find((f) => f.id === "junk-feast");
    expect(
      feastImpact?.qualityReasons.some((r) => r.key.includes("fiberRich")),
    ).toBe(false);
    expect(
      rec.recommendations.find((r) => r.id === "calorie_surplus_alert")?.actionTip.key,
    ).toBe("aiRecommendation.recs.calorieSurplusNoExtraWaterAction");

    const pastDayInput = buildInput(undefined, {
      date: "2026-12-16",
      now: new Date("2026-12-18T12:00:00"),
      waterMl: 200,
    });
    const pastRec = generateStructuredAIRecommendation(pastDayInput, "en");
    expect(pastRec.timeOfDayPhase).toBe("past_day");
    expect(pastRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
  });

  it("handles grapefruit-drug alerts, celiac gluten alerts, fatty liver fructose, migraine nitrates, kidney stones oxalate pairing, and separates kidney stones from CKD", () => {
    const grapefruitJuice = makeFood({
      id: "gf-1",
      name: "عصير جريب فروت",
      name_en: "Grapefruit Juice",
      name_ar: "عصير جريب فروت",
      category_id: 14,
      energy: 110,
      protein: 1,
      carbohydrate: 26,
      total_fat: 0,
      sugars_total: 22,
      fiber_total: 0,
      sodium: 5,
    });
    const wheatBread = makeFood({
      id: "bread-1",
      name: "خبز قمح",
      name_en: "Wheat Bread",
      name_ar: "خبز قمح",
      category_id: 17,
      energy: 180,
      protein: 6,
      carbohydrate: 34,
      total_fat: 2,
      fiber_total: 3,
      sodium: 280,
    });
    const pepperoni = makeFood({
      id: "pep-1",
      name: "ببروني",
      name_en: "Pepperoni Slices",
      name_ar: "ببروني",
      category_id: 5,
      energy: 210,
      protein: 10,
      carbohydrate: 1,
      total_fat: 18,
      fatty_acids: 7,
      sodium: 700,
    });
    const spinach = makeFood({
      id: "spin-1",
      name: "سبانخ",
      name_en: "Fresh Spinach",
      name_ar: "سبانخ",
      category_id: 11,
      energy: 25,
      protein: 3,
      carbohydrate: 4,
      total_fat: 0,
      fiber_total: 2,
      sodium: 70,
    });
    const soda = makeFood({
      id: "soda-fl",
      name: "Sweet Soda",
      name_en: "Sweet Soda",
      name_ar: "مشروب غازي",
      category_id: 14,
      energy: 150,
      protein: 0,
      carbohydrate: 39,
      total_fat: 0,
      sugars_total: 39,
      fiber_total: 0,
    });

    const meals = emptyMeals();
    meals[MealTime.Lunch] = [grapefruitJuice, wheatBread, pepperoni, spinach, soda];

    const input = buildInput(
      (s) => {
        s.profile.healthConditions =
          "fatty liver MASLD, حصوات الكلى kidney stones, celiac, lactose intolerance, osteoporosis, migraine, gallbladder stones";
        s.profile.medications =
          "atorvastatin, prednisone, omeprazole, metformin, amoxicillin antibiotic";
        s.profile.goal = "cut";
        s.profile.goalPace = "aggressive";
      },
      { date: "2026-12-18", meals, now: new Date("2026-12-18T15:00:00"), waterMl: 1200 },
    );

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(input, lang);
      // Kidney stones MUST NOT falsely trigger CKD warning
      expect(rec.clinicalFlags.kidneyStones).toBe(true);
      expect(rec.clinicalFlags.kidneyCaution).toBe(false);
      expect(rec.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2500);
      expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(false);

      // Grapefruit interaction is Tier 0 top priority
      expect(rec.recommendations[0].id).toBe("grapefruit_drug_alert");
      expect(rec.recommendations.some((r) => r.id === "celiac_gluten_alert")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "fatty_liver_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "kidney_stones_prevention")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "lactose_calcium_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "osteoporosis_bone_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "migraine_trigger_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "gallbladder_care")).toBe(true);
      expect(
        rec.recommendations.find((r) => r.id === "gallbladder_care")?.body.key,
      ).toBe("aiRecommendation.recs.gallbladderRapidCutBody");
      expect(rec.recommendations.some((r) => r.id === "corticosteroids_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "ppi_metformin_b12_care")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "antibiotics_spacing")).toBe(true);

      // Food-level impacts
      expect(rec.foodImpacts.find((f) => f.id === "gf-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.grapefruitDrugCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "bread-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.celiacGlutenCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "soda-fl")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.fattyLiverFructoseCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "pep-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.migraineNitrateCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "spin-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.kidneyStonesOxalateTip",
      );

      // Zero unresolved placeholders or raw keys
      const tFn = i18n.getFixedT(lang);
      const localized = localizeAIRecommendation(
        rec,
        (k, p) => (p ? String(tFn(k, p)) : String(tFn(k))),
        lang,
      );
      for (const s of [
        localized.comments,
        localized.suggestions,
        ...localized.activeScenarios.map((x) => x.title),
        ...localized.recommendations.flatMap((r) => [r.title, r.body, r.actionTip]),
        ...localized.foodImpacts.map((f) => f.personalImpact),
      ]) {
        expect(s).not.toMatch(/\{\{.*?\}\}/);
        expect(s).not.toContain("aiRecommendation.");
      }
    }
  });

  it("respects heart failure fluid cap, Ramadan fasting rhythm, and night-shift pacing", () => {
    const hfInput = buildInput(
      (s) => {
        s.profile.healthConditions = "heart failure قصور القلب";
      },
      { date: "2026-12-18", now: new Date("2026-12-18T17:00:00"), waterMl: 800 },
    );
    const hfRec = generateStructuredAIRecommendation(hfInput, "en");
    expect(hfRec.targetsSnapshot.waterTargetMl).toBeLessThanOrEqual(2000);
    expect(hfRec.recommendations[0].id).toBe("heart_failure_care");
    expect(hfRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);

    const ramadanInput = buildInput(
      (s) => {
        s.weeklySchedule.friday.executionLog.mealTimingNotes = "صيام رمضان - إفطار وسحور";
      },
      { date: "2026-12-18", now: new Date("2026-12-18T14:00:00"), waterMl: 0 },
    );
    const ramadanRec = generateStructuredAIRecommendation(ramadanInput, "ar");
    expect(ramadanRec.recommendations.some((r) => r.id === "ramadan_fasting_guide")).toBe(true);
    expect(ramadanRec.recommendations.some((r) => r.id === "midday_missed_meals")).toBe(false);
    expect(ramadanRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);

    const heavyDinner = makeFood({
      id: "shift-meal",
      name: "Chicken Rice Plate",
      name_en: "Chicken Rice Plate",
      category_id: 5,
      energy: 820,
      protein: 45,
      carbohydrate: 95,
      total_fat: 24,
      sodium: 650,
    });
    const shiftMeals = emptyMeals();
    shiftMeals[MealTime.Dinner] = [heavyDinner];

    const shiftInput = buildInput(
      (s) => {
        s.weeklySchedule.friday.executionLog.mealTimingNotes = "working night shift";
      },
      { date: "2026-12-18", meals: shiftMeals, now: new Date("2026-12-18T22:00:00"), waterMl: 2000 },
    );
    const shiftRec = generateStructuredAIRecommendation(shiftInput, "en");
    expect(shiftRec.recommendations.some((r) => r.id === "night_shift_nutrition")).toBe(true);
    expect(shiftRec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);
    expect(shiftRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
  });

  it("does not leak weekly micronutrient scores or recommendations onto an unlogged day", () => {
    const date = "2026-12-18";
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, sunExposure: "minimal" },
      date,
      "recommended",
    );
    const plan = computeIntegratedNutritionPlan(state);
    const priorLogs = [
      {
        date: "2026-12-15",
        mealsCount: 2,
        foodMealsCount: 2,
        calories: 2000,
        proteinGrams: 120,
        carbsGrams: 220,
        fatGrams: 65,
        waterMl: 2000,
        hasMicronutrientData: true,
        hasFoodMicronutrientData: true,
        micronutrientTotals: {
          iron: 4,
          vitamin_d: 3,
          calcium: 500,
          vitamin_c: 90,
          sodium: 3600,
        },
      },
      {
        date: "2026-12-16",
        mealsCount: 2,
        foodMealsCount: 2,
        calories: 2000,
        proteinGrams: 120,
        carbsGrams: 220,
        fatGrams: 65,
        waterMl: 2000,
        hasMicronutrientData: true,
        hasFoodMicronutrientData: true,
        micronutrientTotals: {
          iron: 5,
          vitamin_d: 4,
          calcium: 600,
          vitamin_c: 85,
          sodium: 3500,
        },
      },
    ];
    const microAnalysis = analyzeMicronutrients({
      state,
      isoDate: date,
      appSignals: { todayWaterMl: 0, dailyLogs: priorLogs },
    });

    const rec = generateStructuredAIRecommendation(
      {
        date,
        now: new Date(`${date}T14:00:00`),
        meals: emptyMeals(),
        waterMl: 0,
        foodHistory: [],
        nutritionState: state,
        nutritionPlan: plan,
        micronutrientAnalysis: microAnalysis,
        dailyLogs: priorLogs,
      },
      "en",
    );

    expect(rec.scoreBreakdown.micronutrients).toBeNull();
    expect(rec.scoreBreakdown.overall).toBeNull();
    expect(
      rec.recommendations.some(
        (r) =>
          r.id.startsWith("micro_gap_") ||
          r.id.startsWith("micro_high_") ||
          r.id.startsWith("micro_interaction_"),
      ),
    ).toBe(false);
  });

  it("prioritizes day-specific usualBedtime over profile.usualBedtime in dailyContext.circadianSchedule", () => {
    const input = buildInput(
      (s) => {
        s.profile.usualBedtime = "23:00";
        s.weeklySchedule.friday.executionLog.usualBedtime = "02:30";
      },
      {
        date: "2026-12-18",
        now: new Date("2026-12-18T22:15:00+02:00"),
        timezone: "Africa/Cairo",
        timeVerified: true,
      },
    );

    const rec = generateStructuredAIRecommendation(input, "en");
    expect(rec.dailyContext.circadianSchedule?.bedLocalTime).toBe("02:30");
    expect(rec.dailyContext.circadianSchedule?.source).toBe("user_schedule");
    expect(rec.dailyContext.circadianSchedule?.tier).toBe("very_late");
  });

  it("evaluates micronutrients strictly from today in fetchAiRecommendation even when prior days had rich weekly micronutrient intake", async () => {
    getMockStorage().clear();
    const today = "2026-12-18";
    const priorMeals = [
      {
        id: "p-1",
        mealTime: MealTime.Lunch,
        createdAt: "2026-12-16T13:00:00.000Z",
        consumedAt: "2026-12-16T13:00:00.000Z",
        day: "2026-12-16",
        food: [
          makeFood({
            name: "Fortified Salmon Bowl",
            energy: 650,
            protein: 48,
            carbohydrate: 50,
            total_fat: 24,
            vitamin_d: 30,
            iron: 14,
            calcium: 900,
            vitamin_c: 120,
            potassium: 2800,
            magnesium: 360,
            zinc: 12,
            folate: 350,
          }),
        ],
      },
      {
        id: "p-2",
        mealTime: MealTime.Dinner,
        createdAt: "2026-12-17T19:00:00.000Z",
        consumedAt: "2026-12-17T19:00:00.000Z",
        day: "2026-12-17",
        food: [
          makeFood({
            name: "Fortified Salmon Bowl 2",
            energy: 650,
            protein: 48,
            carbohydrate: 50,
            total_fat: 24,
            vitamin_d: 30,
            iron: 14,
            calcium: 900,
            vitamin_c: 120,
            potassium: 2800,
            magnesium: 360,
            zinc: 12,
            folate: 350,
          }),
        ],
      },
      {
        id: "t-1",
        mealTime: MealTime.Lunch,
        createdAt: "2026-12-18T13:00:00.000Z",
        consumedAt: "2026-12-18T13:00:00.000Z",
        day: today,
        food: [
          makeFood({
            name: "White Rice & Oil",
            energy: 420,
            protein: 6,
            carbohydrate: 82,
            total_fat: 7,
            sodium: 300,
            potassium: 40,
            calcium: 5,
            iron: 0.2,
            magnesium: 10,
            zinc: 0.4,
            vitamin_d: 0,
            vitamin_c: 0,
            folate: 5,
          }),
        ],
      },
    ];
    Storage.setItem("MEALS", JSON.stringify(priorMeals));

    const rec = await fetchAiRecommendation(today, {
      now: new Date("2026-12-18T15:00:00"),
      timezone: "Africa/Cairo",
      timeVerified: true,
      language: "en",
    });

    // Today has near-zero vitamin D and micronutrients despite 2026-12-16 & 2026-12-17
    // having high vitamin D/calcium/iron -> advisor score must reflect today only (< 6).
    expect(rec.scoreBreakdown.micronutrients).not.toBeNull();
    expect(rec.scoreBreakdown.micronutrients as number).toBeLessThan(6);
  });
});




