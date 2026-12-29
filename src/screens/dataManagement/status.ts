import { CUSTOMIZATION_SCREENS } from "@/src/screens/customization/builtInRegistry";
import Storage from "@/src/storage";
import {
  getLayoutScreenOptions,
  getPersonalLayoutSnapshotInfo,
} from "./layoutManager";
import { getPreferenceOverrideSummary } from "./preferencesManager";
import { getLocalLogCounts } from "./logsManager";
import { readFavorites } from "@/src/utils/favorites";
import { readCustomRecipes } from "@/src/utils/customRecipes";
import { getVaultSummary } from "./vault";

export interface DataLayoutStatus {
  customLayoutScreens: number;
  personalSnapshots: number;
  preferenceOverrides: number;
  vaultBatches: number;
  vaultEntries: number;
  nextVaultExpiryAt: number | null;
  hasLocalCache: boolean;
  logCounts: ReturnType<typeof getLocalLogCounts>;
  favoriteCount: number;
  customRecipeCount: number;
  hasAnyRecoverableOrCustom: boolean;
}

function readHasCalibration(): boolean {
  try {
    return Storage.getItem("HAND_CALIBRATION_STATE") !== undefined;
  } catch {
    return false;
  }
}

function readFavoriteCountSafe(): number {
  try {
    return readFavorites().items.length;
  } catch {
    return 0;
  }
}

function readCustomRecipeCountSafe(): number {
  try {
    return readCustomRecipes().recipes.length;
  } catch {
    return 0;
  }
}

export const getDataLayoutStatus = (now: number = Date.now()): DataLayoutStatus => {
  const layoutOptions = getLayoutScreenOptions();
  const customLayoutScreens = layoutOptions.filter((option) => option.overridden).length;
  const personalSnapshots = CUSTOMIZATION_SCREENS.filter((screen) =>
    Boolean(getPersonalLayoutSnapshotInfo(screen.id)),
  ).length;
  const preferenceOverrides = getPreferenceOverrideSummary().overridden;
  const vault = getVaultSummary(now);
  const hasLocalCache = readHasCalibration();
  const logCounts = getLocalLogCounts();
  const favoriteCount = readFavoriteCountSafe();
  const customRecipeCount = readCustomRecipeCountSafe();
  const recoverableSignals = [
    customLayoutScreens > 0,
    personalSnapshots > 0,
    preferenceOverrides > 0,
    vault.batchCount > 0,
    hasLocalCache,
    logCounts.meals > 0,
    logCounts.history > 0,
    logCounts.weights > 0,
    favoriteCount > 0,
    customRecipeCount > 0,
  ];
  return {
    customLayoutScreens,
    personalSnapshots,
    preferenceOverrides,
    vaultBatches: vault.batchCount,
    vaultEntries: vault.entryCount,
    nextVaultExpiryAt: vault.nextExpiryAt,
    hasLocalCache,
    logCounts,
    favoriteCount,
    customRecipeCount,
    hasAnyRecoverableOrCustom: recoverableSignals.some(Boolean),
  };
};
