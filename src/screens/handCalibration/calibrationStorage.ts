import { Platform } from "react-native";
import Storage, { type StorageKey } from "@/src/storage";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  buildPlatformStorageCandidates,
  clearHandCalibrationStorage,
  loadHandCalibrationSession,
  resolveStorageFallback,
  saveHandCalibrationSession,
  type ResolvedStorageFallback,
} from "@/src/utils/handCalibration";

export const HAND_CALIBRATION_STORAGE_KEY: StorageKey =
  "HAND_CALIBRATION_STATE";

const safeGetStorageItem = (key: StorageKey): string | null => {
  try {
    return Storage.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const safeSetStorageItem = (key: StorageKey, value: string): void => {
  try {
    Storage.setItem(key, value);
  } catch {
    // Storage write errors are handled by load/save envelope fallbacks.
  }
};

const safeRemoveStorageItem = (key: StorageKey): void => {
  try {
    Storage.removeItem(key);
  } catch {
    // Best-effort clear on degraded storage backends.
  }
};

export const serializeStorageKey = (baseKey: string, suffix?: string): string =>
  suffix ? `${baseKey}:${suffix}` : baseKey;

let cachedResolvedStorage: ResolvedStorageFallback | null = null;

export const getHandCalibrationStorage = (): ResolvedStorageFallback => {
  if (cachedResolvedStorage) return cachedResolvedStorage;
  cachedResolvedStorage = resolveStorageFallback(
    buildPlatformStorageCandidates({
      isWeb: Platform.OS === "web",
      storageKey: HAND_CALIBRATION_STORAGE_KEY,
      mmkvDriver: {
        getItem: () => safeGetStorageItem(HAND_CALIBRATION_STORAGE_KEY),
        setItem: (value: string) =>
          safeSetStorageItem(HAND_CALIBRATION_STORAGE_KEY, value),
        removeItem: () => safeRemoveStorageItem(HAND_CALIBRATION_STORAGE_KEY),
      },
    }),
  );
  return cachedResolvedStorage;
};

export const loadStoredCalibrationState = (nowIso: string) => {
  const storage = getHandCalibrationStorage();
  return {
    activeTier: storage.activeTier,
    loaded: loadHandCalibrationSession(storage.driver, {
      nowIso,
      fallbackProfileLabel: "Default Profile",
    }),
  };
};

export const saveStoredCalibrationState = (
  session: HandCalibrationSession,
  history: HandCalibrationSession[],
  nowIso: string,
) => {
  const storage = getHandCalibrationStorage();
  return saveHandCalibrationSession(storage.driver, session, history, { nowIso });
};

export const clearStoredCalibrationState = (): void => {
  const storage = getHandCalibrationStorage();
  clearHandCalibrationStorage(storage.driver);
};
