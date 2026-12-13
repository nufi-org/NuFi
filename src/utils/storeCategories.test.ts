import {
  STORE_CATEGORIES,
  countAddonsByCategory,
  filterAddonsByCategory,
  resolveStoreCategory,
} from "./storeCategories";

describe("storeCategories", () => {
  it("exposes the four category definitions", () => {
    expect(STORE_CATEGORIES.map((category) => category.id)).toEqual([
      "widgets",
      "data_packs",
      "modes",
      "themes",
    ]);
  });

  it("reuses standalone_widget and embedded_data delivery roles for widgets and data packs", () => {
    expect(
      resolveStoreCategory(
        { id: "daily_quote.offline", category: "wellness" },
        "standalone_widget",
      ),
    ).toBe("widgets");
    expect(
      resolveStoreCategory(
        { id: "nutrition.keto", category: "nutrition" },
        "embedded_data",
      ),
    ).toBe("data_packs");
  });

  it("supports future app modes and appearance themes cleanly", () => {
    expect(
      resolveStoreCategory({
        id: "accessibility.focus",
        category: "accessibility",
      }),
    ).toBe("modes");
    expect(
      resolveStoreCategory({
        id: "theme.purple_pink",
        category: "themes",
      }),
    ).toBe("themes");
  });

  it("counts and filters add-ons per category", () => {
    const items = [
      { id: "nutrition.keto", deliveryTarget: "embedded_data" as const },
      { id: "weather.current", deliveryTarget: "standalone_widget" as const },
    ];
    expect(countAddonsByCategory(items)).toEqual({
      widgets: 1,
      data_packs: 1,
      modes: 0,
      themes: 0,
    });
    expect(filterAddonsByCategory(items, "data_packs")).toHaveLength(1);
    expect(filterAddonsByCategory(items, null)).toHaveLength(2);
  });
});
