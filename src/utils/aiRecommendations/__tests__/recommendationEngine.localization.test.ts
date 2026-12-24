import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";

describe("AI Recommendation Engine — Localization & Copy Hygiene", () => {
it("never leaves unresolved {{placeholder}} tokens in heavy saturated-fat/sugar scenarios", () => {
    const donut = testHarness.makeRecommendationFood({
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
    const input = testHarness.buildInput(
      (state) => {
        state.weeklySchedule.friday.executionLog.sleepHours = 4.5;
        state.weeklySchedule.friday.executionLog.stateTags = ["poor_sleep", "high_stress"];
        state.profile.goal = "cut";
        state.profile.healthConditions = "hypertension, dyslipidemia, insulin resistance";
      },
      {
        now: new Date("2026-12-18T22:15:00"),
        meals: {
          ...testHarness.createEmptyTestMeals(),
          [MealTime.Dinner]: [donut, { ...donut, id: "donut-heavy-2" }],
        },
        waterMl: 300,
      },
    );

    testHarness.assertCleanInBothLanguages(input, (structured) => {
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
});
