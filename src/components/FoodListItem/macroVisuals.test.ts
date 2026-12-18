import {
  computeMacroCalorieShares,
  formatCalorieValue,
  formatMacroValue,
} from "./macroVisuals";

describe("FoodListItem macroVisuals helpers", () => {
  it("computes caloric shares using 4/4/9 Atwater factors", () => {
    // 25g protein (100 kcal), 25g carbs (100 kcal), ~22.22g fat (200 kcal) => 25 / 25 / 50
    const shares = computeMacroCalorieShares({
      protein: 25,
      carbohydrate: 25,
      fat: 200 / 9,
    });

    expect(shares.hasMacros).toBe(true);
    expect(shares.proteinPct).toBeCloseTo(25, 1);
    expect(shares.carbsPct).toBeCloseTo(25, 1);
    expect(shares.fatPct).toBeCloseTo(50, 1);
    expect(shares.dominantMacro).toBe("fat");
  });

  it("identifies protein-dominant foods accurately", () => {
    // Chicken breast: 31g P (124 kcal), 0g C, 3.6g F (32.4 kcal)
    const shares = computeMacroCalorieShares({
      protein: 31,
      carbohydrate: 0,
      fat: 3.6,
    });

    expect(shares.hasMacros).toBe(true);
    expect(shares.carbsPct).toBe(0);
    expect(shares.proteinPct).toBeGreaterThan(75);
    expect(shares.dominantMacro).toBe("protein");
  });

  it("handles zero or invalid negative macro values safely", () => {
    const shares = computeMacroCalorieShares({
      protein: -5,
      carbohydrate: 0,
      fat: Number.NaN,
    });

    expect(shares).toEqual({
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
      hasMacros: false,
      dominantMacro: "balanced",
    });
  });

  it("formats macro grams and integer calories cleanly for fast scanning", () => {
    expect(formatMacroValue(12.6)).toBe("12.6");
    expect(formatMacroValue(3.64)).toBe("3.6");
    expect(formatMacroValue(31.0)).toBe("31");
    expect(formatMacroValue(-2)).toBe("0");

    expect(formatCalorieValue(165.4)).toBe("165");
    expect(formatCalorieValue(165.6)).toBe("166");
    expect(formatCalorieValue(Number.NaN)).toBe("0");
  });
});
