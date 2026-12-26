import {
  extractQuantityAndFood,
  parseCompactUnit,
  parseNumericToken,
} from "./extractQuantityAndUnit";
import { isPluralCountableToken } from "./quantityRegistry";

describe("voice quantity number parsing", () => {
  it.each([
    ["English integer", "12", 12],
    ["Eastern Arabic digits", "١٢", 12],
    ["slash fraction", "3/4", 0.75],
    ["compact unit amount", "250g", 250],
    ["compact range midpoint", "2-4", 3],
    ["zero", "0", null],
    ["negative number", "-2", null],
    ["NaN", "NaN", null],
    ["Infinity", "Infinity", null],
    ["empty", "", null],
    ["whitespace", "   ", null],
  ])("parses numeric token: %s", (_label, token, expected) => {
    expect(parseNumericToken(token)).toBe(expected);
  });

  it.each([
    [
      "English compact milliliters",
      "250ml",
      { quantity: 250, unit: "milliliter", rawUnitToken: "ml" },
    ],
    [
      "Arabic compact grams",
      "١٥٠ جم",
      { quantity: 150, unit: "gram", rawUnitToken: "جم" },
    ],
    ["zero compact amount", "0g", null],
    ["negative compact amount", "-2g", null],
    ["non-finite compact amount", "Infinityg", null],
    ["empty compact amount", "", null],
  ])("parses compact units: %s", (_label, token, expected) => {
    expect(parseCompactUnit(token)).toEqual(expected);
  });

  it.each([
    ["English countable plural", "apples", true],
    ["English irregular plural", "berries", true],
    ["English mass plural exception", "oats", false],
    ["English unit plural", "cups", false],
    ["Arabic sound feminine plural", "تفاحات", true],
    ["Arabic mass plural exception", "مكسرات", false],
  ])("classifies plural token: %s", (_label, token, expected) => {
    expect(isPluralCountableToken(token)).toBe(expected);
  });

  it.each([
    ["English compound fraction", "one and a half apples", 1.5, "piece"],
    ["Arabic compound fraction", "كوبين ونص", 2.5, "cup"],
    ["slash fraction and unit", "3/4 cup rice", 0.75, "cup"],
    ["compact unit", "250ml rice", 250, "milliliter"],
    ["numeric range and unit", "150 to 200 g rice", 175, "gram"],
  ])("normalizes and extracts: %s", (_label, phrase, quantity, unit) => {
    const extracted = extractQuantityAndFood(phrase);
    expect(extracted.quantity).toBe(quantity);
    expect(extracted.unit).toBe(unit);
  });
});
