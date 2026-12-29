import { strToU8, zlibSync } from "fflate";
import Storage from "@/src/storage";
import {
  extractAddonFoodCatalogFromDefinitions,
  getAddonFoodDetails,
  loadAddonFoodCatalog,
  loadAddonFoodsForLanguage,
  resetAddonFoodCategoryRegistry,
} from "../foodAddonAdapter";
import {
  fetchFoodDetails,
  fetchFoodSearch,
} from "@/src/utils/services/foodSearchService";
import {
  fetchMeals,
  insertMeal,
  resolveMealFood,
} from "@/src/utils/services/mealsService";
import {
  getAvailableFoodCategories,
  getCachedUsdaSearchEntry,
  loadUsdaSearchIndex,
  resetUsdaDatabaseCache,
  searchAllFoods,
  setUsdaAssetByteLoader,
  type UsdaAssetKey,
} from "@/src/utils/usdaDatabase";
import { getPreSearchFoodGroups } from "@/src/utils/foodSearchHistory";
import {
  confirmAndSaveVoiceMeal,
  loadAddonFoods,
} from "@/src/hooks/voiceFoodInput/voiceSavePipeline";
import { parseVoiceMealTranscript } from "@/src/utils/voiceMealParser";
import { readAppUsageSignalsFromStorage } from "@/src/store/nutritionSystemStore/storageSignals";
import { classifyCatalogHandEligibility } from "@/src/utils/handCalibration/catalogEligibilityEngine";
import { evaluateFoodRecordIntent } from "@/src/utils/foodTaxonomy";
import { resolveNutrientMathGrounding } from "@/src/utils/aiRecommendations/referenceLookup";
import { extractFoodNutrients } from "@/src/utils/aiRecommendations/foodQualityAnalyzer";
import { invalidateAddonFoodCaches } from "@/src/utils/addonFoodLifecycle";
import { _queryClient } from "@/src/query/QueryProvider";

const mockGetInstalledAddons = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn();

const HARVEST_ADDON_ID = "harvest.custom.pantry";

const harvestAddon = {
  schemaVersion: 1,
  id: HARVEST_ADDON_ID,
  version: "3.1.0",
  type: "embedded_data",
  domain: "custom_harvest",
  deliveryTarget: "embedded_data",
  requiresNetwork: false,
  translations: {
    en: {
      harvest_pantry: {
        title: "Harvest Pantry Foods",
        items: {
          "golden-bowl": {
            name: "Golden Saffron Lentil Bowl",
            description: "Warm saffron lentils with roasted vegetables.",
            serving: "1 bowl (350 g)",
          },
          "yuzu-fizz": {
            name: "Yuzu Mint Sparkler",
            description: "Sparkling citrus and mint drink.",
            serving: "1 can (330 ml)",
          },
        },
      },
    },
    ar: {
      harvest_pantry: {
        title: "أطعمة مخزن الحصاد",
        items: {
          "golden-bowl": {
            name: "وعاء عدس بالزعفران الذهبي",
            description: "عدس دافئ بالزعفران مع خضار مشوية.",
            serving: "وعاء واحد (350 غ)",
          },
          "yuzu-fizz": {
            name: "مشروب اليوزو والنعناع الفوار",
            description: "مشروب حمضيات فوار بالنعناع.",
            serving: "علبة واحدة (330 مل)",
          },
        },
      },
    },
  },
  config: {
    customCatalog: [
      {
        id: "golden-bowl",
        translationKey: "harvest_pantry.items.golden-bowl",
        aliases: ["golden lentil", "عدس ذهبي"],
        category: "Legumes",
        calories: 512,
        protein: 23.5,
        carbohydrate: 61.2,
        fat: 17.8,
        fiber: 8.4,
        sodium: 410,
        potassium: 880,
        iron: 4.6,
        zinc: 2.3,
        vitamin_c: 12.5,
        vitamin_b_1: 0.48,
        folate: 96,
        micronutrients: [
          { id: 999100, name: "Lutein", name_ar: "لوتين", amount: 240, unit: "mcg" },
        ],
        portionOptions: [
          {
            id: "bowl",
            type: "bowl",
            unit: 350,
            description_en: "1 bowl",
            description_ar: "وعاء واحد",
          },
          {
            id: "half-bowl",
            type: "serving",
            unit: 175,
            description_en: "Half bowl",
            description_ar: "نصف وعاء",
          },
        ],
        ingredients: ["lentils", "saffron", "roasted carrots", "olive oil"],
      },
      {
        id: "yuzu-fizz",
        translationKey: "harvest_pantry.items.yuzu-fizz",
        aliases: ["yuzu soda", "يوزو"],
        category: "Beverages",
        itemType: "drink",
        energy_kcal: 44,
        protein: 0.3,
        carbohydrate: 10.4,
        fat: 0,
        portionOptions: [
          {
            id: "can",
            type: "can",
            unit: 330,
            description_en: "1 can",
            description_ar: "علبة واحدة",
          },
        ],
      },
    ],
    promoTiles: [
      {
        id: "autumn-promo",
        name: "Autumn Harvest Promo",
        title: "Seasonal offer",
        description: "Not a food record.",
      },
    ],
  },
};

const resetHarvestAddon = () => {
  mockGetInstalledAddons.mockResolvedValue({
    [HARVEST_ADDON_ID]: {
      id: HARVEST_ADDON_ID,
      version: "3.1.0",
      installedAt: "2026-12-28T00:00:00.000Z",
      addon: harvestAddon,
    },
    "daily_quote.offline": {
      id: "daily_quote.offline",
      addon: {
        id: "daily_quote.offline",
        type: "widget",
        config: {
          quotes: [{ id: "q1", text: "Keep going", author: "NuFi" }],
        },
      },
    },
  });
  mockGetInstalledEmbeddedData.mockResolvedValue(null);
};

jest.mock("@/src/storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    __store: store,
    default: {
      getItem: jest.fn((key: string) => store.get(key)),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn((key: string) => {
        store.delete(key);
      }),
    },
  };
});

const mockStorageStore = (
  jest.requireMock("@/src/storage") as { __store: Map<string, string> }
).__store;

jest.mock("../inspectionAndAudit", () => ({
  getInstalledAddons: () => mockGetInstalledAddons(),
  getInstalledEmbeddedData: (domain: string) =>
    mockGetInstalledEmbeddedData(domain),
}));

jest.mock("@/src/utils/addonManager", () => ({
  getInstalledAddons: () => mockGetInstalledAddons(),
  getInstalledEmbeddedData: (domain: string) =>
    mockGetInstalledEmbeddedData(domain),
}));

jest.mock("expo-file-system", () => ({
  File: class MockFile {},
  UploadType: { MULTIPART: "multipart" },
}));

const installFakeSearchIndex = () => {
  setUsdaAssetByteLoader(async (key: UsdaAssetKey) => {
    if (key === "usda_search_index.bin") {
      return zlibSync(strToU8(JSON.stringify([])));
    }
    return zlibSync(strToU8(JSON.stringify({})));
  });
};

async function assertAddonSearchAndIndexResults() {
  const catalog = await loadAddonFoodCatalog();
  expect(catalog.entries).toHaveLength(2);

  const index = await loadUsdaSearchIndex();
  expect(index.idToEntry.has("golden-bowl")).toBe(true);
  expect(getCachedUsdaSearchEntry("golden-bowl")?.source).toBe("addon");

  const englishResults = await searchAllFoods({
    searchTerm: "saffron lentil",
    language: "en",
  });
  expect(englishResults.data[0]?.id).toBe("golden-bowl");
  expect(englishResults.data[0]?.name_en).toBe("Golden Saffron Lentil Bowl");
  expect(englishResults.data[0]?.name_ar).toBe("وعاء عدس بالزعفران الذهبي");

  const arabicResults = await searchAllFoods({
    searchTerm: "عدس ذهبي",
    language: "ar",
  });
  expect(arabicResults.data[0]?.id).toBe("golden-bowl");
  expect(arabicResults.data[0]?.name_ar).toBe("وعاء عدس بالزعفران الذهبي");

  const drinkSearch = await fetchFoodSearch({
    searchTerm: "yuzu soda",
    page: 1,
    language: "en",
  });
  expect(drinkSearch.data[0]?.id).toBe("yuzu-fizz");
}

async function assertAddonCategoriesAndDetails() {
  const categories = await getAvailableFoodCategories();
  expect(categories).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 16, count: 1 }),
      expect.objectContaining({ id: 14, count: 1 }),
    ]),
  );

  const details = await fetchFoodDetails("golden-bowl");
  expect(details).toMatchObject({
    id: "golden-bowl",
    food_source: "addon",
    protein: 23.5,
    iron: 4.6,
    potassium: 880,
    folate: 96,
  });
  expect(await getAddonFoodDetails("golden-bowl")).toMatchObject({
    addon_id: HARVEST_ADDON_ID,
    item_type: "food",
  });
}

async function assertAddonPresearchAndLocalization() {
  const presearch = getPreSearchFoodGroups({
    now: new Date("2026-12-28T09:00:00.000Z"),
    language: "en",
    excludedCategoryIds: [],
  });
  expect(presearch.mode).toBe("fallback");
  expect(presearch.fallback.some((food) => food.id === "golden-bowl")).toBe(
    true,
  );

  const arabicFoods = await loadAddonFoodsForLanguage("ar");
  expect(arabicFoods.map((food) => food.id)).toEqual(
    expect.arrayContaining(["golden-bowl", "yuzu-fizz"]),
  );
  expect(arabicFoods.find((food) => food.id === "golden-bowl")?.name).toBe(
    "وعاء عدس بالزعفران الذهبي",
  );
}

async function assertAddonResolvedMealStorage() {
  const resolved = await resolveMealFood({
    id: "golden-bowl",
    multiplier: 1,
    candidateFoods: [],
  });
  expect(resolved).toMatchObject({
    id: "golden-bowl",
    food_source: "addon",
    energy: 512,
    protein: 23.5,
    carbohydrate: 61.2,
    total_fat: 17.8,
    addon_id: HARVEST_ADDON_ID,
  });
  expect(resolved.measurements?.length).toBeGreaterThanOrEqual(4);

  const targetDate = new Date("2026-12-28T12:30:00.000Z");
  await insertMeal({
    mealTime: "lunch",
    foods: [{ id: "golden-bowl", multiplier: 1 }],
    date: targetDate,
    consumedAt: targetDate.toISOString(),
    timezone: "UTC",
    utcOffsetMinutes: 0,
  });

  const meals = await fetchMeals({
    startDate: "2026-12-28",
    endDate: "2026-12-28",
  });
  const storedFood = meals.lunch[0] as unknown as Record<string, unknown>;
  expect(storedFood).toMatchObject({
    id: "golden-bowl",
    name_en: "Golden Saffron Lentil Bowl",
    name_ar: "وعاء عدس بالزعفران الذهبي",
    food_source: "addon",
    iron: 4.6,
    zinc: 2.3,
    vitamin_c: 12.5,
    category_id: 16,
  });
  expect(Array.isArray(storedFood.measurements)).toBe(true);
  expect(
    (storedFood.additionalNutrients as Record<string, unknown>[]).some(
      (nutrient) => nutrient.id === 999100 && nutrient.name_en === "Lutein",
    ),
  ).toBe(true);
}

async function assertLegacyMealEnrichment() {
  const rawMeals = JSON.parse(Storage.getItem("MEALS") as string);
  rawMeals.push({
    id: "legacy-addon-meal",
    mealTime: "dinner",
    createdAt: "2026-12-28T19:00:00.000Z",
    day: "2026-12-28",
    food: [
      {
        id: "golden-bowl",
        name: "Golden Saffron Lentil Bowl",
        multiplier: 1,
        energy: 512,
        protein: 23.5,
        carbohydrate: 61.2,
        fat: 17.8,
      },
    ],
  });
  mockStorageStore.set("MEALS", JSON.stringify(rawMeals));
  const enriched = await fetchMeals({
    startDate: "2026-12-28",
    endDate: "2026-12-28",
  });
  expect(
    (enriched.dinner[0] as unknown as Record<string, unknown>).food_source,
  ).toBe("addon");
  expect(
    (enriched.dinner[0] as unknown as Record<string, unknown>).iron,
  ).toBe(4.6);
  expect(
    (enriched.dinner[0] as unknown as Record<string, unknown>)
      .additionalNutrients,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 1089, amount: 4.6 }),
    ]),
  );
}

describe("generic addon food integration across food systems", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorageStore.clear();
    resetHarvestAddon();
    resetAddonFoodCategoryRegistry();
    resetUsdaDatabaseCache();
    installFakeSearchIndex();
  });

  afterEach(() => {
    setUsdaAssetByteLoader(null);
    resetUsdaDatabaseCache();
    resetAddonFoodCategoryRegistry();
  });

  it("extracts arbitrary future addon food packages generically and excludes non-food records", async () => {
    const catalog = await extractAddonFoodCatalogFromDefinitions({
      [HARVEST_ADDON_ID]: harvestAddon,
    });

    expect(catalog.entries).toHaveLength(2);
    const bowl = catalog.byId.get("golden-bowl");
    expect(bowl).toBeDefined();
    expect(bowl?.record).toMatchObject({
      id: "golden-bowl",
      addonId: HARVEST_ADDON_ID,
      name_en: "Golden Saffron Lentil Bowl",
      name_ar: "وعاء عدس بالزعفران الذهبي",
      energy: 512,
      protein: 23.5,
      carbohydrate: 61.2,
      fat: 17.8,
      fiber_total: 8.4,
      iron: 4.6,
      zinc: 2.3,
      vitamin_c: 12.5,
      folate: 96,
      categoryId: 16,
      itemType: "food",
      image: "",
    });
    expect(bowl?.record.additionalNutrients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 999100,
          name_en: "Lutein",
          amount: 240,
          unit_en: "µg",
        }),
      ]),
    );
    expect(bowl?.record.measurements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "bowl", unit: 350 }),
      ]),
    );
    expect(bowl?.details).toMatchObject({
      food_source: "addon",
      addon_id: HARVEST_ADDON_ID,
      serving_description: "1 bowl (350 g)",
      serving_description_ar: "وعاء واحد (350 غ)",
      ingredients_text: "lentils, saffron, roasted carrots, olive oil",
    });
    expect(bowl?.details.additionalNutrients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 1089, amount: 4.6 }),
        expect.objectContaining({ id: 1095, amount: 2.3 }),
      ]),
    );

    const drink = catalog.byId.get("yuzu-fizz");
    expect(drink?.record).toMatchObject({
      itemType: "drink",
      categoryId: 14,
      energy: 44,
      name_ar: "مشروب اليوزو والنعناع الفوار",
    });
    expect(catalog.entries.some((entry) => entry.record.id === "autumn-promo")).toBe(
      false,
    );
  });

  it("feeds addon foods into search, categories, presearch, details, and localization", async () => {
    await assertAddonSearchAndIndexResults();
    await assertAddonCategoriesAndDetails();
    await assertAddonPresearchAndLocalization();
  });

  it("resolves, enriches, logs, and summarizes addon foods through meal services", async () => {
    await assertAddonResolvedMealStorage();
    await assertLegacyMealEnrichment();
  });

  it("matches addon foods in voice search and logs them through voice confirmation into micronutrient signals", async () => {
    const voiceFoods = await loadAddonFoods("en");
    expect(voiceFoods.map((food) => food.id)).toEqual(
      expect.arrayContaining(["golden-bowl", "yuzu-fizz"]),
    );

    const parsed = parseVoiceMealTranscript(
      "1 golden saffron lentil bowl for lunch",
      voiceFoods,
      "en",
    );
    expect(parsed.status).toBe("ready_for_review");
    expect(parsed.items[0]?.matched_meal_id).toBe("golden-bowl");
    expect(parsed.items[0]?.matched_food?.calories).toBe(512);

    const saveResult = await confirmAndSaveVoiceMeal({
      items: parsed.items,
      payload: {
        date: new Date("2026-12-28T13:00:00.000Z"),
        consumedAt: "2026-12-28T13:00:00.000Z",
        timezone: "UTC",
        utcOffsetMinutes: 0,
      },
      fallbackErrorMessage: "fallback",
    });
    expect(saveResult.ok).toBe(true);

    const meals = await fetchMeals({
      startDate: "2026-12-28",
      endDate: "2026-12-28",
    });
    expect(meals.lunch[0]?.id).toBe("golden-bowl");

    const signals = readAppUsageSignalsFromStorage();
    const dayLog = signals.dailyLogs.find(
      (log) => log.date === "2026-12-28",
    );
    expect(dayLog).toMatchObject({
      calories: 512 * 3.5,
      proteinGrams: 23.5 * 3.5,
      carbsGrams: 61.2 * 3.5,
      fatGrams: 17.8 * 3.5,
      hasFoodMicronutrientData: true,
    });
    expect(dayLog?.micronutrientTotals).toMatchObject({
      iron: 4.6 * 3.5,
      zinc: 2.3 * 3.5,
      vitamin_c: 12.5 * 3.5,
      folate: 96 * 3.5,
      potassium: 880 * 3.5,
      sodium: 410 * 3.5,
    });
  });

  it("treats addon foods as verified catalog data for advisor and hand calibration systems", () => {
    const intent = evaluateFoodRecordIntent({
      description: "Golden Saffron Lentil Bowl",
      dataType: "addon",
      ingredients: "lentils, saffron, roasted carrots, olive oil",
      nutrientCompletenessCount: 12,
    });
    expect(intent.dataType).toBe("local_catalog");

    const nutrients = extractFoodNutrients({
      id: "golden-bowl",
      name: "Golden Saffron Lentil Bowl",
      energy: 512,
      protein: 23.5,
      carbohydrate: 61.2,
      total_fat: 17.8,
      sodium: 410,
      potassium: 880,
      iron: 4.6,
      calcium: 80,
      vitamin_c: 12.5,
    } as Parameters<typeof extractFoodNutrients>[0]);
    expect(
      resolveNutrientMathGrounding(
        {
          id: "golden-bowl",
          name: "Golden Saffron Lentil Bowl",
          food_source: "addon",
          category_id: 16,
        },
        nutrients,
      ),
    ).toEqual({
      nutrientSourceType: "app_catalog",
      nutrientMatchConfidence: "high",
    });

    const eligibility = classifyCatalogHandEligibility({
      id: "golden-bowl",
      fdcId: null,
      categoryId: 16,
      nameEn: "Hearty Lentil Bowl",
      nameAr: "وعاء عدس دافئ",
      source: "addon",
    });
    expect(eligibility.status).toBe("eligible");
    expect(eligibility.defaultUnit).toBe("fist");
  });

  it("invalidates addon food caches and React Query food queries", () => {
    const invalidateSpy = jest.spyOn(_queryClient, "invalidateQueries");
    invalidateAddonFoodCaches();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["food", "preSearch"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["food", "search"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["foodDetails"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["meals"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["summary"] });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["aiRecommendation"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["photoSearch"] });
    invalidateSpy.mockRestore();
  });
});
