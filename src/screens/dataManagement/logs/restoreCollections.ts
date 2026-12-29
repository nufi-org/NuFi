import type { StorageKey } from "@/src/storage";
import {
  FOOD_LOG_HISTORY_STORAGE_KEY,
  writeFoodLogHistory,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import type { FavoriteRecord } from "@/src/utils/favorites";
import { replaceFavoritesForRestore } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import { replaceCustomRecipesForRestore } from "@/src/utils/customRecipes";
import type { StoredWaterIntake, VaultPayload } from "../types";
import { errorText, readJsonArray, writeJson } from "./shared";
import {
  recordRestoreFailure,
  type RestoreWriteState,
} from "./restoreState";

export const mergeByKey = <T>(
  active: T[],
  incoming: T[] | undefined,
  getKey: (item: T) => string,
): { merged: T[]; added: number; skipped: number } => {
  if (!incoming || incoming.length === 0) {
    return { merged: active, added: 0, skipped: 0 };
  }
  const keys = new Set(active.map(getKey));
  const additions: T[] = [];
  let skipped = 0;
  for (const item of incoming) {
    const key = getKey(item);
    if (keys.has(key)) {
      skipped += 1;
      continue;
    }
    keys.add(key);
    additions.push(item);
  }
  return { merged: [...active, ...additions], added: additions.length, skipped };
};

const mealKey = (meal: StoredMeal): string =>
  meal.id
    ? `id:${meal.id}`
    : `ts:${meal.createdAt}|${meal.mealTime}|${meal.day ?? ""}`;

const historyKey = (entry: FoodLogHistoryEntry): string =>
  `${entry.foodId}|${entry.timestamp}|${entry.mealOrder}`;

const waterKey = (entry: StoredWaterIntake): string =>
  entry.id
    ? `id:${entry.id}`
    : `ts:${entry.createdAt}|${entry.ml}|${entry.day ?? ""}`;

interface CollectionRestoreSpec<T> {
  incoming: T[] | undefined;
  storageKey: StorageKey;
  getKey: (item: T) => string;
  write: (items: T[]) => { failed: number; error?: string };
  readError: string;
  writeError: string;
  state: RestoreWriteState;
}

const restoreCollection = <T>({
  incoming,
  storageKey,
  getKey,
  write,
  readError,
  writeError,
  state,
}: CollectionRestoreSpec<T>): void => {
  if (!incoming?.length) return;
  const active = readJsonArray<T>(storageKey);
  if (active.failed > 0) {
    recordRestoreFailure(
      state,
      active.failed,
      active.error ?? readError,
    );
    return;
  }
  const merged = mergeByKey(active.items, incoming, getKey);
  state.skipped += merged.skipped;
  if (merged.added === 0) return;
  const result = write(merged.merged);
  if (result.failed > 0) {
    recordRestoreFailure(
      state,
      result.failed,
      result.error ?? writeError,
    );
    return;
  }
  state.restored += merged.added;
};

const writeHistorySafely = (
  items: FoodLogHistoryEntry[],
): { failed: number; error?: string } => {
  try {
    writeFoodLogHistory(items);
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: errorText(error, "history_write_failed"),
    };
  }
};

interface ExternalRestoreResult {
  restored: number;
  skipped: number;
  failed: number;
  error?: string;
}

const restoreExternalCollection = <T>({
  incoming,
  restore,
  fallbackError,
  state,
}: {
  incoming: T[] | undefined;
  restore: (items: T[]) => ExternalRestoreResult;
  fallbackError: string;
  state: RestoreWriteState;
}): void => {
  if (!incoming?.length) return;
  try {
    const result = restore(incoming);
    state.restored += result.restored;
    state.skipped += result.skipped;
    state.failed += result.failed;
    if (result.error) state.errors.push(result.error);
  } catch (error) {
    recordRestoreFailure(state, 1, errorText(error, fallbackError));
  }
};

type CollectionKind = "meals" | "waterIntakes" | "foodLogHistory";

interface PayloadCollectionSpec {
  storageKey: StorageKey;
  getKey: (item: unknown) => string;
  write: (items: unknown[]) => { failed: number; error?: string };
  readError: string;
  writeError: string;
}

const asUnknownKey = <T>(getKey: (item: T) => string): ((item: unknown) => string) =>
  (item) => getKey(item as T);

const COLLECTION_SPECS: Record<CollectionKind, PayloadCollectionSpec> = {
  meals: {
    storageKey: "MEALS",
    getKey: asUnknownKey(mealKey),
    write: (items) => writeJson("MEALS", items),
    readError: "meals_read_failed",
    writeError: "meals_write_failed",
  },
  waterIntakes: {
    storageKey: "WATER_INTAKES",
    getKey: asUnknownKey(waterKey),
    write: (items) => writeJson("WATER_INTAKES", items),
    readError: "water_read_failed",
    writeError: "water_write_failed",
  },
  foodLogHistory: {
    storageKey: FOOD_LOG_HISTORY_STORAGE_KEY,
    getKey: asUnknownKey(historyKey),
    write: (items) => writeHistorySafely(items as FoodLogHistoryEntry[]),
    readError: "history_read_failed",
    writeError: "history_write_failed",
  },
};

export const restorePayloadCollection = (
  payload: VaultPayload,
  state: RestoreWriteState,
  kind: CollectionKind,
): void => {
  const spec = COLLECTION_SPECS[kind];
  restoreCollection<unknown>({
    incoming: payload[kind],
    storageKey: spec.storageKey,
    getKey: spec.getKey,
    write: spec.write,
    readError: spec.readError,
    writeError: spec.writeError,
    state,
  });
};

export const restoreFavorites = (payload: VaultPayload, state: RestoreWriteState): void =>
  restoreExternalCollection<FavoriteRecord>({
    incoming: payload.favorites,
    restore: replaceFavoritesForRestore,
    fallbackError: "favorites_restore_failed",
    state,
  });

export const restoreCustomRecipes = (payload: VaultPayload, state: RestoreWriteState): void =>
  restoreExternalCollection<CustomRecipe>({
    incoming: payload.customRecipes,
    restore: replaceCustomRecipesForRestore,
    fallbackError: "custom_recipes_restore_failed",
    state,
  });
