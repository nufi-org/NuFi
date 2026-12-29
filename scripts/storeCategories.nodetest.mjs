import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  STORE_CATEGORIES,
  countAddonsByCategory,
  filterAddonsByCategory,
  resolveStoreCategory,
} from "../src/utils/storeCategories.ts";

void describe("storeCategories", () => {
  void it("defines the four canonical store category rectangles", () => {
    assert.deepEqual(
      STORE_CATEGORIES.map((category) => category.id),
      ["widgets", "data_packs", "modes", "themes"],
    );
  });

  void it("reuses existing deliveryTarget roles for widgets and data packs", () => {
    assert.equal(
      resolveStoreCategory(
        { id: "daily_quote.offline", category: "wellness" },
        "standalone_widget",
      ),
      "widgets",
    );
    assert.equal(
      resolveStoreCategory(
        { id: "weather.current", category: "utilities" },
        "standalone_widget",
      ),
      "widgets",
    );
    assert.equal(
      resolveStoreCategory(
        { id: "nutrition.keto", category: "nutrition", type: "data_pack" },
        "embedded_data",
      ),
      "data_packs",
    );
  });

  void it("classifies future app mode and theme packs without structural changes", () => {
    assert.equal(
      resolveStoreCategory({
        id: "modes.speed",
        type: "operational_mode",
        capabilities: ["mode.speed_mode"],
      }),
      "modes",
    );
    assert.equal(
      resolveStoreCategory({
        id: "accessibility.diabetes_view",
        category: "accessibility",
        capabilities: ["health_condition.diabetes"],
      }),
      "modes",
    );
    assert.equal(
      resolveStoreCategory({
        id: "themes.purple_pink",
        category: "themes",
        type: "appearance",
      }),
      "themes",
    );
    assert.equal(
      resolveStoreCategory({
        id: "style.rounded_cards",
        capabilities: ["appearance.shapes"],
      }),
      "themes",
    );
  });

  void it("counts and filters addons across the four categories", () => {
    const sample = [
      { id: "nutrition.keto", deliveryTarget: "embedded_data" },
      { id: "daily_quote.offline", deliveryTarget: "standalone_widget" },
      { id: "weather.current", deliveryTarget: "standalone_widget" },
      { id: "modes.speed", category: "modes" },
      { id: "themes.pink", category: "themes" },
    ];

    assert.deepEqual(countAddonsByCategory(sample), {
      widgets: 2,
      data_packs: 1,
      modes: 1,
      themes: 1,
    });

    assert.deepEqual(
      filterAddonsByCategory(sample, "widgets").map((item) => item.id),
      ["daily_quote.offline", "weather.current"],
    );
    assert.deepEqual(
      filterAddonsByCategory(sample, "modes").map((item) => item.id),
      ["modes.speed"],
    );
    assert.deepEqual(
      filterAddonsByCategory(sample, null).map((item) => item.id),
      sample.map((item) => item.id),
    );
  });
});
