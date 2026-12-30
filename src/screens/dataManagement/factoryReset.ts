import AsyncStorage from "@react-native-async-storage/async-storage";
import { _queryClient } from "@/src/query/QueryProvider";
import { CUSTOMIZATION_SCREENS } from "@/src/screens/customization/builtInRegistry";
import { reloadAddMealRoutingPreferencesFromStorage } from "@/src/screens/addMeal/mealRoutingStore";
import Storage, { type KnownStorageKey, type StorageKey } from "@/src/storage";
import { useAuthStore } from "@/src/store/authStore";
import { defaultLayouts } from "@/src/store/customization/layoutItems";
import { withLayoutPersistenceLock } from "@/src/store/customization/layoutPersistenceLock";
import {
  cancelQueuedPersist,
  clearPersistedWriteCache,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  CUSTOMIZATION_LAYOUTS_STORAGE_KEY,
  clearCustomizationLayoutStorage,
  useCustomizationStore,
} from "@/src/store/customizationStore";
import { syncAddonTranslations } from "@/src/i18n/addonTranslations";
import { resetUsdaDatabaseCache } from "@/src/utils/usda/usdaAssetAndChunkLoader";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";
import { resetFavoritesMemoryState } from "@/src/utils/favorites";
import { resetCustomRecipesMemoryState } from "@/src/utils/customRecipes";
import {
  ADDON_CATALOG_CACHE_KEY,
  ADDON_DEFINITION_CACHE_PREFIX,
  ADDON_PLACEMENT_ARCHIVE_KEY,
  INSTALLED_ADDONS_KEY,
  INSTALLED_EMBEDDED_DATA_KEY,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  WEB_ADDON_STORAGE_PREFIX,
} from "@/src/utils/addonManager/contracts";
import { ADDON_RUNTIME_CACHE_PREFIX } from "@/src/components/addonRuntimeCache";
import { OFFLINE_REQUEST_QUEUE_KEY } from "@/src/utils/storeStatus";
import { clearLabAndCalibrationData } from "./labManager";
import {
  GLOBAL_LAYOUT_UNDO_KEY,
  getScreenLayoutUndoKey,
} from "./layoutManager";
import { PREFERENCES_UNDO_KEY } from "./preferencesManager";
import type { DataOperationOutcome } from "./types";
import { createOutcome } from "./types";

export const FACTORY_RESET_STORAGE_KEYS = [
  "USER",
  "TOKEN",
  "REMEMBER_ME",
  "ONBOARDING_COMPLETED",
  "LANGUAGE_CODE",
  "IS_GUEST",
  "USER_WEIGHT",
  "USER_HEIGHT",
  "USER_AGE",
  "USER_GENDER",
  "LOCAL_BMR",
  "LOCAL_TDEE",
  "USER_BODY_TYPE",
  "USER_TARGET_GOAL",
  "USER_BODY_FAT",
  "USER_FIXED_ACTIVITY",
  "USER_SPORTS_HABIT",
  "LOCAL_USERS",
  "MEALS",
  "FOOD_LOG_HISTORY",
  "WATER_INTAKES",
  "CUSTOMIZATION_LAYOUTS",
  "COLOR_SCHEME",
  "NUTRITION_SYSTEM_STATE",
  "DAILY_TIPS_DONE",
  "DAILY_TIPS_DONE_QUARANTINE",
  "DAILY_TIPS_ROTATION",
  "DAILY_TIPS_ROTATION_QUARANTINE",
  "DAILY_TIPS_RETIRED",
  "ENTRY_TIME_FORMAT",
  "HAND_CALIBRATION_STATE",
  "WATER_VESSEL_PREFERENCES",
  "ADD_MEAL_ROUTING_PREFS",
  "DATA_LAYOUT_VAULT",
  "PERSONAL_LAYOUT_SNAPSHOTS",
  "FAVORITES",
  "CUSTOM_RECIPES",
] as const satisfies readonly KnownStorageKey[];

export const FACTORY_RESET_UNDO_KEYS = [
  GLOBAL_LAYOUT_UNDO_KEY,
  PREFERENCES_UNDO_KEY,
  ...CUSTOMIZATION_SCREENS.map(({ id }) => getScreenLayoutUndoKey(id)),
] as const satisfies readonly StorageKey[];

export const FACTORY_RESET_ASYNC_STORAGE_KEYS = [
  "@nufi/nutrition-label-lab/v1",
  INSTALLED_ADDONS_KEY,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  INSTALLED_EMBEDDED_DATA_KEY,
  ADDON_PLACEMENT_ARCHIVE_KEY,
  ADDON_CATALOG_CACHE_KEY,
  OFFLINE_REQUEST_QUEUE_KEY,
] as const;

export const FACTORY_RESET_ASYNC_STORAGE_PREFIXES = [
  ADDON_RUNTIME_CACHE_PREFIX,
  ADDON_DEFINITION_CACHE_PREFIX,
  WEB_ADDON_STORAGE_PREFIX,
] as const;

export const FACTORY_RESET_PRESERVED_LABEL_KEYS = [
  "usda-readonly-bundles",
  "shared-static-assets",
] as const;

const removeStorageKey = (key: StorageKey): { failed: boolean; error?: string } => {
  try {
    if (key === CUSTOMIZATION_LAYOUTS_STORAGE_KEY) {
      clearCustomizationLayoutStorage("FACTORY_RESET");
      return { failed: false };
    }
    Storage.removeItem(key);
    return { failed: false };
  } catch (error) {
    return {
      failed: true,
      error: error instanceof Error ? error.message : "factory_reset_remove_failed",
    };
  }
};

interface ResetCounters {
  deleted: number;
  skipped: number;
  failed: number;
  errors: string[];
}

const createResetCounters = (): ResetCounters => ({
  deleted: 0,
  skipped: 0,
  failed: 0,
  errors: [],
});

const recordResetError = (
  counters: ResetCounters,
  fallbackMessage: string,
  error?: unknown,
): void => {
  counters.failed += 1;
  const message = error instanceof Error ? error.message : fallbackMessage;
  counters.errors.push(message);
};

const removeSyncStorageKeys = (counters: ResetCounters): void => {
  const keys = [...FACTORY_RESET_STORAGE_KEYS, ...FACTORY_RESET_UNDO_KEYS];
  for (const key of keys) {
    const result = removeStorageKey(key);
    if (result.failed) {
      counters.failed += 1;
      counters.errors.push(result.error ?? "factory_reset_remove_failed");
    } else {
      counters.deleted += 1;
    }
  }
};

const clearLabData = async (counters: ResetCounters): Promise<void> => {
  try {
    const labOutcome = await clearLabAndCalibrationData();
    counters.deleted += labOutcome.deleted;
    counters.failed += labOutcome.failed;
    counters.skipped += labOutcome.skipped;
    if (labOutcome.errors?.length) counters.errors.push(...labOutcome.errors);
  } catch (error) {
    recordResetError(counters, "lab_clear_failed", error);
  }
};

const matchesAsyncResetTarget = (key: string): boolean =>
  (FACTORY_RESET_ASYNC_STORAGE_KEYS as readonly string[]).includes(key) ||
  FACTORY_RESET_ASYNC_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix));

const removeAsyncStorageTarget = async (
  key: string,
  counters: ResetCounters,
): Promise<void> => {
  try {
    await AsyncStorage.removeItem(key);
    counters.deleted += 1;
  } catch (error) {
    recordResetError(counters, "async_storage_remove_failed", error);
  }
};

const clearAsyncStorageKeys = async (counters: ResetCounters): Promise<void> => {
  try {
    if (typeof AsyncStorage.getAllKeys !== "function") return;
    const allKeys = await AsyncStorage.getAllKeys();
    const targets = allKeys.filter(matchesAsyncResetTarget);
    for (const key of targets) await removeAsyncStorageTarget(key, counters);
  } catch (error) {
    recordResetError(counters, "async_storage_list_failed", error);
  }
};

const resetLayoutStore = (counters: ResetCounters): void => {
  try {
    withLayoutPersistenceLock(() => {
      useCustomizationStore.setState({
        layouts: defaultLayouts("standard"),
        gridResolution: "standard",
        draftLayouts: null,
        draftHistory: {},
        measuredSpans: {},
        isEditing: false,
      });
    });
  } catch (error) {
    recordResetError(counters, "layout_store_reset_failed", error);
  }
};

const runBestEffortReset = (action: () => void): void => {
  try {
    action();
  } catch {
    // In-memory reset is best-effort in isolated environments.
  }
};

export const performLocalFactoryReset = async (): Promise<DataOperationOutcome> => {
  const counters = createResetCounters();
  runBestEffortReset(() => cancelQueuedPersist());
  clearLiveMealSnapshotCache();
  removeSyncStorageKeys(counters);
  await clearLabData(counters);
  await clearAsyncStorageKeys(counters);
  resetLayoutStore(counters);
  const bestEffortActions: (() => void)[] = [
    () => reloadAddMealRoutingPreferencesFromStorage(),
    () => useAuthStore.getState().hydrateToken(),
    () => _queryClient.clear(),
    () => clearPersistedWriteCache(),
    () =>
      useNutritionSystemStore.setState({
        hydrated: false,
        usageSignalsRevision:
          useNutritionSystemStore.getState().usageSignalsRevision + 1,
      }),
    () => resetUsdaDatabaseCache(),
    () => syncAddonTranslations({}),
    () => resetFavoritesMemoryState(),
    () => resetCustomRecipesMemoryState(),
  ];
  for (const action of bestEffortActions) runBestEffortReset(action);
  return createOutcome({
    deleted: counters.deleted,
    skipped: counters.skipped,
    failed: counters.failed,
    ...(counters.errors.length ? { errors: counters.errors } : {}),
  });
};
