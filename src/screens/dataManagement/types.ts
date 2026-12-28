import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import type { WeightHistory } from "@/src/query/hooks/userStorage";
import type { FavoriteRecord } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";

export type VaultScope =
  | "foodLog"
  | "history"
  | "weightLog"
  | "allEntries";

export interface StoredWaterIntake {
  id?: string;
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
}

export interface StoredWeightHistoryGroup {
  email: string | null;
  entries: WeightHistory[];
}

export interface VaultPayload {
  meals?: StoredMeal[];
  waterIntakes?: StoredWaterIntake[];
  foodLogHistory?: FoodLogHistoryEntry[];
  weightHistories?: StoredWeightHistoryGroup[];
  favorites?: FavoriteRecord[];
  customRecipes?: CustomRecipe[];
}

export type VaultContextTag =
  | "meals"
  | "waterIntakes"
  | "foodLogHistory"
  | "weightHistories"
  | "favorites"
  | "customRecipes";

export interface VaultBatchMetadata {
  startDay?: string;
  endDay?: string;
  keepToday?: boolean;
  count?: number;
  labelKey?: string;
  contextTags?: string[];
  itemTypes?: string[];
}

export interface VaultBatch {
  id: string;
  createdAt: number;
  deletedAt: string;
  expiresAt: number;
  scope: VaultScope;
  metadata: VaultBatchMetadata;
  encoding: "zlib-base64";
  payload: string;
  compressedBytes: number;
  entries: number;
}

export interface VaultStore {
  version: 1;
  batches: VaultBatch[];
}

export interface VaultReport {
  status: "written" | "failed" | "not_requested";
  batchId?: string;
  expiresAt?: number;
  writtenEntries?: number;
  skippedEntries?: number;
  pruned?: number;
  evicted?: number;
  error?: string;
}

export interface DataOperationOutcome {
  deleted: number;
  skipped: number;
  failed: number;
  vault?: VaultReport;
  undone?: boolean;
  restored?: number;
  errors?: string[];
}

export const createOutcome = (
  partial: Partial<DataOperationOutcome> = {},
): DataOperationOutcome => ({
  deleted: 0,
  skipped: 0,
  failed: 0,
  ...partial,
});

export const combineOutcomes = (
  outcomes: DataOperationOutcome[],
): DataOperationOutcome => {
  const errors: string[] = [];
  let vault: VaultReport | undefined;
  let undone = false;
  let restored = 0;
  for (const outcome of outcomes) {
    if (outcome.errors?.length) errors.push(...outcome.errors);
    if (outcome.vault) vault = outcome.vault;
    if (outcome.undone) undone = true;
    if (outcome.restored) restored += outcome.restored;
  }
  return {
    deleted: outcomes.reduce((sum, item) => sum + item.deleted, 0),
    skipped: outcomes.reduce((sum, item) => sum + item.skipped, 0),
    failed: outcomes.reduce((sum, item) => sum + item.failed, 0),
    ...(vault ? { vault } : {}),
    ...(undone ? { undone } : {}),
    ...(restored ? { restored } : {}),
    ...(errors.length ? { errors } : {}),
  };
};
