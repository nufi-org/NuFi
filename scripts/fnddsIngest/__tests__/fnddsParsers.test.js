import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  loadFnddsFiles,
  parseFnddsFood,
  resolveFnddsCategoryId,
  translateFnddsPortion,
} from "../fnddsParsers.mjs";
import { IngestDataError } from "../../shared/ingestPipelineCore.mjs";

const writeFoods = (dir, file, payload) => {
  fs.writeFileSync(path.join(dir, file), JSON.stringify(payload));
};

const makeFood = (overrides = {}) => ({
  fdcId: 2705385,
  foodCode: "11111000",
  description: "Milk, whole",
  foodNutrients: [
    { nutrient: { id: 1003, unitName: "g", rank: 200 }, amount: 3.2 },
    { nutrient: { id: 1005, unitName: "g", rank: 300 }, amount: 4.8 },
    { nutrient: { id: 1004, unitName: "g", rank: 250 }, amount: 3.25 },
  ],
  foodPortions: [],
  ...overrides,
});

const makePortion = (overrides = {}) => ({
  gramWeight: 244,
  sequenceNumber: 1,
  portionDescription: "1 cup",
  measureUnit: { id: 1000 },
  ...overrides,
});

describe("fnddsParsers portions and categories", () => {
  it("translates portions, fraction labels, defaults, and existing gram markers", () => {
    expect(translateFnddsPortion("1 cup", 240)).toEqual({
      amount: 1,
      enLabel: "1 cup (240 g)",
      arLabel: "1 كوب (240 غ)",
    });
    expect(translateFnddsPortion("", 0)).toEqual({
      amount: 1,
      enLabel: "1 serving",
      arLabel: "1 حصة",
    });
    expect(translateFnddsPortion("1 cup (240 g)", 240).enLabel).toBe(
      "1 cup (240 g)",
    );
    expect(translateFnddsPortion("1 cup (no ice)", 240).enLabel).toBe(
      "1 cup (no ice) (240 g)",
    );
    expect(translateFnddsPortion("1/2 cup", 120).amount).toBe(1);
    expect(translateFnddsPortion("2 fl oz (no ice)", 60).arLabel).toBe(
      "2 أونصة سائلة (بدون ثلج) (60 غ)",
    );
    const translated = translateFnddsPortion("unmatched phrase", 50);
    expect(translated.enLabel).toBe("unmatched phrase (50 g)");
    expect(typeof translated.arLabel).toBe("string");
  });

  it("translates every supported Arabic portion description pattern", () => {
    const cases = [
      ["quantity not specified", "كمية غير محددة"],
      ["cup", "1 كوب"],
      ["2 cups", "2 كوب"],
      ["fl oz (no ice)", "1 أونصة سائلة (بدون ثلج)"],
      ["fl oz (with ice)", "1 أونصة سائلة (مع ثلج)"],
      ["2 fl oz (with ice)", "2 أونصة سائلة (مع ثلج)"],
      ["1 fl oz (nfs)", "1 أونصة سائلة"],
      ["fl oz", "1 أونصة سائلة"],
      ["tablespoon", "1 ملعقة كبيرة"],
      ["2 tablespoons", "2 ملعقة كبيرة"],
      ["teaspoon", "1 ملعقة صغيرة"],
      ["2 teaspoons", "2 ملعقة صغيرة"],
      ["tbsp", "1 ملعقة كبيرة"],
      ["2 tbsp", "2 ملعقة كبيرة"],
      ["tsp", "1 ملعقة صغيرة"],
      ["slice", "1 شريحة"],
      ["2 slices", "2 شريحة"],
      ["piece", "1 قطعة"],
      ["2 pieces", "2 قطعة"],
      ["sandwich", "1 شطيرة"],
      ["2 sandwiches", "2 شطيرة"],
      ["burger", "1 برجر"],
      ["small", "1 حجم صغير"],
      ["medium", "1 حجم متوسط"],
      ["large", "1 حجم كبير"],
      ["regular", "1 حجم عادي"],
      ["cubic inch", "1 بوصة مكعبة"],
      ["2 cubic inches", "2 بوصة مكعبة"],
      ["individual container", "1 عبوة فردية"],
      ["2 individual school container", "2 عبوة فردية"],
      ["bottle", "1 زجاجة"],
      ["can", "1 علبة معدنية"],
      ["bar", "1 لوح"],
      ["bowl", "1 وعاء"],
      ["plate", "1 طبق"],
      ["egg", "1 بيضة"],
      ["patty", "1 قرص"],
      ["patties", "1 قرص"],
      ["serving", "1 حصة"],
      ["2 servings", "2 حصة"],
      ["package", "1 عبوة"],
      ["packet", "1 ظرف"],
      ["roll", "1 لفة خبز"],
    ];
    for (const [description, expected] of cases) {
      expect(translateFnddsPortion(description, 0).arLabel).toBe(expected);
    }
  });

  it("resolves categories by description, code prefixes, and fallback", () => {
    const cases = [
      [{ description: "Baby food cereal" }, 3],
      [{ description: "Milk", wweiaFoodCategory: { wweiaFoodCategoryDescription: "Baby food" } }, 3],
      [{ description: "Soup, tomato" }, 6],
      [{ description: "Tomato soup", foodCode: "28100" }, 22],
      [{ description: "Gravy", wweiaFoodCategory: { wweiaFoodCategoryDescription: "Sauces" } }, 6],
      [{ description: "Oat cereal", foodCode: "54100" }, 8],
      [{ description: "Cracker", foodCode: "54200" }, 23],
      [{ description: "Milk", foodCode: "111" }, 1],
      [{ description: "Cheese", foodCode: "21000" }, 13],
      [{ description: "Unknown", foodCode: "99000" }, 22],
      [{ description: "Unknown" }, 22],
    ];
    for (const [food, expected] of cases) {
      expect(resolveFnddsCategoryId(food)).toBe(expected);
    }
  });
});

describe("fnddsParsers food parsing", () => {
  it("parses nutrients, ranks, converted units, and fallback energy", () => {
    const ranks = new Map([[1008, 100]]);
    const parsed = parseFnddsFood(
      makeFood({
        foodNutrients: [
          { nutrient: { id: 1003, unitName: "g", rank: 200 }, amount: 3.2 },
          { nutrient: { id: 1003, unitName: "g", rank: 5 }, amount: 3.2 },
          { nutrient: { id: 1005, unitName: "g", rank: 300 }, amount: 4.8 },
          { nutrient: { id: 1085, unitName: "g", rank: 250 }, amount: 3.25 },
          { nutrient: { id: 1079, unitName: "g" }, amount: 2 },
          { nutrient: { id: 2000, unitName: "g" }, amount: 1.5 },
          { nutrient: { id: 1008, unitName: "kcal" }, amount: 0 },
          { nutrient: { id: 2047, unitName: "kcal" }, amount: 0 },
        ],
        foodPortions: [
          makePortion(),
          makePortion({ sequenceNumber: 2, gramWeight: 244.04, portionDescription: "1 glass" }),
        ],
      }),
      ranks,
    );
    expect(parsed.categoryId).toBe(1);
    expect(parsed.energyKcal).toBe(61.3);
    expect(parsed.protein).toBe(3.2);
    expect(parsed.carbohydrate).toBe(4.8);
    expect(parsed.fat).toBe(3.25);
    expect(parsed.portions).toHaveLength(1);
    expect(parsed.portions[0][5]).toBe(244);
    expect(parsed.nutrients[0]).toEqual([1008, 61.25]);
    expect(parsed.nutrients.map(([id]) => id)).toEqual(
      expect.arrayContaining([1003, 1005, 1004, 1079, 2000]),
    );
    expect(ranks.get(1003)).toBe(200);
  });

  it("uses direct energy values and macro fallback nutrients", () => {
    const ranks = new Map();
    const direct = parseFnddsFood(
      makeFood({
        foodNutrients: [
          { nutrient: { id: 2048, unitName: "kcal" }, amount: 220 },
          { nutrient: { id: 1050, unitName: "g" }, amount: 12 },
          { nutrient: { id: 2033, unitName: "g" }, amount: 3 },
          { nutrient: { id: 1063, unitName: "g" }, amount: 5 },
          { nutrient: { id: 1009, unitName: "g" }, amount: 4 },
          { nutrient: { id: 1003, unitName: "g" }, amount: 10 },
          { nutrient: { id: 1004, unitName: "g" }, amount: 4 },
          { nutrient: { id: 1079, unitName: "g" }, amount: 2 },
          { nutrient: { id: 2000, unitName: "g" }, amount: 1 },
        ],
      }),
      ranks,
    );
    expect(direct.energyKcal).toBe(220);
    expect(direct.carbohydrate).toBe(12);
    expect(direct.nutrients).toEqual(
      expect.arrayContaining([
        [1008, 220],
        [1004, 4],
        [1005, 12],
        [1079, 2],
        [2000, 1],
      ]),
    );

    const estimated = parseFnddsFood(
      makeFood({
        foodNutrients: [
          { nutrient: { id: 1003, unitName: "g" }, amount: 10 },
          { nutrient: { id: 1009, unitName: "g" }, amount: 4 },
          { nutrient: { id: 1063, unitName: "g" }, amount: 5 },
          { nutrient: { id: 1004, unitName: "g" }, amount: 2 },
        ],
      }),
      ranks,
    );
    expect(estimated.energyKcal).toBe(94);

    const empty = parseFnddsFood(makeFood({ foodNutrients: [] }), ranks);
    expect(empty.energyKcal).toBe(0);
    expect(empty.protein).toBe(0);
    expect(empty.fat).toBe(0);
    expect(empty.carbohydrate).toBe(0);

    const customNutrient = parseFnddsFood(
      makeFood({
        foodNutrients: [
          { nutrient: { id: 9999, unitName: "mg" }, amount: 2 },
        ],
      }),
      ranks,
    );
    expect(customNutrient.nutrients).toContainEqual([9999, 2]);
  });

  it("rejects invalid identities, nutrient rows, and portion arrays", () => {
    expect(() => parseFnddsFood({ fdcId: "bad", description: "Food" })).toThrow(
      /numeric fdcId and non-empty description/,
    );
    expect(() => parseFnddsFood({ fdcId: 1, description: "" })).toThrow(
      /numeric fdcId and non-empty description/,
    );
    expect(() =>
      parseFnddsFood(makeFood({ foodNutrients: [{}] }), new Map()),
    ).toThrow(/numeric nutrient id/);
    expect(() =>
      parseFnddsFood(
        makeFood({
          foodNutrients: [{ nutrient: { id: 1003 }, amount: "bad" }],
        }),
        new Map(),
      ),
    ).toThrow(/non-numeric amount/);
    expect(() =>
      parseFnddsFood(makeFood({ foodPortions: "bad" }), new Map()),
    ).toThrow(/must be an array/);
    expect(() =>
      parseFnddsFood(makeFood({ foodPortions: [{ gramWeight: "bad" }] }), new Map()),
    ).toThrow(/numeric gramWeight/);
  });

  it("filters invalid and duplicate portions while sorting by sequence", () => {
    const parsed = parseFnddsFood(
      makeFood({
        foodPortions: [
          makePortion({ sequenceNumber: 2, gramWeight: 100, portionDescription: "1 slice" }),
          makePortion({ sequenceNumber: 1, gramWeight: 0 }),
          makePortion({ sequenceNumber: 3, gramWeight: 100.2, portionDescription: "1 slice" }),
          makePortion({ sequenceNumber: undefined, gramWeight: 150, portionDescription: "1 bowl" }),
          makePortion({ sequenceNumber: 4, gramWeight: 200, portionDescription: "1 cup" }),
        ],
      }),
      new Map(),
    );
    expect(parsed.portions.map((portion) => portion[5])).toEqual([100, 200, 150]);

    const missingFields = parseFnddsFood(
      makeFood({
        foodPortions: [
          {
            gramWeight: 80,
            sequenceNumber: 1,
            modifier: "large",
          },
        ],
      }),
      new Map(),
    );
    expect(missingFields.portions[0]?.[3]).toBe("1 serving (80 g)");
  });
});

describe("fnddsParsers file loading", () => {
  it("loads supported food arrays sorted by file number", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-parser-test-"));
    try {
      writeFoods(dir, "10.json", { SurveyFoods: [makeFood({ fdcId: 10 })] });
      writeFoods(dir, "2.json", [makeFood({ fdcId: 2 })]);
      writeFoods(dir, "3.json", { foods: [makeFood({ fdcId: 3 })] });
      writeFoods(dir, "4.json", { SurveyFood: [makeFood({ fdcId: 4 })] });
      writeFoods(dir, "a.json", [makeFood({ fdcId: 11 })]);
      fs.writeFileSync(path.join(dir, "ignore.txt"), "ignored");

      const loaded = loadFnddsFiles(dir);
      expect(loaded.filesCount).toBe(5);
      expect(loaded.foods.map((food) => food.fdcId)).toEqual([2, 3, 4, 10, 11]);
      expect(loadFnddsFiles(dir).foods).toHaveLength(5);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports missing, empty, and malformed JSON directories explicitly", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-parser-test-"));
    try {
      expect(() => loadFnddsFiles(dir)).toThrow(/No JSON files found/);
      writeFoods(dir, "1.json", []);
      expect(loadFnddsFiles(dir)).toEqual({ filesCount: 1, foods: [] });

      writeFoods(dir, "2.json", { unsupported: true });
      expect(() => loadFnddsFiles(dir)).toThrow(IngestDataError);

      fs.writeFileSync(path.join(dir, "2.json"), "{broken");
      try {
        loadFnddsFiles(dir);
        throw new Error("expected failure");
      } catch (error) {
        expect(error).toBeInstanceOf(IngestDataError);
        expect(error.diagnostics.length).toBeGreaterThanOrEqual(2);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
