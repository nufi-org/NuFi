import { createMMKV } from "react-native-mmkv";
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

const mmkv = createMMKV();

export const legacyVaultStorage: LegacyVaultStorage = {
  getItem: (field) => mmkv.getString(STORAGE_KEYS[field]),
  removeItem: (field) => mmkv.remove(STORAGE_KEYS[field]),
};

export const parseStoredJSON = <T>(key: StorageKey, fallback: T): T =>
  parseStoredJSONWith(Storage, key, fallback);

const Storage = {
  setItem: (key: StorageKey, value: string) => {
    if (isVaultField(key)) {
      setCachedVaultField(key, value);
      return;
    }
    mmkv.set(resolveRawStorageKey(key), value);
  },
  getItem: (key: StorageKey) => {
    if (isVaultField(key)) return getCachedVaultField(key);
    return mmkv.getString(resolveRawStorageKey(key));
  },
  getFreshItem: (key: StorageKey) => {
    if (isVaultField(key)) return getCachedVaultField(key);
    return mmkv.getString(resolveRawStorageKey(key));
  },
  removeItem: (key: StorageKey) => {
    if (isVaultField(key)) {
      removeCachedVaultField(key);
      return;
    }
    mmkv.remove(resolveRawStorageKey(key));
  },
  clear: () => {
    mmkv.clearAll();
    void clearVault();
  },
};

export default Storage;
