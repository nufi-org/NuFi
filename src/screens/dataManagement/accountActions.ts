import { combineOutcomes, type DataOperationOutcome } from "./types";
import { deleteAllEntriesToVault } from "./logsManager";
import { resetAllLayoutsWithUndo } from "./layoutManager";
import { resetPreferencesToDefault } from "./preferencesManager";
import {
  invalidateQueriesAfterMutation,
  prepareForDataMutation,
} from "./raceGuard";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";

export interface DeleteAllEntriesOptions {
  resetLayouts?: boolean;
  resetPreferences?: boolean;
  now?: number;
}

export const deleteAllEntriesKeepAccount = (
  options: DeleteAllEntriesOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const outcomes: DataOperationOutcome[] = [];
  outcomes.push(deleteAllEntriesToVault({ permanent: false, now: options.now }));
  if (options.resetLayouts) {
    outcomes.push(resetAllLayoutsWithUndo("CLEAR_LOGS"));
  }
  if (options.resetPreferences) {
    outcomes.push(resetPreferencesToDefault());
  }
  invalidateQueriesAfterMutation();
  try {
    clearLiveMealSnapshotCache();
    useNutritionSystemStore.getState().syncUsageSignals();
  } catch {
    // In-memory sync is best-effort.
  }
  return combineOutcomes(outcomes);
};

export const finalizeDataMutation = (): void => {
  invalidateQueriesAfterMutation();
  try {
    clearLiveMealSnapshotCache();
    useNutritionSystemStore.getState().syncUsageSignals();
  } catch {
    // In-memory sync is best-effort.
  }
};
