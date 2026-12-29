import {
  formatLocalDayKey,
  parseValidDate,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import {
  FOOD_LOG_HISTORY_STORAGE_KEY,
  writeFoodLogHistory,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import { prepareForDataMutation } from "../raceGuard";
import { createOutcome, type DataOperationOutcome, type VaultReport } from "../types";
import { capVaultPayload, writeVaultBatch } from "../vault";
import {
  DAY_PATTERN,
  HISTORY_LIMIT,
  errorText,
  isVaultWritten,
  isValidDay,
  readJsonArray,
  vaultWriteFailure,
  writeJson,
} from "./shared";

export type HistoryCleanupSelection = {
  cutoffDay: string;
  keepToday?: boolean;
  permanent?: boolean;
  now?: number;
};

const historyDay = (entry: FoodLogHistoryEntry): string => {
  if (typeof entry.day === "string" && DAY_PATTERN.test(entry.day)) {
    return entry.day;
  }
  const parsed = parseValidDate(entry.timestamp);
  return parsed ? formatLocalDayKey(parsed) : entry.timestamp.slice(0, 10);
};

const matchesHistoryCutoff = (
  day: string,
  cutoffDay: string,
  keepToday: boolean,
  today: string,
): boolean => day <= cutoffDay && (!keepToday || day !== today);

interface HistoryMatches {
  meals: StoredMeal[];
  history: FoodLogHistoryEntry[];
}

const collectHistoryMatches = ({
  meals,
  history,
  cutoffDay,
  keepToday,
  today,
}: {
  meals: StoredMeal[];
  history: FoodLogHistoryEntry[];
  cutoffDay: string;
  keepToday: boolean;
  today: string;
}): HistoryMatches => ({
  meals: meals.filter((meal) =>
    matchesHistoryCutoff(
      resolveRecordConsumedDay(meal),
      cutoffDay,
      keepToday,
      today,
    ),
  ),
  history: history.filter((entry) =>
    matchesHistoryCutoff(historyDay(entry), cutoffDay, keepToday, today),
  ),
});

export interface HistoryCleanupPreview {
  entryCount: number;
  mealCount: number;
  historyCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewHistoryCleanup = (
  selection: Omit<HistoryCleanupSelection, "permanent" | "now">,
): HistoryCleanupPreview => {
  if (!isValidDay(selection.cutoffDay)) {
    return {
      entryCount: 0,
      mealCount: 0,
      historyCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    };
  }
  const today = formatLocalDayKey(new Date());
  const keepToday = selection.keepToday !== false;
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  const matches = collectHistoryMatches({
    meals: mealsRead.items,
    history: historyRead.items,
    cutoffDay: selection.cutoffDay,
    keepToday,
    today,
  });
  const days = Array.from(
    new Set([
      ...matches.meals.map((meal) => resolveRecordConsumedDay(meal)),
      ...matches.history.map(historyDay),
    ]),
  ).sort((a, b) => a.localeCompare(b));
  return {
    entryCount: matches.meals.length + matches.history.length,
    mealCount: matches.meals.length,
    historyCount: matches.history.length,
    dayCount: days.length,
    days,
    failed: mealsRead.failed + historyRead.failed,
  };
};

const collectReadErrors = (reads: {
  meals: { failed: number; error?: string };
  history: { failed: number; error?: string };
}): { failed: number; errors: string[] } => {
  const failed = reads.meals.failed + reads.history.failed;
  const errors: string[] = [];
  if (reads.meals.failed > 0) {
    errors.push(reads.meals.error ?? "meals_read_failed");
  }
  if (reads.history.failed > 0) {
    errors.push(reads.history.error ?? "history_read_failed");
  }
  return { failed, errors };
};

interface StagedHistoryDeletion {
  ok: true;
  mealsToDelete: StoredMeal[];
  historyToDelete: FoodLogHistoryEntry[];
  skipped: number;
  vaultReport?: VaultReport;
}

type StagedHistoryOrFailure =
  | StagedHistoryDeletion
  | { ok: false; outcome: DataOperationOutcome };

const stageHistoryDeletion = ({
  matching,
  cutoffDay,
  keepToday,
  now,
}: {
  matching: HistoryMatches;
  cutoffDay: string;
  keepToday: boolean;
  now: number;
}): StagedHistoryOrFailure => {
  const capped = capVaultPayload({
    meals: matching.meals,
    foodLogHistory: matching.history,
  });
  const contextTags: string[] = [];
  if (capped.payload.meals?.length) contextTags.push("meals");
  if (capped.payload.foodLogHistory?.length) {
    contextTags.push("foodLogHistory");
  }
  const vault = writeVaultBatch({
    scope: "history",
    payload: capped.payload,
    metadata: {
      endDay: cutoffDay,
      keepToday,
      labelKey: "dataLayout.vaultScope.history",
      contextTags,
      itemTypes: ["meal", "history"],
    },
    now,
  });
  if (!isVaultWritten(vault.report)) {
    return { ok: false, outcome: vaultWriteFailure(vault.report) };
  }
  return {
    ok: true,
    mealsToDelete: capped.payload.meals ?? [],
    historyToDelete: capped.payload.foodLogHistory ?? [],
    skipped: capped.skipped,
    vaultReport: vault.report,
  };
};

const writeRemainingHistory = (
  entries: FoodLogHistoryEntry[],
  toDelete: FoodLogHistoryEntry[],
): { deleted: number; failed: number; error?: string } => {
  const deleteSet = new Set<FoodLogHistoryEntry>(toDelete);
  const remaining = entries
    .filter((entry) => !deleteSet.has(entry))
    .slice(-HISTORY_LIMIT);
  try {
    writeFoodLogHistory(remaining);
    return { deleted: toDelete.length, failed: 0 };
  } catch (error) {
    return {
      deleted: 0,
      failed: 1,
      error: errorText(error, "history_write_failed"),
    };
  }
};

interface HistoryDeleteTotals {
  deleted: number;
  failed: number;
  errors: string[];
}

const applyMealHistoryDeletion = ({
  meals,
  toDelete,
}: {
  meals: StoredMeal[];
  toDelete: StoredMeal[];
}): HistoryDeleteTotals => {
  if (toDelete.length === 0) return { deleted: 0, failed: 0, errors: [] };
  const deleteSet = new Set<StoredMeal>(toDelete);
  const remaining = meals.filter((meal) => !deleteSet.has(meal));
  const write = writeJson("MEALS", remaining);
  if (write.failed > 0) {
    return {
      deleted: 0,
      failed: write.failed,
      errors: [write.error ?? "meals_write_failed"],
    };
  }
  return { deleted: toDelete.length, failed: 0, errors: [] };
};

const applyHistoryFileDeletion = ({
  history,
  toDelete,
}: {
  history: FoodLogHistoryEntry[];
  toDelete: FoodLogHistoryEntry[];
}): HistoryDeleteTotals => {
  if (toDelete.length === 0) return { deleted: 0, failed: 0, errors: [] };
  const historyWrite = writeRemainingHistory(history, toDelete);
  return {
    deleted: historyWrite.deleted,
    failed: historyWrite.failed,
    errors: historyWrite.error ? [historyWrite.error] : [],
  };
};

const applyHistoryDeletion = ({
  staged,
  meals,
  history,
}: {
  staged: StagedHistoryDeletion;
  meals: StoredMeal[];
  history: FoodLogHistoryEntry[];
}): HistoryDeleteTotals => {
  const mealResult = applyMealHistoryDeletion({
    meals,
    toDelete: staged.mealsToDelete,
  });
  const historyResult = applyHistoryFileDeletion({
    history,
    toDelete: staged.historyToDelete,
  });
  return {
    deleted: mealResult.deleted + historyResult.deleted,
    failed: mealResult.failed + historyResult.failed,
    errors: [...mealResult.errors, ...historyResult.errors],
  };
};

export const deleteHistorySelection = (
  selection: HistoryCleanupSelection,
): DataOperationOutcome => {
  prepareForDataMutation();
  if (!isValidDay(selection.cutoffDay)) {
    return createOutcome({ failed: 1, errors: ["invalid_cutoff_day"] });
  }
  const now = selection.now ?? Date.now();
  const today = formatLocalDayKey(new Date(now));
  const keepToday = selection.keepToday !== false;
  const mealsRead = readJsonArray<StoredMeal>("MEALS");
  const historyRead = readJsonArray<FoodLogHistoryEntry>(
    FOOD_LOG_HISTORY_STORAGE_KEY,
  );
  const readErrors = collectReadErrors({
    meals: mealsRead,
    history: historyRead,
  });
  if (readErrors.failed > 0) {
    return createOutcome({
      failed: readErrors.failed,
      errors: readErrors.errors,
    });
  }
  const matches = collectHistoryMatches({
    meals: mealsRead.items,
    history: historyRead.items,
    cutoffDay: selection.cutoffDay,
    keepToday,
    today,
  });
  if (matches.meals.length === 0 && matches.history.length === 0) {
    return createOutcome();
  }
  const staged: StagedHistoryOrFailure = selection.permanent
    ? {
        ok: true,
        mealsToDelete: matches.meals,
        historyToDelete: matches.history,
        skipped: 0,
      }
    : stageHistoryDeletion({
        matching: matches,
        cutoffDay: selection.cutoffDay,
        keepToday,
        now,
      });
  if (!staged.ok) return staged.outcome;
  const totals = applyHistoryDeletion({
    staged,
    meals: mealsRead.items,
    history: historyRead.items,
  });
  return createOutcome({
    deleted: totals.deleted,
    skipped: staged.skipped,
    failed: totals.failed,
    vault: staged.vaultReport,
    ...(totals.errors.length ? { errors: totals.errors } : undefined),
  });
};
