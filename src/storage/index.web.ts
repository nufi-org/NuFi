export const STORAGE_KEYS = {
  USER: "USER",
  TOKEN: "TOKEN",
  REMEMBER_ME: "REMEMBER_ME",
  ONBOARDING_COMPLETED: "ONBOARDING_COMPLETED",
  LANGUAGE_CODE: "LANGUAGE_CODE",
};

type StorageKey = keyof typeof STORAGE_KEYS;

const memoryStore: Record<string, string> = {};

const Storage = {
  setItem: (key: StorageKey, value: string) => {
    const k = STORAGE_KEYS[key];
    memoryStore[k] = value;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem(k, value);
      } catch (e) {}
    }
  },

  getItem: (key: StorageKey): string | null => {
    const k = STORAGE_KEYS[key];
    if (memoryStore[k] !== undefined) return memoryStore[k];

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const val = localStorage.getItem(k);
        if (val !== null) {
          memoryStore[k] = val;
          return val;
        }
      } catch (e) {}
    }
    return null;
  },

  removeItem: (key: StorageKey) => {
    const k = STORAGE_KEYS[key];
    delete memoryStore[k];
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    }
  },

  clear: () => {
    Object.keys(memoryStore).forEach((k) => delete memoryStore[k]);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.clear();
      } catch (e) {}
    }
  },
};

export default Storage;