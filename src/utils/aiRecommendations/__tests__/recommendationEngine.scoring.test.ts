import * as testHarness from "../__fixtures__/testHarness";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";

describe("AI Recommendation Engine — Scoring & Non-Meal Days", () => {
  beforeEach(() => {
    testHarness.getMockStorage().clear();
    jest.clearAllMocks();
  });

  it("returns null scores for unlogged days and scores only logged pillars", () => {
    const emptyRec = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, { now: new Date("2026-12-18T14:00:00"), waterMl: 0 }),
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
      testHarness.buildInput(undefined, { now: new Date("2026-12-18T14:00:00"), waterMl: 1200 }),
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
        const m = testHarness.createEmptyTestMeals();
        m[MealTime.Supplements] = [
          testHarness.makeRecommendationFood({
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
        const m = testHarness.createEmptyTestMeals();
        m[MealTime.Drink] = [
          testHarness.makeRecommendationFood({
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
      testHarness.buildInput(scenario.mutate, {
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
      const loc = testHarness.localizeForTest(rec, lang);
      testHarness.assertNoLocalizationLeaks([
        loc.comments,
        loc.suggestions,
        ...loc.activeScenarios.map((b) => b.title),
      ]);
    }
  });

  it("handles morning vs afternoon unlogged timing appropriately", () => {
    const morningRec = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, { now: new Date("2026-12-18T08:15:00"), waterMl: 500 }),
      "en",
    );
    expect(morningRec.timeOfDayPhase).toBe("morning");
    expect(morningRec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
    expect(morningRec.scoreBreakdown.macroAlignment).toBeNull();
    expect(typeof morningRec.scoreBreakdown.hydration).toBe("number");

    const afternoonRec = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, { now: new Date("2026-12-18T17:00:00"), waterMl: 400 }),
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
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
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
      testHarness.makeRecommendationFood({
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
      testHarness.makeRecommendationFood({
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
      testHarness.buildInput(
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
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Dinner] = [
      testHarness.makeRecommendationFood({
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
      testHarness.buildInput(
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
    const heavyFeast = testHarness.makeRecommendationFood({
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
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [heavyFeast];
    meals[MealTime.Dinner] = [{ ...heavyFeast, id: "feast-2" }];

    const input = testHarness.buildInput(
      (s) => {
        s.profile.goal = "maintain";
        s.weeklySchedule.friday.hasTraining = true;
        s.weeklySchedule.friday.sportType = "Crossfit mixed conditioning";
        s.weeklySchedule.friday.trainingDurationMinutes = 60;
      },
      { meals, now: new Date("2026-12-18T19:00:00"), waterMl: 1400 },
    );

    testHarness.assertCleanInBothLanguages(input, (rec, localized, lang) => {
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
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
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
      testHarness.buildInput(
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

  

  it("tailors advice for vegan dietary patterns", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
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
      testHarness.makeHistoryEntry(i < 3 ? "2026-12-16" : "2026-12-17", i + 1, {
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
      testHarness.buildInput(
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
