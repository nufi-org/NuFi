import {
  dishCatalogItems,
  filterAndSortDishCatalog,
  findDishCatalogItem,
  getMissingSecondSourceDishCatalogItems,
  getDishCatalogName,
} from "../catalogData";
import badgeManifest from "../../../../dish-pipeline-data/v344-badge-manifest.json";
import ar from "../../../i18n/locales/ar";
import en from "../../../i18n/locales/en";

describe("dish catalog data", () => {
  it("keeps composite composition guidance aligned in both locales", () => {
    expect(en.dishCatalog.recipe.compositionSummary).toBe(
      "{{count}} components · {{grams}} g total",
    );
    expect(ar.dishCatalog.recipe.compositionSummary).toBe(
      "{{count}} مكوّنات · الإجمالي {{grams}} غ",
    );
    expect(en.dishCatalog.recipe.liveImpactTitle).toBe(
      "Live, per-nutrient update",
    );
    expect(ar.dishCatalog.recipe.liveImpactTitle).toBe(
      "تحديث حي لكل مغذٍّ",
    );
    expect(en.dishCatalog.recipe.sourceEntryCooked).toBe(
      "USDA source state: cooked",
    );
    expect(ar.dishCatalog.recipe.sourceEntryCooked).toBe(
      "حالة مصدر USDA: مطهو",
    );
  });
  it("filters by evidence badge and sorts in the selected language", () => {
    const items = filterAndSortDishCatalog(
      dishCatalogItems,
      "unverified_source",
      false,
    );

    expect(items).toHaveLength(75);
    expect(items.every((item) => item.badgeCode === "unverified_source")).toBe(
      true,
    );
    expect(items.map((item) => item.englishName)).toEqual(
      [...items.map((item) => item.englishName)].sort((a, b) =>
        a.localeCompare(b, "en"),
      ),
    );
  });

  it("uses a localized name and rejects malformed dish ids", () => {
    const item = findDishCatalogItem("1");

    expect(item).toBeDefined();
    expect(getDishCatalogName(item!, true)).toBe(item!.arabicName);
    expect(findDishCatalogItem("1e0")).toBeUndefined();
    expect(findDishCatalogItem(["1"])).toBeUndefined();
  });

  it("exposes every dish whose second-source confirmation is pending", () => {
    const dishes = getMissingSecondSourceDishCatalogItems("", false);

    expect(dishes).toHaveLength(66);
    expect(dishes.every((dish) => dish.missingSecondSource)).toBe(true);
    expect(
      getMissingSecondSourceDishCatalogItems("Mansaf", false).map(
        (dish) => dish.canonicalKey,
      ),
    ).toContain("dish.lev.mansaf");
    expect(
      getMissingSecondSourceDishCatalogItems("منسف", true).map(
        (dish) => dish.canonicalKey,
      ),
    ).toContain("dish.lev.mansaf");
  });

  it("keeps persisted badge dictionary copy aligned with both locales", () => {
    const translations = [
      {
        code: "under_review",
        enLabel: en.dishCatalog.badges.underReview.label,
        arLabel: ar.dishCatalog.badges.underReview.label,
        enReason: en.dishCatalog.badges.underReview.reason,
        arReason: ar.dishCatalog.badges.underReview.reason,
      },
      {
        code: "unconfirmed_single_source",
        enLabel: en.dishCatalog.badges.unconfirmedSingleSource.label,
        arLabel: ar.dishCatalog.badges.unconfirmedSingleSource.label,
        enReason: en.dishCatalog.badges.unconfirmedSingleSource.reason,
        arReason: ar.dishCatalog.badges.unconfirmedSingleSource.reason,
      },
      {
        code: "unverified_source",
        enLabel: en.dishCatalog.badges.unverifiedSource.label,
        arLabel: ar.dishCatalog.badges.unverifiedSource.label,
        enReason: en.dishCatalog.badges.unverifiedSource.reason,
        arReason: ar.dishCatalog.badges.unverifiedSource.reason,
      },
    ] as const;

    for (const translation of translations) {
      const badge = badgeManifest.canonical_badge_dictionary[translation.code];
      expect(badge.label_en).toBe(translation.enLabel);
      expect(badge.label_ar).toBe(translation.arLabel);
      expect(badge.reason_en).toBe(translation.enReason);
      expect(badge.reason_ar).toBe(translation.arReason);
    }
  });
});
