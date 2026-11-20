import { createMMKV } from "react-native-mmkv";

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
  WATER_INTAKES: "WATER_INTAKES",
  DOWNLOADED_ADDONS_LIST: "DOWNLOADED_ADDONS_LIST",
  CLOUD_AI_ADDON_ENABLED: "CLOUD_AI_ADDON_ENABLED",
  VOICE_SEARCH_MODE: "VOICE_SEARCH_MODE",
};

export type StorageKey = keyof typeof STORAGE_KEYS;

const mmkv = createMMKV();

export const parseStoredJSON = <T>(key: StorageKey, fallback: T): T => {
  const value = mmkv.getString(STORAGE_KEYS[key]);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    mmkv.remove(STORAGE_KEYS[key]);
    return fallback;
  }
};

const Storage = {
  setItem: (key: StorageKey, value: string) => {
    mmkv.set(STORAGE_KEYS[key], value);
  },
  getItem: (key: StorageKey) => {
    return mmkv.getString(STORAGE_KEYS[key]);
  },
  removeItem: (key: StorageKey) => {
    mmkv.remove(STORAGE_KEYS[key]);
  },
  clear: () => {
    mmkv.clearAll();
  },
};

export default Storage;
