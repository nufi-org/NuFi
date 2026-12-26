import Storage from "@/src/storage";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
} from "@/src/utils/nutritionSystem";
import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";
import { fetchAiRecommendation } from "@/src/utils/services";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import {
  assertNoLocalizationLeaks,
  buildTestRecommendationInput,
  collectLocalizedCopyStrings,
  createEmptyTestMeals,
  localizeForTest,
  makeTestFood,
  type TestFoodOverrides,
  type TestInputOptions,
} from "../__fixtures__/testFixtures";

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

const makeFood = (overrides: TestFoodOverrides): Food => makeTestFood(overrides, 11);

const buildInput = (
  mutateState?: (state: NutritionSystemState) => void,
  overrides?: Omit<TestInputOptions, "mutateState">,
) => buildTestRecommendationInput({ ...overrides, mutateState });

const assertCleanInBothLanguages = (
  input: ReturnType<typeof buildInput>,
  check?: (
    rec: ReturnType<typeof generateStructuredAIRecommendation>,
    localized: ReturnType<typeof localizeForTest>,
    lang: "en" | "ar",
  ) => void,
) => {
  for (const lang of ["en", "ar"] as const) {
    const rec = generateStructuredAIRecommendation(input, lang);
    const localized = localizeForTest(rec, lang);
    check?.(rec, localized, lang);
    assertNoLocalizationLeaks(collectLocalizedCopyStrings(localized));
  }
};

const makeHistoryEntry = (
  day: string,
  mealOrder: number,
  overrides: Partial<FoodLogHistoryEntry>,
): FoodLogHistoryEntry => ({
  foodId: overrides.foodId ?? `h-${day}-${mealOrder}`,
  name: overrides.name ?? "Sample Item",
  name_en: overrides.name_en ?? overrides.name ?? "Sample Item",
  name_ar: overrides.name_ar ?? "عنصر تجريبي",
  categoryId: overrides.categoryId ?? 21,
  day,
  timestamp: overrides.timestamp ?? `${day}T13:00:00Z`,
  mealTime: overrides.mealTime ?? MealTime.Lunch,
  mealOrder,
  energy: overrides.energy ?? 400,
  protein: overrides.protein ?? 15,
  carbohydrate: overrides.carbohydrate ?? 45,
  fat: overrides.fat ?? 18,
});

const buildThyroidMedicationInput = () => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Lunch] = [
    makeFood({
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
    }),
    makeFood({
      id: "liver-1",
      name: "Beef Liver",
      name_ar: "كبدة بقري",
      category_id: 5,
      energy: 220,
      protein: 28,
      carbohydrate: 5,
      total_fat: 6,
      sodium: 110,
    }),
  ];

  return buildInput(
    (state) => {
      state.profile.healthConditions =
        "gout, anemia, IBS acid reflux, PCOS, high LDL cholesterol, hypothyroid";
      state.profile.medications = "levothyroxine, ozempic semaglutide, warfarin";
    },
    { meals, now: new Date("2026-12-18T14:30:00"), waterMl: 1800 },
  );
};

const buildGrapefruitMedicationFixture = () => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Lunch] = [
    makeFood({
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
    }),
    makeFood({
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
    }),
    makeFood({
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
    }),
    makeFood({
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
    }),
    makeFood({
      id: "soda-fl",
      name: "Sweet Soda",
      name_ar: "مشروب غازي",
      category_id: 14,
      energy: 150,
      protein: 0,
      carbohydrate: 39,
      total_fat: 0,
      sugars_total: 39,
      fiber_total: 0,
    }),
  ];

  return {
    input: buildInput(
      (state) => {
        state.profile.healthConditions =
          "fatty liver MASLD, حصوات الكلى kidney stones, celiac, lactose intolerance, osteoporosis, migraine, gallbladder stones";
        state.profile.medications =
          "atorvastatin, prednisone, omeprazole, metformin, amoxicillin antibiotic";
        state.profile.goal = "cut";
        state.profile.goalPace = "aggressive";
      },
      { meals, now: new Date("2026-12-18T15:00:00"), waterMl: 1200 },
    ),
    expectedFoodImpacts: [
      ["gf-1", "aiRecommendation.foodImpacts.grapefruitDrugCaution"],
      ["bread-1", "aiRecommendation.foodImpacts.celiacGlutenCaution"],
      ["soda-fl", "aiRecommendation.foodImpacts.fattyLiverFructoseCaution"],
      ["pep-1", "aiRecommendation.foodImpacts.migraineNitrateCaution"],
      ["spin-1", "aiRecommendation.foodImpacts.kidneyStonesOxalateTip"],
    ] as [string, string][],
  };
};

const buildWineMeals = (): Record<MealTime, Food[]> => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Dinner] = [
    makeFood({
      id: "wine-1",
      name: "Red Wine",
      category_id: 14,
      energy: 125,
      protein: 0,
      carbohydrate: 4,
      total_fat: 0,
      alcohol: 14,
    }),
  ];
  return meals;
};

const createFourteenDayHistoryFixture = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry("2026-12-16", 1, {
    foodId: "p1",
    name: "Pepperoni Pizza",
    name_ar: "بيتزا بيبروني",
    timestamp: "2026-12-16T14:00:00Z",
  }),
  makeHistoryEntry("2026-12-16", 2, {
    foodId: "p2",
    name: "Cola",
    name_ar: "كولا",
    categoryId: 14,
    timestamp: "2026-12-16T14:05:00Z",
    energy: 150,
    protein: 0,
    carbohydrate: 39,
    fat: 0,
  }),
  makeHistoryEntry("2026-12-17", 1, {
    foodId: "p1",
    name: "Pepperoni Pizza",
    name_ar: "بيتزا بيبروني",
    mealTime: MealTime.Dinner,
    timestamp: "2026-12-17T18:00:00Z",
  }),
  makeHistoryEntry("2026-12-18", 1, {
    foodId: "p1",
    name: "Pepperoni Pizza",
    name_ar: "بيتزا بيبروني",
  }),
];

const storeHistoryServiceMeals = () => {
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
};

const buildPriorMicronutrientLogs = () => [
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
    micronutrientTotals: { iron: 4, vitamin_d: 3, calcium: 500, vitamin_c: 90, sodium: 3600 },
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
    micronutrientTotals: { iron: 5, vitamin_d: 4, calcium: 600, vitamin_c: 85, sodium: 3500 },
  },
];

const buildTodayMicronutrientMeals = (today: string) => {
  const richSalmon = makeFood({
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
  });

  return [
    {
      id: "p-1",
      mealTime: MealTime.Lunch,
      createdAt: "2026-12-16T13:00:00.000Z",
      consumedAt: "2026-12-16T13:00:00.000Z",
      day: "2026-12-16",
      food: [richSalmon],
    },
    {
      id: "p-2",
      mealTime: MealTime.Dinner,
      createdAt: "2026-12-17T19:00:00.000Z",
      consumedAt: "2026-12-17T19:00:00.000Z",
      day: "2026-12-17",
      food: [{ ...richSalmon, name: "Fortified Salmon Bowl 2" }],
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
};

beforeEach(() => {
  getMockStorage().clear();
  jest.clearAllMocks();
});

describe("AI Recommendation Engine — Scoring & Non-Meal Days", () => {
  it("returns null scores for unlogged days and scores only logged pillars", () => {
    const emptyRec = generateStructuredAIRecommendation(
      buildInput(undefined, { now: new Date("2026-12-18T14:00:00"), waterMl: 0 }),
      "en",
    );
    expect(emptyRec.scoreBreakdown).toEqual({
      overall: null,
      macroAlignment: null,
      foodQuality: null,
      hydration: null,
      micronutrients: null,
      recoveryAndTiming: null,
    });
    expect(emptyRec["healthiness-point"]).toBeNull();

    const waterOnlyRec = generateStructuredAIRecommendation(
      buildInput(undefined, { now: new Date("2026-12-18T14:00:00"), waterMl: 1200 }),
      "en",
    );
    expect(waterOnlyRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.foodQuality).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.micronutrients).toBeNull();
    expect(waterOnlyRec.scoreBreakdown.recoveryAndTiming).toBeNull();
    expect(typeof waterOnlyRec.scoreBreakdown.hydration).toBe("number");
    expect(waterOnlyRec.scoreBreakdown.overall).toBeNull();
    expect(waterOnlyRec["healthiness-point"]).toBeNull();
    expect(waterOnlyRec.activeScenarios.some((s) => s.id === "water_only_day")).toBe(true);
    expect(waterOnlyRec.recommendations.some((r) => r.id === "water_only_status")).toBe(true);
  });

  it.each([
    {
      label: "water-only reaching target",
      waterMl: 3000,
      expectedScenario: "water_only_day",
      expectedCommentKey: "aiRecommendation.summary.waterOnly",
      expectedHydration: 10,
      checkRecovery: false,
    },
    {
      label: "recovery-only with sleep",
      waterMl: 0,
      mutate: (s: NutritionSystemState) => {
        s.weeklySchedule.friday.executionLog.sleepHours = 8;
        s.weeklySchedule.friday.executionLog.sleepQuality = 4;
      },
      expectedScenario: "recovery_only_day",
      checkRecovery: true,
    },
    {
      label: "supplements-only",
      waterMl: 0,
      meals: (): Record<MealTime, Food[]> => {
        const m = createEmptyTestMeals();
        m[MealTime.Supplements] = [
          makeFood({
            id: "supp-vit-d",
            name: "Vitamin D3 Supplement",
            energy: 0,
            protein: 0,
            carbohydrate: 0,
            total_fat: 0,
            vitamin_d: 25,
          }),
        ];
        return m;
      },
      expectedScenario: "supplements_only_day",
      checkRecovery: false,
    },
    {
      label: "water + sleep non-meal partial",
      waterMl: 1200,
      mutate: (s: NutritionSystemState) => {
        s.weeklySchedule.friday.executionLog.sleepHours = 7.5;
      },
      expectedScenario: "non_meal_partial_day",
      checkRecovery: true,
      checkHydrationNumber: true,
    },
    {
      label: "zero-calorie water drink",
      waterMl: 500,
      meals: (): Record<MealTime, Food[]> => {
        const m = createEmptyTestMeals();
        m[MealTime.Drink] = [
          makeFood({
            id: "plain-water-drink",
            name: "Water",
            category_id: 14,
            energy: 0,
            protein: 0,
            carbohydrate: 0,
            total_fat: 0,
            water: 250,
          }),
        ];
        return m;
      },
      expectedScenario: "water_only_day",
      checkRecovery: false,
    },
  ])("never emits overall score for $label and localizes cleanly", (scenario) => {
    const rec = generateStructuredAIRecommendation(
      buildInput(scenario.mutate, {
        now: new Date("2026-12-18T14:00:00"),
        waterMl: scenario.waterMl,
        meals: scenario.meals?.(),
      }),
      "en",
    );
    expect(rec.scoreBreakdown.overall).toBeNull();
    expect(rec["healthiness-point"]).toBeNull();
    expect(rec.activeScenarios.some((s) => s.id === scenario.expectedScenario)).toBe(true);
    if (scenario.expectedHydration !== undefined) {
      expect(rec.scoreBreakdown.hydration).toBe(scenario.expectedHydration);
    }
    if (scenario.expectedCommentKey) {
      expect(rec.commentsRef.key).toBe(scenario.expectedCommentKey);
    }
    if (scenario.checkRecovery) {
      expect(typeof rec.scoreBreakdown.recoveryAndTiming).toBe("number");
    }
    if (scenario.checkHydrationNumber) {
      expect(typeof rec.scoreBreakdown.hydration).toBe("number");
    }
    for (const lang of ["en", "ar"] as const) {
      const loc = localizeForTest(rec, lang);
      assertNoLocalizationLeaks([
        loc.comments,
        loc.suggestions,
        ...loc.activeScenarios.map((b) => b.title),
      ]);
    }
  });

  it("handles morning vs afternoon unlogged timing appropriately", () => {
    const morningRec = generateStructuredAIRecommendation(
      buildInput(undefined, { now: new Date("2026-12-18T08:15:00"), waterMl: 500 }),
      "en",
    );
    expect(morningRec.timeOfDayPhase).toBe("morning");
    expect(morningRec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
    expect(morningRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(typeof morningRec.scoreBreakdown.hydration).toBe("number");

    const afternoonRec = generateStructuredAIRecommendation(
      buildInput(undefined, { now: new Date("2026-12-18T17:00:00"), waterMl: 400 }),
      "en",
    );
    expect(afternoonRec.timeOfDayPhase).toBe("afternoon");
    expect(afternoonRec.recommendations.some((r) => r.id === "midday_missed_meals")).toBe(true);
    expect(afternoonRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(afternoonRec.scoreBreakdown.hydration!).toBeLessThan(
      morningRec.scoreBreakdown.hydration!,
    );
  });
});

describe("AI Recommendation Engine — Food Quality, Sports & Over-Budget Precedence", () => {
  it("differentiates food quality and personal clinical impacts", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      makeFood({
        id: "burger-1",
        name: "Double Cheeseburger & Fries",
        category_id: 21,
        energy: 780,
        protein: 28,
        carbohydrate: 62,
        total_fat: 45,
        fatty_acids: 16,
        sugars_total: 14,
        fiber_total: 1,
        sodium: 1380,
      }),
      makeFood({
        id: "soda-1",
        name: "Cola Soda",
        category_id: 14,
        energy: 150,
        protein: 0,
        carbohydrate: 39,
        total_fat: 0,
        fatty_acids: 0,
        sugars_total: 39,
        fiber_total: 0,
        sodium: 45,
      }),
    ];
    meals[MealTime.Dinner] = [
      makeFood({
        id: "salmon-1",
        name: "Wild Baked Salmon",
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
      }),
    ];

    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.profile.healthConditions = "Type 2 Diabetes and Hypertension";
          s.profile.physiologicalStatus = "medical_condition";
        },
        { meals, now: new Date("2026-12-18T20:00:00") },
      ),
      "en",
    );
    expect(rec.foodImpacts.find((f) => f.id === "burger-1")).toMatchObject({
      qualityTier: "ultra_processed_limit",
      impactTone: "caution",
      personalImpact: { key: "aiRecommendation.foodImpacts.hypertensionSodiumCaution" },
    });
    expect(rec.foodImpacts.find((f) => f.id === "soda-1")?.personalImpact.key).toBe(
      "aiRecommendation.foodImpacts.diabetesGlycemicCaution",
    );
    expect(rec.foodImpacts.find((f) => f.id === "salmon-1")).toMatchObject({
      qualityTier: "whole_nutrient_dense",
      impactTone: "positive",
    });
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "clinical_diabetes_guide")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "sodium_high_balance")).toBe(true);
  });

  it("adapts across sport discipline, poor sleep, stress, and late caffeine", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Dinner] = [
      makeFood({
        id: "espresso-late",
        name: "Espresso",
        category_id: 14,
        energy: 15,
        protein: 0,
        carbohydrate: 2,
        total_fat: 0,
        caffeine: 140,
      }),
    ];

    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.exertionTier = "high";
          s.weeklySchedule.friday.sportType = "Long marathon running";
          s.weeklySchedule.friday.trainingDurationMinutes = 90;
          s.weeklySchedule.friday.executionLog.sleepHours = 5.5;
          s.weeklySchedule.friday.executionLog.stateTags = ["poor_sleep", "high_stress"];
        },
        { meals, now: new Date("2026-12-18T19:30:00"), waterMl: 900 },
      ),
      "en",
    );
    expect(rec.sportContext.discipline).toBe("endurance");
    for (const id of [
      "sport_endurance_fuel",
      "poor_sleep_regulation",
      "caffeine_timing_limit",
      "hydration_action",
      "stress_symptom_care",
    ]) {
      expect(rec.recommendations.some((r) => r.id === id)).toBe(true);
    }
  });

  it("prioritizes calm reset advice when daily calories are exceeded", () => {
    const heavyFeast = makeFood({
      id: "feast-1",
      name: "Large Restaurant Feast",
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
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [heavyFeast];
    meals[MealTime.Dinner] = [{ ...heavyFeast, id: "feast-2" }];

    const input = buildInput(
      (s) => {
        s.profile.goal = "maintain";
        s.weeklySchedule.friday.hasTraining = true;
        s.weeklySchedule.friday.sportType = "Crossfit mixed conditioning";
        s.weeklySchedule.friday.trainingDurationMinutes = 60;
      },
      { meals, now: new Date("2026-12-18T19:00:00"), waterMl: 1400 },
    );

    assertCleanInBothLanguages(input, (rec, localized, lang) => {
      expect(rec.activeScenarios.some((s) => s.id === "calorie_limit_exceeded")).toBe(true);
      expect(rec.recommendations[0].id).toBe("calorie_surplus_alert");
      expect(rec.suggestionsRef.key).toBe("aiRecommendation.recs.calorieSurplusAction");
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.loggedOverCalories");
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
      expect(localized.recommendations[0].body.toLowerCase()).toContain(
        lang === "en" ? "do not skip meals" : "لا تجوّع نفسك",
      );
    });
  });

  it("handles excessive protein and overhydration limits safely", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      makeFood({
        id: "chicken-xl",
        name: "Chicken Breast Pack",
        category_id: 5,
        energy: 950,
        protein: 210,
        carbohydrate: 0,
        total_fat: 12,
        fatty_acids: 3,
        sodium: 350,
      }),
    ];

    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.profile.goal = "maintain";
          s.profile.healthConditions = "CKD stage 2 kidney monitor";
        },
        { meals, waterMl: 5200 },
      ),
      "en",
    );
    expect(rec.activeScenarios.some((s) => s.id === "protein_exceeded")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "protein_limit_exceeded")).toBe(true);
    expect(rec.activeScenarios.some((s) => s.id === "overhydration_alert")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "water_limit_exceeded")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
    expect(["clinical_kidney_guard", "water_limit_exceeded"]).toContain(
      rec.recommendations[0].id,
    );
  });

  it("never leaves unresolved {{placeholder}} tokens in heavy saturated-fat/sugar scenarios", () => {
    const donut = makeFood({
      id: "donut-heavy",
      name: "Pillsbury Cinnamon Roll",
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
        state.weeklySchedule.friday.executionLog.stateTags = ["poor_sleep", "high_stress"];
        state.profile.goal = "cut";
        state.profile.healthConditions = "hypertension, dyslipidemia, insulin resistance";
      },
      {
        now: new Date("2026-12-18T22:15:00"),
        meals: {
          ...createEmptyTestMeals(),
          [MealTime.Dinner]: [donut, { ...donut, id: "donut-heavy-2" }],
        },
        waterMl: 300,
      },
    );

    assertCleanInBothLanguages(input, (structured) => {
      for (const id of [
        "who_fats_quality",
        "who_free_sugar_limit",
        "poor_sleep_regulation",
        "sodium_high_balance",
      ]) {
        expect(structured.recommendations.some((r) => r.id === id)).toBe(true);
      }
    });
  });

  it("tailors advice for vegan dietary patterns", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      makeFood({
        id: "rice-bowl",
        name: "White Rice Bowl",
        name_ar: "طبق أرز أبيض",
        category_id: 20,
        energy: 420,
        protein: 8,
        carbohydrate: 90,
        total_fat: 2,
        fiber_total: 2,
        sodium: 120,
      }),
    ];
    const foodHistory = Array.from({ length: 6 }, (_, i) =>
      makeHistoryEntry(i < 3 ? "2026-12-16" : "2026-12-17", i + 1, {
        foodId: `h-${i}`,
        name: "Lentil Soup",
        name_ar: "شوربة عدس",
        categoryId: 16,
        energy: 250,
        protein: 14,
        carbohydrate: 40,
        fat: 3,
      }),
    );

    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.profile.foodSources.dietaryPattern = "vegan";
          s.profile.sunExposure = "minimal";
        },
        { now: new Date("2026-12-18T17:00:00"), meals, waterMl: 1800, foodHistory },
      ),
      "en",
    );
    expect(rec.activeScenarios.some((s) => s.id === "plant_based_diet")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "plant_based_checklist")).toBe(true);
    expect(rec.recommendations.find((r) => r.id === "protein_gap")?.actionTip.key).toBe(
      "aiRecommendation.recs.proteinGapPlantAction",
    );
    expect(rec.recommendations.find((r) => r.id === "sun_vitamin_d")?.actionTip.key).toBe(
      "aiRecommendation.recs.vitaminDPlantAction",
    );
    expect(
      rec.recommendations.find((r) => r.id === "history_omega3_pattern")?.actionTip.key,
    ).toBe("aiRecommendation.recs.historyOmega3PlantAction");
  });
});

describe("AI Recommendation Engine — Clinical, Drug & Life-Stage Alerts", () => {
  it("enforces pregnancy safety guardrails and renal bounds", () => {
    const rec = generateStructuredAIRecommendation(
      buildInput((s) => {
        s.profile.sex = "female";
        s.profile.physiologicalStatus = "pregnant";
        s.profile.goal = "cut";
        s.profile.healthConditions = "CKD stage 2 kidney monitor";
      }),
      "en",
    );
    expect(rec.targetsSnapshot.caffeineLimitMg).toBe(200);
    expect(rec.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2700);
    expect(rec.recommendations.some((r) => r.id === "pregnancy_support")).toBe(true);
    expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(true);
  });

  it("covers thyroid, GLP-1, warfarin, anemia, gout (non-CKD), GI/IBS Arabic names, PCOS, and dyslipidemia", () => {
    const input = buildThyroidMedicationInput();
    assertCleanInBothLanguages(input, (rec) => {
      expect(rec.clinicalFlags.gout).toBe(true);
      expect(rec.clinicalFlags.kidneyCaution).toBe(false);
      expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(false);
      for (const id of [
        "gout_prevention",
        "thyroid_medication_timing",
        "glp1_nutrition_care",
        "warfarin_vitamin_k_consistency",
        "anemia_iron_absorption",
        "gi_reflux_ibs_timing",
        "pcos_metabolic_balance",
        "dyslipidemia_heart_habits",
      ]) {
        expect(rec.recommendations.some((r) => r.id === id)).toBe(true);
      }
      expect(rec.foodImpacts.find((f) => f.id === "liver-1")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.goutTriggerCaution",
      );
      expect(rec.foodImpacts.find((f) => f.id === "fries-ar")?.personalImpact.key).toBe(
        "aiRecommendation.foodImpacts.giIrritationCaution",
      );
    });
  });

  it("handles grapefruit-drug, celiac, fatty liver, migraine, kidney stones (non-CKD), and medication alerts", () => {
    const { input, expectedFoodImpacts } = buildGrapefruitMedicationFixture();
    assertCleanInBothLanguages(input, (rec) => {
      expect(rec.clinicalFlags.kidneyStones).toBe(true);
      expect(rec.clinicalFlags.kidneyCaution).toBe(false);
      expect(rec.targetsSnapshot.waterTargetMl).toBeGreaterThanOrEqual(2500);
      expect(rec.recommendations.some((r) => r.id === "clinical_kidney_guard")).toBe(false);
      expect(rec.recommendations[0].id).toBe("grapefruit_drug_alert");
      for (const id of [
        "celiac_gluten_alert",
        "fatty_liver_care",
        "kidney_stones_prevention",
        "lactose_calcium_care",
        "osteoporosis_bone_care",
        "migraine_trigger_care",
        "gallbladder_care",
        "corticosteroids_care",
        "ppi_metformin_b12_care",
        "antibiotics_spacing",
      ]) {
        expect(rec.recommendations.some((r) => r.id === id)).toBe(true);
      }
      expect(rec.recommendations.find((r) => r.id === "gallbladder_care")?.body.key).toBe(
        "aiRecommendation.recs.gallbladderRapidCutBody",
      );
      for (const [foodId, expectedKey] of expectedFoodImpacts) {
        expect(rec.foodImpacts.find((f) => f.id === foodId)?.personalImpact.key).toBe(
          expectedKey,
        );
      }
    });
  });

  it("enforces teen life-stage safety", () => {
    const teenRec = generateStructuredAIRecommendation(
      buildInput((state) => {
        state.profile.age = 16;
        state.profile.goal = "cut";
      }),
      "en",
    );
    expect(teenRec.targetsSnapshot.caffeineLimitMg).toBe(100);
    expect(teenRec.recommendations[0].id).toBe("teen_growth_safety");
  });

  it("applies older-adult and low-energy guidance", () => {
    const olderRec = generateStructuredAIRecommendation(
      buildInput((state) => {
        state.profile.age = 70;
        state.weeklySchedule.friday.executionLog.energyLevel = 2;
      }),
      "en",
    );
    expect(olderRec.recommendations.some((r) => r.id === "older_adult_aging_care")).toBe(true);
    expect(olderRec.recommendations.some((r) => r.id === "low_energy_care")).toBe(true);
  });

  it("supports postpartum users without aggressive weight-loss goals", () => {
    const postpartumRec = generateStructuredAIRecommendation(
      buildInput((state) => {
        state.profile.sex = "female";
        state.profile.physiologicalStatus = "postpartum";
        state.profile.goal = "cut";
      }),
      "en",
    );
    expect(postpartumRec.recommendations.some((r) => r.id === "postpartum_support")).toBe(true);
  });

  it("blocks alcohol during pregnancy and prioritizes the related alerts", () => {
    const pregAlcoholRec = generateStructuredAIRecommendation(
      buildInput(
        (state) => {
          state.profile.sex = "female";
          state.profile.physiologicalStatus = "pregnant";
          state.profile.healthConditions = "type 2 diabetes";
        },
        {
          meals: buildWineMeals(),
          now: new Date("2026-12-18T20:00:00"),
          waterMl: 2000,
        },
      ),
      "ar",
    );
    expect(pregAlcoholRec.recommendations.some((r) => r.id === "alcohol_pregnant_alert")).toBe(
      true,
    );
    expect(pregAlcoholRec.recommendations.some((r) => r.id === "severe_undereating")).toBe(true);
    expect(
      pregAlcoholRec.recommendations.find((r) => r.id === "severe_undereating")?.body.key,
    ).toBe("aiRecommendation.recs.severeUndereatingDiabetesBody");
    expect(["alcohol_pregnant_alert", "severe_undereating"]).toContain(
      pregAlcoholRec.recommendations[0].id,
    );
  });

  it("provides alcohol recovery guidance when not pregnant", () => {
    const nonPregAlcoholRec = generateStructuredAIRecommendation(
      buildInput(undefined, {
        meals: buildWineMeals(),
        now: new Date("2026-12-18T20:00:00"),
        waterMl: 2000,
      }),
      "en",
    );
    expect(nonPregAlcoholRec.recommendations.some((r) => r.id === "alcohol_recovery")).toBe(true);
  });

  it("caps fluids for heart failure and suppresses generic hydration advice", () => {
    const hfRec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.profile.healthConditions = "heart failure قصور القلب";
        },
        { now: new Date("2026-12-18T17:00:00"), waterMl: 800 },
      ),
      "en",
    );
    expect(hfRec.targetsSnapshot.waterTargetMl).toBeLessThanOrEqual(2000);
    expect(hfRec.recommendations[0].id).toBe("heart_failure_care");
    expect(hfRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
  });

  it("uses Ramadan fasting guidance instead of missed-meal and hydration advice", () => {
    const ramadanRec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.mealTimingNotes = "صيام رمضان - إفطار وسحور";
        },
        { now: new Date("2026-12-18T14:00:00"), waterMl: 0 },
      ),
      "ar",
    );
    expect(ramadanRec.recommendations.some((r) => r.id === "ramadan_fasting_guide")).toBe(true);
    expect(ramadanRec.recommendations.some((r) => r.id === "midday_missed_meals")).toBe(false);
    expect(ramadanRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
  });

  it("uses night-shift pacing without skipped-breakfast or late-night alerts", () => {
    const shiftMeals = createEmptyTestMeals();
    shiftMeals[MealTime.Dinner] = [
      makeFood({
        id: "shift-meal",
        name: "Chicken Rice Plate",
        category_id: 5,
        energy: 820,
        protein: 45,
        carbohydrate: 95,
        total_fat: 24,
        sodium: 650,
      }),
    ];
    const shiftRec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.mealTimingNotes = "working night shift";
        },
        { meals: shiftMeals, now: new Date("2026-12-18T22:00:00"), waterMl: 2000 },
      ),
      "en",
    );
    expect(shiftRec.recommendations.some((r) => r.id === "night_shift_nutrition")).toBe(true);
    expect(shiftRec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);
    expect(shiftRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
  });
});

describe("AI Recommendation Engine — History, Service Integration & Regression Guards", () => {
  it("summarizes recent food history in Arabic", () => {
    const structured = generateStructuredAIRecommendation(
      buildInput(undefined, { foodHistory: createFourteenDayHistoryFixture() }),
      "ar",
    );
    expect(structured.historyInsights.recentDaysCount).toBe(3);
    expect(structured.historyInsights.ultraProcessedSharePct).toBeGreaterThanOrEqual(75);
    expect(structured.recommendations.some((r) => r.id === "history_processed_pattern")).toBe(
      true,
    );

    const localizedAr = localizeForTest(structured, "ar");
    expect(localizedAr.comments).not.toContain("aiRecommendation.");
    expect(localizedAr.suggestions).not.toContain("aiRecommendation.");
    expect(localizedAr.historySummary).toContain("3");
  });

  it("integrates stored meal and water history with fetchAiRecommendation", async () => {
    storeHistoryServiceMeals();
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

  it("handles 1 PM coffee, low-fiber junk, and overhydration reset copy", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      makeFood({
        id: "coffee-lunch",
        name: "Filter Coffee",
        category_id: 14,
        energy: 5,
        protein: 0,
        carbohydrate: 0,
        total_fat: 0,
        caffeine: 90,
      }),
      makeFood({
        id: "junk-feast",
        name: "Mega Pizza Feast",
        category_id: 21,
        energy: 3250,
        protein: 80,
        carbohydrate: 360,
        total_fat: 140,
        fatty_acids: 45,
        sugars_total: 40,
        fiber_total: 10,
        sodium: 3800,
      }),
    ];

    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.mealTimingNotes = "Had coffee at 1:00 PM with lunch";
        },
        { meals, now: new Date("2026-12-18T19:00:00"), waterMl: 5200 },
      ),
      "en",
    );
    expect(rec.stateSummary.lateCaffeineFlag).toBe(false);
    expect(
      rec.foodImpacts
        .find((f) => f.id === "junk-feast")
        ?.qualityReasons.some((r) => r.key.includes("fiberRich")),
    ).toBe(false);
    expect(
      rec.recommendations.find((r) => r.id === "calorie_surplus_alert")?.actionTip.key,
    ).toBe("aiRecommendation.recs.calorieSurplusNoExtraWaterAction");
  });

  it("does not recommend hydration actions for past days", () => {
    const pastRec = generateStructuredAIRecommendation(
      buildInput(undefined, {
        date: "2026-12-16",
        now: new Date("2026-12-18T12:00:00"),
        waterMl: 200,
      }),
      "en",
    );
    expect(pastRec.timeOfDayPhase).toBe("past_day");
    expect(pastRec.recommendations.some((r) => r.id === "hydration_action")).toBe(false);
  });

  it("does not leak weekly micronutrient scores onto an unlogged day", () => {
    const date = "2026-12-18";
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, sunExposure: "minimal" },
      date,
      "recommended",
    );
    const priorLogs = buildPriorMicronutrientLogs();
    const rec = generateStructuredAIRecommendation(
      {
        date,
        now: new Date(`${date}T14:00:00`),
        meals: createEmptyTestMeals(),
        waterMl: 0,
        foodHistory: [],
        nutritionState: state,
        nutritionPlan: computeIntegratedNutritionPlan(state),
        micronutrientAnalysis: analyzeMicronutrients({
          state,
          isoDate: date,
          appSignals: { todayWaterMl: 0, dailyLogs: priorLogs },
        }),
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

  it("prioritizes day-specific usualBedtime over profile.usualBedtime", () => {
    const rec = generateStructuredAIRecommendation(
      buildInput(
        (s) => {
          s.profile.usualBedtime = "23:00";
          s.weeklySchedule.friday.executionLog.usualBedtime = "02:30";
        },
        {
          now: new Date("2026-12-18T22:15:00+02:00"),
          timezone: "Africa/Cairo",
          timeVerified: true,
        },
      ),
      "en",
    );
    expect(rec.dailyContext.circadianSchedule?.bedLocalTime).toBe("02:30");
    expect(rec.dailyContext.circadianSchedule?.source).toBe("user_schedule");
    expect(rec.dailyContext.circadianSchedule?.tier).toBe("very_late");
  });

  it("evaluates micronutrients strictly from today in fetchAiRecommendation", async () => {
    const today = "2026-12-18";
    Storage.setItem(
      "MEALS",
      JSON.stringify(buildTodayMicronutrientMeals(today)),
    );

    const rec = await fetchAiRecommendation(today, {
      now: new Date("2026-12-18T15:00:00"),
      timezone: "Africa/Cairo",
      timeVerified: true,
      language: "en",
    });
    expect(rec.scoreBreakdown.micronutrients).not.toBeNull();
    expect(rec.scoreBreakdown.micronutrients as number).toBeLessThan(6);
  });
});
