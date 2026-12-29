import {
  extractFoodNameFromTranslationKey,
  extractNames,
  extractTranslationText,
  readLocalizedField,
  resolveTranslationNode,
} from "./translations";

describe("foodAddonAdapter translations", () => {
  it("resolves translations by key through nested and fallback dictionaries", () => {
    const translations = {
      en: {
        foods: {
          apple: { name: "Apple", nameAr: "تفاحة" },
        },
      },
      ar: {
        foods: {
          apple: { name: "تفاحة" },
        },
      },
    };

    expect(
      resolveTranslationNode({
        translations,
        language: "en",
        translationKey: "${addonId}.foods.apple",
      }),
    ).toEqual({ name: "Apple", nameAr: "تفاحة" });

    expect(
      resolveTranslationNode({
        translations,
        language: "ar",
        translationKey: "@foods.apple",
      }),
    ).toEqual({ name: "تفاحة" });

    expect(
      resolveTranslationNode({
        translations,
        language: "fr",
        translationKey: "foods.unknown",
      }),
    ).toBeUndefined();

    expect(
      resolveTranslationNode({
        translations: { en: { foods: { apple: "Apple" } } },
        language: "fr",
        translationKey: "foods.apple",
      }),
    ).toBe("Apple");
  });

  it("finds nodes by item id or name using breadth-first traversal", () => {
    const translations = {
      en: {
        catalog: {
          fruits: {
            "item-1": { title: "Green Apple" },
          },
        },
      },
    };

    expect(
      resolveTranslationNode({
        translations,
        language: "en",
        itemId: "ITEM-1",
      }),
    ).toEqual({ title: "Green Apple" });

    expect(
      resolveTranslationNode({
        translations,
        language: "en",
        itemName: "  green apple ",
      }),
    ).toBeUndefined();
  });

  it("returns undefined for invalid translation containers and deep nesting", () => {
    expect(resolveTranslationNode({ translations: null, language: "en" })).toBeUndefined();
    expect(
      resolveTranslationNode({
        translations: { en: { a: { b: { c: { d: { e: { f: { g: { target: 1 } } } } } } } } },
        language: "en",
        itemId: "target",
      }),
    ).toBeUndefined();
    expect(
      resolveTranslationNode({
        translations: { en: {} },
        language: "en",
      }),
    ).toBeUndefined();
  });

  it("reads localized fields from strings and objects with fallbacks", () => {
    expect(readLocalizedField("  name ", "en")).toBe("name");
    expect(readLocalizedField("   ", "en")).toBeUndefined();
    expect(readLocalizedField(null, "ar")).toBeUndefined();
    expect(readLocalizedField({ ar: { name: "اسم" }, en: "Name" }, "ar")).toBe("اسم");
    expect(readLocalizedField({ "ar-SA": "  ", en: "Name" }, "ar")).toBe("Name");
    expect(readLocalizedField({ ar: { title: "" }, en: { label: "Label" } }, "ar")).toBe(
      "Label",
    );
    expect(readLocalizedField({ name: "Fallback" }, "en")).toBe("Fallback");
    expect(readLocalizedField({ description: "Desc" }, "en")).toBe("Desc");
  });

  it("extracts translation text for name-like fields only", () => {
    expect(extractTranslationText(" Apple ", ["name"], "en")).toBe("Apple");
    expect(extractTranslationText("Apple", ["description"], "en")).toBeUndefined();
    expect(extractTranslationText("   ", ["title"], "en")).toBeUndefined();
    expect(extractTranslationText({ title: "Title" }, ["name", "title"], "en")).toBe(
      "Title",
    );
    expect(extractTranslationText({ name: "" }, ["name"], "en")).toBeUndefined();
    expect(extractTranslationText(12, ["name"], "en")).toBeUndefined();
    expect(
      extractTranslationText({ name: { en: "En", ar: "عر" } }, ["name"], "ar"),
    ).toBe("عر");
  });

  it("extracts names with fallbacks across text and translation nodes", () => {
    expect(
      extractNames({ name_en: "Oats", name_ar: "شوفان" }, undefined, undefined),
    ).toEqual({ nameEn: "Oats", nameAr: "شوفان", name: "Oats" });

    expect(
      extractNames(
        {},
        { name: { en: "Translated" } },
        undefined,
      ),
    ).toEqual({ nameEn: "Translated", nameAr: "Translated", name: "Translated" });

    expect(
      extractNames(
        {},
        { description: "English desc" },
        { description: "وصف" },
      ),
    ).toEqual({
      nameEn: "English desc",
      nameAr: "English desc",
      name: "English desc",
    });

    expect(
      extractNames(
        {},
        undefined,
        { name: "تفاحة" },
      ),
    ).toEqual({ nameEn: "تفاحة", nameAr: "تفاحة", name: "تفاحة" });

    expect(
      extractNames(
        { foodName: "Food" },
        undefined,
        undefined,
      ),
    ).toEqual({ nameEn: "Food", nameAr: "Food", name: "Food" });

    expect(extractNames({}, undefined, undefined)).toEqual({
      nameEn: undefined,
      nameAr: undefined,
      name: "",
    });
  });

  it("derives a display name from a translation key or id", () => {
    expect(extractFoodNameFromTranslationKey("addon.green_apple", "id")).toBe(
      "Green Apple",
    );
    expect(extractFoodNameFromTranslationKey(undefined, "addon.olive-oil")).toBe(
      "Olive Oil",
    );
    expect(extractFoodNameFromTranslationKey(undefined, undefined)).toBe("");
    expect(extractFoodNameFromTranslationKey("...", undefined)).toBe("");
  });
});
