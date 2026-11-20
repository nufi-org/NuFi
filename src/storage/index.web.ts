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

type StorageKey = keyof typeof STORAGE_KEYS;

const memoryStore: Record<string, string> = {};

export const parseStoredJSON = <T>(key: StorageKey, fallback: T): T => {
  const k = STORAGE_KEYS[key];
  const value =
    memoryStore[k] ??
    (typeof window !== "undefined" && window.localStorage
      ? window.localStorage.getItem(k) ?? undefined
      : undefined);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    delete memoryStore[k];
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(k);
    }
    return fallback;
  }
};

const Storage = {
  setItem: (key: StorageKey, value: string) => {
    const k = STORAGE_KEYS[key];
    memoryStore[k] = value;
    if (typeof window !== "undefined" && window.localStorage) {
      localStorage.setItem(k, value);
    }
  },

  getItem: (key: StorageKey): string | undefined => {
    const k = STORAGE_KEYS[key];
    if (memoryStore[k] !== undefined) return memoryStore[k];

    if (typeof window !== "undefined" && window.localStorage) {
      const val = localStorage.getItem(k);
      if (val !== null) {
        memoryStore[k] = val;
        return val;
      }
    }
    return undefined;
  },

  removeItem: (key: StorageKey) => {
    const k = STORAGE_KEYS[key];
    delete memoryStore[k];
    if (typeof window !== "undefined" && window.localStorage) {
      localStorage.removeItem(k);
    }
  },

  clear: () => {
    Object.keys(memoryStore).forEach((k) => delete memoryStore[k]);
    if (typeof window !== "undefined" && window.localStorage) {
      Object.values(STORAGE_KEYS).forEach((key) =>
        localStorage.removeItem(key),
      );
    }
  },
};

export default Storage;
