import { MealTime } from "@/src/screens/home/types";import AsyncStorage from "@react-native-async-storage/async-storage";
import Storage from "@/src/storage";
import { defaultLayouts } from "@/src/store/customization/layoutItems";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  FACTORY_RESET_PRESERVED_LABEL_KEYS,
  FACTORY_RESET_STORAGE_KEYS,
  performLocalFactoryReset,
} from "../factoryReset";
import { getVaultSummary, writeVaultBatch } from "../vault";
import { readFavorites } from "@/src/utils/favorites";
import { readCustomRecipes } from "@/src/utils/customRecipes";

const mockStorageData = new Map<string, string>();
const mockAsyncKeys = new Set<string>();
const mockFailRemoveKeys = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      if (mockFailRemoveKeys.has(key)) {
        throw new Error("storage remove failed");
      }
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn((key: string) => {
      mockAsyncKeys.delete(key);
      return Promise.resolve();
    }),
    getAllKeys: jest.fn(() => Promise.resolve(Array.from(mockAsyncKeys))),
  },
}));

jest.mock("expo-file-system", () => ({
  File: class {
    exists = false;
    delete() {
      return undefined;
    }
  },
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: { clear: jest.fn() },
}));

jest.mock("@/src/screens/addMeal/mealRoutingStore", () => ({
  reloadAddMealRoutingPreferencesFromStorage: jest.fn(),
}));

jest.mock("@/src/store/authStore", () => ({
  useAuthStore: {
    getState: () => ({ hydrateToken: jest.fn() }),
  },
}));

jest.mock("@/src/store/nutritionSystemStore", () => {
  const state = {
    hydrated: true,
    usageSignalsRevision: 1,
    setState: jest.fn(),
    getState: () => state,
  };
  return {
    cancelQueuedPersist: jest.fn(),
    clearPersistedWriteCache: jest.fn(),
    useNutritionSystemStore: {
      setState: (patch: Record<string, unknown>) => {
        Object.assign(state, patch);
      },
      getState: () => state,
    },
  };
});

jest.mock("@/src/i18n/addonTranslations", () => ({
  syncAddonTranslations: jest.fn(),
}));

jest.mock("@/src/utils/usda/usdaAssetAndChunkLoader", () => ({
  resetUsdaDatabaseCache: jest.fn(),
}));

jest.mock("@/src/utils/nutritionSystem/liveMealSnapshot", () => ({
  clearLiveMealSnapshotCache: jest.fn(),
}));

jest.mock("@/src/components/addonRuntimeCache", () => ({
  ADDON_RUNTIME_CACHE_PREFIX: "@addon_runtime_cache:",
}));

jest.mock("@/src/utils/storeStatus", () => ({
  OFFLINE_REQUEST_QUEUE_KEY: "@offline_pending_requests",
}));

jest.mock("../labManager", () => ({
  clearLabAndCalibrationData: jest.fn().mockResolvedValue({
    deleted: 2,
    skipped: 0,
    failed: 0,
  }),
}));

jest.mock("../layoutManager", () => ({
  GLOBAL_LAYOUT_UNDO_KEY: "undoSnapshot:globalLayout",
  getScreenLayoutUndoKey: (screenId: string) => `undoSnapshot:screen:${screenId}`,
}));

jest.mock("../preferencesManager", () => ({
  PREFERENCES_UNDO_KEY: "undoSnapshot:preferences",
}));

describe("local factory reset", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockAsyncKeys.clear();
    mockFailRemoveKeys.clear();
    useCustomizationStore.setState({
      layouts: defaultLayouts("standard"),
      gridResolution: "standard",
    });
  });

  it("clears allowlisted local data, vault, layouts, and local session while preserving read-only bundles and unrelated keys", async () => {
    Storage.setItem("MEALS" as never, "[]");
    Storage.setItem("TOKEN" as never, "secret-token");
    Storage.setItem("USER" as never, "{}");
    Storage.setItem("CUSTOMIZATION_LAYOUTS" as never, "custom");
    Storage.setItem("HAND_CALIBRATION_STATE" as never, "{}");
    Storage.setItem("undoSnapshot:screen:home" as never, "{}");
    Storage.setItem("undoSnapshot:globalLayout" as never, "{}");
    Storage.setItem("undoSnapshot:preferences" as never, "{}");
    Storage.setItem("UNRELATED_READONLY_KEY" as never, "preserved-value");
    writeVaultBatch({
      scope: "foodLog",
      payload: {
        meals: [
          {
            id: "m1",
            mealTime: MealTime.Breakfast,
            createdAt: "2026-12-18T09:00:00.000Z",
            day: "2026-12-18",
            food: [],
          },
        ],
      },
      now: Date.now(),
    });
    useCustomizationStore.setState({
      layouts: {
        ...defaultLayouts("standard"),
        home: (defaultLayouts("standard").home ?? []).slice(0, 1),
      },
    });

    mockAsyncKeys.add("@installed_addons");
    mockAsyncKeys.add("@web_addon_data:demo");
    mockAsyncKeys.add("@nufi/nutrition-label-lab/v1");
    mockAsyncKeys.add("keep:this-key");

    const outcome = await performLocalFactoryReset();

    expect(outcome.failed).toBe(0);
    expect(outcome.deleted).toBeGreaterThan(0);
    for (const key of [
      "MEALS",
      "TOKEN",
      "USER",
      "CUSTOMIZATION_LAYOUTS",
      "HAND_CALIBRATION_STATE",
      "DATA_LAYOUT_VAULT",
      "PERSONAL_LAYOUT_SNAPSHOTS",
      "undoSnapshot:screen:home",
      "undoSnapshot:globalLayout",
      "undoSnapshot:preferences",
    ]) {
      expect(Storage.getItem(key as never)).toBeUndefined();
    }
    expect(Storage.getItem("UNRELATED_READONLY_KEY" as never)).toBe(
      "preserved-value",
    );
    expect(useCustomizationStore.getState().layouts).toEqual(
      defaultLayouts("standard"),
    );
    expect(mockAsyncKeys.has("@installed_addons")).toBe(false);
    expect(mockAsyncKeys.has("@web_addon_data:demo")).toBe(false);
    expect(mockAsyncKeys.has("@nufi/nutrition-label-lab/v1")).toBe(false);
    expect(mockAsyncKeys.has("keep:this-key")).toBe(true);
    expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith("keep:this-key");
    expect(FACTORY_RESET_PRESERVED_LABEL_KEYS).toEqual([
      "usda-readonly-bundles",
      "shared-static-assets",
    ]);
  });


  it("clears favorites, custom recipes, and vault immediately in the same reset cycle", async () => {
    Storage.setItem(
      "FAVORITES",
      JSON.stringify({
        version: 1,
        items: [
          {
            type: "food",
            itemId: "apple",
            name: "Apple",
            energy: 52,
            protein: 0.3,
            carbohydrate: 14,
            fat: 0.2,
            tags: ["quick"],
          },
        ],
      }),
    );
    Storage.setItem(
      "CUSTOM_RECIPES",
      JSON.stringify({
        version: 1,
        recipes: [
          {
            id: "custom-meal-1",
            type: "food",
            name: "Oats",
            servings: 1,
            components: [{ foodId: "local-oats", quantity: 100, unit: "g" }],
            macroSnapshot: {
              totals: { energy: 71, protein: 2.5, carbohydrate: 12, fat: 1.5 },
              perServing: { energy: 71, protein: 2.5, carbohydrate: 12, fat: 1.5 },
              servings: 1,
              totalVolumeMl: 0,
              perServingVolumeMl: 0,
            },
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      }),
    );
    writeVaultBatch({
      scope: "allEntries",
      payload: {
        favorites: [
          {
            key: "food:apple",
            type: "food",
            itemId: "apple",
            source: "catalog",
            name: "Apple",
            energy: 52,
            protein: 0.3,
            carbohydrate: 14,
            fat: 0.2,
            tags: ["quick"],
            createdAt: 1,
            updatedAt: 1,
            usageCount: 0,
          },
        ],
      },
      now: Date.now(),
    });
    expect(readFavorites().items).toHaveLength(1);
    expect(readCustomRecipes().recipes).toHaveLength(1);
    expect(getVaultSummary(Date.now()).batchCount).toBe(1);
    expect(FACTORY_RESET_STORAGE_KEYS).toEqual(
      expect.arrayContaining(["FAVORITES", "CUSTOM_RECIPES", "DATA_LAYOUT_VAULT"]),
    );

    const outcome = await performLocalFactoryReset();
    expect(outcome.failed).toBe(0);
    expect(Storage.getItem("FAVORITES" as never)).toBeUndefined();
    expect(Storage.getItem("CUSTOM_RECIPES" as never)).toBeUndefined();
    expect(Storage.getItem("DATA_LAYOUT_VAULT" as never)).toBeUndefined();
    expect(readFavorites().items).toEqual([]);
    expect(readCustomRecipes().recipes).toEqual([]);
    expect(getVaultSummary(Date.now()).batchCount).toBe(0);
    expect(getVaultSummary(Date.now()).entryCount).toBe(0);
  });

  it("reports partial storage removal failures instead of silently succeeding", async () => {
    Storage.setItem("MEALS" as never, "[]");
    Storage.setItem("FAVORITES" as never, "{}");
    mockFailRemoveKeys.add("FAVORITES");

    const outcome = await performLocalFactoryReset();
    expect(outcome.failed).toBeGreaterThanOrEqual(1);
    expect(outcome.errors).toEqual(
      expect.arrayContaining(["storage remove failed"]),
    );
    expect(Storage.getItem("MEALS" as never)).toBeUndefined();
    expect(Storage.getItem("FAVORITES" as never)).toBe("{}");
  });
});
