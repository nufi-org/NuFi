import {
  convertUnitAmount,
  hashString,
  inferUnitFromKey,
  isRecord,
  normalizeText,
  normalizeUnit,
  parseAmountAndUnit,
  pickString,
  roundValue,
  splitAliases,
  stableSyntheticId,
  toFiniteNonNegative,
} from "./primitives";

describe("foodAddonAdapter primitives", () => {
  it("detects plain records only", () => {
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isRecord("value")).toBe(false);
  });

  it("coerces numeric values from records, strings, and numbers", () => {
    expect(toFiniteNonNegative(12)).toBe(12);
    expect(toFiniteNonNegative(-1)).toBe(0);
    expect(toFiniteNonNegative(Number.NaN)).toBe(0);
    expect(toFiniteNonNegative({ amount: { value: "1,5" } })).toBe(1.5);
    expect(toFiniteNonNegative({ quantity: "250 g" })).toBe(250);
    expect(toFiniteNonNegative({ grams: "-4" })).toBe(0);
    expect(toFiniteNonNegative({ unit: "no digits" })).toBe(0);
    expect(toFiniteNonNegative("abc")).toBe(0);
  });

  it("rounds values by magnitude and rejects invalid numbers", () => {
    expect(roundValue({ value: Number.NaN })).toBe(0);
    expect(roundValue({ value: -5 })).toBe(0);
    expect(roundValue({ value: 123.456 })).toBe(123.5);
    expect(roundValue({ value: 12.3456 })).toBe(12.35);
    expect(roundValue({ value: 0.12345 })).toBe(0.123);
    expect(roundValue({ value: 0.0045678 })).toBe(0.00457);
  });

  it("normalizes and picks strings", () => {
    expect(normalizeText("  hi ")).toBe("hi");
    expect(normalizeText(4)).toBe("");
    expect(pickString(undefined, "   ", "first", "second")).toBe("first");
    expect(pickString("", undefined)).toBeUndefined();
  });

  it("splits aliases from strings, arrays, and records", () => {
    expect(splitAliases("one; two, three، four|five")).toEqual([
      "one",
      "two",
      "three",
      "four",
      "five",
    ]);
    expect(splitAliases(["a,b", ["c"], 12])).toEqual(["a", "b", "c"]);
    expect(splitAliases({ first: "x|y", second: ["z"] })).toEqual([
      "x",
      "y",
      "z",
    ]);
    expect(splitAliases(null)).toEqual([]);
  });

  it("produces stable hashes and synthetic ids", () => {
    expect(hashString({ input: "" })).toBe(0x811c9dc5);
    expect(hashString({ input: "food" })).toBe(hashString({ input: "food" }));
    expect(hashString({ input: "food" })).not.toBe(hashString({ input: "drink" }));
    const id = stableSyntheticId({ input: "food" });
    expect(id).toBeGreaterThanOrEqual(500_000_000);
    expect(id).toBeLessThan(900_000_000);
  });

  it("normalizes unit aliases and unknown units", () => {
    expect(normalizeUnit("  μg ")).toBe("mcg");
    expect(normalizeUnit("غرام")).toBe("g");
    expect(normalizeUnit("DV")).toBe("percent");
    expect(normalizeUnit("cup")).toBe("cup");
    expect(normalizeUnit("")).toBe("");
    expect(normalizeUnit(null)).toBe("");
  });

  it("infers units from nutrient keys", () => {
    expect(inferUnitFromKey({ key: "vitamin_d_mcg" })).toBe("mcg");
    expect(inferUnitFromKey({ key: "magnesiumMg" })).toBe("mg");
    expect(inferUnitFromKey({ key: "fiberGrams" })).toBe("g");
    expect(inferUnitFromKey({ key: "energyKj" })).toBe("kj");
    expect(inferUnitFromKey({ key: "energyKcal" })).toBe("kcal");
    expect(inferUnitFromKey({ key: "vitaminA_iu" })).toBe("iu");
    expect(inferUnitFromKey({ key: "vitamin_c_dv" })).toBe("percent");
    expect(inferUnitFromKey({ key: "unknown" })).toBe("");
  });

  it("parses amounts and units across shapes", () => {
    expect(parseAmountAndUnit({ value: "12,5 g" })).toEqual({
      amount: 12.5,
      unit: "g",
    });
    expect(parseAmountAndUnit({ value: "10 mg", explicitUnit: "mcg" })).toEqual({
      amount: 10,
      unit: "mcg",
    });
    expect(parseAmountAndUnit({ value: "no number" })).toEqual({
      amount: 0,
      unit: "",
    });
    expect(parseAmountAndUnit({ value: "-2" })).toEqual({
      amount: 0,
      unit: "",
    });
    expect(parseAmountAndUnit({ value: "7" })).toEqual({
      amount: 7,
      unit: "",
    });
    expect(parseAmountAndUnit({ value: "3 cups" })).toEqual({
      amount: 3,
      unit: "cups",
    });
    expect(
      parseAmountAndUnit({
        value: { quantity: "4", units: "grams" },
        explicitUnit: "mg",
      }),
    ).toEqual({ amount: 4, unit: "g" });
    expect(parseAmountAndUnit({ value: 25, explicitUnit: "mg" })).toEqual({
      amount: 25,
      unit: "mg",
    });
  });

  it("converts mass, energy, and iu amounts safely", () => {
    expect(convertUnitAmount({ amount: 0, fromUnit: "g", toUnit: "mg" })).toBe(0);
    expect(convertUnitAmount({ amount: 5, fromUnit: "", toUnit: "mg" })).toBe(5);
    expect(convertUnitAmount({ amount: 5, fromUnit: "mg", toUnit: "" })).toBe(5);
    expect(convertUnitAmount({ amount: 5, fromUnit: "g", toUnit: "g" })).toBe(5);
    expect(convertUnitAmount({ amount: 5, fromUnit: "percent", toUnit: "g" })).toBe(0);
    expect(convertUnitAmount({ amount: 2, fromUnit: "g", toUnit: "mg" })).toBe(2000);
    expect(convertUnitAmount({ amount: 1, fromUnit: "kcal", toUnit: "kj" })).toBeCloseTo(4.184);
    expect(convertUnitAmount({ amount: 4.184, fromUnit: "kj", toUnit: "kcal" })).toBeCloseTo(1);
    expect(convertUnitAmount({ amount: 10, fromUnit: "mcg", toUnit: "mg" })).toBeCloseTo(0.01);
    expect(
      convertUnitAmount({ amount: 40, fromUnit: "iu", toUnit: "mcg", nutrientId: 1114 }),
    ).toBe(1);
    expect(
      convertUnitAmount({ amount: 10, fromUnit: "iu", toUnit: "mcg", nutrientId: 1106 }),
    ).toBeCloseTo(3);
    expect(
      convertUnitAmount({ amount: 10, fromUnit: "iu", toUnit: "mcg", nutrientId: 9999 }),
    ).toBe(10);
    expect(
      convertUnitAmount({ amount: 10, fromUnit: "iu", toUnit: "mg", nutrientId: 1109 }),
    ).toBeCloseTo(6.7);
    expect(
      convertUnitAmount({ amount: 10, fromUnit: "iu", toUnit: "mg", nutrientId: 9999 }),
    ).toBe(10);
    expect(convertUnitAmount({ amount: 3, fromUnit: "iu", toUnit: "g" })).toBe(3);
    expect(convertUnitAmount({ amount: 3, fromUnit: "cup", toUnit: "g" })).toBe(3);
  });
});
