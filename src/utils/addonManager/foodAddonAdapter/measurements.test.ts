import {
  extractServingGrams,
  extractServingScale,
  parseMeasurements,
  parseServingGrams,
} from "./measurements";

describe("foodAddonAdapter measurements", () => {
  it("parses array, record, and single portion measurement candidates", async () => {
    const result = await parseMeasurements({
      record: {
        measurements: [
          50,
          { unit: "g", amount: 120, description: "1 cup", id: "m1" },
          { unit: 0, description: "invalid" },
          null,
          "invalid",
        ],
        portions: {
          small: { grams: 30, label: "Small cup" },
          large: { amount: 100, unit: "g" },
        },
        portion: { unit: 200, description: "1 piece", description_ar: "قطعة" },
      },
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "m1",
          type: "cup",
          unit: 120,
          description: "1 cup",
        }),
        expect.objectContaining({
          id: "small",
          type: "small",
          unit: 30,
          description: "Small cup",
        }),
        expect.objectContaining({
          id: "large",
          type: "large",
          unit: 100,
          description: "large",
        }),
        expect.objectContaining({
          type: "serving",
          unit: 200,
          description: "1 piece",
          description_ar: "قطعة",
        }),
      ]),
    );
    expect(result).toHaveLength(5);
  });

  it("deduplicates measurements with the same unit and description", async () => {
    const result = await parseMeasurements({
      record: {
        measurements: [
          { type: "cup", unit: 120, description: "1 cup" },
          { type: "cup", unit: 120, description: "1 cup" },
        ],
      },
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("portion-0");
  });

  it("infers cup type from description and keeps explicit types", async () => {
    const result = await parseMeasurements({
      record: {
        portion: [
          { unit: 120, description: "كوب كبير" },
          { unit: 90, type: "slice", description: "One slice" },
        ],
      },
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(result[0].type).toBe("cup");
    expect(result[1].type).toBe("slice");
  });

  it("uses translation and fallback serving descriptions when no measurements exist", async () => {
    const fromGrams = await parseMeasurements({
      record: {},
      translationNode: {
        serving: { en: "1 tray", ar: "صينية" },
      },
      servingGrams: 80,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(fromGrams).toEqual([
      {
        id: "serving",
        type: "serving",
        unit: 80,
        description: "1 tray",
        description_en: "1 tray",
        description_ar: "صينية",
      },
    ]);

    const parsedFromDescription = await parseMeasurements({
      record: {},
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: "1 serving (45 g)",
      servingDescriptionAr: "حصة",
    });
    expect(parsedFromDescription[0]).toMatchObject({
      unit: 45,
      description: "1 serving (45 g)",
      description_ar: "حصة",
    });

    const descriptionOnly = await parseMeasurements({
      record: {},
      translationNode: undefined,
      servingGrams: 70,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(descriptionOnly[0]).toMatchObject({
      unit: 70,
      description: "70 g serving",
    });

    const empty = await parseMeasurements({
      record: {},
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: "no grams here",
      servingDescriptionAr: undefined,
    });
    expect(empty).toEqual([]);

    const nothing = await parseMeasurements({
      record: {},
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(nothing).toEqual([]);
  });

  it("records serving fallbacks from explicit serving fields", async () => {
    const result = await parseMeasurements({
      record: {
        serving: "100 g",
        portions: [{ serving: "1 cup (240 g)" }],
      },
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(result).toHaveLength(1);
    expect(result[0].unit).toBe(240);
  });

  it("normalizes gram amounts and missing explicit gram fields", async () => {
    const result = await parseMeasurements({
      record: {
        measurements: [
          { unit: "grams", amount: "75", description: "portion" },
          { unit: "piece", quantity: 3, description: "three pieces" },
        ],
      },
      translationNode: undefined,
      servingGrams: undefined,
      servingDescription: undefined,
      servingDescriptionAr: undefined,
    });
    expect(result.map((item) => item.unit)).toEqual([75, 3]);
    expect(result.map((item) => item.id)).toEqual([
      "portion-0",
      "portion-1",
    ]);
  });

  it("parses serving grams from numbers, strings, and records", () => {
    expect(parseServingGrams(50)).toBe(50);
    expect(parseServingGrams(0)).toBeUndefined();
    expect(parseServingGrams(Number.NaN)).toBeUndefined();
    expect(parseServingGrams(-3)).toBeUndefined();
    expect(parseServingGrams("1 cup (240 g)")).toBe(240);
    expect(parseServingGrams("١٢٠ غ")).toBeUndefined();
    expect(parseServingGrams("120 غ")).toBeUndefined();
    expect(parseServingGrams("120g")).toBe(120);
    expect(parseServingGrams("3 grams")).toBe(3);
    expect(parseServingGrams("0 g")).toBeUndefined();
    expect(parseServingGrams("no grams")).toBeUndefined();
    expect(parseServingGrams({ grams: 60 })).toBe(60);
    expect(parseServingGrams({ weight: 80 })).toBe(80);
    expect(parseServingGrams({ label: "80g" })).toBe(80);
    expect(parseServingGrams({ description: "2 servings 90 grams" })).toBe(90);
    expect(parseServingGrams({ label: "no grams" })).toBeUndefined();
    expect(parseServingGrams({})).toBeUndefined();
    expect(parseServingGrams(null)).toBeUndefined();
  });

  it("extracts serving grams from direct and nested nutrition fields", () => {
    expect(extractServingGrams({ servingGrams: 100 })).toBe(100);
    expect(extractServingGrams({ servingSize: "1 cup 30g" })).toBe(30);
    expect(extractServingGrams({ nutrition: { serving_weight_grams: 42 } })).toBe(42);
    expect(extractServingGrams({ nutrition: { serving_grams_unknown: 1 } })).toBeUndefined();
    expect(extractServingGrams({ nutrition: "invalid" })).toBeUndefined();
    expect(extractServingGrams({})).toBeUndefined();
  });

  it("computes serving scale from basis flags and grams", () => {
    expect(extractServingScale({ basis: "per 100 g" }, 50)).toBe(1);
    expect(extractServingScale({ perServing: true }, 50)).toBe(2);
    expect(extractServingScale({ nutritionPerServing: true }, 200)).toBe(0.5);
    expect(extractServingScale({ valuesPerServing: true }, 40)).toBe(2.5);
    expect(extractServingScale({ basis: "per portion" }, 50)).toBe(2);
    expect(extractServingScale({}, 50)).toBe(1);
    expect(extractServingScale({ perServing: true }, undefined)).toBe(1);
    expect(extractServingScale({ perServing: true }, 0)).toBe(1);
    expect(extractServingScale({ perServing: true }, -10)).toBe(1);
    expect(
      extractServingScale({ nutrition: { per: "per 100 g" } }, 50),
    ).toBe(1);
    expect(
      extractServingScale({ nutrition: { basis: "per serving" } }, 80),
    ).toBe(1.25);
    expect(
      extractServingScale({ basis: "per serving", perServing: true }, 80),
    ).toBe(1.25);
  });
});
