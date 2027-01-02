import {
  DishRecipeNutritionCalculator,
  getDishRecipe,
  getDishRecipeIngredientLibrary,
  getDishRecipeIngredientId,
  type DishRecipeComponent,
  type DishRecipe,
  type DishIngredientNutrition,
  type RetentionFactorProfile,
} from "../recipeNutrition";
import { getUsdaFoodDetails, getUsdaNutrientsMap } from "@/src/utils/usda/usdaSearchAndHydration";
import { convertNutrientUnit } from "../recipeNutrientUnits";

const component = (
  canonicalKey: string,
  fdcId: number | null,
  grams: number,
): DishRecipeComponent => ({
  canonicalKey,
  nameEn: canonicalKey,
  nameAr: canonicalKey,
  role: "main",
  lockByDefault: false,
  sharePct: grams,
  batchGrams: grams,
  uiBounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 1 },
  rebalancePolicy: {
    rebalance_priority: 1,
    allow_auto_unlock_fallback: true,
  },
  fdcId,
  dataset: fdcId === null ? null : "Foundation",
  mappingConfidence: "exact",
  referenceHint: canonicalKey,
  sourceEntryState: "raw_only",
  localCheckPassed: fdcId !== null,
  cookingState: "raw",
  baselinePreparationState: "raw",
  preparationState: "raw",
  ediblePortionFraction: 1,
  ediblePortionApplied: true,
  isFryingOilAbsorbed: false,
  retentionFactors: null,
});

const food = (
  values: Record<number, number>,
  units: Record<number, string> = {},
): DishIngredientNutrition => ({
  rawNutrientValues: Object.entries(values).map(([id, amount]) => ({
    id: Number(id),
    amount,
    unit: units[Number(id)] ?? getUsdaNutrientsMap()[id]?.unitEn ?? "g",
  })),
});

const findNutrient = (
  calculator: DishRecipeNutritionCalculator,
  components: readonly DishRecipeComponent[],
  foods: ReadonlyMap<number, DishIngredientNutrition | null>,
  id: number,
) =>
  calculator.calculate(components, components, foods).nutrients.find(
    (nutrient) => nutrient.id === id,
  );

const findSourceBackedRecipeWithOil = (): DishRecipe => {
  const recipe = Array.from({ length: 1000 }, (_, index) =>
    getDishRecipe(index + 1),
  ).find((candidate) =>
    candidate?.components.some((item) => item.isFryingOilAbsorbed),
  );
  if (!recipe) {
    throw new Error("Expected source-backed recipe with frying oil");
  }
  return recipe;
};

const loadRecipeFoods = async (recipe: DishRecipe) => {
  const fdcIds = [
    ...new Set(
      recipe.components.flatMap((item) =>
        item.fdcId === null ? [] : [item.fdcId],
      ),
    ),
  ];
  const entries = await Promise.all(
    fdcIds.map(async (fdcId) => [
      fdcId,
      await getUsdaFoodDetails(`usda-${fdcId}`),
    ] as const),
  );
  return new Map(entries);
};

const expectFullSpectrumResult = (
  result: ReturnType<DishRecipeNutritionCalculator["calculate"]>,
  recipe: DishRecipe,
) => {
  expect(result.nutrients.length).toBeGreaterThanOrEqual(
    Object.keys(getUsdaNutrientsMap()).length,
  );
  expect(
    result.nutrients.find(({ id }) => id === 1003)?.measuredSubtotal,
  ).toBeGreaterThan(0);
  expect(
    getDishRecipeIngredientLibrary().some(
      ({ fdcId, dataset, isFryingOilAbsorbed }) =>
        fdcId === 2710180 && dataset === "FNDDS" && isFryingOilAbsorbed,
    ),
  ).toBe(true);
  expect(
    recipe.components.find((item) => item.isFryingOilAbsorbed),
  ).toMatchObject({ fdcId: 2710180, dataset: "FNDDS" });
  expect(getDishRecipeIngredientId(recipe.components[0])).toBe(
    recipe.components[0].canonicalKey,
  );
  expect(result.nutrients.find(({ id }) => id === 1008)?.per_serving).toBeNull();
  expect(
    result.nutrients.find(({ id }) => id === 1008)?.per_100g_cooked,
  ).toBeNull();
};

describe("catalog-only dish composition", () => {
  it("creates an empty editable recipe without assumed proportions", () => {
    const recipe = getDishRecipe(3);
    expect(recipe).toMatchObject({
      dishId: 3,
      canonicalKey: "dish.eg.taameya",
      inputBatchGrams: 0,
      components: [],
    });
  });

  it("does not fabricate a fallback recipe for catalog entries already backed by a full record", () => {
    const recipe = getDishRecipe(1);
    expect(recipe?.components.length).toBeGreaterThan(0);
  });
});

describe("full-spectrum dish recipe nutrition", () => {
  it("scales every measured nutrient proportionally without intermediate rounding", () => {
    const ingredients = [component("cmp.a", 1, 30), component("cmp.b", 2, 70)];
    const foods = new Map([
      [1, food({ 1008: 101.1234567, 1003: 11.2222222, 1093: 5.5 })],
      [2, food({ 1008: 202.2345678, 1003: 22.3333333, 1093: 15.5 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    const initial = calculator.calculate(ingredients, ingredients, foods);
    const doubled = calculator.calculate(
      ingredients.map((item) => ({
        ...item,
        batchGrams: item.batchGrams * 2,
      })),
      ingredients,
      foods,
    );

    for (const id of [1008, 1003, 1093]) {
      const before = initial.nutrients.find((item) => item.id === id)?.totals;
      const after = doubled.nutrients.find((item) => item.id === id)?.totals;
      expect(after).toBe(before! * 2);
    }
    expect(initial.nutrients.find((item) => item.id === 1008)?.totals).toBe(
      (101.1234567 * 30 + 202.2345678 * 70) / 100,
    );
  });

  it("retains sparse nutrient keys, labels partial coverage, and never coerces missing values to zero", () => {
    const ingredients = [component("cmp.a", 1, 40), component("cmp.b", 2, 60)];
    const foods = new Map([
      [1, food({ 1008: 100, 1003: 10, 1093: 0, 1105: Number.NaN })],
      [2, food({ 1008: 200, 1003: 20 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    const result = calculator.calculate(ingredients, ingredients, foods);
    const sodium = result.nutrients.find((item) => item.id === 1093);
    const retinol = result.nutrients.find((item) => item.id === 1105);

    expect(sodium).toMatchObject({
      totals: null,
      measuredSubtotal: 0,
      coverage_status: "partial",
      measurement_state: "missing",
      measured_weight_share_pct: 40,
    });
    expect(retinol).toMatchObject({
      totals: null,
      measuredSubtotal: null,
      coverage_status: "missing",
      measurement_state: "missing",
    });
    expect(result.nutrients.find((item) => item.id === 1008)?.totals).toBe(160);

    const measuredZero = findNutrient(
      calculator,
      [component("cmp.measured-zero", 1, 100)],
      new Map([[1, food({ 1093: 0 })]]),
      1093,
    );
    expect(measuredZero).toMatchObject({
      totals: 0,
      measuredSubtotal: 0,
      coverage_status: "complete",
      measurement_state: "measured",
    });
  });

  it("isolates an ingredient edit and reports both baseline and previous deltas", () => {
    const baseline = [component("cmp.a", 1, 50), component("cmp.b", 2, 50)];
    const edited = baseline.map((item) =>
      item.canonicalKey === "cmp.a" ? { ...item, batchGrams: 70 } : item,
    );
    const foods = new Map([
      [1, food({ 1008: 100, 1003: 10, 1093: 5 })],
      [2, food({ 1008: 200, 1003: 20, 1105: 4 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    const initial = calculator.calculate(baseline, baseline, foods);
    const previousTotals = new Map(
      initial.nutrients.map(({ id, totals }) => [id, totals]),
    );
    const previousSubtotals = new Map(
      initial.nutrients.map(({ id, measuredSubtotal }) => [
        id,
        measuredSubtotal,
      ]),
    );
    const next = calculator.calculate(edited, baseline, foods, {
      previousTotals,
      previousSubtotals,
    });
    const sodium = next.nutrients.find((item) => item.id === 1093);
    const retinol = next.nutrients.find((item) => item.id === 1105);

    expect(sodium).toMatchObject({
      measuredSubtotal: 3.5,
      delta_from_baseline: null,
      delta_from_previous: null,
      measured_subtotal_delta_from_baseline: 1,
      measured_subtotal_delta_from_previous: 1,
    });
    expect(retinol).toMatchObject({
      measuredSubtotal: 2,
      measured_subtotal_delta_from_baseline: 0,
      measured_subtotal_delta_from_previous: 0,
    });
    expect(next.nutrients.find((item) => item.id === 1008)).toMatchObject({
      totals: 170,
      delta_from_baseline: 20,
      delta_from_previous: 20,
    });
  });

  it("returns exact baseline values after an edit is reverted", () => {
    const baseline = [component("cmp.a", 1, 20), component("cmp.b", 2, 80)];
    const foods = new Map([
      [1, food({ 1008: 123.456789, 1003: 15.123456, 1093: 80.987654 })],
      [2, food({ 1008: 257.987654, 1003: 22.876543, 1093: 3.123456 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    const initial = calculator.calculate(baseline, baseline, foods);
    const edited = baseline.map((item) => ({
      ...item,
      batchGrams: item.batchGrams * 1.37,
    }));
    calculator.calculate(edited, baseline, foods);
    const reverted = calculator.calculate(baseline, baseline, foods);

    expect(reverted.nutrients.map(({ id, totals }) => [id, totals])).toEqual(
      initial.nutrients.map(({ id, totals }) => [id, totals]),
    );
    expect(
      reverted.nutrients.find((item) => item.id === 1008)?.delta_from_baseline,
    ).toBe(0);
  });

  it("treats a zero-gram added unmapped ingredient as neutral and removes contributions cleanly", () => {
    const baseline = [component("cmp.a", 1, 100)];
    const withZeroGram = [
      ...baseline,
      { ...component("cmp.added", null, 0), instanceId: "added-zero" },
    ];
    const foods = new Map([[1, food({ 1008: 90, 1003: 9 })]]);
    const calculator = new DishRecipeNutritionCalculator();
    const before = calculator.calculate(baseline, baseline, foods);
    const added = calculator.calculate(withZeroGram, baseline, foods);
    const energy = added.nutrients.find((item) => item.id === 1008);
    expect(energy?.totals).toBe(before.nutrients.find((item) => item.id === 1008)?.totals);
    expect(energy?.ingredient_contributions).toHaveLength(2);
    expect(energy?.ingredient_contributions[1]).toMatchObject({
      ingredientId: "added-zero",
      grams: 0,
      amount: null,
    });
    const removed = calculator.calculate(baseline, baseline, foods);
    expect(removed.nutrients.find((item) => item.id === 1008)?.ingredient_contributions)
      .toHaveLength(1);
  });

  it("rebuilds only the edited ingredient vector and bounds its cache", () => {
    const baseline = [component("cmp.a", 1, 20), component("cmp.b", 2, 80)];
    const foods = new Map([
      [1, food({ 1008: 100 })],
      [2, food({ 1008: 200 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    calculator.calculate(baseline, baseline, foods);
    const before = calculator.vectorsBuilt;
    calculator.calculate(
      baseline.map((item) =>
        item.canonicalKey === "cmp.a" ? { ...item, batchGrams: 25 } : item,
      ),
      baseline,
      foods,
    );

    expect(calculator.vectorsBuilt - before).toBe(1);
    expect(calculator.cacheSize).toBeLessThanOrEqual(512);
  });

  it("tracks an absorbed frying-oil override independently from base ingredients", () => {
    const base = component("cmp.base", 2, 10);
    const oil: DishRecipeComponent = {
      ...component("cmp.frying", 2710180, 20),
      dataset: "FNDDS",
      isFryingOilAbsorbed: true,
    };
    const baseline = [base, oil];
    const foods = new Map([
      [2, food({ 1008: 100, 1004: 5 })],
      [2710180, food({ 1008: 900, 1004: 100 })],
    ]);
    const calculator = new DishRecipeNutritionCalculator();
    const initial = calculator.calculate(baseline, baseline, foods);
    const previousTotals = new Map(
      initial.nutrients.map(({ id, totals }) => [id, totals]),
    );
    const previousSubtotals = new Map(
      initial.nutrients.map(({ id, measuredSubtotal }) => [
        id,
        measuredSubtotal,
      ]),
    );
    const edited = [base, { ...oil, batchGrams: 25 }];
    const result = calculator.calculate(edited, baseline, foods, {
      previousTotals,
      previousSubtotals,
    });

    expect(result.nutrients.find(({ id }) => id === 1008)).toMatchObject({
      totals: 235,
      delta_from_baseline: 45,
      delta_from_previous: 45,
    });
    expect(result).toMatchObject({
      baseIngredientGrams: 10,
      absorbedFryingOilGrams: 25,
    });
    expect(
      result.nutrients
        .find(({ id }) => id === 1008)
        ?.ingredient_contributions.find(
          ({ ingredientId }) => ingredientId === "cmp.base",
        )?.amount,
    ).toBe(
      initial.nutrients
        .find(({ id }) => id === 1008)
        ?.ingredient_contributions.find(
          ({ ingredientId }) => ingredientId === "cmp.base",
        )?.amount,
    );
    expect(() =>
      calculator.calculate(
        [base, { ...oil, fdcId: 2710377 }],
        baseline,
        foods,
      ),
    ).toThrow(/cmp\.frying must remain absorbed FNDDS food 2710180/);
  });

  it("requires a matching unapplied retention profile before changing cooking state", () => {
    const raw = component("cmp.a", 1, 100);
    const cooked: DishRecipeComponent = {
      ...raw,
      preparationState: "fried",
      retentionFactors: {
        applied: false,
        baselinePreparationState: "raw",
        targetPreparationState: "fried",
        factorsByNutrientId: { 1003: 0.5 },
      } satisfies RetentionFactorProfile,
    };
    const foods = new Map([[1, food({ 1003: 10, 1008: 100 })]]);
    const calculator = new DishRecipeNutritionCalculator();
    const result = calculator.calculate([cooked], [raw], foods);

    expect(result.nutrients.find((item) => item.id === 1003)?.totals).toBe(5);
    expect(result.nutrients.find((item) => item.id === 1008)?.totals).toBeNull();

    const alreadyApplied = {
      ...cooked,
      retentionFactors: { ...cooked.retentionFactors!, applied: true },
    };
    expect(
      calculator
        .calculate([alreadyApplied], [raw], foods)
        .nutrients.find((item) => item.id === 1003)?.totals,
    ).toBeNull();
  });

  it("normalizes explicit compatible units without converting IU by assumption", () => {
    expect(convertNutrientUnit(1000, "µg", "mg")).toBe(1);
    expect(convertNutrientUnit(4.184, "kJ", "kcal")).toBe(1);
    expect(convertNutrientUnit(10, "IU", "µg")).toBeNull();
  });

  it("preserves local full-spectrum USDA records and the absorbed-oil mapping", async () => {
    const recipe = findSourceBackedRecipeWithOil();
    const foods = await loadRecipeFoods(recipe);
    const result = new DishRecipeNutritionCalculator().calculate(
      recipe.components,
      recipe.components,
      foods,
    );
    expectFullSpectrumResult(result, recipe);
  });

  it("recursively scales a three-level composition and preserves tiny values", () => {
    const subDish: DishRecipe = {
      dishId: 1001,
      canonicalKey: "dish.test.sub",
      inputBatchGrams: 100,
      recordedInputBatchGrams: 100,
      recordedBatchGrams: 100,
      defaultServingGrams: null,
      yieldFactorEdible: null,
      yieldFactorWithWaste: null,
      components: [
        component("cmp.inner-a", 1, 50),
        component("cmp.inner-b", 2, 50),
        component("cmp.zero", null, 0),
      ],
    };
    const root = [
      {
        ...component("dish.test.sub", null, 25),
        subDish,
      },
      component("cmp.outer", 3, 75),
    ];
    const foods = new Map([
      [1, food({ 1008: 100, 1093: 1e-9 })],
      [2, food({ 1008: 100, 1093: 1e-9 })],
      [3, food({ 1008: 200, 1093: 1e-9 })],
    ]);
    const result = new DishRecipeNutritionCalculator().calculate(
      root,
      root,
      foods,
    );

    expect(result.totalInputGrams).toBe(100);
    expect(result.nutrients.find(({ id }) => id === 1008)?.totals).toBe(175);
    expect(result.nutrients.find(({ id }) => id === 1093)?.totals).toBe(1e-9);
    expect(result.nutrients.find(({ id }) => id === 1093)?.measurement_state)
      .toBe("measured");
    expect(result.nutrients.find(({ id }) => id === 1008)?.ingredient_contributions[0])
      .toMatchObject({ amount: 25, share_pct: (25 / 175) * 100 });
  });

  it("rejects a circular sub-dish graph before recursive aggregation", () => {
    const recipeA: DishRecipe = {
      dishId: 2001,
      canonicalKey: "dish.test.a",
      inputBatchGrams: 100,
      recordedInputBatchGrams: null,
      recordedBatchGrams: null,
      defaultServingGrams: null,
      yieldFactorEdible: null,
      yieldFactorWithWaste: null,
      components: [component("dish.test.b", null, 100)],
    };
    const recipeB: DishRecipe = {
      dishId: 2002,
      canonicalKey: "dish.test.b",
      inputBatchGrams: 100,
      recordedInputBatchGrams: null,
      recordedBatchGrams: null,
      defaultServingGrams: null,
      yieldFactorEdible: null,
      yieldFactorWithWaste: null,
      components: [component("dish.test.a", null, 100)],
    };
    recipeA.components[0].subDish = recipeB;
    recipeB.components[0].subDish = recipeA;

    expect(() =>
      new DishRecipeNutritionCalculator().calculate(
        recipeA.components,
        recipeA.components,
        new Map(),
        { output: { rootNodeId: recipeA.canonicalKey } },
      ),
    ).toThrow(/Circular dish composition/);
  });

  it("uses only provenance-verified fallback values and leaves unverified values missing", () => {
    const verified = {
      ...component("cmp.rare-verified", null, 100),
      nutrientFallback: {
        status: "verified" as const,
        authority: "USDA" as const,
        sourceId: "FDC 123456",
        sourceUrl: "https://fdc.nal.usda.gov/food-details/123456/nutrients",
        rawNutrientValues: [{ id: 1008, amount: 42, unit: "kcal" }],
      },
    };
    const unverified = {
      ...component("cmp.rare-unverified", null, 100),
      nutrientFallback: {
        ...verified.nutrientFallback,
        status: "unverified" as const,
        sourceUrl: "https://example.invalid/fake",
      },
    };
    const calculator = new DishRecipeNutritionCalculator();
    const verifiedResult = calculator.calculate(
      [verified],
      [verified],
      new Map(),
    );
    const unverifiedResult = calculator.calculate(
      [unverified],
      [unverified],
      new Map(),
    );

    expect(verifiedResult.nutrients.find(({ id }) => id === 1008)).toMatchObject({
      totals: 42,
      measurement_state: "measured",
      ingredient_contributions: [
        { sourceUrl: "https://fdc.nal.usda.gov/food-details/123456/nutrients" },
      ],
    });
    expect(unverifiedResult.nutrients.find(({ id }) => id === 1008)).toMatchObject({
      totals: null,
      measurement_state: "missing",
    });
    expect(unverifiedResult.missingComponentKeys).toContain(
      "cmp.rare-unverified",
    );
  });

  it("cuts off parent recomputation when a nested dish's effective vector is unchanged", () => {
    const nested = (
      zeroIngredientKey: string,
    ): DishRecipe => ({
      dishId: 3001,
      canonicalKey: "dish.test.nested-cache",
      inputBatchGrams: 100,
      recordedInputBatchGrams: null,
      recordedBatchGrams: null,
      defaultServingGrams: null,
      yieldFactorEdible: null,
      yieldFactorWithWaste: null,
      components: [
        component("cmp.measured", 1, 100),
        component(zeroIngredientKey, null, 0),
      ],
    });
    const parent = (subDish: DishRecipe): DishRecipeComponent[] => [
      { ...component(subDish.canonicalKey, null, 100), subDish },
    ];
    const foods = new Map([[1, food({ 1008: 25 })]]);
    const calculator = new DishRecipeNutritionCalculator();
    const first = parent(nested("cmp.zero-a"));
    calculator.calculate(first, first, foods, {
      output: { rootNodeId: "dish.test.parent" },
    });
    const buildsAfterInitial = calculator.compositionVectorsBuilt;
    const second = parent(nested("cmp.zero-b"));
    calculator.calculate(second, second, foods, {
      output: { rootNodeId: "dish.test.parent" },
    });

    expect(calculator.compositionVectorsBuilt).toBe(buildsAfterInitial);
  });

  it("formats per-serving and cooked values only in the final output stage", () => {
    const ingredients = [component("cmp.a", 1, 200)];
    const foods = new Map([[1, food({ 1008: 100 })]]);
    const nutrition = new DishRecipeNutritionCalculator().calculate(
      ingredients,
      ingredients,
      foods,
      { output: { servingGrams: 50, cookedYieldFactor: 0.8 } },
    );

    expect(nutrition.nutrients.find(({ id }) => id === 1008)).toMatchObject({
      totals: 200,
      per_serving: 50,
      per_100g_cooked: 125,
    });
  });
});
