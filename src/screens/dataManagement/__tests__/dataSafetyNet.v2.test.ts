import Storage from "@/src/storage";
import { MealTime } from "@/src/screens/home/types";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import {
  addFavorite,
  getFavoritesRevision,
  readFavorites,
  resetFavoritesMemoryState,
} from "@/src/utils/favorites";
import {
  createCustomRecipe,
  getCustomRecipesRevision,
  readCustomRecipes,
  resetCustomRecipesMemoryState,
} from "@/src/utils/customRecipes";
import {
  deleteAllEntriesToVault,
  deleteFoodLogSelection,
  previewFoodLogCleanup,
  restoreVaultBatchById,
} from "../logsManager";
import {
  MAX_VAULT_COMPRESSED_BYTES,
  VAULT_STORAGE_KEY,
  VAULT_TTL_MS,
  getVaultSummary,
  readVaultBatchPayload,
  readVaultStore,
  writeVaultBatch,
} from "../vault";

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

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: jest.fn(),
    invalidateQueries: jest.fn(),
    clear: jest.fn(),
  },
}));

jest.mock("../raceGuard", () => ({
  prepareForDataMutation: jest.fn(),
  invalidateQueriesAfterMutation: jest.fn(),
}));

jest.mock("@/src/utils/usda/usdaAssetAndChunkLoader", () => ({
  getCachedUsdaSearchEntry: () => undefined,
  resetUsdaDatabaseCache: jest.fn(),
}));

jest.mock("@/src/utils/usda/usdaSearchAndHydration", () => ({
  getUsdaFoodDetails: jest.fn().mockResolvedValue(null),
}));

const meal = (id: string, day: string, label = "meal"): StoredMeal => ({
  id,
  mealTime: MealTime.Breakfast,
  createdAt: `${day}T08:00:00.000Z`,
  consumedAt: `${day}T08:00:00.000Z`,
  day,
  food: [
    {
      id: `food-${label}`,
      name: `Food ${label}`,
      energy: 250,
      protein: 12,
      carbohydrate: 30,
      fat: 8,
      quantity: 1,
    } as unknown as StoredMeal["food"][number],
  ],
});

const parseMeals = () =>
  JSON.parse(Storage.getItem("MEALS") ?? "[]") as { id: string }[];


function recoverCorruptedVaultStores() {
    Storage.setItem(VAULT_STORAGE_KEY, "{not-json");
    expect(() => readVaultStore()).not.toThrow();
    expect(readVaultStore()).toMatchObject({ failed: 1 });
    expect(getVaultSummary(1_800_000_000_000)).toMatchObject({
      batchCount: 0,
      failed: 1,
    });
    const recovered = writeVaultBatch({
      scope: "foodLog",
      payload: { meals: [meal("after-corrupt", "2026-12-24")] },
      now: 1_800_000_000_000,
    });
    expect(recovered.report.status).toBe("written");
    expect(getVaultSummary(1_800_000_000_000).batchCount).toBe(1);

    const store = JSON.parse(Storage.getItem(VAULT_STORAGE_KEY)!) as {
      version: 1;
      batches: unknown[];
    };
    const storedPayload = store.batches[0] as Record<string, unknown>;
    store.batches.push(
      { id: "bad-no-payload", scope: "foodLog" },
      {
        ...storedPayload,
        id: "expired-batch",
        expiresAt: 1,
      },
      {
        ...storedPayload,
        id: "oversized-batch",
        compressedBytes: MAX_VAULT_COMPRESSED_BYTES + 10,
      },
    );
    Storage.setItem(VAULT_STORAGE_KEY, JSON.stringify(store));
    expect(readVaultStore().store.batches).toHaveLength(3);
    expect(readVaultStore().failed).toBe(1);
    const recoveredAgain = writeVaultBatch({
      scope: "foodLog",
      payload: { meals: [meal("after-mixed", "2026-12-25")] },
      now: 1_800_000_000_000 + 5000,
    });
    expect(recoveredAgain.report.status).toBe("written");
    expect(recoveredAgain.report.pruned).toBe(2);
    const cleanSummary = getVaultSummary(1_800_000_000_000 + 5000);
    expect(cleanSummary.failed).toBe(0);
    expect(cleanSummary.batchCount).toBe(2);
}

function assertMalformedFavoritesSanitized() {
    Storage.setItem(
      "FAVORITES",
      JSON.stringify([
        null,
        "bad",
        { itemId: "no-type", name: "No type" },
        {
          itemId: "custom-meal-bad",
          name: "NaN Meal",
          energy: "oops",
          protein: null,
          carbohydrate: Number.NaN,
          fat: -8,
          tags: ["quick", "bogus"],
        },
        {
          type: "drink",
          itemId: "water",
          name: "Water",
          energy: 0,
          protein: 0,
          carbohydrate: 0,
          fat: 0,
        },
      ]),
    );
    const favorites = readFavorites();
    expect(favorites.failed).toBe(0);
    expect(favorites.items).toHaveLength(2);
    for (const item of favorites.items) {
      expect(Number.isFinite(item.energy)).toBe(true);
      expect(Number.isFinite(item.protein)).toBe(true);
      expect(Number.isFinite(item.carbohydrate)).toBe(true);
      expect(Number.isFinite(item.fat)).toBe(true);
      expect(item.energy).toBeGreaterThanOrEqual(0);
      expect(item.fat).toBeGreaterThanOrEqual(0);
    }
}

async function assertMalformedRecipesRejected() {
    Storage.setItem(
      "CUSTOM_RECIPES",
      JSON.stringify({
        version: 1,
        recipes: [
          { id: "missing-type" },
          {
            id: "custom-meal-nan",
            type: "food",
            name: "Broken macros",
            servings: 1,
            components: [{ foodId: "local-oats", quantity: 0 }],
            macroSnapshot: {
              totals: { energy: "bad", protein: null },
              perServing: {},
              servings: 1,
            },
          },
        ],
      }),
    );
    const customRead = readCustomRecipes();
    expect(customRead.recipes).toHaveLength(0);
    const blocked = await createCustomRecipe({
      type: "food",
      name: "Zero quantity",
      servings: 1,
      components: [{ foodId: "local-oats", quantity: 0, unit: "g" }],
    });
    expect(blocked.ok).toBe(false);
}

describe("v2 data & layout safety net", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    resetFavoritesMemoryState();
    resetCustomRecipesMemoryState();
  });

  it("isolates layout keys from log deletion and recovery vault writes", () => {
    const layoutKeys: Record<string, string> = {
      CUSTOMIZATION_LAYOUTS: '{"home":[]}',
      PERSONAL_LAYOUT_SNAPSHOTS: '{"home":{"savedAt":1}}',
      "undoSnapshot:screen:home": '{"layout":[]}',
      "undoSnapshot:globalLayout": '{"layout":[]}',
    };
    for (const [key, value] of Object.entries(layoutKeys)) {
      Storage.setItem(key as never, value);
    }
    Storage.setItem(
      "MEALS",
      JSON.stringify([meal("m1", "2026-12-20"), meal("m2", "2026-12-21")]),
    );

    const removed = deleteFoodLogSelection(
      { mode: "day", day: "2026-12-20" },
      { now: 1_800_000_000_000 },
    );
    expect(removed).toMatchObject({ deleted: 1, skipped: 0, failed: 0 });
    expect(removed.vault?.status).toBe("written");
    expect(parseMeals().map((item) => item.id)).toEqual(["m2"]);
    for (const [key, value] of Object.entries(layoutKeys)) {
      expect(Storage.getItem(key as never)).toBe(value);
    }
    const undoKeys = Object.keys(layoutKeys).filter((key) =>
      key.startsWith("undoSnapshot:"),
    );
    expect(undoKeys).toEqual([
      "undoSnapshot:screen:home",
      "undoSnapshot:globalLayout",
    ]);

    const summary = getVaultSummary(1_800_000_000_000);
    expect(summary.batchCount).toBe(1);
    expect(summary.batches[0]?.scope).toBe("foodLog");
    expect(summary.batches[0]?.metadata.contextTags).toEqual(["meals"]);

    const restored = restoreVaultBatchById(
      summary.batches[0]!.id,
      1_800_000_000_000,
    );
    expect(restored).toMatchObject({ restored: 1, skipped: 0, failed: 0 });
    expect(parseMeals().map((item) => item.id).sort()).toEqual(["m1", "m2"]);
    expect(getVaultSummary(1_800_000_000_000).batchCount).toBe(0);
    for (const [key, value] of Object.entries(layoutKeys)) {
      expect(Storage.getItem(key as never)).toBe(value);
    }
  });

  it("stores food-range deletions compressed with 7-day TTL, context tags, merge-safe restore, and expiry pruning", () => {
    const now = 1_800_000_000_000;
    const repeated = Array.from({ length: 12 }, (_, index) =>
      meal(
        `range-${index}`,
        index % 2 === 0 ? "2026-12-17" : "2026-12-18",
        "repeated descriptor",
      ),
    );
    const outside = meal("keep-me", "2026-12-22");
    Storage.setItem("MEALS", JSON.stringify([...repeated, outside]));

    const preview = previewFoodLogCleanup({
      mode: "range",
      startDay: "2026-12-17",
      endDay: "2026-12-18",
    });
    expect(preview).toMatchObject({
      entryCount: 12,
      mealCount: 12,
      dayCount: 2,
      days: ["2026-12-17", "2026-12-18"],
      failed: 0,
    });

    const outcome = deleteFoodLogSelection(
      { mode: "range", startDay: "2026-12-17", endDay: "2026-12-18" },
      { now },
    );
    expect(outcome).toMatchObject({ deleted: 12, skipped: 0, failed: 0 });
    expect(outcome.vault?.expiresAt).toBe(now + VAULT_TTL_MS);
    expect(outcome.vault?.writtenEntries).toBe(12);
    expect(parseMeals().map((item) => item.id)).toEqual(["keep-me"]);

    const storedRaw = Storage.getItem(VAULT_STORAGE_KEY)!;
    expect(storedRaw).not.toContain("range-0");
    expect(storedRaw).not.toContain("repeated descriptor");
    const summary = getVaultSummary(now);
    expect(summary.batchCount).toBe(1);
    expect(summary.entryCount).toBe(12);
    expect(summary.nextExpiryAt).toBe(now + VAULT_TTL_MS);
    const batch = summary.batches[0]!;
    expect(batch.scope).toBe("foodLog");
    expect(batch.encoding).toBe("zlib-base64");
    expect(batch.compressedBytes).toBeGreaterThan(0);
    expect(batch.compressedBytes).toBeLessThanOrEqual(
      MAX_VAULT_COMPRESSED_BYTES,
    );
    expect(batch.metadata.contextTags).toEqual(["meals"]);
    expect(batch.metadata.itemTypes).toEqual(["meal"]);
    expect(batch.metadata.startDay).toBe("2026-12-17");
    expect(batch.metadata.endDay).toBe("2026-12-18");

    const payload = readVaultBatchPayload(batch.id, now).payload;
    expect(payload?.meals).toHaveLength(12);

    Storage.setItem("MEALS", JSON.stringify([outside, repeated[0]]));
    const restored = restoreVaultBatchById(batch.id, now + 1000);
    expect(restored.failed).toBe(0);
    expect(restored.restored).toBe(11);
    expect(restored.skipped).toBe(1);
    expect(parseMeals()).toHaveLength(13);

    const expiring = writeVaultBatch({
      scope: "foodLog",
      payload: { meals: [meal("expires", "2026-12-23")] },
      now,
    });
    expect(expiring.report.status).toBe("written");
    expect(getVaultSummary(now + VAULT_TTL_MS - 1).batchCount).toBe(1);
    expect(getVaultSummary(now + VAULT_TTL_MS).batchCount).toBe(0);
    expect(readVaultStore().store.batches).toHaveLength(0);
  });

  it("vaults and restores favorites and custom recipes together with same-cycle memory revisions", async () => {
    const now = 1_800_000_000_000;
    addFavorite("food", {
      id: "apple",
      name: "Apple",
      name_en: "Apple",
      name_ar: "تفاح",
      energy: 52,
      protein: 0.3,
      carbohydrate: 14,
      fat: 0.2,
    });
    const recipe = await createCustomRecipe({
      type: "food",
      name: "Oats Bowl",
      servings: 1,
      components: [{ foodId: "local-oats", quantity: 150, unit: "g" }],
    });
    expect(recipe.ok).toBe(true);
    expect(readFavorites().items.length).toBe(2);
    expect(readCustomRecipes().recipes.length).toBe(1);
    const favoritesRevisionBefore = getFavoritesRevision();
    const recipesRevisionBefore = getCustomRecipesRevision();

    const outcome = deleteAllEntriesToVault({ now });
    expect(outcome.failed).toBe(0);
    expect(outcome.deleted).toBe(3);
    expect(outcome.vault?.status).toBe("written");
    expect(readFavorites().items).toEqual([]);
    expect(readCustomRecipes().recipes).toEqual([]);
    expect(getFavoritesRevision()).toBeGreaterThan(favoritesRevisionBefore);
    expect(getCustomRecipesRevision()).toBeGreaterThan(recipesRevisionBefore);

    const summary = getVaultSummary(now);
    expect(summary.batchCount).toBe(1);
    expect(summary.entryCount).toBe(3);
    const batch = summary.batches[0]!;
    expect(batch.scope).toBe("allEntries");
    expect(batch.metadata.contextTags).toEqual(["favorites", "customRecipes"]);
    expect(batch.metadata.itemTypes).toEqual([
      "meal",
      "water",
      "history",
      "weight",
      "favorite",
      "recipe",
    ]);

    const restored = restoreVaultBatchById(batch.id, now);
    expect(restored.failed).toBe(0);
    expect(restored.restored).toBe(3);
    expect(readFavorites().items.map((item) => item.key).sort()).toEqual([
      "food:apple",
      `food:${recipe.ok ? recipe.recipe.id : "missing"}`,
    ]);
    expect(readCustomRecipes().recipes[0]?.name).toBe("Oats Bowl");
    expect(getVaultSummary(now).batchCount).toBe(0);
  });

  it("recovers from corrupt vault stores and malformed favorites/recipes without throwing or NaN", async () => {
    recoverCorruptedVaultStores();
    assertMalformedFavoritesSanitized();
    await assertMalformedRecipesRejected();
  });

  it("reports non-zero failed and preserves recovery data on partial storage failures", () => {
    const now = 1_800_000_000_000;
    Storage.setItem(
      "MEALS",
      JSON.stringify([meal("m1", "2026-12-20"), meal("m2", "2026-12-21")]),
    );
    mockFailSetKeys.add("MEALS");
    const partialDelete = deleteFoodLogSelection(
      { mode: "day", day: "2026-12-20" },
      { now },
    );
    expect(partialDelete.failed).toBe(1);
    expect(partialDelete.deleted).toBe(0);
    expect(partialDelete.vault?.status).toBe("written");
    expect(parseMeals()).toHaveLength(2);
    expect(getVaultSummary(now).batchCount).toBe(1);

    mockFailSetKeys.delete("MEALS");
    mockFailSetKeys.add(VAULT_STORAGE_KEY);
    const vaultFailure = deleteFoodLogSelection(
      { mode: "day", day: "2026-12-20" },
      { now: now + 1000 },
    );
    expect(vaultFailure.failed).toBe(1);
    expect(vaultFailure.deleted).toBe(0);
    expect(vaultFailure.vault?.status).toBe("failed");
    expect(parseMeals()).toHaveLength(2);
    mockFailSetKeys.delete(VAULT_STORAGE_KEY);

    const batchId = getVaultSummary(now).batches[0]!.id;
    Storage.setItem("MEALS", JSON.stringify([meal("m2", "2026-12-21")]));
    mockFailSetKeys.add("MEALS");
    const partialRestore = restoreVaultBatchById(batchId, now + 2000);
    expect(partialRestore.failed).toBe(1);
    expect(partialRestore.restored).toBe(0);
    expect(getVaultSummary(now + 2000).batchCount).toBe(1);
    mockFailSetKeys.delete("MEALS");
    const restoreRetry = restoreVaultBatchById(batchId, now + 3000);
    expect(restoreRetry.failed).toBe(0);
    expect(restoreRetry.restored).toBe(1);
  });
});
