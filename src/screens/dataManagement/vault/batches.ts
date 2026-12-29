import Storage from "@/src/storage";
import type {
  DataOperationOutcome,
  VaultBatch,
  VaultPayload,
} from "../types";
import { createOutcome } from "../types";
import { VAULT_STORAGE_KEY } from "./constants";
import {
  isUsableBatchSize,
  readVaultStore,
  writeVaultStore,
} from "./store";
import { decompressVaultPayload } from "./encoding";

const sortBatchesDesc = (batches: VaultBatch[]): VaultBatch[] =>
  batches.sort((a, b) => b.createdAt - a.createdAt);

const isActiveBatch = (batch: VaultBatch, now: number): boolean => {
  if (!Number.isFinite(batch.expiresAt)) return false;
  if (batch.expiresAt <= now) return false;
  return isUsableBatchSize(batch);
};

export const pruneExpiredVaultBatches = (
  now: number = Date.now(),
): { removed: number; failed: number; batches: VaultBatch[] } => {
  const { store, failed: readFailed } = readVaultStore();
  if (readFailed > 0) {
    return { removed: 0, failed: readFailed, batches: [] };
  }
  const active = store.batches.filter((batch) => isActiveBatch(batch, now));
  const removed = store.batches.length - active.length;
  if (removed === 0) {
    return { removed: 0, failed: 0, batches: sortBatchesDesc(active) };
  }
  const write = writeVaultStore({ version: 1, batches: active });
  return {
    removed,
    failed: write.failed,
    batches: sortBatchesDesc(active),
  };
};

export const listActiveVaultBatches = (
  now: number = Date.now(),
): { batches: VaultBatch[]; failed: number; pruned: number } => {
  const result = pruneExpiredVaultBatches(now);
  return {
    batches: result.batches,
    failed: result.failed,
    pruned: result.removed,
  };
};

export interface VaultSummary {
  batchCount: number;
  entryCount: number;
  nextExpiryAt: number | null;
  batches: VaultBatch[];
  failed: number;
}

export const getVaultSummary = (now: number = Date.now()): VaultSummary => {
  const { batches, failed } = listActiveVaultBatches(now);
  const nextExpiryAt =
    batches.length > 0
      ? Math.min(...batches.map((batch) => batch.expiresAt))
      : null;
  return {
    batchCount: batches.length,
    entryCount: batches.reduce((sum, batch) => sum + (batch.entries || 0), 0),
    nextExpiryAt,
    batches,
    failed,
  };
};

export const readVaultBatchPayload = (
  batchId: string,
  now: number = Date.now(),
): {
  batch?: VaultBatch;
  payload?: VaultPayload;
  failed: number;
  skipped: number;
} => {
  const { batches, failed } = listActiveVaultBatches(now);
  if (failed > 0) return { failed, skipped: 0 };
  const batch = batches.find((entry) => entry.id === batchId);
  if (!batch) return { failed: 0, skipped: 1 };
  try {
    const payload = decompressVaultPayload(batch.payload);
    return { batch, payload, failed: 0, skipped: 0 };
  } catch {
    return { batch, failed: 1, skipped: 0 };
  }
};

export const removeVaultBatch = (
  batchId: string,
): { removed: boolean; failed: number; error?: string } => {
  const { store, failed: readFailed, error } = readVaultStore();
  if (readFailed > 0) return { removed: false, failed: readFailed, error };
  const next = store.batches.filter((batch) => batch.id !== batchId);
  if (next.length === store.batches.length) {
    return { removed: false, failed: 0 };
  }
  const write = writeVaultStore({ version: 1, batches: next });
  return {
    removed: write.failed === 0,
    failed: write.failed,
    error: write.error,
  };
};

const purgeStoredVault = (batchCount: number): DataOperationOutcome => {
  try {
    Storage.removeItem(VAULT_STORAGE_KEY);
    return createOutcome({
      deleted: batchCount,
      vault: { status: "written", writtenEntries: 0, pruned: batchCount },
    });
  } catch (error) {
    return createOutcome({
      failed: 1,
      vault: {
        status: "failed",
        error: error instanceof Error ? error.message : "vault_purge_failed",
      },
    });
  }
};

export const purgeVaultPermanently = (
  now: number = Date.now(),
): DataOperationOutcome => {
  const { batches, failed } = listActiveVaultBatches(now);
  if (failed > 0) {
    return createOutcome({
      failed,
      vault: { status: "failed", error: "vault_read_failed" },
    });
  }
  if (batches.length === 0) {
    return createOutcome({
      deleted: 0,
      vault: { status: "written", writtenEntries: 0, pruned: 0 },
    });
  }
  return purgeStoredVault(batches.length);
};
