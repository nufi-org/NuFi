import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";
import { analyzeMicronutrients, computeIntegratedNutritionPlan, createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";
import { fetchAiRecommendation } from "@/src/utils/services";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";

describe("AI Recommendation Engine — History, Service Integration & Regression Guards", () => {
  beforeEach(() => {
    testHarness.getMockStorage().clear();
    jest.clearAllMocks();
  });

  it("analyzes 14-day food history in Arabic and integrates with fetchAiRecommendation", async () => {
    const history: FoodLogHistoryEntry[] = [
      testHarness.makeHistoryEntry("2026-12-16", 1, {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
        timestamp: "2026-12-16T14:00:00Z",
      }),
      testHarness.makeHistoryEntry("2026-12-16", 2, {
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
      testHarness.makeHistoryEntry("2026-12-17", 1, {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
        mealTime: MealTime.Dinner,
        timestamp: "2026-12-17T18:00:00Z",
      }),
      testHarness.makeHistoryEntry("2026-12-18", 1, {
        foodId: "p1",
        name: "Pepperoni Pizza",
        name_ar: "بيتزا بيبروني",
      }),
    ];

    const structured = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, { foodHistory: history }),
      "ar",
    );
    expect(structured.historyInsights.recentDaysCount).toBe(3);
    expect(structured.historyInsights.ultraProcessedSharePct).toBeGreaterThanOrEqual(75);
    expect(structured.recommendations.some((r) => r.id === "history_processed_pattern")).toBe(
      true,
    );

    const localizedAr = testHarness.localizeForTest(structured, "ar");
    expect(localizedAr.comments).not.toContain("aiRecommendation.");
    expect(localizedAr.suggestions).not.toContain("aiRecommendation.");
    expect(localizedAr.historySummary).toContain("3");

    testHarness.Storage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m-test-1",
          day: "2026-12-18",
          createdAt: "2026-12-18T12:00:00Z",
          mealTime: MealTime.Lunch,
          food: [
            testHarness.makeRecommendationFood({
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
    testHarness.Storage.setItem(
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

  it("prevents regressions: 1 PM coffee, low-fiber junk, overhydration reset copy, and past-day hydration", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeRecommendationFood({
        id: "coffee-lunch",
        name: "Filter Coffee",
        category_id: 14,
        energy: 5,
        protein: 0,
        carbohydrate: 0,
        total_fat: 0,
        caffeine: 90,
      }),
      testHarness.makeRecommendationFood({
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
      testHarness.buildInput(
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

    const pastRec = generateStructuredAIRecommendation(
      testHarness.buildInput(undefined, {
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
    const rec = generateStructuredAIRecommendation(
      {
        date,
        now: new Date(`${date}T14:00:00`),
        meals: testHarness.createEmptyTestMeals(),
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
      testHarness.buildInput(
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
    const richSalmon = testHarness.makeRecommendationFood({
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
    testHarness.Storage.setItem(
      "MEALS",
      JSON.stringify([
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
            testHarness.makeRecommendationFood({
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
      ]),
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
