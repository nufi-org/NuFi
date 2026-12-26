import {
  buildFoodHabitSignals,
  computeMealOrderForDay,
  FOOD_LOG_HISTORY_STORAGE_KEY,
  getEffectiveFoodLogHistory,
  getPreSearchFoodGroups,
  isWithinLocalTimeWindow,
  resolveLogTimestamp,
  searchFoodHistory,
  subscribeFoodLogHistory,
  writeFoodLogHistory,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import { buildFoodSearchIndex } from "@/src/utils/foodSearchEngine";

const mockStorage = new Map<string, string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) => mockStorage.get(key)),
    setItem: jest.fn((key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn((key: string) => {
      mockStorage.delete(key);
    }),
  },
}));

const makeEntry = (
  overrides: Partial<FoodLogHistoryEntry> & {
    foodId: string;
    timestamp: string;
    mealOrder: number;
  },
): FoodLogHistoryEntry => ({
  name: overrides.foodId,
  name_en: overrides.foodId,
  name_ar: overrides.foodId,
  energy: 150,
  protein: 10,
  carbohydrate: 15,
  fat: 4,
  image: "",
  categoryId: 5,
  day: overrides.day ?? "2026-12-20",
  ...overrides,
});

describe("foodSearchHistory characterization", () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
  });

  it("matches repeated-character ordered subsequences and ranks in-context hits first", () => {
    const now = new Date(2026, 11, 20, 12, 30, 0, 0);
    const history: FoodLogHistoryEntry[] = [
      makeEntry({
        foodId: "custom-chicken",
        name: "Grilled Chicken",
        name_en: "Grilled Chicken",
        name_ar: "دجاج مشوي",
        timestamp: new Date(2026, 11, 19, 12, 0, 0, 0).toISOString(),
        day: "2026-12-19",
        mealOrder: 2,
        mealTime: "lunch",
      }),
      makeEntry({
        foodId: "custom-banana",
        name: "Fresh Banana",
        name_en: "Fresh Banana",
        name_ar: "موز طازج",
        timestamp: new Date(2026, 11, 19, 20, 0, 0, 0).toISOString(),
        day: "2026-12-19",
        mealOrder: 3,
        mealTime: "dinner",
      }),
    ];

    const chickenHits = searchFoodHistory({
      searchTerm: "chckn",
      now,
      mealTime: "lunch",
      language: "en",
      history,
    });
    expect(chickenHits).toHaveLength(1);
    expect(chickenHits[0].food.id).toBe("custom-chicken");
    expect(chickenHits[0].tier).toBe(1);
    expect(chickenHits[0].food.fromHistory).toBe(true);

    const bananaCollapsed = searchFoodHistory({
      searchTerm: "bnn",
      now,
      mealTime: "lunch",
      language: "en",
      history,
    });
    expect(bananaCollapsed).toHaveLength(0);

    const bananaHits = searchFoodHistory({
      searchTerm: "bnna",
      now,
      mealTime: "lunch",
      language: "en",
      history,
    });
    expect(bananaHits).toHaveLength(1);
    expect(bananaHits[0].food.id).toBe("custom-banana");
    expect(bananaHits[0].tier).toBe(3);

    const excluded = searchFoodHistory({
      searchTerm: "chckn",
      now,
      mealTime: "lunch",
      excludedCategoryIds: [5],
      history,
    });
    expect(excluded).toHaveLength(0);
  });

  it("handles pre-search fallback and history grouping with drink/category filtering", () => {
    const now = new Date(2026, 11, 20, 8, 15, 0, 0);
    const fallback = getPreSearchFoodGroups({
      now,
      language: "ar",
      history: [],
    });
    expect(fallback.mode).toBe("fallback");
    expect(fallback.fallback.length).toBeGreaterThan(0);
    expect(fallback.group1).toEqual([]);

    const history: FoodLogHistoryEntry[] = [
      makeEntry({
        foodId: "morning-oats",
        name: "Oats",
        name_en: "Oats",
        name_ar: "شوفان",
        timestamp: new Date(2026, 11, 19, 8, 0, 0, 0).toISOString(),
        day: "2026-12-19",
        mealOrder: 1,
        mealTime: "breakfast",
      }),
      makeEntry({
        foodId: "late-rice",
        name: "Rice",
        name_en: "Rice",
        name_ar: "أرز",
        timestamp: new Date(2026, 11, 19, 21, 0, 0, 0).toISOString(),
        day: "2026-12-19",
        mealOrder: 3,
        mealTime: "dinner",
      }),
    ];

    const grouped = getPreSearchFoodGroups({
      now,
      language: "en",
      mealTime: "breakfast",
      history,
    });
    expect(grouped.mode).toBe("history");
    expect(grouped.group1.map((g) => g.food.id)).toEqual(["morning-oats"]);
    expect(grouped.group2.map((g) => g.food.id)).toEqual(["late-rice"]);
  });

  it("computes habit signals, meal order, time windows, and falls back safely on corrupt storage", () => {
    const now = new Date(2026, 11, 20, 0, 30, 0, 0);
    expect(
      isWithinLocalTimeWindow(new Date(2026, 11, 19, 23, 0, 0, 0), now, 3),
    ).toBe(true);
    expect(isWithinLocalTimeWindow("not-a-date", now, 3)).toBe(false);

    const explicit = new Date(2026, 11, 20, 9, 45, 0, 0);
    expect(resolveLogTimestamp(new Date(2026, 11, 20, 0, 0, 0, 0), explicit)).toBe(
      explicit,
    );

    expect(
      computeMealOrderForDay(
        [
          { day: "2026-12-20", mealTime: "breakfast" },
          { day: "2026-12-20", mealTime: "supplements" },
          { day: "2026-12-19", mealTime: "lunch" },
        ],
        "2026-12-20",
      ),
    ).toBe(2);

    mockStorage.set(FOOD_LOG_HISTORY_STORAGE_KEY, "{broken json");
    const derived = getEffectiveFoodLogHistory([
      {
        day: "2026-12-20",
        mealTime: "lunch",
        mealOrder: 2,
        createdAt: new Date(2026, 11, 20, 13, 0, 0, 0).toISOString(),
        food: [{ id: "f1", name: "Soup", energy: 90, protein: 4, carbohydrate: 10, fat: 3 }],
      },
      {
        day: "2026-12-20",
        mealTime: "supplements",
        mealOrder: 3,
        food: [{ id: "s1", name: "Zinc" }],
      },
    ]);
    expect(derived).toHaveLength(1);
    expect(derived[0].foodId).toBe("f1");

    const signals = buildFoodHabitSignals({
      now: new Date(2026, 11, 20, 13, 0, 0, 0),
      mealTime: "lunch",
      history: derived,
    });
    expect(signals.get("f1")?.totalCount).toBe(1);
    expect(signals.get("f1")?.exactContextCount).toBe(1);

    const listener = jest.fn();
    const unsub = subscribeFoodLogHistory(listener);
    writeFoodLogHistory(derived);
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    writeFoodLogHistory(derived);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("bounds and validates persisted history records", () => {
    const records = Array.from({ length: 405 }, (_, index) =>
      makeEntry({
        foodId: `stored-food-${index}`,
        name: `Stored food ${index}`,
        timestamp: new Date(2026, 11, 20, 12, 0, index).toISOString(),
        mealOrder: 1,
      }),
    );
    mockStorage.set(
      FOOD_LOG_HISTORY_STORAGE_KEY,
      JSON.stringify([
        null,
        { foodId: "broken", name: "broken", timestamp: "not-a-date" },
        ...records,
      ]),
    );

    const entries = getEffectiveFoodLogHistory();

    expect(entries).toHaveLength(400);
    expect(entries[0].foodId).toBe("stored-food-5");
    expect(entries[entries.length - 1]?.foodId).toBe("stored-food-404");
  });

  it("preserves both catalog and logged aliases in history search results", () => {
    const catalogIndex = buildFoodSearchIndex([
      {
        id: "usda-dragonfruit",
        categoryId: 5,
        name_en: "Prickly pear fruit",
        name_ar: "ثمرة الصبار",
        aliases: ["pitaya", "فاكهة التنين"],
        energy: 41,
        protein: 0.7,
        carbohydrate: 10,
        fat: 0.1,
      },
    ]);
    const historyEntry = makeEntry({
      foodId: "usda-dragonfruit",
      name: "Prickly pear fruit",
      timestamp: new Date(2026, 11, 20, 12, 0, 0).toISOString(),
      mealOrder: 1,
      aliases: ["my saved dragonfruit name", "فاكهة التنين"],
    });

    const matches = searchFoodHistory({
      searchTerm: "my saved dragonfruit name",
      now: new Date(2026, 11, 20, 12, 30, 0),
      language: "en",
      history: [historyEntry],
      catalogIndex,
    });

    expect(matches[0]?.food.aliases).toEqual([
      "pitaya",
      "فاكهة التنين",
      "my saved dragonfruit name",
    ]);
  });
});
