import type { StoredMeal } from "@/src/utils/services/mealsService";
import { resolveRecordConsumedDay } from "@/src/utils/consumedAt";
import { prepareForDataMutation } from "../raceGuard";
import { createOutcome, type DataOperationOutcome, type VaultReport } from "../types";
import { capVaultPayload, writeVaultBatch } from "../vault";
import {
  dayInBounds,
  failedWriteOutcome,
  isVaultWritten,
  readJsonArray,
  vaultWriteFailure,
  resolveSelectionBounds,
  type CleanupExecutionOptions,
  type LogSelection,
  writeJson,
} from "./shared";

export type FoodLogSelection = LogSelection;

const mealMatchesBounds = (
  meal: StoredMeal,
  startDay?: string,
  endDay?: string,
): boolean =>
  dayInBounds(resolveRecordConsumedDay(meal), startDay, endDay);

export interface FoodLogCleanupPreview {
  entryCount: number;
  mealCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewFoodLogCleanup = (
  selection: FoodLogSelection,
): FoodLogCleanupPreview => {
  const bounds = resolveSelectionBounds(selection);
  if (!bounds.valid) {
    return { entryCount: 0, mealCount: 0, dayCount: 0, days: [], failed: 1 };
  }
  const { items, failed } = readJsonArray<StoredMeal>("MEALS");
  const matching = items.filter((meal) =>
    mealMatchesBounds(meal, bounds.startDay, bounds.endDay),
  );
  const days = Array.from(
    new Set(matching.map((meal) => resolveRecordConsumedDay(meal))),
  ).sort((a, b) => a.localeCompare(b));
  return {
    entryCount: matching.length,
    mealCount: matching.length,
    dayCount: days.length,
    days,
    failed,
  };
};

interface StagedFoodLogDeletion {
  ok: true;
  toDelete: StoredMeal[];
  skipped: number;
  vaultReport?: VaultReport;
}

type StagedOrFailure =
  | StagedFoodLogDeletion
  | { ok: false; outcome: DataOperationOutcome };

const stageFoodLogDeletion = ({
  matching,
  bounds,
  now,
}: {
  matching: StoredMeal[];
  bounds: { startDay?: string; endDay?: string };
  now: number;
}): StagedOrFailure => {
  const capped = capVaultPayload({ meals: matching });
  const vault = writeVaultBatch({
    scope: "foodLog",
    payload: capped.payload,
    metadata: {
      startDay: bounds.startDay,
      endDay: bounds.endDay,
      labelKey: "dataLayout.vaultScope.foodLog",
      contextTags: ["meals"],
      itemTypes: ["meal"],
    },
    now,
  });
  if (!isVaultWritten(vault.report)) {
    return { ok: false, outcome: vaultWriteFailure(vault.report) };
  }
  return {
    ok: true,
    toDelete: capped.payload.meals ?? [],
    skipped: capped.skipped,
    vaultReport: vault.report,
  };
};

export const deleteFoodLogSelection = (
  selection: FoodLogSelection,
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const bounds = resolveSelectionBounds(selection);
  if (!bounds.valid) {
    return createOutcome({ failed: 1, errors: ["invalid_range"] });
  }
  const read = readJsonArray<StoredMeal>("MEALS");
  if (read.failed > 0) {
    return failedWriteOutcome({
      failed: read.failed,
      error: read.error,
      fallbackError: "meals_read_failed",
    });
  }
  const matching = read.items.filter((meal) =>
    mealMatchesBounds(meal, bounds.startDay, bounds.endDay),
  );
  if (matching.length === 0) return createOutcome();
  const staged: StagedOrFailure = options.permanent
    ? { ok: true, toDelete: matching, skipped: 0 }
    : stageFoodLogDeletion({
        matching,
        bounds,
        now: options.now ?? Date.now(),
      });
  if (!staged.ok) return staged.outcome;
  const deleteSet = new Set<StoredMeal>(staged.toDelete);
  const remaining = read.items.filter((meal) => !deleteSet.has(meal));
  const write = writeJson("MEALS", remaining);
  if (write.failed > 0) {
    return failedWriteOutcome({
      failed: write.failed,
      error: write.error,
      vault: staged.vaultReport,
      fallbackError: "meals_write_failed",
    });
  }
  return createOutcome({
    deleted: staged.toDelete.length,
    skipped: staged.skipped,
    vault: staged.vaultReport,
  });
};
