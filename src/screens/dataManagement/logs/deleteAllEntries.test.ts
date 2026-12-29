import type { User } from "@/src/query/hooks/userStorage";
import type { VaultReport } from "../types";
import { deleteAllEntriesToVault } from "./deleteAllEntries";

const mockStorageData = new Map<string, string>();
const mockFailGetKeys = new Set<string>();
const mockFailSetKeys = new Set<string>();
const mockPrepare = jest.fn();
const mockWriteHistory = jest.fn();
const mockReadUser = jest.fn();
const mockReadLocalUsers = jest.fn();
const mockReadFavorites = jest.fn();
const mockClearFavorites = jest.fn();
const mockReadRecipes = jest.fn();
const mockClearRecipes = jest.fn();
const mockWriteVaultBatch = jest.fn();
const mockCapVaultPayload = jest.fn();
const mockCountVaultPayloadEntries = jest.fn();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailGetKeys.has(key)) throw new Error(`read ${key}`);
      return mockStorageData.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error(`write ${key}`);
      mockStorageData.set(key, value);
    },
  },
}));

jest.mock("@/src/query/hooks/userStorage", () => ({
  readUser: () => mockReadUser(),
  readLocalUserList: () => mockReadLocalUsers(),
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: jest.fn(),
    invalidateQueries: jest.fn(),
  },
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  FOOD_LOG_HISTORY_STORAGE_KEY: "FOOD_LOG_HISTORY",
  writeFoodLogHistory: (...args: unknown[]) => mockWriteHistory(...args),
}));

jest.mock("@/src/utils/favorites", () => ({
  readFavorites: () => mockReadFavorites(),
  clearFavoritesDetailed: () => mockClearFavorites(),
}));

jest.mock("@/src/utils/customRecipes", () => ({
  readCustomRecipes: () => mockReadRecipes(),
  clearCustomRecipesDetailed: () => mockClearRecipes(),
}));

jest.mock("../raceGuard", () => ({
  prepareForDataMutation: () => mockPrepare(),
}));

jest.mock("../vault", () => ({
  capVaultPayload: (...args: unknown[]) => mockCapVaultPayload(...args),
  countVaultPayloadEntries: (...args: unknown[]) =>
    mockCountVaultPayloadEntries(...args),
  writeVaultBatch: (...args: unknown[]) => mockWriteVaultBatch(...args),
}));

const weight = (id: string) => ({
  id,
  createdAt: "2026-03-01T12:00:00.000Z",
  oldWeight: 81,
  newWeight: 80,
});

const user = (email: string, weightHistory: unknown[]): User =>
  ({
    email,
    weightHistory,
  }) as unknown as User;

const written: VaultReport = {
  status: "written",
  batchId: "batch-1",
  writtenEntries: 1,
  skippedEntries: 0,
};

const countPayload = (payload: Record<string, unknown[] | undefined>): number =>
  Object.values(payload).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0,
  );

describe("deleteAllEntriesToVault", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailGetKeys.clear();
    mockFailSetKeys.clear();
    jest.clearAllMocks();
    mockReadUser.mockReturnValue(undefined);
    mockReadLocalUsers.mockReturnValue([]);
    mockReadFavorites.mockReturnValue({ items: [], failed: 0 });
    mockClearFavorites.mockReturnValue({ deleted: 1, failed: 0 });
    mockReadRecipes.mockReturnValue({ recipes: [], failed: 0 });
    mockClearRecipes.mockReturnValue({ deleted: 1, failed: 0 });
    mockCapVaultPayload.mockImplementation((payload) => ({
      payload,
      skipped: 0,
    }));
    mockCountVaultPayloadEntries.mockImplementation(countPayload);
    mockWriteVaultBatch.mockReturnValue({ report: written });
  });

  it("returns an empty outcome when all stores are empty", () => {
    expect(deleteAllEntriesToVault({ now: 10 })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 0,
    });
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
  });

  it("surfaces read failures across stores and skips weight reads", () => {
    mockStorageData.set("MEALS", "not-json");
    mockStorageData.set("WATER_INTAKES", "{}");
    mockStorageData.set("FOOD_LOG_HISTORY", "[");
    mockReadFavorites.mockReturnValue({
      items: [],
      failed: 1,
      error: "corrupt_favorites_store",
    });
    mockReadRecipes.mockReturnValue({
      recipes: [],
      failed: 1,
      error: "corrupt_custom_recipes_store",
    });

    const outcome = deleteAllEntriesToVault({ now: 10 });
    expect(outcome.failed).toBe(5);
    expect(outcome.errors).toHaveLength(5);
    expect(outcome.errors).toEqual(
      expect.arrayContaining([
        "invalid_array_payload",
        "corrupt_favorites_store",
        "corrupt_custom_recipes_store",
      ]),
    );
    expect(mockReadUser).not.toHaveBeenCalled();
  });

  it("surfaces user read failures with fallback errors", () => {
    mockStorageData.set("MEALS", JSON.stringify([{ id: "m1" }]));
    mockReadUser.mockImplementation(() => {
      throw "user read failed";
    });

    expect(deleteAllEntriesToVault({ now: 10 })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["user_read_failed"],
    });
  });

  it("permanently deletes every collection with fallback behavior", () => {
    const meals = Array.from({ length: 3 }, (_, index) => ({
      id: `m${index + 1}`,
    }));
    const water = [{ id: "w1", createdAt: "t", ml: 100 }];
    const history = Array.from({ length: 405 }, (_, index) => ({
      foodId: `f${index}`,
      timestamp: "t",
      mealOrder: index,
    }));
    mockStorageData.set("MEALS", JSON.stringify(meals));
    mockStorageData.set("WATER_INTAKES", JSON.stringify(water));
    mockStorageData.set("FOOD_LOG_HISTORY", JSON.stringify(history));
    mockReadFavorites.mockReturnValue({
      items: [{ id: "fav1" }, { id: "fav2" }],
      failed: 0,
    });
    mockReadRecipes.mockReturnValue({
      recipes: [{ id: "r1" }],
      failed: 0,
    });
    mockReadUser.mockReturnValue(user("User@Example.com", [weight("wt1")]));
    mockReadLocalUsers.mockReturnValue([
      user(" user@example.com ", [weight("wt1"), weight("wt2")]),
    ]);

    const outcome = deleteAllEntriesToVault({ permanent: true, now: 10 });
    expect(outcome).toEqual({
      deleted: 414,
      skipped: 0,
      failed: 0,
      vault: undefined,
    });
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    expect(mockWriteHistory).toHaveBeenCalledWith(expect.any(Array));
    expect((mockWriteHistory.mock.calls[0][0] as unknown[]).length).toBe(0);
    expect(mockClearFavorites).toHaveBeenCalledTimes(1);
    expect(mockClearRecipes).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockStorageData.get("MEALS") ?? "[]")).toEqual([]);
    expect(JSON.parse(mockStorageData.get("WATER_INTAKES") ?? "[]")).toEqual([]);
    const storedUser = JSON.parse(mockStorageData.get("USER") ?? "{}") as User;
    expect(storedUser.weightHistory).toEqual([]);
    const storedLocals = JSON.parse(
      mockStorageData.get("LOCAL_USERS") ?? "[]",
    ) as User[];
    expect(storedLocals[0].weightHistory).toEqual([]);
  });

  it("keeps the latest history slice when deleting from oversized history", () => {
    const history = Array.from({ length: 405 }, (_, index) => ({
      foodId: `f${index}`,
      timestamp: "t",
      mealOrder: index,
    }));
    mockStorageData.set("FOOD_LOG_HISTORY", JSON.stringify(history.slice(0, 404)));
    mockStorageData.set("MEALS", JSON.stringify([{ id: "m1" }]));
    mockCapVaultPayload.mockImplementationOnce((payload) => ({
      payload: {
        ...payload,
        foodLogHistory: payload.foodLogHistory.slice(0, 3),
      },
      skipped: 1,
    }));
    const outcome = deleteAllEntriesToVault({ now: 10 });
    expect(outcome.deleted).toBe(4);
    expect(outcome.skipped).toBe(1);
    expect((mockWriteHistory.mock.calls[0][0] as unknown[]).length).toBe(400);
  });

  it("keeps all entries intact when vault staging fails", () => {
    mockStorageData.set("MEALS", JSON.stringify([{ id: "m1" }]));
    const failed: VaultReport = { status: "failed", error: "vault_full" };
    mockWriteVaultBatch.mockReturnValueOnce({ report: failed });

    expect(deleteAllEntriesToVault({ now: 50 })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: failed,
      errors: ["vault_full"],
    });
    expect(JSON.parse(mockStorageData.get("MEALS") ?? "[]")).toHaveLength(1);
  });

  it("stages all payload fields with context tags and metadata", () => {
    mockStorageData.set("MEALS", JSON.stringify([{ id: "m1" }]));
    mockStorageData.set(
      "WATER_INTAKES",
      JSON.stringify([{ id: "w1", createdAt: "t", ml: 100 }]),
    );
    mockStorageData.set(
      "FOOD_LOG_HISTORY",
      JSON.stringify([{ foodId: "f1", timestamp: "t", mealOrder: 0 }]),
    );
    mockReadFavorites.mockReturnValue({ items: [{ id: "fav1" }], failed: 0 });
    mockReadRecipes.mockReturnValue({ recipes: [{ id: "r1" }], failed: 0 });
    mockReadUser.mockReturnValue(user("user@example.com", [weight("wt1")]));
    mockCapVaultPayload.mockImplementationOnce((payload) => ({
      payload,
      skipped: 2,
    }));

    const outcome = deleteAllEntriesToVault({ now: 77 });
    expect(outcome).toMatchObject({
      deleted: 6,
      skipped: 2,
      failed: 0,
      vault: written,
    });
    expect(mockWriteVaultBatch).toHaveBeenCalledWith({
      scope: "allEntries",
      payload: expect.any(Object),
      metadata: {
        labelKey: "dataLayout.vaultScope.allEntries",
        contextTags: [
          "meals",
          "waterIntakes",
          "foodLogHistory",
          "weightHistories",
          "favorites",
          "customRecipes",
        ],
        itemTypes: ["meal", "water", "history", "weight", "favorite", "recipe"],
      },
      now: 77,
    });
  });

  it("collects write and clear failures from every managed store", () => {
    mockStorageData.set("MEALS", JSON.stringify([{ id: "m1" }]));
    mockStorageData.set(
      "WATER_INTAKES",
      JSON.stringify([{ id: "w1", createdAt: "t", ml: 100 }]),
    );
    mockStorageData.set(
      "FOOD_LOG_HISTORY",
      JSON.stringify([{ foodId: "f1", timestamp: "t", mealOrder: 0 }]),
    );
    mockReadFavorites.mockReturnValue({ items: [{ id: "fav1" }], failed: 0 });
    mockReadRecipes.mockReturnValue({ recipes: [{ id: "r1" }], failed: 0 });
    mockReadUser.mockReturnValue(user("user@example.com", [weight("wt1")]));
    mockFailSetKeys.add("MEALS");
    mockFailSetKeys.add("WATER_INTAKES");
    mockFailSetKeys.add("USER");
    mockWriteHistory.mockImplementationOnce(() => {
      throw new Error("history boom");
    });
    mockClearFavorites.mockReturnValueOnce({
      deleted: 0,
      failed: 1,
      error: "fav clear failed",
    });
    mockClearRecipes.mockReturnValueOnce({ deleted: 0, failed: 1 });

    const outcome = deleteAllEntriesToVault({ permanent: true, now: 10 });
    expect(outcome.deleted).toBe(0);
    expect(outcome.failed).toBe(6);
    expect(outcome.errors).toEqual([
      "write MEALS",
      "write WATER_INTAKES",
      "history boom",
      "write USER",
      "fav clear failed",
      "custom_recipes_clear_failed",
    ]);
  });

  it("skips partial managed clears when only part of a collection is deleted", () => {
    mockReadFavorites.mockReturnValue({
      items: [{ id: "fav1" }, { id: "fav2" }],
      failed: 0,
    });
    mockReadRecipes.mockReturnValue({
      recipes: [{ id: "r1" }, { id: "r2" }],
      failed: 0,
    });
    mockCountVaultPayloadEntries.mockReturnValueOnce(2);
    mockCapVaultPayload.mockImplementationOnce((payload) => ({
      payload: {
        ...payload,
        favorites: payload.favorites.slice(0, 1),
        customRecipes: payload.customRecipes.slice(0, 1),
      },
      skipped: 2,
    }));

    const outcome = deleteAllEntriesToVault({ now: 10 });
    expect(outcome.deleted).toBe(0);
    expect(outcome.skipped).toBe(2);
    expect(mockClearFavorites).not.toHaveBeenCalled();
    expect(mockClearRecipes).not.toHaveBeenCalled();
  });
});
