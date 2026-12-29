import type {
  DataOperationOutcome,
  VaultBatch,
  VaultBatchMetadata,
  VaultPayload,
  VaultReport,
  VaultScope,
} from "../types";
import { createOutcome } from "../types";
import {
  MAX_VAULT_BATCHES,
  MAX_VAULT_COMPRESSED_BYTES,
  VAULT_TTL_MS,
} from "./constants";
import { compressVaultPayload } from "./encoding";
import { countVaultPayloadEntries, deriveVaultContextTags } from "./payload";
import { readVaultStore, writeVaultStore } from "./store";

const createBatchId = (createdAt: number): string =>
  `vault-${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const failedBatchResult = (
  error: string,
  pruned?: number,
): { report: VaultReport; outcome: DataOperationOutcome } => {
  const report: VaultReport = { status: "failed", error };
  if (pruned !== undefined) report.pruned = pruned;
  return {
    report,
    outcome: createOutcome({ failed: 1, vault: report, errors: [error] }),
  };
};

const encodeVaultPayload = (
  payload: VaultPayload,
): { encoded?: string; failure?: { report: VaultReport; outcome: DataOperationOutcome } } => {
  let encoded: string;
  try {
    encoded = compressVaultPayload(payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "vault_compress_failed";
    return { failure: failedBatchResult(message) };
  }
  if (encoded.length > MAX_VAULT_COMPRESSED_BYTES) {
    return { failure: failedBatchResult("vault_capacity_exceeded") };
  }
  return { encoded };
};

const buildVaultBatch = ({
  scope,
  payload,
  metadata,
  encoded,
  entries,
  now,
}: {
  scope: VaultScope;
  payload: VaultPayload;
  metadata: VaultBatchMetadata;
  encoded: string;
  entries: number;
  now: number;
}): VaultBatch => {
  const contextTags =
    metadata.contextTags && metadata.contextTags.length > 0
      ? metadata.contextTags
      : deriveVaultContextTags(payload);
  return {
    id: createBatchId(now),
    createdAt: now,
    deletedAt: new Date(now).toISOString(),
    expiresAt: now + VAULT_TTL_MS,
    scope,
    metadata: { ...metadata, count: entries, contextTags },
    encoding: "zlib-base64",
    payload: encoded,
    compressedBytes: encoded.length,
    entries,
  };
};

const collectExistingBatches = (batches: VaultBatch[], now: number): VaultBatch[] =>
  batches.filter(
    (candidate) =>
      candidate.expiresAt > now &&
      candidate.compressedBytes <= MAX_VAULT_COMPRESSED_BYTES,
  );

const trimVaultBatches = (
  batches: VaultBatch[],
): { batches: VaultBatch[]; evicted: number } => {
  const sorted = [...batches].sort((a, b) => b.createdAt - a.createdAt);
  let evicted = 0;
  while (sorted.length > MAX_VAULT_BATCHES) {
    sorted.pop();
    evicted += 1;
  }
  return { batches: sorted, evicted };
};

export const writeVaultBatch = ({
  scope,
  payload,
  metadata = {},
  now = Date.now(),
}: {
  scope: VaultScope;
  payload: VaultPayload;
  metadata?: VaultBatchMetadata;
  now?: number;
}): { report: VaultReport; outcome: DataOperationOutcome } => {
  const entries = countVaultPayloadEntries(payload);
  if (entries === 0) {
    return {
      report: { status: "written", writtenEntries: 0, skippedEntries: 0 },
      outcome: createOutcome(),
    };
  }
  const encoded = encodeVaultPayload(payload);
  if (!encoded.encoded) return encoded.failure!;
  const read = readVaultStore();
  const existingBatches = collectExistingBatches(read.store.batches, now);
  const prunedCount = read.store.batches.length - existingBatches.length;
  const batch = buildVaultBatch({
    scope,
    payload,
    metadata,
    encoded: encoded.encoded,
    entries,
    now,
  });
  const trimmed = trimVaultBatches([batch, ...existingBatches]);
  const write = writeVaultStore({ version: 1, batches: trimmed.batches });
  if (write.failed > 0) {
    return failedBatchResult(write.error ?? "vault_write_failed", prunedCount);
  }
  const report: VaultReport = {
    status: "written",
    batchId: batch.id,
    expiresAt: batch.expiresAt,
    writtenEntries: entries,
    skippedEntries: 0,
    pruned: prunedCount + trimmed.evicted,
  };
  return { report, outcome: createOutcome({ vault: report }) };
};
