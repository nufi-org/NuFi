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

function collectOutcomeErrors(outcomes: DataOperationOutcome[]): string[] {
  return outcomes.flatMap((outcome) => outcome.errors ?? []);
}

function findLastVault(outcomes: DataOperationOutcome[]): VaultReport | undefined {
  let vault: VaultReport | undefined;
  for (const outcome of outcomes) {
    if (outcome.vault) vault = outcome.vault;
  }
  return vault;
}

function sumOutcomeField(
  outcomes: DataOperationOutcome[],
  field: "deleted" | "skipped" | "failed",
): number {
  return outcomes.reduce((sum, item) => sum + item[field], 0);
}

export const combineOutcomes = (
  outcomes: DataOperationOutcome[],
): DataOperationOutcome => {
  const errors = collectOutcomeErrors(outcomes);
  const vault = findLastVault(outcomes);
  const undone = outcomes.some((outcome) => Boolean(outcome.undone));
  const restored = outcomes.reduce((sum, item) => sum + (item.restored ?? 0), 0);
  const result = createOutcome({
    deleted: sumOutcomeField(outcomes, "deleted"),
    skipped: sumOutcomeField(outcomes, "skipped"),
    failed: sumOutcomeField(outcomes, "failed"),
  });
  if (vault) result.vault = vault;
  if (undone) result.undone = true;
  if (restored) result.restored = restored;
  if (errors.length) result.errors = errors;
  return result;
};