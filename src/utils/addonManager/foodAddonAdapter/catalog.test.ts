import type {
  AddonFoodDetails,
  AddonFoodRecord,
  UnknownRecord,
} from "./types";
import {
  buildCatalogFromDefinitionMap,
  extractAddonFoodCatalogFromDefinitions,
  extractAddonFoodRecordsFromDefinitionsMap,
  findAddonFoodCatalogEntry,
  getAddonFoodCategories,
  getAddonFoodCategoryMeta,
  getAddonFoodDetails,
  getAddonFoodDetailsFromCatalog,
  getAddonFoodSearchInput,
  getCachedAddonFoodDetails,
  getCachedAddonFoodEntries,
  getCachedAddonFoodSearchEntry,
  loadAddonFoodCatalog,
  loadAddonFoodsForLanguage,
  resetAddonFoodCategoryRegistry,
} from "./catalog";
import type { RawFoodCandidate } from "./foodCandidates";
import { USDA_CATEGORY_FALLBACKS } from "./classification";

const mockGetInstalledAddons = jest.fn();
const mockGetInstalledEmbeddedData = jest.fn();
const mockBuildFoodRecord = jest.fn();
const mockFinalizeMeasurements = jest.fn();

jest.mock("../inspectionAndAudit", () => ({
  getInstalledAddons: () => mockGetInstalledAddons(),
  getInstalledEmbeddedData: (...args: unknown[]) =>
    mockGetInstalledEmbeddedData(...args),
}));

jest.mock("./recordBuilder", () => ({
  buildFoodRecord: (...args: unknown[]) => mockBuildFoodRecord(...args),
  finalizeMeasurements: (...args: unknown[]) =>
    mockFinalizeMeasurements(...args),
}));

const makeRecord = (
  candidate: RawFoodCandidate,
  overrides: Partial<AddonFoodRecord> = {},
): AddonFoodRecord => {
  const value = candidate.value;
  const name = String(value.name ?? value.name_en ?? value.name_ar ?? "Food");
  const nameEn = String(value.name_en ?? name);
  const nameAr = String(value.name_ar ?? name);
  const energy = Number(value.calories ?? 0);
  return {
    id: String(value.id ?? `${candidate.addonId}_${candidate.rawIndex}`),
    addonId: candidate.addonId,
    name: nameEn,
    name_en: nameEn,
    name_ar: nameAr,
    aliases: Array.isArray(value.aliases) ? (value.aliases as string[]) : [],
    image: String(value.image ?? ""),
    energy,
    protein: Number(value.protein ?? 0),
    carbohydrate: Number(value.carbs ?? 0),
    fat: Number(value.fat ?? 0),
    fiber_total: 0,
    sugars_total: 0,
    fatty_acids: 0,
    cholesterol: 0,
    water: 0,
    alcohol: 0,
    caffeine: 0,
    sodium: 0,
    potassium: 0,
    magnesium: 0,
    iron: 0,
    zinc: 0,
    calcium: 0,
    phosphorus: 0,
    iodine: 0,
    selenium: 0,
    copper: 0,
    vitamin_a: 0,
    vitamin_b_12: 0,
    vitamin_c: 0,
    vitamin_d: 0,
    vitamin_e: 0,
    vitamin_k: 0,
    folate: 0,
    scalarNutrients: {},
    categoryId: Number(value.categoryId ?? 0),
    itemType: value.itemType === "drink" ? "drink" : "food",
    measurements: [],
    additionalNutrients: [],
    details: {
      id: String(value.id ?? ""),
      name: nameEn,
      name_en: nameEn,
      name_ar: nameAr,
      aliases: [],
      energy,
      protein: Number(value.protein ?? 0),
      carbohydrate: Number(value.carbs ?? 0),
      fat: Number(value.fat ?? 0),
      image: String(value.image ?? ""),
      category_id: Number(value.categoryId ?? 0),
      item_type: value.itemType === "drink" ? "drink" : "food",
    } as unknown as AddonFoodDetails,
    ...overrides,
  };
};

const addonWithFoods = (foods: UnknownRecord[], extra: UnknownRecord = {}) => ({
  config: {
    foods,
    ...extra,
  },
});

describe("addon food catalog", () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    resetAddonFoodCategoryRegistry();
    mockFinalizeMeasurements.mockResolvedValue(undefined);
    mockBuildFoodRecord.mockImplementation((candidate: RawFoodCandidate) => {
      if (candidate.value.throwBuild) throw new Error("build failed");
      return makeRecord(candidate);
    });
    mockGetInstalledAddons.mockResolvedValue({});
    mockGetInstalledEmbeddedData.mockResolvedValue({});
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  const buildDuplicateCatalog = async () =>
    buildCatalogFromDefinitionMap(
      new Map<string, UnknownRecord>([
        [
          "addonA",
          addonWithFoods([
            {
              id: "f1",
              name: "Apple",
              name_en: "Apple",
              name_ar: "تفاح",
              calories: 95,
              protein: 0.5,
              carbs: 25,
              fat: 0.3,
              categoryName: "Fresh fruits",
              aliases: ["apple"],
              image: "apple.png",
            },
            {
              id: "f1",
              name: "Apple Duplicate",
              name_en: "Apple Duplicate",
              name_ar: "تفاح ٢",
              calories: 100,
              category: "Mystery Food",
            },
          ]),
        ],
        [
          "addonB",
          addonWithFoods([
            {
              id: "f1",
              name: "Orange",
              name_en: "Orange",
              name_ar: "برتقال",
              calories: 47,
            },
          ]),
        ],
      ]),
    );

  it("builds catalog entries and disambiguates duplicate ids", async () => {
    const catalog = await buildDuplicateCatalog();
    expect(catalog.entries).toHaveLength(3);
    expect(catalog.entries.map((entry) => entry.record.id)).toEqual([
      "f1",
      "addonA_f1_1",
      "addonB_f1_1",
    ]);
    expect(catalog.entries[1].record.details.id).toBe("addonA_f1_1");
    expect(catalog.byId.get("addonA_f1_1")?.record.name_en).toBe(
      "Apple Duplicate",
    );
    expect(catalog.entries[0].searchInput).toEqual({
      id: "f1",
      categoryId: 0,
      name_en: "Apple",
      name_ar: "تفاح",
      aliases: ["apple"],
      energy: 95,
      protein: 0.5,
      carbohydrate: 25,
      fat: 0.3,
      image: "apple.png",
      priority: 4,
      source: "addon",
      itemType: "food",
    });
  });

  it("records catalog categories and signature for duplicate entries", async () => {
    const catalog = await buildDuplicateCatalog();
    expect(catalog.categories.has(9)).toBe(true);
    expect(catalog.categories.size).toBeGreaterThanOrEqual(2);
    expect(catalog.signature).toContain("addonA:f1:Apple:95:0.5:25:0.3");
    expect(catalog.signature.split("|")).toHaveLength(3);
  });

  it("skips records that fail to build and warns on failures", async () => {
    mockFinalizeMeasurements.mockImplementationOnce(() =>
      Promise.reject(new Error("portion failed")),
    );
    const definitions = new Map<string, UnknownRecord>([
      [
        "addon",
        addonWithFoods([
          { id: "ok", name: "Ok", calories: 10 },
          { id: "bad", name: "Bad", calories: 20, throwBuild: true },
        ]),
      ],
    ]);
    const catalog = await buildCatalogFromDefinitionMap(definitions);
    expect(catalog.entries.map((entry) => entry.record.id)).toEqual(["ok"]);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Could not parse portions from addon"),
      expect.any(Error),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Could not parse food from addon"),
      expect.any(Error),
    );
  });

  it("caches entries, details, search entries, and categories", async () => {
    const catalog = await extractAddonFoodCatalogFromDefinitions({
      addon: addonWithFoods([
        {
          id: "food1",
          name: "Yogurt",
          name_en: "Yogurt",
          name_ar: "زبادي",
          calories: 60,
          categoryId: 1,
        },
      ]),
    });

    const entries = getCachedAddonFoodEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].record.id).toBe("food1");
    expect(getCachedAddonFoodDetails("food1")?.name).toBe("Yogurt");
    expect(getCachedAddonFoodDetails("missing")).toBeNull();
    expect(getCachedAddonFoodSearchEntry("food1")?.name_en).toBe("Yogurt");
    expect(getCachedAddonFoodSearchEntry("missing")).toBeUndefined();
    expect(getAddonFoodCategoryMeta(undefined)).toBeUndefined();
    expect(getAddonFoodCategoryMeta(1)).toEqual({
      en: USDA_CATEGORY_FALLBACKS[1].en,
      ar: USDA_CATEGORY_FALLBACKS[1].ar,
      icon: USDA_CATEGORY_FALLBACKS[1].icon,
    });
    expect(getAddonFoodCategories().some((meta) => meta.id === 1)).toBe(true);
    expect(findAddonFoodCatalogEntry(catalog, "food1")?.record.id).toBe(
      "food1",
    );
    expect(getAddonFoodDetailsFromCatalog(catalog, "food1")?.name).toBe(
      "Yogurt",
    );
    expect(getAddonFoodDetailsFromCatalog(catalog, "missing")).toBeNull();

    resetAddonFoodCategoryRegistry();
    expect(getCachedAddonFoodEntries()).toEqual([]);
    expect(getCachedAddonFoodDetails("food1")).toBeNull();
    expect(getAddonFoodCategoryMeta(1)).toEqual(USDA_CATEGORY_FALLBACKS[1]);
  });

  it("extracts definitions from maps and arrays with cache toggles", async () => {
    const mapCatalog = await extractAddonFoodCatalogFromDefinitions(
      {
        addon: addonWithFoods([{ id: "m1", name: "Map Food", calories: 10 }]),
        invalid: "not-a-record",
      },
      { updateCache: false },
    );
    expect(mapCatalog.entries).toHaveLength(1);
    expect(getCachedAddonFoodEntries()).toEqual([]);

    const arrayCatalog = await extractAddonFoodCatalogFromDefinitions(
      [
        {
          id: "arr",
          config: { foods: [{ id: "a1", name: "Array Food", calories: 20 }] },
        },
        { id: "" },
        null,
      ],
      { updateCache: true },
    );
    expect(arrayCatalog.entries[0].record.addonId).toBe("arr");
    expect(getCachedAddonFoodEntries()).toHaveLength(1);

    const records = await extractAddonFoodRecordsFromDefinitionsMap({
      addon: addonWithFoods([{ id: "r1", name: "Record", calories: 5 }]),
    });
    expect(records.map((record) => record.id)).toEqual(["r1"]);

    const invalid = await extractAddonFoodCatalogFromDefinitions("bad");
    expect(invalid.entries).toEqual([]);
    expect(invalid.byId.size).toBe(0);
    expect(invalid.categories.size).toBe(0);
  });

  it("loads installed addons and merges embedded definitions without overwriting", async () => {
    mockGetInstalledAddons.mockResolvedValue({
      installedA: {
        addon: {
          config: { foods: [{ id: "i1", name: "Installed", calories: 10 }] },
        },
      },
      installedB: {
        id: "direct",
        config: { foods: [{ id: "i2", name: "Direct", calories: 20 }] },
      },
      installedC: {
        type: "nutrition",
        foods: [{ id: "i3", name: "Typed", calories: 30 }],
      },
      invalidRecord: "not-record",
      invalidAddon: { addon: "not-record-value" },
      unusable: { foo: "bar" },
    });
    mockGetInstalledEmbeddedData.mockResolvedValue({
      installedA: {
        config: { foods: [{ id: "overwritten", name: "Should Skip", calories: 1 }] },
      },
      embedded: {
        config: { foods: [{ id: "e1", name: "Embedded", calories: 40 }] },
      },
      invalid: "bad",
    });

    const catalog = await loadAddonFoodCatalog();
    expect(mockGetInstalledEmbeddedData).toHaveBeenCalledWith("nutrition");
    expect(catalog.entries.map((entry) => entry.record.id)).toEqual([
      "i1",
      "i2",
      "i3",
      "e1",
    ]);
    expect(getCachedAddonFoodEntries()).toHaveLength(4);
  });

  it("falls back to embedded definitions when installed addons are empty or fail", async () => {
    mockGetInstalledAddons.mockResolvedValue({});
    mockGetInstalledEmbeddedData.mockResolvedValueOnce({
      embedded: {
        config: { foods: [{ id: "e1", name: "Embedded", calories: 40 }] },
      },
    });
    const fromEmbedded = await loadAddonFoodCatalog();
    expect(fromEmbedded.entries.map((entry) => entry.record.id)).toEqual([
      "e1",
    ]);

    mockGetInstalledAddons.mockRejectedValueOnce(new Error("installed failed"));
    mockGetInstalledEmbeddedData.mockResolvedValueOnce({
      embedded: {
        config: { foods: [{ id: "e2", name: "After Failure", calories: 50 }] },
      },
    });
    const afterFailure = await loadAddonFoodCatalog();
    expect(afterFailure.entries.map((entry) => entry.record.id)).toEqual([
      "e2",
    ]);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Could not read installed addons"),
      expect.any(Error),
    );

    mockGetInstalledAddons.mockResolvedValueOnce({
      a: { config: { foods: [{ id: "local", name: "Local", calories: 10 }] } },
    });
    mockGetInstalledEmbeddedData.mockRejectedValueOnce(new Error("disk"));
    const existing = await loadAddonFoodCatalog();
    expect(existing.entries.map((entry) => entry.record.id)).toEqual(["local"]);
  });

  it("warns and returns empty catalog when installed and embedded reads fail", async () => {
    mockGetInstalledAddons.mockRejectedValueOnce(new Error("installed failed"));
    mockGetInstalledEmbeddedData.mockRejectedValueOnce(new Error("embedded failed"));
    const catalog = await loadAddonFoodCatalog();
    expect(catalog.entries).toEqual([]);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Could not read nutrition addon data"),
      expect.any(Error),
    );
  });

  it("localizes names for Arabic and other languages", async () => {
    mockGetInstalledEmbeddedData.mockResolvedValue({
      addon: {
        config: {
          foods: [
            {
              id: "both",
              name_en: "English",
              name_ar: "عربي",
              calories: 10,
            },
            { id: "en-only", name_en: "Only English", calories: 20 },
            { id: "ar-only", name_ar: "عربي فقط", calories: 30 },
          ],
        },
      },
    });

    const arabic = await loadAddonFoodsForLanguage("ar-SA");
    expect(arabic.find((food) => food.id === "both")?.name).toBe("عربي");
    expect(arabic.find((food) => food.id === "en-only")?.name).toBe(
      "Only English",
    );
    expect(arabic.find((food) => food.id === "ar-only")?.name).toBe(
      "عربي فقط",
    );

    const english = await loadAddonFoodsForLanguage("en-US");
    expect(english.find((food) => food.id === "both")?.name).toBe("English");
    expect(english.find((food) => food.id === "ar-only")?.name).toBe(
      "عربي فقط",
    );
  });

  it("finds details by id and returns null for missing records", async () => {
    mockGetInstalledEmbeddedData.mockResolvedValue({
      addon: {
        config: {
          foods: [
            {
              id: "searchable",
              name_en: "Searchable Food",
              name_ar: "طعام",
              calories: 123,
              protein: 4,
              carbs: 20,
              fat: 5,
              aliases: ["alias"],
              image: "img.png",
              itemType: "drink",
              categoryName: "Beverages",
            },
          ],
        },
      },
    });
    expect((await getAddonFoodDetails("searchable"))?.id).toBe("searchable");
    expect(await getAddonFoodDetails("missing")).toBeNull();
  });

  it("maps details to searchable input with fallbacks", async () => {
    expect(
      getAddonFoodSearchInput({
        id: "d1",
        name: "Fallback Name",
        category_id: undefined,
        name_en: undefined,
        name_ar: undefined,
        aliases: undefined,
        energy: 10,
        protein: 1,
        carbohydrate: 2,
        fat: 3,
        image: "x.png",
        item_type: undefined,
      } as never),
    ).toEqual({
      id: "d1",
      categoryId: 0,
      name_en: "Fallback Name",
      name_ar: "Fallback Name",
      aliases: [],
      energy: 10,
      protein: 1,
      carbohydrate: 2,
      fat: 3,
      image: "x.png",
      priority: 4,
      source: "addon",
      itemType: undefined,
    });

    expect(
      getAddonFoodSearchInput(
        makeRecord({
          addonId: "a",
          addonName: "A",
          containerKey: "foods",
          rawIndex: 0,
          value: { id: "x", name_en: "X", categoryId: 3 },
          path: "p",
        }).details,
      ),
    ).toMatchObject({
      id: "x",
      categoryId: 3,
      name_en: "X",
      name_ar: "X",
      itemType: "food",
    });
  });
});
