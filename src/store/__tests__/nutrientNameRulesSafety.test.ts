import { applyAdditionalNutrients } from "../nutritionSystemStore/nutrientAccumulators";

describe("additional nutrient name rule safety", () => {
  it("resolves B12 names with long whitespace without backtracking", () => {
    const longSpacesMicros: Record<string, number> = {};
    applyAdditionalNutrients({
      extras: [{ name_en: `Vitamin B${" ".repeat(20000)}12`, amount: 2.5 }],
      perFoodMicros: longSpacesMicros,
      initialCaffeine: 0,
      multiplier: 1,
      isExplicitSupplement: false,
      dayLog: {} as never,
    });
    expect(longSpacesMicros.vitamin_b12).toBeCloseTo(2.5);

    const arabicMicros: Record<string, number> = {};
    applyAdditionalNutrients({
      extras: [{ name_ar: "كوبالامين", amount: 1 }],
      perFoodMicros: arabicMicros,
      initialCaffeine: 0,
      multiplier: 1,
      isExplicitSupplement: false,
      dayLog: {} as never,
    });
    expect(arabicMicros.vitamin_b12).toBeCloseTo(1);
  });
});
