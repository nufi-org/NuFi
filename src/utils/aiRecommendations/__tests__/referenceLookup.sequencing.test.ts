import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";
import { clearReferenceLookupCache, generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";

const buildMixedQualityMeals = () => {
  const mixedMeals = testHarness.createEmptyTestMeals();
  mixedMeals[MealTime.Breakfast] = [
    testHarness.makeReferenceFood({
      id: "whole-oats",
      name: "Fresh Apple",
      category_id: 9,
      energy: 350,
      protein: 1,
      carbohydrate: 90,
      total_fat: 1,
      fiber_total: 12,
      sodium: 5,
    }),
  ];
  mixedMeals[MealTime.Lunch] = [
    testHarness.makeReferenceFood({
      id: "moderate-cottage",
      name: "Plain Cottage Cheese",
      category_id: 26,
      energy: 650,
      protein: 65,
      carbohydrate: 18,
      total_fat: 25,
      sodium: 300,
    }),
  ];
  mixedMeals[MealTime.Dinner] = [
    testHarness.makeReferenceFood({
      id: "mystery-dish",
      name: "Unlisted Local Dish",
      category_id: undefined,
      energy: 333,
      protein: 12,
      carbohydrate: 40,
      total_fat: 12,
      sodium: 200,
    }),
  ];
  return mixedMeals;
};

const expectSpacingPattern = (
  recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
  balanced: ReturnType<typeof generateStructuredAIRecommendation>,
  pattern: string,
  hours: number[],
) => {
  expect(recommendation.dailyContext.mealTimeline.spacingPattern).toBe(pattern);
  expect(recommendation.dailyContext.mealSpacingHours).toEqual(hours);
  expect(recommendation.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
    balanced.scoreBreakdown.recoveryAndTiming!,
  );
};

describe("Meal Timeline Sequencing (g) & 100% Calorie Accounting", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  const buildSingleMeal = (loggedAt?: string) => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Breakfast] = [
      testHarness.makeReferenceFood({
        id: loggedAt ? "seq-chicken" : "seq-no-ts",
        name: "Grilled Chicken Salad",
        category_id: 1,
        energy: 420,
        protein: 40,
        carbohydrate: 24,
        total_fat: 14,
        fiber_total: 6,
        sodium: 380,
        loggedAt,
      }),
    ];
    return meals;
  };

  const sequenceScenarios: {
    label: string;
    loggedAt?: string;
    assert: (
      recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
    ) => void;
  }[] = [
    {
      label: "a timestamped first meal",
      loggedAt: "2026-12-18T10:10:00Z",
      assert: (recommendation) => {
        expect(recommendation.dailyContext.mealSequenceIndex).toBe(1);
        expect(recommendation.dailyContext.mealTimestampsLocal).toEqual([
          "10:10",
        ]);
        expect(recommendation.dailyContext.remainingDayFraction).toBeCloseTo(
          0.78,
          1,
        );
        expect(recommendation.diagnostics.sequenceVerified).toBe(true);
        expect(
          testHarness.localizeForTest(recommendation, "en").sequenceFact,
        ).toContain("Meal 1 of 1 at 10:10");
      },
    },
    {
      label: "a first meal without a timestamp",
      loggedAt: undefined,
      assert: (recommendation) => {
        expect(recommendation.diagnostics.sequenceVerified).toBe(false);
        expect(
          testHarness
            .localizeForTest(recommendation, "en")
            .sequenceFact.toLowerCase(),
        ).toContain("could not be verified");
      },
    },
  ];

  it.each(sequenceScenarios)("reports sequence facts for $label", (scenario) => {
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(buildSingleMeal(scenario.loggedAt), {
        now: new Date("2026-12-18T10:30:00Z"),
        timezone: "UTC",
        waterMl: 400,
      }),
      "en",
    );
    scenario.assert(recommendation);
  });

  const spacingScenarios = [
    {
      label: "clustered meals",
      firstIso: "2026-12-18T11:00:00Z",
      secondIso: "2026-12-18T11:45:00Z",
      assert: (
        recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
        balanced: ReturnType<typeof generateStructuredAIRecommendation>,
      ) => {
        expectSpacingPattern(recommendation, balanced, "clustered", [0.8]);
      },
    },
    {
      label: "balanced meals",
      firstIso: "2026-12-18T08:30:00Z",
      secondIso: "2026-12-18T13:30:00Z",
      assert: (
        recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
      ) => {
        expect(recommendation.dailyContext.mealTimeline.spacingPattern).toBe(
          "balanced",
        );
        expect(recommendation.dailyContext.mealSpacingHours).toEqual([5]);
        expect(
          testHarness.localizeForTest(recommendation, "en").sequenceFact,
        ).toContain("Meal 2 of 2 at 13:30 after a 5h gap");
      },
    },
    {
      label: "a long meal gap",
      firstIso: "2026-12-18T07:30:00Z",
      secondIso: "2026-12-18T17:30:00Z",
      assert: (
        recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
        balanced: ReturnType<typeof generateStructuredAIRecommendation>,
      ) => {
        expectSpacingPattern(recommendation, balanced, "long_gap", [10]);
      },
    },
  ] as const;

  it.each(spacingScenarios)(
    "classifies $label spacing and pacing",
    (scenario) => {
      const recommendation = generateStructuredAIRecommendation(
        testHarness.buildReferenceInput(
          testHarness.buildTwoTimedMeals(
            scenario.firstIso,
            scenario.secondIso,
          ),
          {
            now: new Date("2026-12-18T18:30:00Z"),
            timezone: "UTC",
            waterMl: 1200,
          },
        ),
        "en",
      );
      const balanced = generateStructuredAIRecommendation(
        testHarness.buildReferenceInput(
          testHarness.buildTwoTimedMeals(
            "2026-12-18T08:30:00Z",
            "2026-12-18T13:30:00Z",
          ),
          {
            now: new Date("2026-12-18T18:30:00Z"),
            timezone: "UTC",
            waterMl: 1200,
          },
        ),
        "en",
      );
      scenario.assert(recommendation, balanced);
    },
  );

  const buildEveningMeals = (priorCalories: number) => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({
        id: "prior-meal",
        name: "Chicken Rice Bowl",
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
    meals[MealTime.Dinner] = [
      testHarness.makeReferenceFood({
        id: "shared-dinner",
        name: "Grilled Chicken Salad",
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
    return meals;
  };

  it("changes evening pacing when cumulative calories are higher", () => {
    const lowCalories = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(buildEveningMeals(450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );
    const highCalories = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(buildEveningMeals(1450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );
    expect(lowCalories.dailyContext.mealTimeline.pacingStatus).toBe("on_pace");
    expect(highCalories.dailyContext.mealTimeline.pacingStatus).toBe(
      "late_low_budget",
    );
    expect(highCalories.scoreBreakdown.overall!).toBeLessThan(
      lowCalories.scoreBreakdown.overall!,
    );
    expect(highCalories.diagnostics.dayFitDelta).toBeLessThan(0);
    expect(
      highCalories.foodImpacts.find((food) => food.id === "shared-dinner")
        ?.groundingStatus,
    ).toBe("verified");
  });

  it("flags meals logged too early in the day", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Breakfast] = [
      testHarness.makeReferenceFood({
        id: "fl-1",
        name: "Steak and Eggs",
        category_id: 1,
        energy: 850,
        protein: 52,
        carbohydrate: 40,
        total_fat: 48,
        sodium: 700,
        loggedAt: "2026-12-18T09:00:00Z",
      }),
    ];
    meals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({
        id: "fl-2",
        name: "Chicken Rice Bowl",
        category_id: 1,
        energy: 800,
        protein: 46,
        carbohydrate: 85,
        total_fat: 26,
        sodium: 700,
        loggedAt: "2026-12-18T14:00:00Z",
      }),
    ];
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(meals, {
        now: new Date("2026-12-18T15:30:00Z"),
        timezone: "UTC",
        waterMl: 1400,
      }),
      "en",
    );
    expect(recommendation.dailyContext.mealTimeline.pacingStatus).toBe(
      "front_loaded",
    );
    expect(
      recommendation.recommendations.some(
        (item) => item.id === "budget_front_loaded",
      ),
    ).toBe(true);
    expect(
      testHarness.localizeForTest(recommendation, "en").sequenceFact,
    ).toContain("before evening");
  });

  it("accounts for 100% of logged calories across whole, moderate, processed, and unverified buckets", () => {
    const mixedMeals = buildMixedQualityMeals();
    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        testHarness.buildReferenceInput(mixedMeals, {
          now: new Date("2026-12-18T20:00:00Z"),
          timezone: "UTC",
          waterMl: 1800,
        }),
        lang,
      );
      const fq = rec.foodQualitySummary;
      expect(
        fq.wholeCaloriesPct +
          fq.moderateCaloriesPct +
          fq.processedCaloriesPct +
          fq.unverifiedCaloriesPct,
      ).toBe(100);
      expect(fq.wholeCaloriesPct).toBeGreaterThan(0);
      expect(fq.moderateCaloriesPct).toBeGreaterThan(0);
      expect(fq.unverifiedCaloriesPct).toBeGreaterThan(0);
      expect(fq.processedCaloriesPct).toBe(0);
      expect(rec.commentsRef.key).toBe(
        "aiRecommendation.summary.loggedOverviewWithUnverified",
      );
      const loc = testHarness.localizeForTest(rec, lang);
      testHarness.assertNoLocalizationLeaks([loc.comments]);
      expect(loc.comments).toContain(`${fq.wholeCaloriesPct}%`);
      expect(loc.comments).toContain(`${fq.moderateCaloriesPct}%`);
      expect(loc.comments).toContain(`${fq.unverifiedCaloriesPct}%`);
    }
  });

  it("accounts for 100% of logged calories when all meals are verified", () => {
    const mixedMeals = buildMixedQualityMeals();
    const verifiedMeals = testHarness.createEmptyTestMeals();
    verifiedMeals[MealTime.Breakfast] = mixedMeals[MealTime.Breakfast];
    verifiedMeals[MealTime.Lunch] = mixedMeals[MealTime.Lunch];
    const verifiedRec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(verifiedMeals, {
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
    expect(verifiedRec.commentsRef.key).toBe("aiRecommendation.summary.loggedOverview");
    const locAr = testHarness.localizeForTest(verifiedRec, "ar");
    testHarness.assertNoLocalizationLeaks([locAr.comments]);
    expect(locAr.comments).toContain(
      `${verifiedRec.foodQualitySummary.wholeCaloriesPct}%`,
    );
    expect(locAr.comments).toContain(
      `${verifiedRec.foodQualitySummary.moderateCaloriesPct}%`,
    );
  });

});
