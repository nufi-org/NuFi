import type {
  FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import { MealTime } from "@/src/screens/home/types";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import type { FavoriteRecord } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import type { VaultPayload } from "../types";
import { createRestoreState } from "./restoreState";
import {
  mergeByKey,
  restoreCustomRecipes,
  restoreFavorites,
  restorePayloadCollection,
} from "./restoreCollections";

const mockData = new Map<string, string>();
const mockFailReads = new Set<string>();
const mockFailWrites = new Set<string>();
const mockWriteHistory = jest.fn();
const mockReplaceFavorites = jest.fn();
const mockReplaceRecipes = jest.fn();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailReads.has(key)) throw new Error(`read ${key}`);
      return mockData.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (mockFailWrites.has(key)) throw new Error(`write ${key}`);
      mockData.set(key, value);
    },
  },
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  FOOD_LOG_HISTORY_STORAGE_KEY: "FOOD_LOG_HISTORY",
  writeFoodLogHistory: (...args: unknown[]) => mockWriteHistory(...args),
}));

jest.mock("@/src/utils/favorites", () => ({
  replaceFavoritesForRestore: (...args: unknown[]) =>
    mockReplaceFavorites(...args),
}));

jest.mock("@/src/utils/customRecipes", () => ({
  replaceCustomRecipesForRestore: (...args: unknown[]) =>
    mockReplaceRecipes(...args),
}));

const meal = (id: string, overrides: Partial<StoredMeal> = {}): StoredMeal =>
  ({ id, createdAt: "t", mealTime: MealTime.Lunch, day: "2026-03-01", ...overrides }) as unknown as StoredMeal;

const history = (foodId: string, timestamp = "t", mealOrder = 0): FoodLogHistoryEntry =>
  ({ foodId, timestamp, mealOrder }) as unknown as FoodLogHistoryEntry;

describe("restoreCollections", () => {
  beforeEach(() => {
    mockData.clear();
    mockFailReads.clear();
    mockFailWrites.clear();
    jest.clearAllMocks();
  });

  it("merges incoming items by key, skipping duplicates and missing lists", () => {
    const active = [{ id: "a" }, { id: "b" }];
    const getKey = (item: { id: string }) => item.id;

    expect(mergeByKey(active, undefined, getKey)).toEqual({
      merged: active,
      added: 0,
      skipped: 0,
    });
    expect(mergeByKey(active, [], getKey)).toEqual({
      merged: active,
      added: 0,
      skipped: 0,
    });
    expect(
      mergeByKey(active, [{ id: "b" }, { id: "c" }, { id: "c" }, { id: "d" }], getKey),
    ).toEqual({
      merged: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
      added: 2,
      skipped: 2,
    });
  });

  it("restores meals with id and legacy timestamp keys", () => {
    mockData.set(
      "MEALS",
      JSON.stringify([
        meal("m1"),
        { ...meal("", { createdAt: "t1", mealTime: MealTime.Lunch, day: "2026-03-01" }), id: "" },
      ]),
    );
    const state = createRestoreState();
    const payload: VaultPayload = {
      meals: [
        meal("m1"),
        meal("m2"),
        { ...meal("", { createdAt: "t1", mealTime: MealTime.Lunch, day: "2026-03-01" }), id: "" },
        { ...meal("", { createdAt: "t2", mealTime: MealTime.Dinner }), id: "", day: undefined },
      ],
    };

    restorePayloadCollection(payload, state, "meals");
    expect(state).toEqual({ restored: 2, skipped: 2, failed: 0, errors: [] });
    const stored = JSON.parse(mockData.get("MEALS") ?? "[]") as StoredMeal[];
    expect(stored).toHaveLength(4);
  });

  it("skips writes when all incoming items are duplicates or incoming is empty", () => {
    mockData.set("MEALS", JSON.stringify([meal("m1")]));
    const state = createRestoreState();
    restorePayloadCollection({}, state, "meals");
    restorePayloadCollection({ meals: [meal("m1")] }, state, "meals");
    expect(state).toEqual({ restored: 0, skipped: 1, failed: 0, errors: [] });
    expect(JSON.parse(mockData.get("MEALS") ?? "[]")).toHaveLength(1);
  });

  it("records read and write failures with fallbacks", () => {
    const state = createRestoreState();
    mockFailReads.add("WATER_INTAKES");
    restorePayloadCollection(
      { waterIntakes: [{ id: "w1", createdAt: "t", ml: 100 }] },
      state,
      "waterIntakes",
    );
    expect(state).toEqual({
      restored: 0,
      skipped: 0,
      failed: 1,
      errors: ["read WATER_INTAKES"],
    });

    const writeState = createRestoreState();
    mockFailWrites.add("MEALS");
    restorePayloadCollection({ meals: [meal("m1")] }, writeState, "meals");
    expect(writeState).toEqual({
      restored: 0,
      skipped: 0,
      failed: 1,
      errors: ["write MEALS"],
    });
  });

  it("restores water intakes with legacy keys and history via writer", () => {
    mockData.set("WATER_INTAKES", JSON.stringify([]));
    const state = createRestoreState();
    restorePayloadCollection(
      {
        waterIntakes: [
          { id: "w1", createdAt: "t", ml: 100 },
          { createdAt: "t2", ml: 200, day: "2026-03-02" },
          { createdAt: "t3", ml: 300 },
        ],
      },
      state,
      "waterIntakes",
    );
    expect(state.restored).toBe(3);

    mockWriteHistory.mockImplementationOnce(() => {
      throw new Error("history write failed");
    });
    const historyState = createRestoreState();
    restorePayloadCollection(
      { foodLogHistory: [history("f1")] },
      historyState,
      "foodLogHistory",
    );
    expect(historyState).toEqual({
      restored: 0,
      skipped: 0,
      failed: 1,
      errors: ["history write failed"],
    });
  });

  it("writes history entries and skips duplicate history keys", () => {
    mockData.set("FOOD_LOG_HISTORY", JSON.stringify([history("f1", "t", 0)]));
    const state = createRestoreState();
    restorePayloadCollection(
      {
        foodLogHistory: [
          history("f1", "t", 0),
          history("f2", "t", 1),
        ],
      },
      state,
      "foodLogHistory",
    );
    expect(state).toEqual({ restored: 1, skipped: 1, failed: 0, errors: [] });
    expect(mockWriteHistory).toHaveBeenCalledWith([
      history("f1", "t", 0),
      history("f2", "t", 1),
    ]);
  });

  it("restores favorites and recipes from external results and catches throws", () => {
    const state = createRestoreState();
    restoreFavorites({}, state);
    restoreCustomRecipes({ customRecipes: [] }, state);
    expect(mockReplaceFavorites).not.toHaveBeenCalled();

    mockReplaceFavorites.mockReturnValueOnce({
      restored: 2,
      skipped: 1,
      failed: 1,
      error: "favorites_partial",
    });
    restoreFavorites({ favorites: [{ id: "fav" } as unknown as FavoriteRecord] }, state);
    expect(state).toEqual({
      restored: 2,
      skipped: 1,
      failed: 1,
      errors: ["favorites_partial"],
    });

    mockReplaceRecipes.mockReturnValueOnce({ restored: 1, skipped: 0, failed: 0 });
    restoreCustomRecipes(
      { customRecipes: [{ id: "recipe" } as CustomRecipe] },
      state,
    );
    expect(state).toEqual({
      restored: 3,
      skipped: 1,
      failed: 1,
      errors: ["favorites_partial"],
    });

    mockReplaceRecipes.mockImplementationOnce(() => {
      throw new Error("recipe boom");
    });
    const thrown = createRestoreState();
    restoreCustomRecipes(
      { customRecipes: [{ id: "recipe" } as CustomRecipe] },
      thrown,
    );
    expect(thrown).toEqual({
      restored: 0,
      skipped: 0,
      failed: 1,
      errors: ["recipe boom"],
    });

    mockReplaceRecipes.mockImplementationOnce(() => {
      throw "not-an-error";
    });
    const fallback = createRestoreState();
    restoreCustomRecipes(
      { customRecipes: [{ id: "recipe" } as CustomRecipe] },
      fallback,
    );
    expect(fallback).toEqual({
      restored: 0,
      skipped: 0,
      failed: 1,
      errors: ["custom_recipes_restore_failed"],
    });
  });
});
