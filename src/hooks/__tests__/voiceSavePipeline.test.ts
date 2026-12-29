import {
  buildBaseFoods,
  enrichCatalogWithUsda,
  parseTranscriptWithCatalog,
  resolveRepeatMealItems,
} from "../voiceFoodInput/voiceSavePipeline";
import type { FoodItem, FoodMeasurement } from "@/src/utils/voiceMatcher";

const mockFetchFoodSearch = jest.fn();
const mockFetchMeals = jest.fn();
const mockInsertMeal = jest.fn();
const mockDeleteMealById = jest.fn();
const mockSearchAllFoods = jest.fn();
const mockGetUsdaFoodDetails = jest.fn();
const mockHydrateLocalFoodDetails = jest.fn();
const mockGetCachedAddonFoodDetails = jest.fn();
const mockLoadAddonFoods = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockSyncUsageSignals = jest.fn();

jest.mock("@/src/utils/services", () => ({
  fetchFoodSearch: (...args: unknown[]) => mockFetchFoodSearch(...args),
  fetchMeals: (...args: unknown[]) => mockFetchMeals(...args),
  insertMeal: (...args: unknown[]) => mockInsertMeal(...args),
  deleteMealById: (...args: unknown[]) => mockDeleteMealById(...args),
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  localizeFoodDisplayName: (
    food: { name?: string; name_en?: string; name_ar?: string },
    language: string,
  ) => {
    if (language.toLowerCase().startsWith("ar")) {
      return food.name_ar ?? food.name ?? "";
    }
    return food.name_en ?? food.name ?? "";
  },
  searchAllFoods: (...args: unknown[]) => mockSearchAllFoods(...args),
  getUsdaFoodDetails: (...args: unknown[]) => mockGetUsdaFoodDetails(...args),
  hydrateLocalFoodDetails: (...args: unknown[]) =>
    mockHydrateLocalFoodDetails(...args),
}));

jest.mock("@/src/utils/addonManager/foodAddonAdapter", () => ({
  getCachedAddonFoodDetails: (...args: unknown[]) =>
    mockGetCachedAddonFoodDetails(...args),
}));

jest.mock("../voiceFoodInput/voiceAddonFoods", () => ({
  loadAddonFoods: (...args: unknown[]) => mockLoadAddonFoods(...args),
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: (...args: unknown[]) => mockInvalidateQueries(...args),
  },
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({
      syncUsageSignals: (...args: unknown[]) => mockSyncUsageSignals(...args),
    }),
  },
}));

const makeMeasurement = (
  overrides: Partial<FoodMeasurement> = {},
): FoodMeasurement => ({
  id: "m-1",
  type: "piece",
  unit: 100,
  description: "1 piece",
  ...overrides,
});

const makeFood = (
  id: string,
  overrides: Partial<FoodItem> = {},
): FoodItem => ({
  id,
  name: id,
  name_en: id,
  name_ar: id,
  calories: 100,
  protein: 10,
  carbs: 20,
  fat: 5,
  ...overrides,
});

const emptyMeals = () => ({
  breakfast: [],
  lunch: [],
  dinner: [],
  meal_4: [],
  meal_5: [],
  meal_6: [],
  snack: [],
  quick_meal: [],
  pre_workout: [],
  post_workout: [],
  drink: [],
  supplements: [],
});

const historyFood = (
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  name: id,
  name_en: id,
  energy: 100,
  protein: 2,
  carbohydrate: 3,
  fat: 1,
  multiplier: 1,
  loggedDay: "2026-12-28",
  consumedAt: "2026-12-28T10:00:00Z",
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchFoodSearch.mockResolvedValue({ data: [], page: 1, hasNextPage: false });
  mockFetchMeals.mockResolvedValue(emptyMeals());
  mockInsertMeal.mockResolvedValue({ status: true, payload: { id: "meal-1" } });
  mockDeleteMealById.mockResolvedValue({ status: true });
  mockSearchAllFoods.mockResolvedValue({ data: [] });
  mockGetUsdaFoodDetails.mockResolvedValue(null);
  mockHydrateLocalFoodDetails.mockResolvedValue({ measurements: [] });
  mockGetCachedAddonFoodDetails.mockReturnValue(undefined);
  mockLoadAddonFoods.mockResolvedValue([]);
  mockInvalidateQueries.mockResolvedValue(undefined);
  mockSyncUsageSignals.mockReturnValue(undefined);
});

describe("buildBaseFoods", () => {
  it("localizes catalog names with language and preserves aliases and measurements", () => {
    const arabic = buildBaseFoods("ar");
    const appleAr = arabic.find((food) => food.id === "local-apple");
    expect(appleAr?.name).toBe("تفاح");
    expect(appleAr?.aliases).toEqual(["تفاح", "تفاحة", "تفاحه", "apple"]);
    expect(appleAr?.measurements?.length).toBeGreaterThan(0);

    const english = buildBaseFoods("en");
    const appleEn = english.find((food) => food.id === "local-apple");
    expect(appleEn?.name).toBe("Apple");
  });
});

describe("enrichCatalogWithUsda", () => {
  const baseCatalog = [
    makeFood("existing", {
      aliases: ["old"],
      searchMetadata: { rank: 1, score: 1, fromHistory: false },
    }),
  ];

  it("returns the same catalog for empty or blank segments", async () => {
    const same = await enrichCatalogWithUsda(baseCatalog, [], "en");
    expect(same).toBe(baseCatalog);
    const fromResult = await enrichCatalogWithUsda(
      baseCatalog,
      {
        transcript: "",
        preview_duration_ms: 0,
        items: [],
        unmatched_segments: [],
        status: "ready_for_review",
      },
      "en",
    );
    expect(fromResult).toBe(baseCatalog);
    const blanks = await enrichCatalogWithUsda(baseCatalog, ["  ", ""], "en");
    expect(blanks).toBe(baseCatalog);
    expect(mockFetchFoodSearch).not.toHaveBeenCalled();
  });

  it("deduplicates segments, caps enrichment calls, and filters invalid results", async () => {
    mockFetchFoodSearch.mockImplementation(async ({ searchTerm }: { searchTerm: string }) => {
      if (searchTerm === "apple") {
        return {
          data: [
            { id: "  ", name: "Invalid", energy: 10 },
            { id: "usda-1", name: "  ", energy: 10 },
            {
              id: " usda-2 ",
              name: "Apple dried",
              name_en: "Apple dried",
              name_ar: "تفاح مجفف",
              aliases: [" A ", "A", "", 5],
              searchMetadata: { rank: 3, score: 2, fromHistory: false },
              energy: "52",
              protein: "0.3",
              carbohydrate: "13.8",
              fat: "0.2",
            },
          ],
          page: 1,
          hasNextPage: false,
        };
      }
      return { data: [], page: 1, hasNextPage: false };
    });

    const result = await enrichCatalogWithUsda(
      baseCatalog,
      ["apple", " Apple ", "banana", "chicken", "oats", "extra"],
      "ar",
      "breakfast",
    );

    expect(mockFetchFoodSearch).toHaveBeenCalledTimes(4);
    expect(mockFetchFoodSearch.mock.calls.map((call) => call[0].searchTerm)).toEqual([
      "apple",
      "banana",
      "chicken",
      "oats",
    ]);
    expect(mockFetchFoodSearch.mock.calls[0][0]).toEqual({
      searchTerm: "apple",
      page: 1,
      pageSize: 3,
      language: "ar",
      mealTime: "breakfast",
    });
    const added = result.find((food) => food.id === "usda-2");
    expect(added).toMatchObject({
      name: "Apple dried",
      calories: 52,
      protein: 0.3,
      carbs: 13.8,
      fat: 0.2,
      aliases: ["A"],
    });
  });

  it("returns base catalog when all enrichment requests reject", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    mockFetchFoodSearch.mockRejectedValue(new Error("offline"));
    const result = await enrichCatalogWithUsda(baseCatalog, ["banana"], "en");
    expect(result).toBe(baseCatalog);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("merges aliases and only prefills metadata when candidate rank or history tie wins", async () => {
    const existing = makeFood("existing", {
      aliases: ["old"],
      searchMetadata: { rank: 1, score: 1, fromHistory: false },
    });
    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "existing",
          name: "Existing",
          aliases: ["new", "old"],
          searchMetadata: { rank: 2, score: 2, fromHistory: false },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const merged = await enrichCatalogWithUsda([existing], ["query"], "en");
    expect(merged[0].aliases).toEqual(["old", "new"]);
    expect(merged[0].searchMetadata).toEqual(existing.searchMetadata);

    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "existing",
          name: "Existing",
          aliases: ["old"],
          searchMetadata: { rank: 1, score: 5, fromHistory: true },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const historyTie = await enrichCatalogWithUsda([existing], ["query"], "en");
    expect(historyTie[0].searchMetadata).toEqual({
      rank: 1,
      score: 5,
      fromHistory: true,
    });

    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "existing",
          name: "Existing",
          aliases: ["old"],
          searchMetadata: { rank: 1, score: 5, fromHistory: false },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const unchanged = await enrichCatalogWithUsda([existing], ["query"], "en");
    expect(unchanged[0].searchMetadata).toEqual({
      rank: 1,
      score: 1,
      fromHistory: false,
    });
  });

  it("keeps the same catalog reference when metadata and aliases are unchanged", async () => {
    const existing = makeFood("existing", {
      aliases: ["old"],
      searchMetadata: { rank: 9, score: 1, fromHistory: false },
    });
    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "existing",
          name: "Existing",
          aliases: ["old"],
          searchMetadata: { rank: 9, fromHistory: false },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const base = [existing];
    const result = await enrichCatalogWithUsda(base, ["query"], "en");
    expect(result).toBe(base);
  });

  it("prefers candidate metadata when existing metadata is missing, ranking beats existing, and handles missing candidate rank", async () => {
    const noMeta = makeFood("no-meta");
    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "no-meta",
          name: "No meta",
          searchMetadata: { rank: 4, score: 1, fromHistory: false },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const withMeta = await enrichCatalogWithUsda([noMeta], ["query"], "en");
    expect(withMeta[0].searchMetadata?.rank).toBe(4);

    const ranked = makeFood("ranked", {
      searchMetadata: { rank: 8, score: 1, fromHistory: false },
    });
    mockFetchFoodSearch.mockResolvedValue({
      data: [
        {
          id: "ranked",
          name: "Ranked",
          searchMetadata: { rank: 2, score: 1, fromHistory: false },
        },
      ],
      page: 1,
      hasNextPage: false,
    });
    const better = await enrichCatalogWithUsda([ranked], ["query"], "en");
    expect(better[0].searchMetadata?.rank).toBe(2);

    const noRank = makeFood("no-rank", {
      searchMetadata: { rank: 1, score: 1, fromHistory: false },
    });
    mockFetchFoodSearch.mockResolvedValue({
      data: [{ id: "no-rank", name: "No rank" }],
      page: 1,
      hasNextPage: false,
    });
    const preserve = await enrichCatalogWithUsda([noRank], ["query"], "en");
    expect(preserve[0].searchMetadata?.rank).toBe(1);
  });
});

describe("parseTranscriptWithCatalog", () => {
  it("hydrates local matched foods when measurements are insufficient", async () => {
    mockHydrateLocalFoodDetails.mockResolvedValue({
      measurements: [
        makeMeasurement({ id: "small", type: "piece", unit: 80, description: "small" }),
        makeMeasurement({ id: "medium", type: "piece", unit: 100, description: "medium" }),
        makeMeasurement({ id: "large", type: "piece", unit: 120, description: "large" }),
      ],
    });
    const result = await parseTranscriptWithCatalog("1 apple", "en");
    expect(result.items[0]?.matched_meal_id).toBe("local-apple");
    expect(result.items[0]?.matched_food?.measurements).toHaveLength(3);
  });

  it("keeps parsed item when local hydration fails", async () => {
    mockHydrateLocalFoodDetails.mockRejectedValue(new Error("hydrate failed"));
    const result = await parseTranscriptWithCatalog("1 apple", "en");
    expect(result.items[0]?.matched_meal_id).toBe("local-apple");
    expect(result.items[0]?.matched_food?.measurements).toHaveLength(2);
  });

  it("enriches unmatched foods from search and hydrates USDA measurements", async () => {
    mockFetchFoodSearch.mockImplementation(async ({ searchTerm }: { searchTerm: string }) => ({
      data:
        searchTerm === "dragonfruit"
          ? [
              {
                id: "usda-99",
                name: "Dragonfruit",
                name_en: "Dragonfruit",
                name_ar: "فاكهة التنين",
                energy: 60,
                protein: 1.2,
                carbohydrate: 13,
                fat: 0.4,
                searchMetadata: { rank: 1, score: 1, fromHistory: false },
              },
            ]
          : [],
      page: 1,
      hasNextPage: false,
    }));
    mockGetUsdaFoodDetails.mockResolvedValue({
      measurements: [
        makeMeasurement({ id: "usda-piece", type: "piece", unit: 150, description: "1 fruit" }),
      ],
    });

    const result = await parseTranscriptWithCatalog("1 dragonfruit", "en");
    expect(result.items.some((item) => item.matched_meal_id === "usda-99")).toBe(true);
    expect(mockGetUsdaFoodDetails).toHaveBeenCalledWith("usda-99");
    const matched = result.items.find((item) => item.matched_meal_id === "usda-99");
    expect(matched?.matched_food?.measurements?.length).toBe(1);
  });

  it("merges addon foods and hydrates addon measurements", async () => {
    mockLoadAddonFoods.mockResolvedValue([
      makeFood("addon-honey", {
        name: "Honey",
        name_en: "Honey",
        name_ar: "عسل",
        aliases: ["honey"],
        calories: 304,
      }),
    ]);
    mockGetCachedAddonFoodDetails.mockImplementation((id: string) =>
      id === "addon-honey"
        ? {
            measurements: [
              makeMeasurement({ id: "tbsp", type: "tablespoon", unit: 21, description: "1 tbsp" }),
            ],
          }
        : undefined,
    );

    const result = await parseTranscriptWithCatalog("1 tablespoon honey", "en");
    expect(result.items[0]?.matched_meal_id).toBe("addon-honey");
    expect(result.items[0]?.matched_food?.measurements?.[0]?.id).toBe("tbsp");
  });

  it("attaches hidden calorie suggestions when preparation cues match", async () => {
    mockSearchAllFoods.mockResolvedValue({
      data: [
        {
          id: "usda-oil",
          name: "Olive oil",
          name_en: "Olive oil",
          name_ar: "زيت زيتون",
          energy: 884,
          protein: 0,
          carbohydrate: 0,
          fat: 100,
        },
      ],
    });
    const result = await parseTranscriptWithCatalog("fried chicken", "en");
    expect(result.hidden_suggestions?.[0]?.id).toBe("cooking-oil-fried");
  });

  it("uses repeat meal items when the request resolves and falls back otherwise", async () => {
    mockFetchMeals.mockResolvedValue({
      ...emptyMeals(),
      breakfast: [historyFood("local-apple", { name: "Apple", loggedDay: "2026-12-28" })],
    });
    const repeated = await parseTranscriptWithCatalog(
      "same breakfast as yesterday",
      "en",
    );
    expect(repeated.status).toBe("ready_for_review");
    expect(repeated.items[0]?.matched_meal_id).toBe("local-apple");
    expect(repeated.unmatched_segments).toEqual([]);

    mockFetchMeals.mockResolvedValue(emptyMeals());
    const fallback = await parseTranscriptWithCatalog("same as yesterday", "en");
    expect(fallback.items.length).toBeGreaterThan(0);
    expect(fallback.repeat_meal_request).toBeDefined();
  });
});

describe("resolveRepeatMealItems", () => {
  const catalog = [
    makeFood("local-apple", {
      name: "Apple",
      measurements: [makeMeasurement({ id: "s", unit: 100 })],
    }),
  ];

  it("resolves requested slot from yesterday and maps fallback foods", async () => {
    mockFetchMeals.mockResolvedValue({
      ...emptyMeals(),
      lunch: [
        historyFood("local-apple", { multiplier: 0.5 }),
        historyFood("unknown-food", {
          name: "Mystery",
          name_en: "Mystery",
          name_ar: "Mystery",
          energy: "120",
          protein: 4,
          carbohydrate: 5,
          fat: undefined,
          total_fat: 3,
          multiplier: 0,
          loggedDay: "2026-12-28",
        }),
        historyFood("older-food", { loggedDay: "2026-12-27" }),
        historyFood("no-day-food", { loggedDay: undefined, consumedAt: undefined }),
      ],
    });

    const result = await resolveRepeatMealItems(
      { scope: "yesterday", mealTime: "lunch" },
      "en",
      catalog,
      new Date(2026, 11, 29),
    );

    expect(mockFetchMeals).toHaveBeenCalledWith({
      startDate: "2026-12-28",
      endDate: "2026-12-28",
    });
    expect(result?.detectedMealTime).toBe("lunch");
    expect(result?.items.map((item) => item.matched_meal_id)).toEqual([
      "local-apple",
      "unknown-food",
      "no-day-food",
    ]);
    expect(result?.items[0].quantity).toBe(50);
    const mystery = result?.items[1];
    expect(mystery?.raw_name).toBe("Mystery");
    expect(mystery?.matched_food).toMatchObject({
      calories: 120,
      protein: 4,
      carbs: 5,
      fat: 3,
    });
    expect(mystery?.quantity).toBe(100);
  });

  it("chooses the latest slot by timestamp and caps items at ten", async () => {
    const usualEntries = Array.from({ length: 12 }, (_, index) =>
      historyFood(`food-${index}`, {
        loggedDay: "2026-12-28",
        consumedAt: `2026-12-28T0${index % 10}:00:00Z`,
      }),
    );
    mockFetchMeals.mockResolvedValue({
      ...emptyMeals(),
      breakfast: [historyFood("breakfast-old", { consumedAt: "2026-12-28T07:00:00Z" })],
      dinner: usualEntries,
      snack: [historyFood("snack-new", { consumedAt: "2026-12-28T23:00:00Z" })],
    });

    const result = await resolveRepeatMealItems(
      { scope: "usual" },
      "en",
      catalog,
      new Date(2026, 11, 29),
    );
    expect(mockFetchMeals).toHaveBeenCalledWith({
      startDate: "2026-12-15",
      endDate: "2026-12-29",
    });
    expect(result?.detectedMealTime).toBe("snack");
    expect(result?.items).toHaveLength(1);

    mockFetchMeals.mockResolvedValue({
      ...emptyMeals(),
      dinner: usualEntries,
    });
    const capped = await resolveRepeatMealItems(
      { scope: "usual", mealTime: "dinner" },
      "en",
      catalog,
      new Date(2026, 11, 29),
    );
    expect(capped?.detectedMealTime).toBe("dinner");
    expect(capped?.items).toHaveLength(10);
  });

  it("returns null for failed fetch, empty slots, and keeps rich measurements", async () => {
    mockFetchMeals.mockRejectedValueOnce(new Error("storage down"));
    await expect(
      resolveRepeatMealItems({ scope: "usual" }, "en", catalog),
    ).resolves.toBeNull();

    mockFetchMeals.mockResolvedValueOnce(emptyMeals());
    await expect(
      resolveRepeatMealItems({ scope: "usual" }, "en", catalog),
    ).resolves.toBeNull();

    mockFetchMeals.mockResolvedValueOnce({
      ...emptyMeals(),
      breakfast: [historyFood("local-apple")],
    });
    const richCatalog = [
      makeFood("local-apple", {
        measurements: [
          makeMeasurement({ id: "a" }),
          makeMeasurement({ id: "b" }),
          makeMeasurement({ id: "c" }),
        ],
      }),
    ];
    const rich = await resolveRepeatMealItems(
      { scope: "usual", mealTime: "breakfast" },
      "en",
      richCatalog,
    );
    expect(rich?.items[0].matched_food?.measurements).toHaveLength(3);
  });
});

