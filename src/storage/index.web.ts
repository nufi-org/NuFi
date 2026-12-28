import {
  clearVault,
  getCachedVaultField,
  removeCachedVaultField,
  setCachedVaultField,
} from "./secureUserVault";
import type { LegacyVaultStorage, VaultField } from "./secureUserVault";

export const STORAGE_KEYS = {
  USER: "USER",
  TOKEN: "TOKEN",
  REMEMBER_ME: "REMEMBER_ME",
  ONBOARDING_COMPLETED: "ONBOARDING_COMPLETED",
  LANGUAGE_CODE: "LANGUAGE_CODE",
  IS_GUEST: "IS_GUEST",
  USER_WEIGHT: "USER_WEIGHT",
  USER_HEIGHT: "USER_HEIGHT",
  USER_AGE: "USER_AGE",
  USER_GENDER: "USER_GENDER",
  LOCAL_BMR: "LOCAL_BMR",
  LOCAL_TDEE: "LOCAL_TDEE",
  USER_BODY_TYPE: "USER_BODY_TYPE",
  USER_TARGET_GOAL: "USER_TARGET_GOAL",
  USER_BODY_FAT: "USER_BODY_FAT",
  USER_FIXED_ACTIVITY: "USER_FIXED_ACTIVITY",
  USER_SPORTS_HABIT: "USER_SPORTS_HABIT",
  LOCAL_USERS: "LOCAL_USERS",
  MEALS: "MEALS",
  FOOD_LOG_HISTORY: "FOOD_LOG_HISTORY",
  WATER_INTAKES: "WATER_INTAKES",
  CUSTOMIZATION_LAYOUTS: "CUSTOMIZATION_LAYOUTS",
  COLOR_SCHEME: "COLOR_SCHEME",
  NUTRITION_SYSTEM_STATE: "NUTRITION_SYSTEM_STATE",
  DAILY_TIPS_DONE: "DAILY_TIPS_DONE",
  DAILY_TIPS_DONE_QUARANTINE: "DAILY_TIPS_DONE_QUARANTINE",
  DAILY_TIPS_ROTATION: "DAILY_TIPS_ROTATION",
  DAILY_TIPS_ROTATION_QUARANTINE: "DAILY_TIPS_ROTATION_QUARANTINE",
  DAILY_TIPS_RETIRED: "DAILY_TIPS_RETIRED",
  ENTRY_TIME_FORMAT: "ENTRY_TIME_FORMAT",
  HAND_CALIBRATION_STATE: "HAND_CALIBRATION_STATE",
  WATER_VESSEL_PREFERENCES: "WATER_VESSEL_PREFERENCES",
  ADD_MEAL_ROUTING_PREFS: "ADD_MEAL_ROUTING_PREFS",
  DATA_LAYOUT_VAULT: "DATA_LAYOUT_VAULT",
  PERSONAL_LAYOUT_SNAPSHOTS: "PERSONAL_LAYOUT_SNAPSHOTS",
  FAVORITES: "FAVORITES",
  CUSTOM_RECIPES: "CUSTOM_RECIPES",
};

export type KnownStorageKey = keyof typeof STORAGE_KEYS;
export type DynamicStorageKey = `undoSnapshot:${string}`;
export type StorageKey = KnownStorageKey | DynamicStorageKey;

const isKnownStorageKey = (key: StorageKey): key is KnownStorageKey =>
  key in STORAGE_KEYS;

const resolveRawStorageKey = (key: StorageKey): string =>
  isKnownStorageKey(key) ? STORAGE_KEYS[key] : key;

const vaultFieldSet = new Set<string>([
  "TOKEN",
  "USER",
  "LOCAL_USERS",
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
  "MEALS",
  "WATER_INTAKES",
  "NUTRITION_SYSTEM_STATE",
]);
const isVaultField = (key: StorageKey): key is VaultField =>
  isKnownStorageKey(key) && vaultFieldSet.has(key);

const memoryStore: Record<string, string> = {};

const getLocalStorage = (): typeof window.localStorage | undefined =>
  typeof window !== "undefined" && window.localStorage
    ? window.localStorage
    : undefined;

const removeKeyFromStoreAndStorage = (key: string): void => {
  delete memoryStore[key];
  const storage = getLocalStorage();
  if (storage) storage.removeItem(key);
};

export const legacyVaultStorage: LegacyVaultStorage = {
  getItem: (field) => {
    const key = STORAGE_KEYS[field];
    const storage = getLocalStorage();
    return (
      memoryStore[key] ??
      (storage ? (storage.getItem(key) ?? undefined) : undefined)
    );
  },
  removeItem: (field) => {
    const key = STORAGE_KEYS[field];
    removeKeyFromStoreAndStorage(key);
  },
};

export const parseStoredJSON = <T>(key: StorageKey, fallback: T): T => {
  const value = Storage.getItem(key);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    Storage.removeItem(key);
    return fallback;
  }
};

const Storage = {
  setItem: (key: StorageKey, value: string) => {
    if (isVaultField(key)) {
      setCachedVaultField(key, value);
      return;
    }
    const k = resolveRawStorageKey(key);
    memoryStore[k] = value;
    const storage = getLocalStorage();
    if (storage) storage.setItem(k, value);
  },

  getItem: (key: StorageKey): string | undefined => {
    if (isVaultField(key)) return getCachedVaultField(key);
    const k = resolveRawStorageKey(key);
    if (memoryStore[k] !== undefined) return memoryStore[k];

    const storage = getLocalStorage();
    if (storage) {
      const val = storage.getItem(k);
      if (val !== null) {
        memoryStore[k] = val;
        return val;
      }
    }
    return undefined;
  },

  removeItem: (key: StorageKey) => {
    if (isVaultField(key)) {
      removeCachedVaultField(key);
      return;
    }
    removeKeyFromStoreAndStorage(resolveRawStorageKey(key));
  },

  clear: () => {
    Object.keys(memoryStore).forEach((k) => delete memoryStore[k]);
    void clearVault();
    const storage = getLocalStorage();
    if (storage) {
      Object.values(STORAGE_KEYS).forEach((key) => storage.removeItem(key));
    }
  },
};

export default Storage;
