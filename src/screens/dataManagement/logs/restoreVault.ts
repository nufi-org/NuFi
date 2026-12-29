import { prepareForDataMutation } from "../raceGuard";
import {
  createOutcome,
  type DataOperationOutcome,
  type VaultPayload,
  type VaultScope,
} from "../types";
import { listActiveVaultBatches, readVaultBatchPayload, removeVaultBatch } from "../vault";
import {
  restoreCustomRecipes,
  restoreFavorites,
  restorePayloadCollection,
} from "./restoreCollections";
import {
  createRestoreState,
  type RestoreWriteState,
} from "./restoreState";
import { restoreWeights } from "./restoreWeights";

type CollectionField = "meals" | "waterIntakes" | "foodLogHistory";

const COLLECTION_FIELDS_BY_SCOPE: Record<VaultScope, CollectionField[]> = {
  foodLog: ["meals"],
  history: ["meals", "foodLogHistory"],
  weightLog: [],
  allEntries: ["meals", "waterIntakes", "foodLogHistory"],
};

const applyScopeRestorers = (
  payload: VaultPayload,
  state: RestoreWriteState,
  scope: VaultScope,
): void => {
  for (const field of COLLECTION_FIELDS_BY_SCOPE[scope]) {
    restorePayloadCollection(payload, state, field);
  }
  if (scope === "weightLog" || scope === "allEntries") {
    restoreWeights(payload, state);
  }
  if (scope === "allEntries") {
    restoreFavorites(payload, state);
    restoreCustomRecipes(payload, state);
  }
};

export const applyVaultPayload = (
  payload: VaultPayload,
  scope: VaultScope,
): RestoreWriteState => {
  const state = createRestoreState();
  applyScopeRestorers(payload, state, scope);
  return state;
};

const restoreBatchOutcome = (
  batchId: string,
  state: RestoreWriteState,
): DataOperationOutcome => {
  const removed = removeVaultBatch(batchId);
  return createOutcome({
    restored: state.restored,
    skipped: state.skipped,
    failed: removed.failed,
    ...(removed.failed > 0
      ? { errors: [removed.error ?? "vault_batch_remove_failed"] }
      : undefined),
  });
};

export const restoreVaultBatchById = (
  batchId: string,
  now: number = Date.now(),
): DataOperationOutcome => {
  prepareForDataMutation();
  const read = readVaultBatchPayload(batchId, now);
  if (read.failed > 0) {
    return createOutcome({
      failed: read.failed,
      errors: ["vault_payload_invalid"],
    });
  }
  if (read.skipped > 0) {
    return createOutcome({ skipped: 1, errors: ["vault_batch_not_found"] });
  }
  if (!read.batch) {
    return createOutcome({ skipped: 1, errors: ["vault_batch_not_found"] });
  }
  if (!read.payload) {
    return createOutcome({ skipped: 1, errors: ["vault_batch_not_found"] });
  }
  const state = applyVaultPayload(read.payload, read.batch.scope);
  if (state.failed > 0) {
    return createOutcome({
      restored: state.restored,
      skipped: state.skipped,
      failed: state.failed,
      errors: state.errors,
    });
  }
  return restoreBatchOutcome(batchId, state);
};

const sumOutcome = (
  outcomes: DataOperationOutcome[],
  getValue: (outcome: DataOperationOutcome) => number | undefined,
): number => outcomes.reduce((sum, outcome) => sum + (getValue(outcome) ?? 0), 0);

export const restoreAllVaultBatches = (
  now: number = Date.now(),
): DataOperationOutcome => {
  prepareForDataMutation();
  const { batches, failed } = listActiveVaultBatches(now);
  if (failed > 0) return createOutcome({ failed });
  const outcomes = batches.map((batch) =>
    restoreVaultBatchById(batch.id, now),
  );
  return {
    deleted: 0,
    skipped: sumOutcome(outcomes, (outcome) => outcome.skipped),
    failed: sumOutcome(outcomes, (outcome) => outcome.failed),
    restored: sumOutcome(outcomes, (outcome) => outcome.restored),
    errors: outcomes.flatMap((outcome) => outcome.errors ?? []),
  };
};
