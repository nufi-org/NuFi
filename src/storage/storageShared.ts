import { VAULT_FIELDS, type VaultField } from "./secureUserVault.types";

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
  FOOD_VISUAL_DEMAND: "FOOD_VISUAL_DEMAND",
  FOOD_VISUAL_DEMAND_QUARANTINE: "FOOD_VISUAL_DEMAND_QUARANTINE",
  MODES_STATE: "MODES_STATE",
  MODES_STATE_QUARANTINE: "MODES_STATE_QUARANTINE",
} as const;

export type KnownStorageKey = keyof typeof STORAGE_KEYS;
export type DynamicStorageKey = `undoSnapshot:${string}`;
export type StorageKey = KnownStorageKey | DynamicStorageKey;

const isKnownStorageKey = (key: StorageKey): key is KnownStorageKey =>
  key in STORAGE_KEYS;

export const resolveRawStorageKey = (key: StorageKey): string =>
  isKnownStorageKey(key) ? STORAGE_KEYS[key] : key;

const vaultFieldSet = new Set<string>(VAULT_FIELDS);

export const isVaultField = (key: StorageKey): key is VaultField =>
  isKnownStorageKey(key) && vaultFieldSet.has(key);

export interface StorageKeyAccess {
  getItem: (key: StorageKey) => string | undefined;
  removeItem: (key: StorageKey) => void;
}

export const parseStoredJSONWith = <T>(
  storage: StorageKeyAccess,
  key: StorageKey,
  fallback: T,
): T => {
  const value = storage.getItem(key);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    storage.removeItem(key);
    return fallback;
  }
};
