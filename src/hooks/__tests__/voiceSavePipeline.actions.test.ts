import {
  applyFollowUpWithCatalog,
  buildPortionSwitchedItem,
  buildSuggestionParsedItem,
  confirmAndSaveVoiceMeal,
  invalidateNutritionQueries,
  resolveAlternativeFoodItem,
  resolveHiddenCalorieSuggestions,
  resolveVoiceErrorMessageKey,
  undoSavedVoiceMeal,
} from "../voiceFoodInput/voiceSavePipeline";
import type { FoodItem, FoodMeasurement } from "@/src/utils/voiceMatcher";
import { MealTime } from "@/src/screens/home/types";
import type {
  VoiceHiddenCalorieSuggestion,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";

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

const makeItem = (
  overrides: Partial<VoiceParsedItem> = {},
): VoiceParsedItem => ({
  raw_name: "apple",
  matched_meal_id: "local-apple",
  quantity: 1,
  unit: "piece",
  is_default_quantity: false,
  confidence: 0.9,
  quick_options: [1],
  alternatives: [],
  matched_food: makeFood("local-apple", { name: "Apple" }),
  needs_verification: false,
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

describe("resolveHiddenCalorieSuggestions", () => {
  it("finds local companion food and portion measurement", async () => {
    const items = [makeItem({ raw_name: "coffee", matched_food: makeFood("coffee") })];
    const catalog = [
      makeFood("local-sugar", {
        name: "Sugar",
        aliases: ["sugar"],
        measurements: [
          makeMeasurement({ id: "tsp", type: "teaspoon", unit: 4, description: "1 tsp" }),
          makeMeasurement({ id: "cup", type: "cup", unit: 200, description: "1 cup" }),
          makeMeasurement({ id: "extra", type: "serving", unit: 8, description: "serving" }),
        ],
      }),
    ];
    const suggestions = await resolveHiddenCalorieSuggestions(
      items,
      catalog,
      "coffee",
      "en",
    );
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      id: "hot-drink-sugar",
      quantity: 1,
      unit: "teaspoon",
      food: { id: "local-sugar" },
    });
  });

  it("uses fallback gram portions for small volume units without measurements", async () => {
    const items = [makeItem({ raw_name: "coffee", matched_food: makeFood("coffee") })];
    const catalog = [
      makeFood("local-sugar", { name: "Sugar", aliases: ["sugar"] }),
    ];
    const suggestions = await resolveHiddenCalorieSuggestions(
      items,
      catalog,
      "coffee",
      "en",
    );
    expect(suggestions[0]).toMatchObject({
      quantity: 4,
      unit: "gram",
    });
  });

  it("filters false-positive companion search results and supports query overrides", async () => {
    mockSearchAllFoods.mockResolvedValue({
      data: [
        {
          id: "bad",
          name: "Tuna",
          name_en: "Tuna",
          energy: 200,
        },
        {
          id: "good",
          name: "Olive oil",
          name_en: "Olive oil",
          name_ar: "زيت زيتون",
          energy: 884,
        },
      ],
    });
    const items = [makeItem({ raw_name: "fried chicken", matched_food: makeFood("chicken") })];
    const suggestions = await resolveHiddenCalorieSuggestions(
      items,
      [],
      "fried chicken",
      "en",
    );
    expect(mockSearchAllFoods).toHaveBeenCalledWith({
      searchTerm: "olive oil",
      pageSize: 6,
      language: "en",
    });
    expect(suggestions[0]).toMatchObject({
      food: { id: "good", calories: 884 },
      quantity: 14,
      unit: "gram",
    });
  });

  it("filters false-positive sugar search results", async () => {
    mockSearchAllFoods.mockResolvedValue({
      data: [
        {
          id: "false-sugar",
          name: "Sweetsop",
          name_en: "Sweetsop",
          energy: 94,
        },
        {
          id: "real-sugar",
          name: "Sugar, granulated",
          name_en: "Sugar, granulated",
          energy: 387,
        },
      ],
    });
    const items = [makeItem({ raw_name: "coffee", matched_food: makeFood("coffee") })];
    const suggestions = await resolveHiddenCalorieSuggestions(
      items,
      [],
      "coffee",
      "en",
    );
    expect(mockSearchAllFoods).toHaveBeenCalledWith({
      searchTerm: "granulated sugar",
      pageSize: 6,
      language: "en",
    });
    expect(suggestions[0].food.id).toBe("real-sugar");
  });

  it("returns null suggestions for empty data or rejected search and ignores irrelevant cues", async () => {
    const items = [makeItem({ raw_name: "coffee", matched_food: makeFood("coffee") })];
    mockSearchAllFoods.mockResolvedValueOnce({ data: [] });
    await expect(
      resolveHiddenCalorieSuggestions(items, [], "coffee", "en"),
    ).resolves.toEqual([]);

    mockSearchAllFoods.mockRejectedValueOnce(new Error("search down"));
    await expect(
      resolveHiddenCalorieSuggestions(items, [], "coffee", "en"),
    ).resolves.toEqual([]);

    await expect(
      resolveHiddenCalorieSuggestions([], [], "coffee", "en"),
    ).resolves.toEqual([]);
    await expect(
      resolveHiddenCalorieSuggestions(
        [makeItem({ raw_name: "apple" })],
        [],
        "apple",
        "en",
      ),
    ).resolves.toEqual([]);
  });
});

describe("applyFollowUpWithCatalog", () => {
  const appleItem = makeItem({ raw_name: "apple", matched_meal_id: "local-apple" });

  it("handles add and remove commands against local catalog without enrichment", async () => {
    const added = await applyFollowUpWithCatalog("add banana", [appleItem], "en");
    expect(added.action).toBe("added");
    expect(added.items).toHaveLength(2);
    expect(added.items[1]?.matched_meal_id).toBe("local-banana");
    expect(mockFetchFoodSearch).not.toHaveBeenCalled();

    const removed = await applyFollowUpWithCatalog("remove apple", [appleItem], "en");
    expect(removed.action).toBe("removed");
    expect(removed.items).toEqual([]);
  });

  it("enriches unmatched follow-up additions and hydrates them", async () => {
    mockFetchFoodSearch.mockImplementation(async ({ searchTerm }: { searchTerm: string }) => ({
      data:
        searchTerm === "dragonfruit"
          ? [
              {
                id: "usda-55",
                name: "Dragonfruit",
                name_en: "Dragonfruit",
                energy: 60,
                protein: 1.2,
                carbohydrate: 13,
                fat: 0.4,
              },
            ]
          : [],
      page: 1,
      hasNextPage: false,
    }));
    mockGetUsdaFoodDetails.mockResolvedValue({
      measurements: [makeMeasurement({ id: "usda-piece", type: "piece", unit: 150 })],
    });

    const result = await applyFollowUpWithCatalog("add dragonfruit", [appleItem], "en");
    expect(result.action).toBe("added");
    const added = result.items.find((item) => item.matched_meal_id === "usda-55");
    expect(added?.matched_food?.measurements?.length).toBe(1);
  });

  it("keeps unmatched additions when search finds nothing", async () => {
    const result = await applyFollowUpWithCatalog("add mysteryfruit", [appleItem], "en");
    expect(result.action).toBe("added");
    expect(result.items[1]?.matched_meal_id).toBeNull();
  });

  it("enriches even when action is none to allow matching existing unmatched items", async () => {
    const result = await applyFollowUpWithCatalog("what", [appleItem], "en");
    expect(result.action).toBe("none");
    expect(result.items).toEqual([appleItem]);
    expect(mockFetchFoodSearch).toHaveBeenCalledWith(
      expect.objectContaining({ searchTerm: "what" }),
    );
  });
});

describe("builders and alternative resolution", () => {
  it("builds portion-switched items for gram and piece measurements", () => {
    const item = makeItem({
      quantity: 1,
      unit: "piece",
      matched_portion: makeMeasurement({ unit: 120, type: "piece" }),
    });
    const grams = buildPortionSwitchedItem(
      item,
      makeMeasurement({ id: "g", type: "gram", unit: 1, description: "1 g" }),
    );
    expect(grams).toMatchObject({
      quantity: 120,
      unit: "gram",
      raw_unit_text: "1 g",
      is_default_quantity: false,
      needs_verification: false,
    });
    expect(grams.matched_portion?.description).toBe("1 g");

    const pieces = buildPortionSwitchedItem(
      item,
      makeMeasurement({ id: "p", type: "piece", unit: 120, description: "1 piece" }),
    );
    expect(pieces.quantity).toBe(1);
    expect(pieces.unit).toBe("piece");

    const zeroUnit = buildPortionSwitchedItem(
      item,
      makeMeasurement({ id: "z", type: "piece", unit: 0, description: "zero" }),
    );
    expect(zeroUnit.quantity).toBe(120);
  });

  it("builds suggestion parsed items with and without matched portion", () => {
    const food = makeFood("comp", {
      name: "Olive oil",
      measurements: [
        makeMeasurement({ id: "tbsp", type: "tablespoon", unit: 14, description: "1 tbsp" }),
      ],
    });
    const suggestion: VoiceHiddenCalorieSuggestion = {
      id: "cooking-oil-fried",
      labelKey: "voice.companions.cookingOil",
      food,
      quantity: 1,
      unit: "tablespoon",
    };
    const withPortion = buildSuggestionParsedItem(suggestion);
    expect(withPortion).toMatchObject({
      raw_name: "Olive oil",
      matched_meal_id: "comp",
      quantity: 1,
      unit: "tablespoon",
      confidence: 0.9,
      needs_verification: false,
    });
    expect(withPortion.matched_portion?.id).toBe("tbsp");

    const withoutPortion = buildSuggestionParsedItem({
      ...suggestion,
      food: makeFood("plain", { name: "Plain" }),
    });
    expect(withoutPortion.matched_portion).toBeUndefined();
    expect(withoutPortion.unit).toBe("tablespoon");
  });

  it("resolves alternatives with localized names and optional measurements", () => {
    const measurement = makeMeasurement({ id: "alt" });
    const food = resolveAlternativeFoodItem(
      {
        id: "alt-1",
        name: "Alt",
        name_en: "Alt EN",
        calories: 50,
        protein: 2,
        carbs: 5,
        fat: 1,
        score: 0.8,
        measurements: [measurement],
      },
      "ar",
    );
    expect(food).toEqual({
      id: "alt-1",
      name: "Alt",
      name_en: "Alt EN",
      name_ar: "Alt",
      calories: 50,
      protein: 2,
      carbs: 5,
      fat: 1,
      measurements: [measurement],
    });
    const withoutMeasurements = resolveAlternativeFoodItem(
      {
        id: "alt-2",
        name: "Alt 2",
        name_ar: "بديل",
        calories: 10,
        protein: 1,
        carbs: 1,
        fat: 1,
        score: 0.1,
      },
      "ar",
    );
    expect(withoutMeasurements.name).toBe("بديل");
    expect(withoutMeasurements.name_en).toBe("Alt 2");
    expect(withoutMeasurements).not.toHaveProperty("measurements");
  });
});

describe("saving, undo, invalidation, and error keys", () => {
  const matchedFood = makeFood("local-apple", {
    name: "Apple",
    name_en: "Apple EN",
    name_ar: "تفاح",
    calories: 52,
    protein: 0.3,
    carbs: 13.8,
    fat: 0.2,
    aliases: ["تفاح"],
  });

  it("returns no_matches when no item has matched food", async () => {
    const result = await confirmAndSaveVoiceMeal({
      items: [makeItem({ matched_meal_id: null, matched_food: null })],
      payload: {
        date: new Date(2026, 0, 1, 12, 0),
        consumedAt: "2026-01-01T12:00:00Z",
      },
      fallbackErrorMessage: "fallback",
    });
    expect(result).toEqual({ ok: false, kind: "no_matches" });
    expect(mockInsertMeal).not.toHaveBeenCalled();
  });

  const groupedItems = () => [
    makeItem({
      matched_meal_id: "local-apple",
      matched_food: matchedFood,
      meal_slot: "lunch",
      quantity: 1,
      unit: "piece",
      matched_portion: makeMeasurement({ unit: 120 }),
    }),
    makeItem({
      matched_meal_id: "local-banana",
      matched_food: makeFood("local-banana", {
        name: "Banana",
        name_en: undefined,
        name_ar: undefined,
      }),
      quantity: 2,
      unit: "gram",
    }),
  ];

  const groupedPayload = () => ({
    date: new Date(2026, 0, 1, 12, 0),
    consumedAt: "2026-01-01T12:00:00Z",
    timezone: "UTC",
    utcOffsetMinutes: 0,
  });

  it("groups buckets by meal slot, selects override slot, and saves in order", async () => {
    mockInsertMeal
      .mockResolvedValueOnce({ status: true, payload: { id: "meal-42" } })
      .mockResolvedValueOnce({ status: true, payload: {} });
    const result = await confirmAndSaveVoiceMeal({
      items: groupedItems(),
      targetMealTime: MealTime.Breakfast,
      selectedMealTime: "dinner",
      payload: groupedPayload(),
      fallbackErrorMessage: "fallback",
    });

    expect(result).toEqual({ ok: true, insertedId: "meal-42", itemCount: 2 });
    expect(mockInsertMeal).toHaveBeenCalledTimes(2);
    expect(mockInsertMeal.mock.calls[0][0]).toMatchObject({
      mealTime: "lunch",
      consumedAt: "2026-01-01T12:00:00Z",
      timezone: "UTC",
      utcOffsetMinutes: 0,
      foods: [
        {
          id: "local-apple",
          multiplier: 1.2,
          name: "Apple EN",
          name_en: "Apple EN",
          name_ar: "تفاح",
          aliases: ["تفاح"],
          protein: 0.3,
          carbohydrate: 13.8,
          fat: 0.2,
          energy: 52,
        },
      ],
    });
    expect(mockInsertMeal.mock.calls[1][0]).toMatchObject({
      mealTime: "dinner",
      foods: [
        {
          id: "local-banana",
          multiplier: 0.02,
          name: "Banana",
        },
      ],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(5);
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(1);
  });

  it("normalizes invalid meal slots and infers slot from date when supplements is ignored", async () => {
    mockInsertMeal.mockResolvedValueOnce({ status: false });
    const result = await confirmAndSaveVoiceMeal({
      items: [
        makeItem({
          matched_meal_id: "local-apple",
          matched_food: makeFood("local-apple"),
          quantity: 1,
          unit: "serving",
          meal_slot: "invalid-slot",
        }),
      ],
      targetMealTime: MealTime.Supplements,
      payload: {
        date: new Date(2026, 0, 1, 15, 0),
        consumedAt: "2026-01-01T15:00:00Z",
      },
      fallbackErrorMessage: "fallback",
    });
    expect(result).toEqual({ ok: true, insertedId: "", itemCount: 1 });
    expect(mockInsertMeal.mock.calls[0][0].mealTime).toBe("breakfast");

    mockInsertMeal.mockResolvedValueOnce({ status: true, payload: { id: "meal-2" } });
    await confirmAndSaveVoiceMeal({
      items: [
        makeItem({
          matched_meal_id: "local-apple",
          matched_food: makeFood("local-apple"),
          quantity: 1,
          unit: "serving",
        }),
      ],
      targetMealTime: MealTime.Supplements,
      payload: {
        date: new Date(2026, 0, 1, 20, 0),
        consumedAt: "2026-01-01T20:00:00Z",
      },
      fallbackErrorMessage: "fallback",
    });
    expect(mockInsertMeal.mock.calls[1][0].mealTime).toBe("dinner");
  });

  it("returns save_error with error message or fallback", async () => {
    mockInsertMeal.mockRejectedValueOnce(new Error("insert failed"));
    const errorResult = await confirmAndSaveVoiceMeal({
      items: [makeItem({ matched_food: makeFood("local-apple") })],
      payload: {
        date: new Date(2026, 0, 1, 12, 0),
        consumedAt: "2026-01-01T12:00:00Z",
      },
      fallbackErrorMessage: "fallback",
    });
    expect(errorResult).toEqual({
      ok: false,
      kind: "save_error",
      message: "insert failed",
    });

    mockInsertMeal.mockRejectedValueOnce("not-an-error");
    const fallbackResult = await confirmAndSaveVoiceMeal({
      items: [makeItem({ matched_food: makeFood("local-apple") })],
      payload: {
        date: new Date(2026, 0, 1, 12, 0),
        consumedAt: "2026-01-01T12:00:00Z",
      },
      fallbackErrorMessage: "fallback",
    });
    expect(fallbackResult).toEqual({
      ok: false,
      kind: "save_error",
      message: "fallback",
    });
  });

  it("undoes saved meals and reports failures without invalidation", async () => {
    await expect(undoSavedVoiceMeal("meal-1")).resolves.toBe(true);
    expect(mockDeleteMealById).toHaveBeenCalledWith("meal-1");
    expect(mockInvalidateQueries).toHaveBeenCalled();

    mockInvalidateQueries.mockClear();
    mockDeleteMealById.mockRejectedValueOnce(new Error("delete failed"));
    await expect(undoSavedVoiceMeal("meal-2")).resolves.toBe(false);
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  it("invalidates nutrition query keys and syncs usage signals", async () => {
    await invalidateNutritionQueries();
    expect(mockInvalidateQueries.mock.calls.map((call) => call[0].queryKey)).toEqual([
      ["meals"],
      ["summary"],
      ["aiRecommendation"],
      ["food", "preSearch"],
      ["food", "search"],
    ]);
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(1);
  });

  it("maps known and unknown voice error kinds to translation keys", () => {
    expect(resolveVoiceErrorMessageKey("permission_denied")).toBe(
      "voice.permissionMessage",
    );
    expect(resolveVoiceErrorMessageKey("https_required")).toBe(
      "voice.httpsRequiredMessage",
    );
    expect(resolveVoiceErrorMessageKey("no_mic_found")).toBe(
      "voice.noMicFoundMessage",
    );
    expect(resolveVoiceErrorMessageKey("network")).toBe("voice.networkErrorMessage");
    expect(resolveVoiceErrorMessageKey("no_speech")).toBe("voice.noSpeechMessage");
    expect(resolveVoiceErrorMessageKey("no_matches")).toBe("voice.noMatchesMessage");
    expect(resolveVoiceErrorMessageKey("save_error")).toBe("voice.saveError");
    expect(resolveVoiceErrorMessageKey("recording_error")).toBe(
      "voice.recordingError",
    );
    expect(resolveVoiceErrorMessageKey(null)).toBe("voice.recordingError");
    expect(resolveVoiceErrorMessageKey("unknown")).toBe("voice.recordingError");
  });
});
