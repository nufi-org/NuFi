import {
  buildDynamicMicronutrients,
  computeScaledMacros,
  CORE_MACRO_NUTRIENT_IDS,
  getNutritionInfoKeyForUsdaId,
  resolveNutrientIconKey,
  roundScaledNutrient,
  scaleNutrientAmount,
} from "./micronutrients";
import {
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
} from "./usdaDatabase";
import { findFood } from "@/src/mocks/foodCatalog";

describe("Micronutrients scaling, filtering, and icon resolution", () => {
  test("scaleNutrientAmount scales per-100g amounts accurately and filters zero/invalid values", () => {
    expect(scaleNutrientAmount(100, 100)).toBe(100);
    expect(scaleNutrientAmount(25.4, 200)).toBe(50.8);
    expect(scaleNutrientAmount(12, 50)).toBe(6);
    expect(scaleNutrientAmount(0.1, 100)).toBe(0.1);
    expect(scaleNutrientAmount(0.05, 100)).toBe(0.05);
    expect(scaleNutrientAmount(0.005, 100)).toBe(0.005);
    expect(scaleNutrientAmount(0.0003, 100)).toBe(0.0003);
    expect(scaleNutrientAmount(0.0003, 1)).toBeGreaterThan(0);

    // Zero or negative or invalid inputs become 0
    expect(scaleNutrientAmount(0, 100)).toBe(0);
    expect(scaleNutrientAmount(-5, 100)).toBe(0);
    expect(scaleNutrientAmount(null, 100)).toBe(0);
    expect(scaleNutrientAmount(undefined, 100)).toBe(0);
    expect(scaleNutrientAmount(Number.NaN, 100)).toBe(0);
    expect(scaleNutrientAmount(15, 0)).toBe(0);
    expect(scaleNutrientAmount(15, -10)).toBe(0);
  });

  test("roundScaledNutrient rounds consistently and never drops positive trace amounts to 0", () => {
    expect(roundScaledNutrient(12.345)).toBe(12.3);
    expect(roundScaledNutrient(2.345)).toBe(2.35);
    expect(roundScaledNutrient(0.1234)).toBe(0.123);
    expect(roundScaledNutrient(0.1)).toBe(0.1);
    expect(roundScaledNutrient(0.00456)).toBe(0.0046);
    expect(roundScaledNutrient(0.00004)).toBe(0.00004);
    expect(roundScaledNutrient(0)).toBe(0);
  });

  test("computeScaledMacros scales calories, protein, carbs, and fat by portion weight", () => {
    const food = {
      energy: 165,
      protein: 31,
      carbohydrate: 0,
      total_fat: 3.57,
    };

    expect(computeScaledMacros(food, 100)).toEqual({
      calories: 165,
      protein: 31,
      carbohydrate: 0,
      fat: 3.57,
    });

    expect(computeScaledMacros(food, 200)).toEqual({
      calories: 330,
      protein: 62,
      carbohydrate: 0,
      fat: 7.14,
    });

    expect(computeScaledMacros(food, 50)).toEqual({
      calories: 82.5,
      protein: 15.5,
      carbohydrate: 0,
      fat: 1.79,
    });
  });

  test("buildDynamicMicronutrients excludes zero values, core macros, and duplicates", () => {
    const groups = buildDynamicMicronutrients(
      {
        additionalNutrients: [
          // Core macros must be excluded from micronutrients section
          {
            id: 1003,
            amount: 10,
            name_en: "Protein",
            name_ar: "البروتين",
            unit_en: "g",
            unit_ar: "غ",
            group: "macro",
          },
          // Zero values must be excluded
          {
            id: 1057,
            amount: 0,
            name_en: "Caffeine",
            name_ar: "الكافيين",
            unit_en: "mg",
            unit_ar: "ملغ",
            group: "other",
          },
          {
            id: 1114,
            amount: 0,
            name_en: "Vitamin D",
            name_ar: "فيتامين د",
            unit_en: "µg",
            unit_ar: "مكغ",
            group: "vitamin",
          },
          // Non-zero nutrients across groups
          {
            id: 1095,
            amount: 0.16,
            name_en: "Zinc, Zn",
            name_ar: "الزنك",
            unit_en: "mg",
            unit_ar: "ملغ",
            group: "mineral",
          },
          // Duplicate nutrient ID should be ignored
          {
            id: 1095,
            amount: 99,
            name_en: "Zinc, Zn",
            name_ar: "الزنك",
            unit_en: "mg",
            unit_ar: "ملغ",
            group: "mineral",
          },
          {
            id: 1175,
            amount: 0.084,
            name_en: "Vitamin B-6",
            name_ar: "فيتامين ب6",
            unit_en: "mg",
            unit_ar: "ملغ",
            group: "vitamin",
          },
          {
            id: 1210,
            amount: 0.009,
            name_en: "Tryptophan",
            name_ar: "تريبتوفان",
            unit_en: "g",
            unit_ar: "غ",
            group: "amino_acid",
          },
        ],
      },
      200,
    );

    expect(groups.map((g) => g.group)).toEqual([
      "vitamin",
      "mineral",
      "amino_acid",
    ]);

    expect(groups[0].items).toHaveLength(1);
    expect(groups[0].items[0]).toMatchObject({
      id: 1175,
      amount: 0.168,
      iconKey: "vitamin_b6",
    });

    expect(groups[1].items).toHaveLength(1);
    expect(groups[1].items[0]).toMatchObject({
      id: 1095,
      amount: 0.32,
      iconKey: "zinc",
    });

    expect(groups[2].items).toHaveLength(1);
    expect(groups[2].items[0]).toMatchObject({
      id: 1210,
      amount: 0.018,
      iconKey: "amino_acid",
    });
  });

  test("buildDynamicMicronutrients supports local foods without additionalNutrients", () => {
    const groups = buildDynamicMicronutrients(
      {
        fiber_total: 2.4,
        calcium: 0,
        iron: 0.3,
        vitamin_c: 4.6,
        caffeine: 0,
      },
      150,
    );

    const flatIds = groups.flatMap((g) => g.items.map((i) => i.id));
    expect(flatIds).toContain(1079); // Fiber
    expect(flatIds).toContain(1089); // Iron
    expect(flatIds).toContain(1162); // Vitamin C
    expect(flatIds).not.toContain(1087); // Calcium = 0
    expect(flatIds).not.toContain(1057); // Caffeine = 0

    const fiber = groups
      .flatMap((g) => g.items)
      .find((item) => item.id === 1079);
    expect(fiber?.amount).toBe(3.6);
  });

  test("resolveNutrientIconKey assigns specific icons for newly added USDA nutrients", () => {
    expect(resolveNutrientIconKey(1091, "mineral")).toBe("phosphorus");
    expect(resolveNutrientIconKey(1095, "mineral")).toBe("zinc");
    expect(resolveNutrientIconKey(1098, "mineral")).toBe("copper");
    expect(resolveNutrientIconKey(1099, "mineral")).toBe("fluoride");
    expect(resolveNutrientIconKey(1101, "mineral")).toBe("manganese");
    expect(resolveNutrientIconKey(1165, "vitamin")).toBe("vitamin_b1");
    expect(resolveNutrientIconKey(1166, "vitamin")).toBe("vitamin_b2");
    expect(resolveNutrientIconKey(1167, "vitamin")).toBe("vitamin_b3");
    expect(resolveNutrientIconKey(1170, "vitamin")).toBe("vitamin_b5");
    expect(resolveNutrientIconKey(1175, "vitamin")).toBe("vitamin_b6");
    expect(resolveNutrientIconKey(1177, "vitamin")).toBe("folate");
    expect(resolveNutrientIconKey(1178, "vitamin")).toBe("vitamin_b12");
    expect(resolveNutrientIconKey(1180, "vitamin")).toBe("choline");
    expect(resolveNutrientIconKey(1107, "vitamin")).toBe("carotenoid");
    expect(resolveNutrientIconKey(1051, "other")).toBe("water");
    expect(resolveNutrientIconKey(1009, "carbohydrate")).toBe("starch_carb");
    expect(resolveNutrientIconKey(99999, "fatty_acid")).toBe("fatty_acid");
    expect(resolveNutrientIconKey(99999, "amino_acid")).toBe("amino_acid");
    expect(resolveNutrientIconKey(99999, "other")).toBe("generic");
  });

  test("getNutritionInfoKeyForUsdaId maps supported USDA nutrients to detail pages", () => {
    expect(getNutritionInfoKeyForUsdaId(1089)).toBe("iron");
    expect(getNutritionInfoKeyForUsdaId(1162)).toBe("vitamin_c");
    expect(getNutritionInfoKeyForUsdaId(1095)).toBeUndefined();
  });

  test("real USDA eggplant dataset renders only strictly > 0 micronutrients and excludes zero items", async () => {
    const eggplant = await getUsdaFoodDetails("usda-169228");
    expect(eggplant).not.toBeNull();

    const groups100g = buildDynamicMicronutrients(eggplant, 100);
    const items100g = groups100g.flatMap((g) => g.items);

    expect(items100g.length).toBeGreaterThan(25);
    for (const item of items100g) {
      expect(item.amount).toBeGreaterThan(0);
      expect(CORE_MACRO_NUTRIENT_IDS.has(item.id)).toBe(false);
    }

    // Eggplant has 0 caffeine and 0 vitamin D -> must be hidden
    expect(items100g.some((i) => i.id === 1057)).toBe(false);
    expect(items100g.some((i) => i.id === 1114)).toBe(false);

    // Eggplant has potassium (1092), vitamin B-6 (1175), zinc (1095), fiber (1079)
    const zinc100 = items100g.find((i) => i.id === 1095);
    expect(zinc100).toBeDefined();

    // Scaling by 200g doubles values accurately
    const groups200g = buildDynamicMicronutrients(eggplant, 200);
    const zinc200 = groups200g
      .flatMap((g) => g.items)
      .find((i) => i.id === 1095);
    expect(zinc200?.amount).toBe(roundScaledNutrient(zinc100!.amount * 2));
  });

  test("hydrateLocalFoodDetails populates local catalog foods with complete USDA micronutrients", async () => {
    for (const localId of [
      "local-apple",
      "local-banana",
      "local-chicken",
      "local-brown-rice",
      "local-egg",
      "local-oats",
    ]) {
      const localFood = findFood(localId);
      expect(localFood).toBeDefined();
      const details = await hydrateLocalFoodDetails(localFood!);
      const groups = buildDynamicMicronutrients(details, 100);
      const allItems = groups.flatMap((g) => g.items);
      expect(allItems.length).toBeGreaterThan(25);
      for (const item of allItems) {
        expect(item.amount).toBeGreaterThan(0);
      }
    }
  });
});
