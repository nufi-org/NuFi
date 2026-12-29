import { resolveLocalizedMealFood } from "./localizeMealFood";
import { loadUsdaSearchIndex, resetUsdaDatabaseCache } from "./usdaDatabase";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";

function resolveNestedValue(dict: Record<string, unknown>, key: string): unknown {
  let current: unknown = dict;
  for (const part of key.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    if (!(part in current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function resolveTranslationFallback(
  key: string,
  options?: Record<string, unknown>,
): string {
  if (typeof options?.defaultValue === "string") return options.defaultValue;
  return key;
}

function interpolateTranslation(
  text: string,
  options?: Record<string, unknown>,
): string {
  if (!options) return text;
  return text.replace(/\{\{(\w+)\}\}/g, (_match, token) =>
    token in options ? String(options[token]) : `{{${token}}}`,
  );
}

function lookupTranslation(
  dict: Record<string, unknown>,
  key: string,
  options?: Record<string, unknown>,
): string {
  const current = resolveNestedValue(dict, key);
  if (typeof current !== "string") {
    return resolveTranslationFallback(key, options);
  }
  return interpolateTranslation(current, options);
}

const makeTranslator = (locale: "en" | "ar") => {
  const dict = (locale === "ar" ? ar : en) as unknown as Record<string, unknown>;
  return (key: string, options?: Record<string, unknown>) =>
    lookupTranslation(dict, key, options);
};

describe("resolveLocalizedMealFood", () => {
  beforeEach(() => {
    resetUsdaDatabaseCache();
  });

  it("localizes legacy local-* catalog meals lacking name_ar/category_ar in both en and ar", () => {
    const legacyLocalApple = {
      id: "local-apple",
      foodName: "Apple",
      energy: 52,
      multiplier: 2,
      category_description: "Fruit",
      main_food_description: "Nutrition values per 100 g of apple.",
    };

    const enResult = resolveLocalizedMealFood(legacyLocalApple, {
      language: "en",
      t: makeTranslator("en"),
    });
    expect(enResult.title).toBe("Apple");
    expect(enResult.category).toBe("Fruit");
    expect(enResult.scaledCalories).toBe(104);
    expect(enResult.mainDescription).toBe(
      "Nutrition values per 100 g of apple.",
    );

    const arResult = resolveLocalizedMealFood(legacyLocalApple, {
      language: "ar",
      t: makeTranslator("ar"),
    });
    expect(arResult.title).toBe("تفاح");
    expect(arResult.category).toBe("الفواكه");
    expect(arResult.scaledCalories).toBe(104);
    expect(arResult.mainDescription).toBe(
      "القيم الغذائية لكل 100 غرام من تفاح.",
    );
  });

  it("localizes USDA foods via cached search index, metadata categories, and USDA description pattern", async () => {
    await loadUsdaSearchIndex();

    const legacyUsdaChicken = {
      id: "usda-171477",
      foodName:
        "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
      energy: 165,
      multiplier: 1,
      category_id: 5,
      category_description: "Poultry Products",
      main_food_description: "Nutrition values per 100 g (USDA #05062).",
    };

    const enResult = resolveLocalizedMealFood(legacyUsdaChicken, {
      language: "en",
      t: makeTranslator("en"),
    });
    expect(enResult.title).toContain("Chicken");
    expect(enResult.category).toBe("Poultry Products");
    expect(enResult.mainDescription).toBe(
      "Nutrition values per 100 g (USDA #05062).",
    );

    const arResult = resolveLocalizedMealFood(legacyUsdaChicken, {
      language: "ar",
      t: makeTranslator("ar"),
    });
    expect(arResult.title).toMatch(/[\u0600-\u06FF]/);
    expect(arResult.category).toBe("منتجات الدواجن");
    expect(arResult.mainDescription).toBe(
      "القيم الغذائية لكل 100 غرام (رمز USDA: 05062).",
    );
  });

  it("localizes custom food category and description while preserving custom name", () => {
    const customFood = {
      id: "custom-1",
      foodName: "My Oats Bowl",
      energy: 320,
      multiplier: 1,
      category_description: "Custom food",
      main_food_description: "Custom food nutrition values per serving.",
    };

    const enResult = resolveLocalizedMealFood(customFood, {
      language: "en",
      t: makeTranslator("en"),
    });
    expect(enResult.title).toBe("My Oats Bowl");
    expect(enResult.category).toBe("Custom food");
    expect(enResult.mainDescription).toBe(
      "Custom food nutrition values per serving.",
    );

    const arResult = resolveLocalizedMealFood(customFood, {
      language: "ar",
      t: makeTranslator("ar"),
    });
    expect(arResult.title).toBe("My Oats Bowl");
    expect(arResult.category).toBe("طعام مخصص");
    expect(arResult.mainDescription).toBe(
      "القيم الغذائية للطعام المخصص لكل حصة.",
    );
  });

  it("localizes catalog supplements dynamically across en and ar even if saved in English", () => {
    const storedSupplement = {
      id: "supp-d3-1",
      foodName: "Vitamin D",
      energy: 0,
      multiplier: 2,
      category_description: "Vitamin D3 (Cholecalciferol)",
      main_food_description: "2000 IU",
      source: "supplement" as const,
      supplementMeta: {
        catalogId: "supp-vitamin-d",
        nutrientId: "vitamin_d" as const,
        formId: "cholecalciferol_d3",
        formLabel: "Vitamin D3 (Cholecalciferol)",
        enteredDose: 2000,
        enteredUnit: "IU" as const,
        canonicalDose: 50,
        canonicalUnit: "mcg" as const,
        absorptionModifier: 1,
        loggedAt: "2026-01-06T09:00:00.000Z",
      },
    };

    const enResult = resolveLocalizedMealFood(storedSupplement, {
      language: "en",
      t: makeTranslator("en"),
    });
    expect(enResult.isSupplement).toBe(true);
    expect(enResult.title).toBe(en.nutritionSystem.micros.items.vitD);
    expect(enResult.category).toBe(en.supplements.forms.cholecalciferol_d3);
    expect(enResult.rightBadgeText).toBe(`4000 ${en.supplements.units.IU}`);
    expect(enResult.mealsListDescription).toContain("4000");
    expect(enResult.mainDescription).toContain("100");

    const arResult = resolveLocalizedMealFood(storedSupplement, {
      language: "ar",
      t: makeTranslator("ar"),
    });
    expect(arResult.isSupplement).toBe(true);
    expect(arResult.title).toBe(ar.nutritionSystem.micros.items.vitD);
    expect(arResult.category).toBe(ar.supplements.forms.cholecalciferol_d3);
    expect(arResult.rightBadgeText).toBe(`4000 ${ar.supplements.units.IU}`);
    expect(arResult.mealsListDescription).toContain(
      ar.supplements.forms.cholecalciferol_d3,
    );
    expect(arResult.mainDescription).toContain("100");
  });

  it("localizes NIH ODS Generic Supplement fallback label for custom supplements", () => {
    const customSupp = {
      id: "supp-custom-1",
      foodName: "Custom Zinc",
      energy: 0,
      multiplier: 1,
      category_description: "NIH ODS Generic Supplement",
      main_food_description: "15 mg",
      source: "supplement" as const,
      supplementMeta: {
        nutrientId: "zinc" as const,
        enteredDose: 15,
        enteredUnit: "mg" as const,
        canonicalDose: 15,
        canonicalUnit: "mg" as const,
        absorptionModifier: 1,
        loggedAt: "2026-01-06T09:00:00.000Z",
      },
    };

    const enResult = resolveLocalizedMealFood(customSupp, {
      language: "en",
      t: makeTranslator("en"),
    });
    expect(enResult.title).toBe("Custom Zinc");
    expect(enResult.category).toBe(en.supplements.ui.genericSupplementFallback);

    const arResult = resolveLocalizedMealFood(customSupp, {
      language: "ar",
      t: makeTranslator("ar"),
    });
    expect(arResult.title).toBe("Custom Zinc");
    expect(arResult.category).toBe(ar.supplements.ui.genericSupplementFallback);
  });
});
