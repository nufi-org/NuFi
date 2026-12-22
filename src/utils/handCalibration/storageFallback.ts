import type { StorageBackendTier } from "@/src/types/handCalibration";
import type { HandCalibrationStorageDriver } from "./storageAdapter";

export interface StorageTierCandidate {
  tier: StorageBackendTier;
  isAvailable: () => boolean;
  driver: HandCalibrationStorageDriver;
}

export interface ResolvedStorageFallback {
  activeTier: StorageBackendTier;
  driver: HandCalibrationStorageDriver;
  attemptedTiers: StorageBackendTier[];
}

export const createInMemoryStorageDriver = (): HandCalibrationStorageDriver => {
  const box: { value: string | null } = { value: null };
  return {
    getItem: () => box.value,
    setItem: (value: string) => {
      box.value = value;
    },
    removeItem: () => {
      box.value = null;
    },
  };
};

export const createLocalStorageDriver = (
  storageKey: string,
): StorageTierCandidate => ({
  tier: "localstorage",
  isAvailable: () => {
    try {
      return typeof window !== "undefined" && Boolean(window.localStorage);
    } catch {
      return false;
    }
  },
  driver: {
    getItem: () => window.localStorage.getItem(storageKey),
    setItem: (value: string) => window.localStorage.setItem(storageKey, value),
    removeItem: () => window.localStorage.removeItem(storageKey),
  },
});

/**
 * Resolves the first healthy persistence backend along the strict fallback chain:
 *   expo-sqlite / react-native-mmkv -> localStorage -> in-memory
 * Probes availability safely without throwing or mutating lockfiles.
 */
export const resolveStorageFallback = (
  candidates: readonly StorageTierCandidate[],
): ResolvedStorageFallback => {
  const attemptedTiers: StorageBackendTier[] = [];
  for (const candidate of candidates) {
    attemptedTiers.push(candidate.tier);
    try {
      if (!candidate.isAvailable()) continue;
      // Probe read safely so disabled/blocked backends fall through immediately.
      candidate.driver.getItem();
      return {
        activeTier: candidate.tier,
        driver: candidate.driver,
        attemptedTiers,
      };
    } catch {
      continue;
    }
  }

  attemptedTiers.push("memory");
  return {
    activeTier: "memory",
    driver: createInMemoryStorageDriver(),
    attemptedTiers,
  };
};
