import Storage from "@/src/storage";
import type {
  VaultBatch,
  VaultBatchMetadata,
  VaultScope,
  VaultStore,
} from "../types";
import { MAX_VAULT_COMPRESSED_BYTES, VAULT_STORAGE_KEY } from "./constants";

const VALID_SCOPES = new Set<VaultScope>([
  "foodLog",
  "history",
  "weightLog",
  "allEntries",
]);

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const nonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isVaultStore = (value: unknown): value is VaultStore =>
  Boolean(value) &&
  typeof value === "object" &&
  (value as VaultStore).version === 1 &&
  Array.isArray((value as VaultStore).batches);

const finiteCount = (value: unknown): number =>
  isFiniteNumber(value) && value > 0 ? Math.floor(value) : 0;

const assignDayField = (
  raw: Record<string, unknown>,
  metadata: VaultBatchMetadata,
  key: "startDay" | "endDay",
): void => {
  const value = raw[key];
  if (typeof value === "string" && DAY_PATTERN.test(value)) {
    metadata[key] = value;
  }
};

const assignStringListField = (
  raw: Record<string, unknown>,
  metadata: VaultBatchMetadata,
  key: "contextTags" | "itemTypes",
): void => {
  const value = raw[key];
  if (!Array.isArray(value)) return;
  metadata[key] = value.filter(
    (tag): tag is string => typeof tag === "string" && tag.length > 0,
  );
};

const sanitizeMetadata = (value: unknown): VaultBatchMetadata => {
  if (!isRecord(value)) return {};
  const metadata: VaultBatchMetadata = {};
  assignDayField(value, metadata, "startDay");
  assignDayField(value, metadata, "endDay");
  if (typeof value.keepToday === "boolean") metadata.keepToday = value.keepToday;
  if (isFiniteNumber(value.count)) metadata.count = Math.max(0, Math.floor(value.count));
  if (nonEmptyString(value.labelKey)) metadata.labelKey = value.labelKey;
  assignStringListField(value, metadata, "contextTags");
  assignStringListField(value, metadata, "itemTypes");
  return metadata;
};

const parseVaultBatchCore = (value: unknown): Partial<VaultBatch> | null => {
  if (!isRecord(value)) return null;
  const raw = value as Partial<VaultBatch>;
  if (!nonEmptyString(raw.id)) return null;
  if (!nonEmptyString(raw.payload)) return null;
  if (!raw.scope || !VALID_SCOPES.has(raw.scope)) return null;
  if (!isFiniteNumber(raw.createdAt)) return null;
  if (!isFiniteNumber(raw.expiresAt)) return null;
  return raw;
};

const resolveCompressedBytes = (raw: Partial<VaultBatch>): number => {
  if (isFiniteNumber(raw.compressedBytes) && raw.compressedBytes > 0) {
    return Math.floor(raw.compressedBytes);
  }
  return raw.payload!.length;
};

const resolveDeletedAt = (
  raw: Partial<VaultBatch>,
  createdAt: number,
): string => {
  if (nonEmptyString(raw.deletedAt)) return raw.deletedAt;
  return new Date(createdAt).toISOString();
};

const sanitizeVaultBatch = (value: unknown): VaultBatch | null => {
  const raw = parseVaultBatchCore(value);
  if (!raw) return null;
  const createdAt = raw.createdAt!;
  return {
    id: raw.id!,
    createdAt,
    deletedAt: resolveDeletedAt(raw, createdAt),
    expiresAt: raw.expiresAt!,
    scope: raw.scope!,
    metadata: sanitizeMetadata(raw.metadata),
    encoding: "zlib-base64",
    payload: raw.payload!,
    compressedBytes: resolveCompressedBytes(raw),
    entries: finiteCount(raw.entries),
  };
};

const emptyStore = (): VaultStore => ({ version: 1, batches: [] });

const sanitizeStoredBatches = (
  candidates: unknown[],
): { batches: VaultBatch[]; dropped: number } => {
  const batches: VaultBatch[] = [];
  let dropped = 0;
  for (const candidate of candidates) {
    const batch = sanitizeVaultBatch(candidate);
    if (!batch) {
      dropped += 1;
      continue;
    }
    batches.push(batch);
  }
  return { batches, dropped };
};

export const readVaultStore = (): {
  store: VaultStore;
  failed: number;
  error?: string;
} => {
  try {
    const raw = Storage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return { store: emptyStore(), failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!isVaultStore(parsed)) {
      return {
        store: emptyStore(),
        failed: 1,
        error: "corrupt_vault_store",
      };
    }
    const { batches, dropped } = sanitizeStoredBatches(parsed.batches);
    const failed = dropped > 0 ? 1 : 0;
    const result: { store: VaultStore; failed: number; error?: string } = {
      store: { version: 1, batches },
      failed,
    };
    if (dropped > 0) result.error = "corrupt_vault_batch";
    return result;
  } catch (error) {
    return {
      store: emptyStore(),
      failed: 1,
      error: error instanceof Error ? error.message : "vault_read_failed",
    };
  }
};

export const writeVaultStore = (
  store: VaultStore,
): { failed: number; error?: string } => {
  try {
    Storage.setItem(VAULT_STORAGE_KEY, JSON.stringify(store));
    return { failed: 0 };
  } catch (error) {
    return {
      failed: 1,
      error: error instanceof Error ? error.message : "vault_write_failed",
    };
  }
};

export const isUsableBatchSize = (batch: VaultBatch): boolean =>
  batch.compressedBytes <= MAX_VAULT_COMPRESSED_BYTES;
