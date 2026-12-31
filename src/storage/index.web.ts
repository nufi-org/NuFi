import {
  clearVault,
  getCachedVaultField,
  removeCachedVaultField,
  setCachedVaultField,
} from "./secureUserVault";
import type { LegacyVaultStorage } from "./secureUserVault";
import {
  STORAGE_KEYS,
  isVaultField,
  parseStoredJSONWith,
  resolveRawStorageKey,
  type StorageKey,
} from "./storageShared";

export { STORAGE_KEYS } from "./storageShared";
export type {
  DynamicStorageKey,
  KnownStorageKey,
  StorageKey,
} from "./storageShared";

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

export const parseStoredJSON = <T>(key: StorageKey, fallback: T): T =>
  parseStoredJSONWith(Storage, key, fallback);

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

  getFreshItem: (key: StorageKey): string | undefined => {
    if (isVaultField(key)) return getCachedVaultField(key);
    const k = resolveRawStorageKey(key);
    const storage = getLocalStorage();
    if (!storage) return memoryStore[k];
    const val = storage.getItem(k);
    if (val !== null) {
      memoryStore[k] = val;
      return val;
    }
    delete memoryStore[k];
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
