import {
  clampMultiplier,
  computeScaledMacroAmount,
  formatMultiplierText,
  isValidMultiplier,
  parseMultiplierInput,
  PORTION_QUANTITY_BOUNDS,
  roundWeightGrams,
  scaleGramsForMultiplier,
  stepMultiplier,
} from "../portionQuantity";

describe("PortionQuantityModel", () => {
  it("rounds and scales gram weights safely", () => {
    expect(roundWeightGrams(123.456)).toBe(123.5);
    expect(roundWeightGrams(0)).toBe(100);
    expect(roundWeightGrams(Number.NaN, 50)).toBe(50);
    expect(scaleGramsForMultiplier(150, 1.5)).toBe(225);
    expect(scaleGramsForMultiplier(Number.NaN, 2)).toBe(200);
  });

  it("parses, validates, and formats multiplier inputs including comma decimals", () => {
    expect(parseMultiplierInput("1,5")).toBe(1.5);
    expect(parseMultiplierInput("  2.25 ")).toBe(2.25);
    expect(Number.isNaN(parseMultiplierInput("   "))).toBe(true);

    expect(isValidMultiplier(0.25)).toBe(true);
    expect(isValidMultiplier(0)).toBe(false);
    expect(isValidMultiplier(101)).toBe(false);
    expect(isValidMultiplier(Number.POSITIVE_INFINITY)).toBe(false);

    expect(formatMultiplierText(1.5)).toBe("1.5");
    expect(formatMultiplierText(1.236)).toBe("1.24");
    expect(formatMultiplierText(Number.NaN)).toBe("1");
  });

  it("clamps and steps multipliers within configured bounds", () => {
    expect(clampMultiplier(0.1, 0.5, 20, 10)).toBe(0.5);
    expect(clampMultiplier(25, 0.5, 20, 10)).toBe(20);
    expect(
      stepMultiplier(1, PORTION_QUANTITY_BOUNDS.defaultStep),
    ).toBe(1.5);
    expect(
      stepMultiplier(0.5, -PORTION_QUANTITY_BOUNDS.defaultStep),
    ).toBe(0.5);
    expect(
      stepMultiplier(1, -PORTION_QUANTITY_BOUNDS.fineStep, {
        min: PORTION_QUANTITY_BOUNDS.minFine,
        max: PORTION_QUANTITY_BOUNDS.maxEdit,
        precision: 100,
      }),
    ).toBe(0.75);
  });

  it("scales macro amounts defensively for null/negative values", () => {
    expect(computeScaledMacroAmount(12.5, 2)).toBe(25);
    expect(computeScaledMacroAmount(undefined, 2)).toBe(0);
    expect(computeScaledMacroAmount(10, -1)).toBe(0);
  });
});
