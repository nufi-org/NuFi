import {
  USDA_CATEGORY_FALLBACKS,
  extractImage,
  resolveCategory,
  resolveItemType,
} from "./classification";

const itemType = (
  record: Record<string, unknown>,
  overrides: Partial<{
    categoryText: string;
    nameEn: string;
    containerKey: string;
    categoryId: number;
  }> = {},
) =>
  resolveItemType({
    record,
    categoryText: overrides.categoryText ?? "",
    nameEn: overrides.nameEn ?? "",
    containerKey: overrides.containerKey ?? "",
    categoryId: overrides.categoryId ?? 0,
  });

describe("foodAddonAdapter classification", () => {
  it("resolves explicit item types and falls through unknown values", () => {
    expect(itemType({ itemType: "drink" })).toBe("drink");
    expect(itemType({ item_type: "beverage" })).toBe("drink");
    expect(itemType({ foodType: "liquid" })).toBe("drink");
    expect(itemType({ food_type: "food" })).toBe("food");
    expect(itemType({ type: "meal" })).toBe("food");
    expect(itemType({ kind: "dish" })).toBe("food");
    expect(itemType({ kind: "solid" })).toBe("food");
    expect(itemType({ type: "unknown kind" })).toBe("food");
  });

  it("derives drinks from container keys, category, text, and names", () => {
    expect(itemType({}, { containerKey: "drink-items" })).toBe("drink");
    expect(itemType({}, { containerKey: "Beverage List" })).toBe("drink");
    expect(itemType({}, { categoryId: 14 })).toBe("drink");
    expect(itemType({}, { categoryText: "Cold Beverages" })).toBe("drink");
    expect(itemType({}, { categoryText: "مشروبات" })).toBe("drink");
    expect(itemType({}, { nameEn: "Orange Juice" })).toBe("drink");
    expect(itemType({}, { nameEn: "Iced coffee" })).toBe("drink");
    expect(itemType({}, { nameEn: "Milk chocolate" })).toBe("food");
    expect(itemType({}, { nameEn: "Coffee cake" })).toBe("food");
    expect(itemType({}, { nameEn: "Grilled Chicken" })).toBe("food");
  });

  it("resolves explicit category ids with localized text overrides", () => {
    const categories = new Map<number, { en: string; ar: string; icon: string }>();
    const result = resolveCategory({
      record: {
        categoryId: 1,
        category: { en: "Custom Dairy", ar: "ألبان مخصصة" },
      },
      itemType: "food",
      categories,
    });
    expect(result).toEqual({
      categoryId: 1,
      description: "Custom Dairy",
      descriptionAr: "ألبان مخصصة",
    });
    expect(categories.get(1)).toEqual(USDA_CATEGORY_FALLBACKS[1]);

    const fallback = resolveCategory({
      record: { category_id: "9" },
      itemType: "food",
      categories,
    });
    expect(fallback).toEqual({
      categoryId: 9,
      description: USDA_CATEGORY_FALLBACKS[9].en,
      descriptionAr: USDA_CATEGORY_FALLBACKS[9].ar,
    });

    const invalidIds = [0, -1, 28, 1.5, "abc", undefined];
    for (const invalid of invalidIds) {
      const resolved = resolveCategory({
        record: { wweia_category_number: invalid },
        itemType: "drink",
        categories: new Map(),
      });
      expect(resolved.categoryId).toBe(14);
    }
  });

  it("matches English and Arabic category rules and adds fallbacks", () => {
    const categories = new Map<number, { en: string; ar: string; icon: string }>();
    expect(
      resolveCategory({
        record: { categoryName: "Fresh fruits" },
        itemType: "food",
        categories,
      }),
    ).toMatchObject({ categoryId: 9, description: "Fresh fruits" });
    expect(categories.has(9)).toBe(true);

    expect(
      resolveCategory({
        record: { category: "توابل", category_ar: "توابل" },
        itemType: "food",
        categories,
      }),
    ).toMatchObject({ categoryId: 2, description: "توابل" });

    expect(
      resolveCategory({
        record: { category_description: "Branded packaged goods" },
        itemType: "food",
        categories: new Map(),
      }).categoryId,
    ).toBe(26);
  });

  it("creates synthetic categories from unknown category text", () => {
    const categories = new Map<number, { en: string; ar: string; icon: string }>();
    const fromBoth = resolveCategory({
      record: { category: "Mystery Food" },
      itemType: "food",
      categories,
    });
    expect(fromBoth.categoryId).toBeGreaterThanOrEqual(100_000);
    expect(fromBoth.description).toBe("Mystery Food");
    expect(fromBoth.descriptionAr).toBe("Mystery Food");
    expect(categories.get(fromBoth.categoryId)?.icon).toBe(
      "restaurant-outline",
    );

    const arabicOnly = resolveCategory({
      record: { category: { ar: "طعام غامض" } },
      itemType: "food",
      categories,
    });
    expect(arabicOnly.description).toBe("طعام غامض");
    expect(arabicOnly.descriptionAr).toBe("طعام غامض");

    const englishOnly = resolveCategory({
      record: { category: { en: "Unknown" } },
      itemType: "food",
      categories,
    });
    expect(englishOnly.descriptionAr).toBe("Unknown");
  });

  it("uses drink and food fallbacks when category text is missing", () => {
    const categories = new Map<number, { en: string; ar: string; icon: string }>();
    const drink = resolveCategory({
      record: {},
      itemType: "drink",
      categories,
    });
    expect(drink.categoryId).toBe(14);
    expect(categories.get(14)).toEqual(USDA_CATEGORY_FALLBACKS[14]);
    expect(
      resolveCategory({
        record: {},
        itemType: "food",
        categories: new Map(),
      }),
    ).toEqual({ categoryId: 0 });
  });

  it("extracts direct, nested, and named images", () => {
    expect(extractImage({ imageUrl: "https://example.com/a.png" })).toBe(
      "https://example.com/a.png",
    );
    expect(extractImage({ image_url: "/images/a.jpg" })).toBe("/images/a.jpg");
    expect(extractImage({ highResImage: "./a.webp?v=2" })).toBe("./a.webp?v=2");
    expect(extractImage({ image: "data:image/png;base64,abc" })).toBe(
      "data:image/png;base64,abc",
    );
    expect(extractImage({ photo: "content://media/1" })).toBe(
      "content://media/1",
    );
    expect(extractImage({ thumbnailUrl: "asset:foo.png" })).toBe(
      "asset:foo.png",
    );
    expect(extractImage({ thumbnail: "file:///tmp/a.png" })).toBe(
      "file:///tmp/a.png",
    );
    expect(extractImage({ imageURL: "photo-id" })).toBe("");
    expect(
      extractImage({ imageUrl: "photo-id", images: { high: "https://x/hi.png" } }),
    ).toBe("https://x/hi.png");
    expect(extractImage({ images: { thumb: "a.gif" } })).toBe("a.gif");
    expect(extractImage({ images: { url: 42 }, imageName: "named.png" })).toBe(
      "named.png",
    );
    expect(extractImage({ image_name: "other.svg" })).toBe("other.svg");
    expect(extractImage({})).toBe("");
    expect(extractImage({ images: "not-record" })).toBe("");
  });
});
