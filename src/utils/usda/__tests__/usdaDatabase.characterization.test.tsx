import { strToU8, zlibSync } from "fflate";
import { findFood } from "@/src/mocks/foodCatalog";
import {
  getAvailableFoodCategories,
  getCachedUsdaSearchEntry,
  getStaticFoodCategories,
  getUsdaCategoryInfo,
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
  isArabicLanguage,
  loadUsdaSearchIndex,
  localizeFoodDisplayName,
  parseUsdaFoodId,
  resetUsdaDatabaseCache,
  searchAllFoods,
  setUsdaAssetByteLoader,
  type UsdaAssetKey,
} from "@/src/utils/usdaDatabase";

const encodeJson = (value: unknown): Uint8Array =>
  zlibSync(strToU8(JSON.stringify(value)));

describe("usdaDatabase characterization", () => {
  afterEach(() => {
    setUsdaAssetByteLoader(null);
    resetUsdaDatabaseCache();
  });

  it("loads search index, caches entries, serves categories, and handles localized names", async () => {
    const fakeIndex = [
      [171688, 9, "Apples, raw", "تفاح نيئ", ["apple"], 52, 0.3, 13.8, 0.2, "sr_legacy"],
    ];
    setUsdaAssetByteLoader(async (key: UsdaAssetKey) => {
      if (key === "usda_search_index.bin") return encodeJson(fakeIndex);
      throw new Error(`Unexpected asset: ${key}`);
    });

    const index = await loadUsdaSearchIndex();
    expect(index.entries.length).toBeGreaterThan(1);
    expect(getCachedUsdaSearchEntry("usda-171688")?.name_ar).toBe("تفاح نيئ");

    const results = await searchAllFoods({ searchTerm: "apple", language: "ar" });
    expect(results.data.some((d) => d.id === "usda-171688")).toBe(true);

    const categories = await getAvailableFoodCategories();
    expect(categories.some((c) => c.id === 9 && c.count > 0)).toBe(true);

    expect(getStaticFoodCategories().length).toBeGreaterThan(0);
    expect(isArabicLanguage("ar-SA")).toBe(true);
    expect(isArabicLanguage("en")).toBe(false);
    expect(
      localizeFoodDisplayName(
        { name: "Apple", name_en: "Apple EN", name_ar: "تفاح" },
        "ar",
      ),
    ).toBe("تفاح");
    expect(getUsdaCategoryInfo(999999, "ar").name).toBe("أطعمة");
  });

  it("recovers cleanly after corrupted bytes or failed chunk loads", async () => {
    let shouldFail = true;
    setUsdaAssetByteLoader(async (key: UsdaAssetKey) => {
      if (shouldFail) {
        return new Uint8Array([1, 2, 3, 4]);
      }
      if (key === "usda_search_index.bin") {
        return encodeJson([
          [171688, 9, "Apples, raw", "تفاح", ["apple"], 52, 0.3, 13.8, 0.2, "foundation"],
        ]);
      }
      return encodeJson({});
    });

    await expect(loadUsdaSearchIndex()).rejects.toThrow();
    expect(getCachedUsdaSearchEntry("usda-171688")).toBeUndefined();

    shouldFail = false;
    const recovered = await loadUsdaSearchIndex();
    expect(recovered.idToEntry.has("usda-171688")).toBe(true);
  });

  it("parses USDA IDs, loads food details from candidate chunks, and falls back when hydration fails", async () => {
    expect(parseUsdaFoodId("usda-171688")).toBe(171688);
    expect(parseUsdaFoodId("local-apple")).toBeNull();
    expect(parseUsdaFoodId("usda-0")).toBeNull();

    setUsdaAssetByteLoader(async () =>
      encodeJson({
        "171688": [
          "09003",
          9,
          "Apples, raw",
          "تفاح نيئ",
          ["apple"],
          [
            [1008, 52],
            [1003, 0.26],
            [1005, 13.81],
            [1004, 0.17],
            [1105, 10],
            [1107, 24],
            [1110, 40],
          ],
          [[1, 1000, "fruit", "1 medium", "1 متوسطة", 182]],
          "foundation",
        ],
      }),
    );

    const details = await getUsdaFoodDetails("usda-171688");
    expect(details).not.toBeNull();
    expect(details?.energy).toBe(52);
    expect(details?.vitamin_a).toBe(12);
    expect(details?.vitamin_d).toBe(1);
    expect(details?.measurements.length).toBe(3);

    const localApple = findFood("local-apple");
    expect(localApple).toBeDefined();
    setUsdaAssetByteLoader(async () => {
      throw new Error("chunk unavailable");
    });
    resetUsdaDatabaseCache();
    const hydratedFallback = await hydrateLocalFoodDetails(localApple!);
    expect(hydratedFallback).toBe(localApple);
  });
});
