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
import { useCustomizationStore } from "@/src/store/customizationStore";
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
    Storage.removeItem(key);
    return { failed: false };
  } catch (error) {
    return {
      failed: true,
      error: error instanceof Error ? error.message : "factory_reset_remove_failed",
    };
  }
};

export const performLocalFactoryReset = async (): Promise<DataOperationOutcome> => {
  let deleted = 0;
  let skipped = 0;
  let failed = 0;
  const errors: string[] = [];

  try {
    cancelQueuedPersist();
  } catch {
    // Best-effort cancellation in isolated environments.
  }
  clearLiveMealSnapshotCache();

  const keys = [...FACTORY_RESET_STORAGE_KEYS, ...FACTORY_RESET_UNDO_KEYS];
  for (const key of keys) {
    const result = removeStorageKey(key);
    if (result.failed) {
      failed += 1;
      errors.push(result.error ?? "factory_reset_remove_failed");
    } else {
      deleted += 1;
    }
  }

  let labDeleted = 0;
  try {
    const labOutcome = await clearLabAndCalibrationData();
    labDeleted = labOutcome.deleted;
    failed += labOutcome.failed;
    skipped += labOutcome.skipped;
    if (labOutcome.errors?.length) errors.push(...labOutcome.errors);
  } catch (error) {
    failed += 1;
    errors.push(error instanceof Error ? error.message : "lab_clear_failed");
  }

  try {
    if (typeof AsyncStorage.getAllKeys === "function") {
      const allKeys = await AsyncStorage.getAllKeys();
      const targets = allKeys.filter(
        (key) =>
          (FACTORY_RESET_ASYNC_STORAGE_KEYS as readonly string[]).includes(key) ||
          FACTORY_RESET_ASYNC_STORAGE_PREFIXES.some((prefix) =>
            key.startsWith(prefix),
          ),
      );
      for (const key of targets) {
        try {
          await AsyncStorage.removeItem(key);
          deleted += 1;
        } catch (error) {
          failed += 1;
          errors.push(
            error instanceof Error ? error.message : "async_storage_remove_failed",
          );
        }
      }
    }
  } catch (error) {
    failed += 1;
    errors.push(
      error instanceof Error ? error.message : "async_storage_list_failed",
    );
  }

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
    failed += 1;
    errors.push(
      error instanceof Error ? error.message : "layout_store_reset_failed",
    );
  }

  try {
    reloadAddMealRoutingPreferencesFromStorage();
  } catch {
    // Best-effort in-memory resync.
  }
  try {
    useAuthStore.getState().hydrateToken();
  } catch {
    // Auth store may be isolated.
  }
  try {
    _queryClient.clear();
  } catch {
    // Query cache may not be available in isolated tests.
  }
  try {
    clearPersistedWriteCache();
  } catch {
    // Nutrition persistence cache may be unavailable.
  }
  try {
    useNutritionSystemStore.setState({
      hydrated: false,
      usageSignalsRevision:
        useNutritionSystemStore.getState().usageSignalsRevision + 1,
    });
  } catch {
    // Store may be isolated.
  }
  try {
    resetUsdaDatabaseCache();
  } catch {
    // In-memory cache reset is best-effort.
  }
  try {
    syncAddonTranslations({});
  } catch {
    // Addon translation cleanup is best-effort.
  }
  try {
    resetFavoritesMemoryState();
  } catch {
    // Favorites memory state reset is best-effort.
  }
  try {
    resetCustomRecipesMemoryState();
  } catch {
    // Custom recipes memory state reset is best-effort.
  }

  return createOutcome({
    deleted: deleted + labDeleted,
    skipped,
    failed,
    ...(errors.length ? { errors } : {}),
  });
};
