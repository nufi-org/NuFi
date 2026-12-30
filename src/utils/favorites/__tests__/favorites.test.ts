import Storage from "@/src/storage";
import {
  FAVORITES_STORAGE_KEY,
  addFavorite,
  clearFavorites,
  clearFavoritesDetailed,
  endFavoriteLock,
  favoriteCompositeKey,
  favoriteInputFromFood,
  getFavorite,
  getFavorites,
  getFavoritesRevision,
  inferFoodItemType,
  isFavorite,
  isFavoriteLocked,
  readFavorites,
  recordFavoriteUsage,
  removeFavorite,
  replaceFavoritesForRestore,
  resetFavoritesMemoryState,
  restoreFavorite,
  setFavoriteTags,
  subscribeFavorites,
  toggleFavorite,
  tryBeginFavoriteLock,
  type FavoriteFoodInput,
  type FavoriteRecord,
} from "../index";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();
const mockFailGetKeys = new Set<string>();
const mockFailRemoveKeys = new Set<string>();
const mockRawFailure = {
  get: null as unknown,
  set: null as unknown,
  remove: null as unknown,
};

const mockGetStorageItem = (key: string) => {
  if (mockRawFailure.get !== null) throw mockRawFailure.get;
  if (mockFailGetKeys.has(key)) throw new Error("storage read failed");
  return mockStorageData.get(key);
};

const mockSetStorageItem = (key: string, value: string) => {
  if (mockRawFailure.set !== null) throw mockRawFailure.set;
  if (mockFailSetKeys.has(key)) throw new Error("storage write failed");
  mockStorageData.set(key, value);
};

const mockRemoveStorageItem = (key: string) => {
  if (mockRawFailure.remove !== null) throw mockRawFailure.remove;
  if (mockFailRemoveKeys.has(key)) throw new Error("storage remove failed");
  mockStorageData.delete(key);
};

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockGetStorageItem(key),
    setItem: (key: string, value: string) => mockSetStorageItem(key, value),
    removeItem: (key: string) => mockRemoveStorageItem(key),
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

const drinkFavoriteInput = (): FavoriteFoodInput => ({
  ...food("toggled", "Toggle"),
  aliases: ["t", ""],
  category: "Drinks",
  category_ar: "مشروبات",
  image: "drink.png",
});

const seedNormalizableFavorites = () => {
  Storage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      items: [
        {
          itemId: "custom-meal-lunch",
          name_en: "  Lunch  ",
          name_ar: "غداء",
          source: "catalog",
          aliases: ["  wrap ", "", 4, "lunch"],
          category: "  Meals ",
          category_ar: " وجبات ",
          categoryId: 9,
          image: " img.png ",
          energy: 450,
          protein: 20,
          carbohydrate: 50,
          fat: 15,
          lastUsedAt: 120,
          recipeId: " recipe-1 ",
          usageCount: 2,
          tags: ["staple", "staple", "bad", 3],
          createdAt: 10,
          updatedAt: 100,
        },
        {
          itemId: "custom-meal-lunch",
          name: "Older duplicate",
          updatedAt: 50,
        },
        { id: "legacy-id", type: "food", name_ar: "قديم", name: " ", name_en: "" },
        { itemId: "missing-name", type: "food" },
        { itemId: "unknown-type", type: "other", name: "X" },
        { itemId: "bad-aliases", type: "food", name: "Y", aliases: "not-array" },
        { itemId: "bad-category", type: "food", name: "Z", categoryId: Number.NaN },
        { itemId: "custom-drink-x", name: "Drink", itemType: "other", tags: "none" },
      ],
    }),
  );
};

describe("favorites domain", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    mockFailGetKeys.clear();
    mockFailRemoveKeys.clear();
    mockRawFailure.get = null;
    mockRawFailure.set = null;
    mockRawFailure.remove = null;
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

  it("suppresses corrupt favorites payloads", () => {
    Storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify("not-a-store"));
    expect(readFavorites()).toMatchObject({
      items: [],
      failed: 1,
      error: "corrupt_favorites_store",
    });
    Storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(null));
    expect(readFavorites()).toMatchObject({
      failed: 1,
      error: "corrupt_favorites_store",
    });
  });

  it("normalizes malformed, duplicate, and legacy favorites records", () => {
    seedNormalizableFavorites();

    const read = readFavorites();
    expect(read.failed).toBe(0);
    expect(read.items).toHaveLength(5);
    const lunch = read.items.find((item) => item.itemId === "custom-meal-lunch");
    expect(lunch).toMatchObject({
      key: "food:custom-meal-lunch",
      type: "food",
      source: "custom",
      name: "Lunch",
      name_en: "Lunch",
      name_ar: "غداء",
      aliases: ["wrap", "lunch"],
      category: "Meals",
      category_ar: "وجبات",
      categoryId: 9,
      image: "img.png",
      tags: ["staple"],
      lastUsedAt: 120,
      recipeId: "recipe-1",
      usageCount: 2,
      createdAt: 10,
      updatedAt: 100,
    });
    expect(read.items.find((item) => item.itemId === "legacy-id")).toMatchObject({
      name: "قديم",
      source: "catalog",
      type: "food",
    });
    expect(read.items.find((item) => item.itemId === "bad-aliases")?.aliases).toBeUndefined();
    expect(read.items.find((item) => item.itemId === "bad-category")?.categoryId).toBeUndefined();
    expect(read.items.find((item) => item.itemId === "custom-drink-x")?.type).toBe("drink");
  });

  it("reports storage read failures while loading favorites", () => {
    mockFailGetKeys.add(FAVORITES_STORAGE_KEY);
    expect(readFavorites()).toMatchObject({
      failed: 1,
      error: "storage read failed",
    });
    mockFailGetKeys.delete(FAVORITES_STORAGE_KEY);
    mockRawFailure.get = "plain read failure";
    expect(readFavorites()).toMatchObject({
      failed: 1,
      error: "favorites_read_failed",
    });
    mockRawFailure.get = null;
  });

  it("toggles favorites and handles toggle write failures", () => {
    const drink = drinkFavoriteInput();
    const added = toggleFavorite("drink", drink, {
      source: "custom",
      tags: ["quick"],
      recipeId: "recipe-9",
      now: 111,
    });
    expect(added.ok).toBe(true);
    expect(added.favorite).toMatchObject({
      source: "custom",
      tags: ["quick"],
      recipeId: "recipe-9",
      aliases: ["t"],
      category: "Drinks",
      category_ar: "مشروبات",
      image: "drink.png",
      createdAt: 111,
    });
    expect(isFavorite("drink", "toggled")).toBe(true);
    expect(getFavorites("drink")).toHaveLength(1);
    expect(getFavorites("food")).toHaveLength(0);

    const removed = toggleFavorite("drink", drink);
    expect(removed).toMatchObject({ ok: true, skipped: 0, failed: 0 });
    expect(removed.removed?.itemId).toBe("toggled");
    expect(toggleFavorite("drink", drink).favorite).toBeTruthy();

    mockFailSetKeys.add(FAVORITES_STORAGE_KEY);
    expect(toggleFavorite("drink", drink)).toMatchObject({ ok: false, failed: 1 });
    expect(toggleFavorite("food", food("new"))).toMatchObject({ ok: false, failed: 1 });
    mockFailSetKeys.delete(FAVORITES_STORAGE_KEY);
    mockRawFailure.set = "plain write failure";
    expect(toggleFavorite("food", food("new"))).toMatchObject({
      ok: false,
      failed: 1,
      error: "favorites_write_failed",
    });
    mockRawFailure.set = null;
  });

  it("tracks usage telemetry and reports tag, remove, and clear failures", () => {
    toggleFavorite("drink", drinkFavoriteInput());
    recordFavoriteUsage("drink", "missing", 500);
    recordFavoriteUsage("drink", "toggled", 600);
    expect(getFavorite("drink", "toggled")?.usageCount).toBe(1);

    mockFailSetKeys.add(FAVORITES_STORAGE_KEY);
    expect(setFavoriteTags("drink", "toggled", ["staple"])).toMatchObject({
      ok: false,
      failed: 1,
    });
    mockFailSetKeys.delete(FAVORITES_STORAGE_KEY);
    expect(setFavoriteTags("drink", "missing", ["staple"])).toMatchObject({
      ok: false,
      skipped: 1,
      failed: 0,
    });
    expect(removeFavorite("drink", "missing")).toMatchObject({
      ok: true,
      skipped: 1,
    });

    expect(clearFavoritesDetailed()).toMatchObject({ deleted: 1, failed: 0 });
    expect(clearFavoritesDetailed()).toMatchObject({ deleted: 1, failed: 0 });
    mockFailRemoveKeys.add(FAVORITES_STORAGE_KEY);
    expect(clearFavoritesDetailed()).toMatchObject({
      deleted: 0,
      failed: 1,
      error: "storage remove failed",
    });
    mockFailRemoveKeys.delete(FAVORITES_STORAGE_KEY);
    mockRawFailure.remove = "plain remove failure";
    expect(clearFavoritesDetailed()).toMatchObject({
      deleted: 0,
      failed: 1,
      error: "favorites_clear_failed",
    });
    mockRawFailure.remove = null;
  });

  it("reports restore and record failures and ignores failing listeners", () => {
    const goodListener = jest.fn();
    const badListener = jest.fn(() => {
      throw new Error("listener failed");
    });
    const unsubscribeGood = subscribeFavorites(goodListener);
    const unsubscribeBad = subscribeFavorites(badListener);
    try {
      addFavorite("food", food("listener"));
      expect(goodListener).toHaveBeenCalled();
      expect(badListener).toHaveBeenCalled();
    } finally {
      unsubscribeGood();
      unsubscribeBad();
    }

    Storage.setItem(FAVORITES_STORAGE_KEY, "{bad");
    expect(addFavorite("food", food("a"))).toMatchObject({ ok: false, failed: 1 });
    expect(removeFavorite("food", "a")).toMatchObject({ ok: false, failed: 1 });
    expect(restoreFavorite({} as FavoriteRecord)).toMatchObject({
      ok: false,
      failed: 1,
    });
    expect(setFavoriteTags("food", "a", ["quick"])).toMatchObject({
      ok: false,
      failed: 1,
    });
    expect(replaceFavoritesForRestore([])).toMatchObject({
      restored: 0,
      skipped: 0,
      failed: 1,
    });

    mockStorageData.clear();
    const invalid = restoreFavorite({
      itemId: "invalid",
      type: "food",
      name: "",
    } as unknown as FavoriteRecord);
    expect(invalid).toMatchObject({
      ok: false,
      skipped: 1,
      failed: 0,
      error: "invalid_favorite_record",
    });

    addFavorite("food", food("existing"));
    expect(replaceFavoritesForRestore([] as FavoriteRecord[])).toEqual({
      restored: 0,
      skipped: 0,
      failed: 0,
    });
    const newRecord = {
      itemId: "incoming",
      type: "food",
      name: "Incoming",
      energy: 1,
      protein: 1,
      carbohydrate: 1,
      fat: 1,
      createdAt: 1,
      updatedAt: 1,
    } as FavoriteRecord;
    mockFailSetKeys.add(FAVORITES_STORAGE_KEY);
    expect(replaceFavoritesForRestore([newRecord])).toMatchObject({
      restored: 0,
      skipped: 0,
      failed: 1,
    });
    mockFailSetKeys.delete(FAVORITES_STORAGE_KEY);
  });

  it("maps food inputs and item types with safe fallbacks", () => {
    expect(inferFoodItemType({ id: "x", itemType: "drink" })).toBe("drink");
    expect(inferFoodItemType({ id: "x", itemType: "food" })).toBe("food");
    expect(inferFoodItemType({ id: "x", category_id: 14 })).toBe("drink");

    expect(
      favoriteInputFromFood(
        {
          id: "fallback-id",
          name_ar: "اسم",
          energy: 50,
          protein: 3,
          carbohydrate: 4,
          fat: 1,
          category_id: 5,
          category_description: "Desc",
          category_ar: "وصف",
          aliases: ["a"],
          image: "i.png",
        },
        "Fallback",
      ),
    ).toEqual({
      id: "fallback-id",
      name: "اسم",
      name_en: undefined,
      name_ar: "اسم",
      aliases: ["a"],
      energy: 50,
      protein: 3,
      carbohydrate: 4,
      fat: 1,
      categoryId: 5,
      category: "Desc",
      category_ar: "وصف",
      image: "i.png",
    });
    expect(favoriteInputFromFood({ id: "only-id" }, "Fallback")).toMatchObject({
      id: "only-id",
      name: "Fallback",
      energy: 0,
      protein: 0,
      carbohydrate: 0,
      fat: 0,
    });
    expect(favoriteInputFromFood({ id: "bare" })).toMatchObject({
      id: "bare",
      name: "bare",
    });
  });
});
