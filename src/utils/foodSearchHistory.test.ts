import Storage from "@/src/storage";
import {
  buildFoodHabitSignals,
  CURATED_POPULAR_FOODS,
  FOOD_LOG_HISTORY_STORAGE_KEY,
  type FoodLogHistoryEntry,
  getPreSearchFoodGroups,
  isWithinLocalTimeWindow,
  resolveLogTimestamp,
  searchFoodHistory,
  writeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import { fetchFoodSearch, insertMeal } from "@/src/utils/services";

const mockStorageStore = new Map<string, string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) => mockStorageStore.get(key)),
    setItem: jest.fn((key: string, value: string) => {
      mockStorageStore.set(key, value);
    }),
    removeItem: jest.fn((key: string) => {
      mockStorageStore.delete(key);
    }),
  },
}));

const clearStorage = () => {
  mockStorageStore.clear();
  jest.clearAllMocks();
};

const makeLocalDate = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) => new Date(year, month - 1, day, hour, minute, 0, 0);

const makeHistoryEntry = (
  overrides: Partial<FoodLogHistoryEntry> & {
    foodId: string;
    timestamp: string;
    mealOrder: number;
  },
): FoodLogHistoryEntry => ({
  name: overrides.foodId,
  name_en: overrides.foodId,
  name_ar: overrides.foodId,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  image: "",
  categoryId: 9,
  day: overrides.day ?? "2026-05-10",
  ...overrides,
});

describe("foodSearchHistory", () => {
  beforeEach(clearStorage);

  describe("isWithinLocalTimeWindow", () => {
    it("matches times within ±3 hours inclusive and excludes outside", () => {
      const now = makeLocalDate(2026, 5, 12, 13, 0); // 13:00 local

      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 10, 0), // -3h exactly
          now,
        ),
      ).toBe(true);
      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 16, 0), // +3h exactly
          now,
        ),
      ).toBe(true);
      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 9, 59), // -3h01m
          now,
        ),
      ).toBe(false);
      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 16, 1), // +3h01m
          now,
        ),
      ).toBe(false);
    });

    it("handles midnight wrap-around properly", () => {
      const earlyMorning = makeLocalDate(2026, 5, 12, 1, 30); // 01:30
      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 23, 30), // 2 hours earlier across midnight
          earlyMorning,
        ),
      ).toBe(true);
      expect(
        isWithinLocalTimeWindow(
          makeLocalDate(2026, 5, 10, 21, 30), // 4 hours earlier across midnight
          earlyMorning,
        ),
      ).toBe(false);
    });
  });

  describe("resolveLogTimestamp", () => {
    it("uses real clock time when meal date only represents local or UTC midnight", () => {
      const explicitNow = makeLocalDate(2026, 5, 12, 14, 25);
      const localMidnight = new Date(2026, 4, 12, 0, 0, 0, 0);
      const utcMidnight = new Date("2026-05-12T00:00:00.000Z");

      jest.useFakeTimers();
      try {
        jest.setSystemTime(explicitNow);
        expect(resolveLogTimestamp(localMidnight).getTime()).toBe(
          explicitNow.getTime(),
        );
        expect(resolveLogTimestamp(utcMidnight).getTime()).toBe(
          explicitNow.getTime(),
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it("preserves explicit non-midnight meal timestamps", () => {
      const specific = makeLocalDate(2026, 5, 12, 9, 15);
      expect(resolveLogTimestamp(specific).getTime()).toBe(specific.getTime());
    });
  });

  describe("getPreSearchFoodGroups", () => {
    it("returns curated popular foods fallback when user has no food history", () => {
      const result = getPreSearchFoodGroups({
        now: makeLocalDate(2026, 5, 12, 9, 0),
        language: "en",
      });

      expect(result.mode).toBe("fallback");
      expect(result.group1).toEqual([]);
      expect(result.group2).toEqual([]);
      expect(result.fallback.length).toBe(CURATED_POPULAR_FOODS.length);
      expect(result.fallback.map((f) => f.id)).toContain("local-egg");
      expect(result.fallback.map((f) => f.id)).toContain("local-chicken");

      const arabicResult = getPreSearchFoodGroups({
        now: makeLocalDate(2026, 5, 12, 9, 0),
        language: "ar",
      });
      expect(arabicResult.fallback[0].name).toBe("بيض مسلوق");
    });

    it("requires BOTH ±3h time window AND matching mealOrder for Group 1, and sorts by frequency descending", () => {
      // Today is 2026-05-12 at 13:15.
      // User already logged Meal #1 today (oats at 08:30), so current meal context is Meal #2.
      const now = makeLocalDate(2026, 5, 12, 13, 15);
      const history: FoodLogHistoryEntry[] = [
        // Logged today as 1st meal
        makeHistoryEntry({
          foodId: "local-oats",
          name_en: "Oats",
          day: "2026-05-12",
          mealOrder: 1,
          timestamp: makeLocalDate(2026, 5, 12, 8, 30).toISOString(),
        }),
        // Past Meal #2 at ~13:00 (matches BOTH Meal #2 and ±3h window):
        // chicken logged 3 times
        makeHistoryEntry({
          foodId: "local-chicken",
          name_en: "Chicken",
          day: "2026-05-09",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 9, 13, 0).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-chicken",
          name_en: "Chicken",
          day: "2026-05-10",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 10, 12, 45).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-chicken",
          name_en: "Chicken",
          day: "2026-05-11",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 11, 13, 30).toISOString(),
        }),
        // brown rice logged 2 times in context
        makeHistoryEntry({
          foodId: "local-brown-rice",
          name_en: "Brown rice",
          day: "2026-05-10",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 10, 12, 45).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-brown-rice",
          name_en: "Brown rice",
          day: "2026-05-11",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 11, 13, 30).toISOString(),
        }),
        // apple logged 1 time in context
        makeHistoryEntry({
          foodId: "local-apple",
          name_en: "Apple",
          day: "2026-05-11",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 11, 14, 0).toISOString(),
        }),
        // banana logged at 13:00 (±3h MATCHES) but as mealOrder 3 (mealOrder MISMATCH -> Group 2)
        makeHistoryEntry({
          foodId: "local-banana",
          name_en: "Banana",
          day: "2026-05-08",
          mealOrder: 3,
          timestamp: makeLocalDate(2026, 5, 8, 13, 0).toISOString(),
        }),
        // egg logged as mealOrder 2 (mealOrder MATCHES) but at 20:00 (time window MISMATCH -> Group 2)
        makeHistoryEntry({
          foodId: "local-egg",
          name_en: "Egg",
          day: "2026-05-08",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 8, 20, 0).toISOString(),
        }),
      ];

      const result = getPreSearchFoodGroups({
        now,
        history,
        language: "en",
      });

      expect(result.mode).toBe("history");
      expect(result.currentMealOrder).toBe(2);

      // Group 1 must be strictly chicken (3), brown-rice (2), apple (1)
      expect(result.group1.map((item) => item.food.id)).toEqual([
        "local-chicken",
        "local-brown-rice",
        "local-apple",
      ]);
      expect(result.group1.map((item) => item.frequency)).toEqual([3, 2, 1]);

      // Group 2 contains remaining eaten foods and NO duplicates from Group 1
      const group1Ids = new Set(result.group1.map((i) => i.food.id));
      const group2Ids = result.group2.map((i) => i.food.id);
      expect(group2Ids.some((id) => group1Ids.has(id))).toBe(false);
      expect(group2Ids).toContain("local-oats");
      expect(group2Ids).toContain("local-banana");
      expect(group2Ids).toContain("local-egg");
    });

    it("sorts Group 1 contextual count using only in-context logs even if a food was eaten more often outside context", () => {
      const now = makeLocalDate(2026, 5, 12, 8, 30); // Meal #1 context
      const history: FoodLogHistoryEntry[] = [
        // Oats eaten 3 times in Meal #1 around 08:30
        makeHistoryEntry({
          foodId: "local-oats",
          day: "2026-05-09",
          mealOrder: 1,
          timestamp: makeLocalDate(2026, 5, 9, 8, 15).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-oats",
          day: "2026-05-10",
          mealOrder: 1,
          timestamp: makeLocalDate(2026, 5, 10, 8, 30).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-oats",
          day: "2026-05-11",
          mealOrder: 1,
          timestamp: makeLocalDate(2026, 5, 11, 8, 45).toISOString(),
        }),
        // Banana eaten 1 time in Meal #1 around 08:30, plus 5 times at Meal #3 evening
        makeHistoryEntry({
          foodId: "local-banana",
          day: "2026-05-11",
          mealOrder: 1,
          timestamp: makeLocalDate(2026, 5, 11, 8, 0).toISOString(),
        }),
        ...["06", "07", "08", "09", "10"].map((d) =>
          makeHistoryEntry({
            foodId: "local-banana",
            day: `2026-05-${d}`,
            mealOrder: 3,
            timestamp: makeLocalDate(2026, 5, Number(d), 20, 0).toISOString(),
          }),
        ),
      ];

      const result = getPreSearchFoodGroups({ now, history });
      expect(result.currentMealOrder).toBe(1);
      expect(result.group1.map((i) => i.food.id)).toEqual([
        "local-oats",
        "local-banana",
      ]);
      expect(result.group1.map((i) => i.frequency)).toEqual([3, 1]);
    });
  });

  describe("insertMeal integration", () => {
    it("stores timestamp and incrementing mealOrder per day and updates pre-search context", async () => {
      // Day 1: 2026-05-10
      await insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "local-oats" }, { id: "local-egg" }],
        date: makeLocalDate(2026, 5, 10, 8, 15),
      });
      await insertMeal({
        mealTime: "lunch",
        foods: [{ id: "local-chicken" }],
        date: makeLocalDate(2026, 5, 10, 13, 30),
      });
      // Day 2: 2026-05-11
      await insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "local-oats" }],
        date: makeLocalDate(2026, 5, 11, 8, 45),
      });

      const storedHistory = JSON.parse(
        Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY) as string,
      ) as FoodLogHistoryEntry[];

      expect(storedHistory).toHaveLength(4);
      expect(storedHistory[0]).toMatchObject({
        foodId: "local-oats",
        day: "2026-05-10",
        mealOrder: 1,
      });
      expect(storedHistory[1]).toMatchObject({
        foodId: "local-egg",
        day: "2026-05-10",
        mealOrder: 1,
      });
      expect(storedHistory[2]).toMatchObject({
        foodId: "local-chicken",
        day: "2026-05-10",
        mealOrder: 2,
      });
      expect(storedHistory[3]).toMatchObject({
        foodId: "local-oats",
        day: "2026-05-11",
        mealOrder: 1,
      });

      // On Day 3 at 09:00 before eating (currentMealOrder === 1):
      // Group 1 should have oats (2×) ahead of egg (1×), and chicken in Group 2!
      const preSearchMorning = getPreSearchFoodGroups({
        now: makeLocalDate(2026, 5, 12, 9, 0),
        language: "en",
      });
      expect(preSearchMorning.mode).toBe("history");
      expect(preSearchMorning.currentMealOrder).toBe(1);
      expect(preSearchMorning.group1.map((i) => i.food.id)).toEqual([
        "local-oats",
        "local-egg",
      ]);
      expect(preSearchMorning.group1.map((i) => i.frequency)).toEqual([2, 1]);
      expect(preSearchMorning.group2.map((i) => i.food.id)).toEqual([
        "local-chicken",
      ]);
    });

    it("builds habit signals and prioritizes frequently eaten context foods in active search results", async () => {
      // Log Rice brown cooked (usda-169704) and another rice item (usda-169756 White rice cooked)
      const now = makeLocalDate(2026, 5, 12, 13, 0);
      await insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "local-oats" }],
        date: makeLocalDate(2026, 5, 12, 8, 30),
      });
      // Yesterday Meal #2 around 13:00 -> user ate usda-169704 twice across prior days
      await insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "local-oats" }],
        date: makeLocalDate(2026, 5, 10, 8, 30),
      });
      await insertMeal({
        mealTime: "lunch",
        foods: [{ id: "usda-169704" }],
        date: makeLocalDate(2026, 5, 10, 13, 0),
      });
      await insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "local-oats" }],
        date: makeLocalDate(2026, 5, 11, 8, 30),
      });
      await insertMeal({
        mealTime: "lunch",
        foods: [{ id: "usda-169704" }],
        date: makeLocalDate(2026, 5, 11, 13, 15),
      });

      const signals = buildFoodHabitSignals({ now });
      expect(signals.get("usda-169704")).toMatchObject({
        totalCount: 2,
        withinTimeWindowCount: 2,
        sameMealOrderCount: 2,
        exactContextCount: 2,
      });

      const searchRes = await fetchFoodSearch({
        searchTerm: "brown rice cooked",
        page: 1,
        pageSize: 10,
        language: "en",
        now,
      });
      expect(searchRes.data.length).toBeGreaterThan(0);
      expect(searchRes.data.slice(0, 3).map((d) => d.id)).toContain(
        "usda-169704",
      );
    });
  });

  describe("history-first active food search (searchFoodHistory & fetchFoodSearch)", () => {
    it("ranks Tier 1 (±3h + meal context) > Tier 2 (±3h or meal order) > Tier 3 (other history) > General Catalog, and excludes unrelated history", async () => {
      // Current time: 13:00 local, Meal #1 already logged today so currentMealOrder === 2 (or mealTime="lunch")
      const now = makeLocalDate(2026, 5, 12, 13, 0);

      const history: FoodLogHistoryEntry[] = [
        // Unrelated food in Tier 1 context — MUST NOT appear when searching "chicken"
        makeHistoryEntry({
          foodId: "local-oats",
          name: "Oats, cooked",
          name_en: "Oats, cooked",
          name_ar: "شوفان مطبوخ",
          categoryId: 8,
          day: "2026-05-12",
          mealOrder: 1,
          mealTime: "breakfast",
          timestamp: makeLocalDate(2026, 5, 12, 8, 0).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "local-apple",
          name: "Apple",
          name_en: "Apple",
          name_ar: "تفاح",
          categoryId: 9,
          day: "2026-05-11",
          mealOrder: 2,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 11, 13, 0).toISOString(),
        }),
        // Tier 1 (least frequent in Tier 1: logged 1x at 13:15 as lunch/mealOrder 2)
        makeHistoryEntry({
          foodId: "usda-171477", // Chicken, broilers or fryers, breast, meat only, cooked, roasted
          name: "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
          name_ar: "دجاج، صدر، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-11",
          mealOrder: 2,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 11, 13, 15).toISOString(),
        }),
        // Tier 1 (most frequent in Tier 1: logged 2x at ~13:00 as lunch/mealOrder 2)
        makeHistoryEntry({
          foodId: "usda-171077", // Chicken, broilers or fryers, thigh, meat only, cooked, roasted
          name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_ar: "دجاج، فخذ، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-10",
          mealOrder: 2,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 10, 12, 45).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "usda-171077",
          name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_ar: "دجاج، فخذ، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-09",
          mealOrder: 2,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 9, 13, 10).toISOString(),
        }),
        // Also logged outside Tier 1 (dinner at 20:00) -> MUST NOT duplicate into Tier 3
        makeHistoryEntry({
          foodId: "usda-171077",
          name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
          name_ar: "دجاج، فخذ، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-08",
          mealOrder: 3,
          mealTime: "dinner",
          timestamp: makeLocalDate(2026, 5, 8, 20, 0).toISOString(),
        }),
        // Tier 2 (same ±3h window 14:00, different mealType/mealOrder=3)
        makeHistoryEntry({
          foodId: "usda-171534", // Chicken, broilers or fryers, wing, meat only, cooked, roasted
          name: "Chicken, broilers or fryers, wing, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, wing, meat only, cooked, roasted",
          name_ar: "دجاج، جناح، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-10",
          mealOrder: 3,
          mealTime: "dinner",
          timestamp: makeLocalDate(2026, 5, 10, 14, 0).toISOString(),
        }),
        // Tier 2 (outside ±3h window at 21:00, but same mealOrder=2)
        makeHistoryEntry({
          foodId: "usda-171450", // Chicken, broilers or fryers, drumstick, meat only, cooked, roasted
          name: "Chicken, broilers or fryers, drumstick, meat only, cooked, roasted",
          name_en: "Chicken, broilers or fryers, drumstick, meat only, cooked, roasted",
          name_ar: "دجاج، دبوس، مطبوخ، مشوي",
          categoryId: 5,
          day: "2026-05-07",
          mealOrder: 2,
          timestamp: makeLocalDate(2026, 5, 7, 21, 0).toISOString(),
        }),
        // Tier 3 (outside ±3h window AND different mealOrder/mealTime: 07:30 breakfast)
        makeHistoryEntry({
          foodId: "local-chicken",
          name: "Chicken breast, cooked",
          name_en: "Chicken breast, cooked",
          name_ar: "صدر دجاج مطبوخ",
          categoryId: 5,
          day: "2026-05-06",
          mealOrder: 1,
          mealTime: "breakfast",
          timestamp: makeLocalDate(2026, 5, 6, 7, 30).toISOString(),
        }),
      ];

      writeFoodLogHistory(history);

      const page1 = await fetchFoodSearch({
        searchTerm: "chicken",
        page: 1,
        pageSize: 10,
        language: "en",
        now,
      });

      const page1Ids = page1.data.map((d) => d.id);

      // Unrelated history foods must never appear
      expect(page1Ids).not.toContain("local-oats");
      expect(page1Ids).not.toContain("local-apple");

      // Exact top-to-bottom history tier ordering:
      // Tier 1 (frequency 2x ahead of 1x): usda-171077, usda-171477
      // Tier 2 (±3h ahead of mealOrder-only): usda-171534, usda-171450
      // Tier 3 (other history): local-chicken
      expect(page1Ids.slice(0, 5)).toEqual([
        "usda-171077",
        "usda-171477",
        "usda-171534",
        "usda-171450",
        "local-chicken",
      ]);

      // General catalog results follow after history, with NO duplicates across page 1 and page 2
      expect(page1.data.length).toBe(10);
      expect(page1.hasNextPage).toBe(true);

      const page2 = await fetchFoodSearch({
        searchTerm: "chicken",
        page: 2,
        pageSize: 10,
        language: "en",
        now,
      });
      expect(page2.data.length).toBe(10);

      const allIds = [...page1Ids, ...page2.data.map((d) => d.id)];
      expect(new Set(allIds).size).toBe(allIds.length);
      expect(page2.data.map((d) => d.id)).not.toContain("usda-171077");
      expect(page2.data.map((d) => d.id)).not.toContain("local-chicken");
    });

    it("surfaces history items on looser fuzzy typos and different word order even when catalog returns few or zero matches", async () => {
      const now = makeLocalDate(2026, 5, 12, 13, 0);
      writeFoodLogHistory([
        makeHistoryEntry({
          foodId: "custom-roast-chicken",
          name: "Chicken, roasted",
          name_en: "Chicken, roasted",
          name_ar: "دجاج مشوي",
          categoryId: 5,
          day: "2026-05-11",
          mealOrder: 1,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 11, 13, 0).toISOString(),
        }),
        makeHistoryEntry({
          foodId: "custom-salmon",
          name: "Salmon, grilled",
          name_en: "Salmon, grilled",
          name_ar: "سلمون مشوي",
          categoryId: 15,
          day: "2026-05-11",
          mealOrder: 1,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 11, 13, 0).toISOString(),
        }),
      ]);

      // Misspelled + reversed word order ("rosted chkn") matches custom-roast-chicken, NOT custom-salmon
      const res = await fetchFoodSearch({
        searchTerm: "rosted chkn",
        page: 1,
        pageSize: 10,
        language: "en",
        now,
        mealTime: "lunch",
      });

      expect(res.data.map((d) => d.id)).toContain("custom-roast-chicken");
      expect(res.data[0].id).toBe("custom-roast-chicken");
      expect(res.data.map((d) => d.id)).not.toContain("custom-salmon");
    });

    it("matches Tier 1 using mealTime when provided even if mealOrder differs", () => {
      const now = makeLocalDate(2026, 5, 12, 19, 30);
      const history: FoodLogHistoryEntry[] = [
        // Logged yesterday as "dinner" around 19:30 with mealOrder=3,
        // while today user has logged 0 meals so currentMealOrder=1
        makeHistoryEntry({
          foodId: "local-chicken",
          name: "Chicken breast, cooked",
          name_en: "Chicken breast, cooked",
          name_ar: "صدر دجاج مطبوخ",
          categoryId: 5,
          day: "2026-05-11",
          mealOrder: 3,
          mealTime: "dinner",
          timestamp: makeLocalDate(2026, 5, 11, 19, 45).toISOString(),
        }),
        // Logged yesterday around 19:30 as "lunch" (different mealTime)
        makeHistoryEntry({
          foodId: "usda-171477",
          name: "Chicken, breast, roasted",
          name_en: "Chicken, breast, roasted",
          name_ar: "صدر دجاج مشوي",
          categoryId: 5,
          day: "2026-05-11",
          mealOrder: 1,
          mealTime: "lunch",
          timestamp: makeLocalDate(2026, 5, 11, 19, 30).toISOString(),
        }),
      ];

      const matches = searchFoodHistory({
        searchTerm: "chicken",
        now,
        history,
        mealTime: "dinner",
      });

      expect(matches.map((m) => ({ id: m.food.id, tier: m.tier }))).toEqual([
        { id: "local-chicken", tier: 1 },
        { id: "usda-171477", tier: 2 },
      ]);
    });

    it("respects excludedCategoryIds across both history and general catalog results", async () => {
      const now = makeLocalDate(2026, 5, 12, 9, 0);
      writeFoodLogHistory([
        makeHistoryEntry({
          foodId: "local-apple",
          name: "Apple",
          name_en: "Apple",
          name_ar: "تفاح",
          categoryId: 9,
          day: "2026-05-11",
          mealOrder: 1,
          mealTime: "breakfast",
          timestamp: makeLocalDate(2026, 5, 11, 9, 0).toISOString(),
        }),
      ]);

      const filtered = await fetchFoodSearch({
        searchTerm: "apple",
        page: 1,
        pageSize: 15,
        excludedCategoryIds: [9],
        now,
      });

      expect(filtered.data.every((item) => item.categoryId !== 9)).toBe(true);
      expect(filtered.data.map((d) => d.id)).not.toContain("local-apple");
    });
  });
});

