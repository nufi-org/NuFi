import Storage from "@/src/storage";
import {
  FAVORITES_STORAGE_KEY,
  addFavorite,
  clearFavorites,
  endFavoriteLock,
  favoriteCompositeKey,
  getFavorite,
  getFavoritesRevision,
  inferFoodItemType,
  isFavoriteLocked,
  readFavorites,
  recordFavoriteUsage,
  removeFavorite,
  replaceFavoritesForRestore,
  resetFavoritesMemoryState,
  restoreFavorite,
  setFavoriteTags,
  subscribeFavorites,
  tryBeginFavoriteLock,
  type FavoriteFoodInput,
} from "../index";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error("storage write failed");
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

const food = (id: string, name = id): FavoriteFoodInput => ({
  id,
  name,
  name_en: name,
  name_ar: name,
  energy: 100,
  protein: 5,
  carbohydrate: 12,
  fat: 2,
  categoryId: 1,
});

describe("favorites domain", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    resetFavoritesMemoryState();
  });

  it("keeps food and drink favorites separate even when item ids collide", () => {
    expect(addFavorite("food", food("same-id", "Food")).ok).toBe(true);
    expect(addFavorite("drink", food("same-id", "Drink")).ok).toBe(true);
    expect(favoriteCompositeKey("food", "same-id")).toBe("food:same-id");
    expect(favoriteCompositeKey("drink", "same-id")).toBe("drink:same-id");

    removeFavorite("food", "same-id");
    expect(getFavorite("food", "same-id")).toBeUndefined();
    expect(getFavorite("drink", "same-id")?.name).toBe("Drink");
  });

  it("scopes locks to type:id so unrelated toggles are independent", () => {
    expect(tryBeginFavoriteLock("food", "locked")).toBe(true);
    expect(isFavoriteLocked("food", "locked")).toBe(true);
    expect(isFavoriteLocked("drink", "locked")).toBe(false);
    expect(addFavorite("food", food("locked"))).toMatchObject({
      ok: false,
      locked: true,
    });
    expect(addFavorite("drink", food("locked"))).toEqual(
      expect.objectContaining({ ok: true }),
    );
    endFavoriteLock("food", "locked");
    expect(isFavoriteLocked("food", "locked")).toBe(false);
    expect(addFavorite("food", food("locked")).ok).toBe(true);
  });

  it("preserves usage and tags when updating an existing favorite", () => {
    addFavorite("food", food("oats", "Oats"), { tags: ["staple"] });
    recordFavoriteUsage("food", "oats", 5000);
    const updated = addFavorite("food", { ...food("oats", "Oats new"), energy: 120 });
    expect(updated.ok).toBe(true);
    expect(updated.favorite).toMatchObject({
      name: "Oats new",
      energy: 120,
      usageCount: 1,
      lastUsedAt: 5000,
      tags: ["staple"],
    });
    const tagged = setFavoriteTags("food", "oats", ["quick", "staple", "bogus" as never]);
    expect(tagged.ok).toBe(true);
    expect(getFavorite("food", "oats")?.tags).toEqual(["quick", "staple"]);
  });

  it("supports remove, restore with undo record, and merge-safe vault restore", () => {
    addFavorite("food", food("a"));
    addFavorite("drink", food("b"));
    const removed = removeFavorite("food", "a");
    expect(removed.removed?.key).toBe("food:a");
    expect(restoreFavorite(removed.removed!).ok).toBe(true);
    expect(getFavorite("food", "a")).toBeTruthy();

    const raw = JSON.parse(Storage.getItem(FAVORITES_STORAGE_KEY)!) as {
      version: 1;
      items: unknown[];
    };
    const incoming = [
      ...raw.items,
      {
        itemId: "c",
        type: "food",
        name: "C",
        energy: 10,
        protein: 1,
        carbohydrate: 1,
        fat: 1,
        createdAt: 1,
        updatedAt: 1,
      },
      { itemId: "missing-type", name: "Bad" },
    ];
    const outcome = replaceFavoritesForRestore(incoming as never);
    expect(outcome).toMatchObject({ restored: 1, skipped: 3, failed: 0 });
    expect(getFavorite("food", "c")).toBeTruthy();
  });

  it("sanitizes malformed and legacy stores without throwing or emitting NaN", () => {
    Storage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            itemId: "bad-values",
            itemType: "drink",
            name: "NuFlavored",
            energy: Number.NaN,
            protein: -5,
            carbohydrate: "oops",
            fat: Number.POSITIVE_INFINITY,
            usageCount: Number.NaN,
            lastUsedAt: "never",
            tags: ["quick", "invalid"],
          },
          { itemId: "no-name" },
          null,
          { id: "custom-drink-legacy", name: "Legacy drink", energy: 25 },
        ],
      }),
    );
    const read = readFavorites();
    expect(read.failed).toBe(0);
    const bad = read.items.find((item) => item.itemId === "bad-values");
    expect(bad).toMatchObject({
      type: "drink",
      energy: 0,
      protein: 0,
      carbohydrate: 0,
      fat: 0,
      usageCount: 0,
      tags: ["quick"],
    });
    expect(Number.isFinite(bad!.energy)).toBe(true);
    expect(bad!.lastUsedAt).toBeUndefined();
    expect(read.items.find((item) => item.itemId === "custom-drink-legacy")?.type).toBe(
      "drink",
    );

    Storage.setItem(FAVORITES_STORAGE_KEY, "{not-json");
    expect(() => readFavorites()).not.toThrow();
    expect(readFavorites().failed).toBeGreaterThan(0);
    expect(addFavorite("food", food("x")).ok).toBe(false);
  });

  it("rolls back failed writes and emits revision changes for same-cycle UI sync", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeFavorites(listener);
    const before = getFavoritesRevision();
    addFavorite("food", food("x"));
    expect(getFavoritesRevision()).toBeGreaterThan(before);
    expect(listener).toHaveBeenCalled();

    mockFailSetKeys.add(FAVORITES_STORAGE_KEY);
    const failed = addFavorite("food", food("y"));
    expect(failed).toMatchObject({ ok: false, failed: 1 });
    expect(getFavorite("food", "y")).toBeUndefined();
    const failedRemove = removeFavorite("food", "x");
    expect(failedRemove).toMatchObject({ ok: false, failed: 1 });
    expect(getFavorite("food", "x")).toBeTruthy();
    mockFailSetKeys.clear();

    const revision = getFavoritesRevision();
    clearFavorites();
    expect(getFavoritesRevision()).toBeGreaterThan(revision);
    expect(readFavorites().items).toEqual([]);
    unsubscribe();
  });

  it("infers item types without cross-type ambiguity", () => {
    expect(inferFoodItemType({ id: "local-x", categoryId: 14 })).toBe("drink");
    expect(inferFoodItemType({ id: "local-x", categoryId: 9 })).toBe("food");
    expect(inferFoodItemType({ id: "custom-drink-abc" })).toBe("drink");
    expect(inferFoodItemType({ id: "custom-meal-abc" })).toBe("food");
  });
});
