import {
  FAVORITE_BOOST,
  FAVORITE_RELEVANCE_FLOOR,
  buildFoodSearchIndex,
  queryFoodSearchIndex,
  type SearchableFoodInput,
} from "../../foodSearchEngine";

const baseFood = (
  id: string,
  name: string,
  overrides: Partial<SearchableFoodInput> = {},
): SearchableFoodInput => ({
  id,
  categoryId: 5,
  name_en: name,
  name_ar: name,
  aliases: [],
  energy: 100,
  protein: 10,
  carbohydrate: 10,
  fat: 2,
  source: "foundation",
  priority: 0,
  ...overrides,
});

describe("favorite-aware search ranking", () => {
  it("applies favorite boost only after the relevance floor", () => {
    expect(FAVORITE_RELEVANCE_FLOOR).toBeGreaterThan(0);
    const index = buildFoodSearchIndex([
      baseFood("low", "Protein Bar", { priority: -5000 }),
      baseFood("normal", "Protein Bar", { priority: 0 }),
    ]);
    const withoutFavorites = queryFoodSearchIndex(index, "protein bar", {
      pageSize: 10,
    });
    const withFavorites = queryFoodSearchIndex(index, "protein bar", {
      pageSize: 10,
      favoriteKeys: ["food:low"],
      favoriteSignals: { "food:low": { usageCount: 8, lastUsedAtMs: 1000 } },
    });
    const lowWithout = withoutFavorites.data.find((item) => item.id === "low");
    const lowWith = withFavorites.data.find((item) => item.id === "low");
    expect(lowWith?.score).toBe(lowWithout?.score);
    expect(lowWith!.score).toBeLessThan(FAVORITE_RELEVANCE_FLOOR);

    const highIndex = buildFoodSearchIndex([
      baseFood("fav", "Chicken Breast", { priority: 0 }),
      baseFood("other", "Chicken Breast", { priority: 0 }),
    ]);
    const ranked = queryFoodSearchIndex(highIndex, "chicken breast", {
      pageSize: 10,
      favoriteKeys: ["food:fav"],
      favoriteSignals: { "food:fav": {} },
    });
    expect(ranked.data[0]?.id).toBe("fav");
    const noFav = queryFoodSearchIndex(highIndex, "chicken breast", {
      pageSize: 10,
    });
    const favNoSignal = ranked.data.find((item) => item.id === "fav")!;
    const other = ranked.data.find((item) => item.id === "other")!;
    expect(favNoSignal.score - other.score).toBeCloseTo(
      FAVORITE_BOOST.base,
      5,
    );
    expect(noFav.data.find((item) => item.id === "fav")?.score).toBeCloseTo(
      other.score,
      5,
    );
  });

  it("balances usage and recency relatively within the matching type only", () => {
    const index = buildFoodSearchIndex([
      baseFood("chicken-a", "Chicken A"),
      baseFood("chicken-b", "Chicken B"),
      baseFood("chicken-drink", "Chicken Drink", { categoryId: 14 }),
    ]);
    const query = (favoriteSignals: Record<string, { usageCount?: number; lastUsedAtMs?: number }>) =>
      queryFoodSearchIndex(index, "chicken", {
        itemType: "food",
        pageSize: 10,
        favoriteKeys: ["food:chicken-a", "food:chicken-b", "drink:chicken-drink"],
        favoriteSignals,
      }).data;

    const ranked = query({
      "food:chicken-a": { usageCount: 10, lastUsedAtMs: 5_000_000 },
      "food:chicken-b": { usageCount: 1, lastUsedAtMs: 1_000 },
    });
    expect(ranked.map((item) => item.id)).toEqual(["chicken-a", "chicken-b"]);
    expect(ranked.some((item) => item.id === "chicken-drink")).toBe(false);

    const scoreA = ranked.find((item) => item.id === "chicken-a")!.score;
    const scoreB = ranked.find((item) => item.id === "chicken-b")!.score;
    expect(scoreA - scoreB).toBeCloseTo(
      FAVORITE_BOOST.usage * 0.9 + FAVORITE_BOOST.recency * 0.9998,
      5,
    );

    const withHugeDrinkSignal = query({
      "food:chicken-a": { usageCount: 10, lastUsedAtMs: 5_000_000 },
      "food:chicken-b": { usageCount: 1, lastUsedAtMs: 1_000 },
      "drink:chicken-drink": { usageCount: 1_000_000, lastUsedAtMs: 9_999_999_999 },
    });
    expect(
      withHugeDrinkSignal.find((item) => item.id === "chicken-a")!.score,
    ).toBeCloseTo(scoreA, 5);
    expect(
      withHugeDrinkSignal.find((item) => item.id === "chicken-b")!.score,
    ).toBeCloseTo(scoreB, 5);

    const zeroSignal = query({});
    expect(zeroSignal.find((item) => item.id === "chicken-a")!.score).toBeCloseTo(
      zeroSignal.find((item) => item.id === "chicken-b")!.score,
      5,
    );
  });

  it("never boosts across types or falls back to another type when results are empty", () => {
    const index = buildFoodSearchIndex([
      baseFood("apple", "Apple", { categoryId: 9 }),
      baseFood("apple-drink", "Apple Juice", { categoryId: 14 }),
      baseFood("only-drink", "Cola Zero", { categoryId: 14 }),
    ]);

    const foodOnly = queryFoodSearchIndex(index, "apple", {
      itemType: "food",
      pageSize: 10,
      favoriteKeys: ["drink:apple-drink", "drink:apple"],
      favoriteSignals: {
        "drink:apple-drink": { usageCount: 50, lastUsedAtMs: 9_999 },
        "drink:apple": { usageCount: 50, lastUsedAtMs: 9_999 },
      },
    });
    expect(foodOnly.data.map((item) => item.id)).toEqual(["apple"]);
    const baseline = queryFoodSearchIndex(index, "apple", {
      itemType: "food",
      pageSize: 10,
    });
    expect(foodOnly.data[0]?.score).toBe(baseline.data[0]?.score);

    const emptyFoodSearch = queryFoodSearchIndex(index, "cola", {
      itemType: "food",
      pageSize: 10,
      favoriteKeys: ["drink:only-drink"],
      favoriteSignals: { "drink:only-drink": { usageCount: 20, lastUsedAtMs: 9_999 } },
    });
    expect(emptyFoodSearch.data).toEqual([]);
    expect(emptyFoodSearch.total).toBe(0);

    const emptyBrowse = queryFoodSearchIndex(index, "", {
      itemType: "drink",
      categoryId: 5,
      pageSize: 10,
      favoriteKeys: ["food:apple"],
      favoriteSignals: { "food:apple": { usageCount: 20, lastUsedAtMs: 9_999 } },
    });
    expect(emptyBrowse.data).toEqual([]);

    const drinkSearch = queryFoodSearchIndex(index, "apple", {
      itemType: "drink",
      pageSize: 10,
      favoriteKeys: ["drink:apple-drink"],
      favoriteSignals: { "drink:apple-drink": { usageCount: 2, lastUsedAtMs: 100 } },
    });
    expect(drinkSearch.data.map((item) => item.id)).toEqual(["apple-drink"]);
  });
});
