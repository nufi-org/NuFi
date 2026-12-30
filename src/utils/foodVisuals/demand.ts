import Storage from "@/src/storage";
import { STORAGE_KEYS } from "@/src/storage/storageShared";
import { createVersionedStorageAdapter } from "@/src/components/shared/versionedStorage";
import {
  normalizeFoodVisualText,
  resolvePureFoodVisual,
} from "./resolveFoodVisual";
import type { FoodVisualInput } from "./types";

export interface DemandCounter {
  count: number;
  lastAtMs: number;
}

export interface FoodVisualDemandData {
  selections: Record<string, DemandCounter>;
  zeroResultQueries: Record<string, DemandCounter>;
}

export interface RankedDemandEntry {
  key: string;
  selections: number;
  zeroResultQueries: number;
  score: number;
}

const MAX_TRACKED_KEYS = 120;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === "[object Object]";

const isNonNegativeFinite = (value: unknown): value is number => {
  if (!Number.isFinite(value)) return false;
  return (value as number) >= 0;
};

const isValidCounterEntry = (entry: unknown): boolean => {
  if (!isPlainRecord(entry)) return false;
  if (!isNonNegativeFinite(entry.count)) return false;
  return Number.isFinite(entry.lastAtMs);
};

const isCounterRecord = (
  value: unknown,
): value is Record<string, DemandCounter> => {
  if (!isPlainRecord(value)) return false;
  return Object.values(value).every(isValidCounterEntry);
};

const isDemandData = (value: unknown): value is FoodVisualDemandData => {
  if (!isPlainRecord(value)) return false;
  if (!isCounterRecord(value.selections)) return false;
  return isCounterRecord(value.zeroResultQueries);
};

const emptyDemandData = (): FoodVisualDemandData => ({
  selections: {},
  zeroResultQueries: {},
});

const demandStorage = createVersionedStorageAdapter<FoodVisualDemandData>({
  key: STORAGE_KEYS.FOOD_VISUAL_DEMAND,
  quarantineKey: STORAGE_KEYS.FOOD_VISUAL_DEMAND_QUARANTINE,
  schemaVersion: 1,
  validate: isDemandData,
  empty: emptyDemandData,
});

const pruneCounters = (
  counters: Record<string, DemandCounter>,
): Record<string, DemandCounter> => {
  const entries = Object.entries(counters);
  if (entries.length <= MAX_TRACKED_KEYS) return counters;
  const kept = entries
    .sort((left, right) => {
      if (right[1].count !== left[1].count) return right[1].count - left[1].count;
      if (right[1].lastAtMs !== left[1].lastAtMs) {
        return right[1].lastAtMs - left[1].lastAtMs;
      }
      return left[0].localeCompare(right[0]);
    })
    .slice(0, MAX_TRACKED_KEYS);
  return Object.fromEntries(kept);
};

const bumpCounter = (
  counters: Record<string, DemandCounter>,
  key: string,
  nowMs: number,
): Record<string, DemandCounter> => {
  const previous = counters[key];
  const next = {
    ...counters,
    [key]: {
      count: (previous?.count ?? 0) + 1,
      lastAtMs: Math.max(nowMs, previous?.lastAtMs ?? 0),
    },
  };
  return pruneCounters(next);
};

const resolveDemandTarget = (input: FoodVisualInput, fallbackKey: string): string => {
  const resolution = resolvePureFoodVisual(input);
  if (resolution.key) return resolution.key;
  return fallbackKey;
};

const safeUpdate = (
  updater: (current: FoodVisualDemandData) => FoodVisualDemandData,
): void => {
  try {
    demandStorage.update(updater);
  } catch {
    // Demand tracking is best-effort local telemetry; never break catalog flows.
  }
};

export const recordFoodSelection = (
  food: FoodVisualInput,
  nowMs: number = Date.now(),
): void => {
  const target = resolveDemandTarget(food, `fallback:${food.id ?? "unknown"}`);
  safeUpdate((current) => ({
    ...current,
    selections: bumpCounter(current.selections, target, nowMs),
  }));
};

export const recordZeroResultQuery = (
  query: string,
  nowMs: number = Date.now(),
): void => {
  const normalized = normalizeFoodVisualText(query);
  if (normalized.length < 2) return;
  const resolution = resolvePureFoodVisual({ name: normalized });
  const target = resolution.key ?? `query:${normalized}`;
  safeUpdate((current) => ({
    ...current,
    zeroResultQueries: bumpCounter(current.zeroResultQueries, target, nowMs),
  }));
};

export const getFoodVisualDemandSnapshot = (): FoodVisualDemandData =>
  demandStorage.read().data;

export const rankFoodVisualDemand = (
  data: FoodVisualDemandData,
): RankedDemandEntry[] => {
  const keys = new Set([
    ...Object.keys(data.selections),
    ...Object.keys(data.zeroResultQueries),
  ]);
  return Array.from(keys)
    .map((key) => {
      const selections = data.selections[key]?.count ?? 0;
      const zeroResultQueries = data.zeroResultQueries[key]?.count ?? 0;
      return {
        key,
        selections,
        zeroResultQueries,
        score: selections * 2 + zeroResultQueries * 3,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      if (right.selections !== left.selections) {
        return right.selections - left.selections;
      }
      return left.key.localeCompare(right.key);
    });
};

export const getRankedFoodVisualDemand = (): RankedDemandEntry[] =>
  rankFoodVisualDemand(getFoodVisualDemandSnapshot());

export const resetFoodVisualDemandForTests = (): void => {
  Storage.removeItem(STORAGE_KEYS.FOOD_VISUAL_DEMAND);
  Storage.removeItem(STORAGE_KEYS.FOOD_VISUAL_DEMAND_QUARANTINE);
};
