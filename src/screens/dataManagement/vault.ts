import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import Storage from "@/src/storage";
import type {
  DataOperationOutcome,
  VaultBatch,
  VaultBatchMetadata,
  VaultPayload,
  VaultReport,
  VaultScope,
  VaultStore,
} from "./types";
import { createOutcome } from "./types";

export const VAULT_STORAGE_KEY = "DATA_LAYOUT_VAULT" as const;
export const VAULT_TTL_DAYS = 7;
export const VAULT_TTL_MS = VAULT_TTL_DAYS * 24 * 60 * 60 * 1000;
export const MAX_VAULT_BATCHES = 24;
export const MAX_VAULT_ENTRIES_PER_BATCH = 5000;
export const MAX_VAULT_COMPRESSED_BYTES = 1024 * 1024;

const B64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const bytesToBase64 = (bytes: Uint8Array): string => {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += B64[(triplet >> 18) & 63];
    output += B64[(triplet >> 12) & 63];
    output += i + 1 < bytes.length ? B64[(triplet >> 6) & 63] : "=";
    output += i + 2 < bytes.length ? B64[triplet & 63] : "=";
  }
  return output;
};

const base64ToBytes = (value: string): Uint8Array => {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const length = (clean.length * 3) / 4 - padding;
  const bytes = new Uint8Array(Math.max(0, length));
  let outIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64.indexOf(clean[i] ?? "A");
    const c1 = B64.indexOf(clean[i + 1] ?? "A");
    const c2 = B64.indexOf(clean[i + 2] ?? "A");
    const c3 = B64.indexOf(clean[i + 3] ?? "A");
    const triplet = (c0 << 18) | (c1 << 12) | ((c2 < 0 ? 0 : c2) << 6) | (c3 < 0 ? 0 : c3);
    if (outIndex < bytes.length) bytes[outIndex++] = (triplet >> 16) & 255;
    if (outIndex < bytes.length) bytes[outIndex++] = (triplet >> 8) & 255;
    if (outIndex < bytes.length) bytes[outIndex++] = triplet & 255;
  }
  return bytes;
};

export const compressVaultPayload = (payload: VaultPayload): string => {
  const json = JSON.stringify(payload);
  return bytesToBase64(zlibSync(strToU8(json)));
};

export const decompressVaultPayload = (encoded: string): VaultPayload => {
  const json = strFromU8(unzlibSync(base64ToBytes(encoded)));
  const parsed = JSON.parse(json) as VaultPayload;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("invalid_vault_payload");
  }
  return parsed;
};

export const countVaultPayloadEntries = (payload: VaultPayload): number =>
  (payload.meals?.length ?? 0) +
  (payload.waterIntakes?.length ?? 0) +
  (payload.foodLogHistory?.length ?? 0) +
  (payload.weightHistories?.reduce((sum, group) => sum + group.entries.length, 0) ?? 0) +
  (payload.favorites?.length ?? 0) +
  (payload.customRecipes?.length ?? 0);

const roundRobinKeys: (keyof VaultPayload)[] = [
  "meals",
  "waterIntakes",
  "foodLogHistory",
  "weightHistories",
  "favorites",
  "customRecipes",
];

export const deriveVaultContextTags = (payload: VaultPayload): string[] => {
  const tags: string[] = [];
  if (payload.meals?.length) tags.push("meals");
  if (payload.waterIntakes?.length) tags.push("waterIntakes");
  if (payload.foodLogHistory?.length) tags.push("foodLogHistory");
  if (payload.weightHistories?.some((group) => group.entries.length > 0)) {
    tags.push("weightHistories");
  }
  if (payload.favorites?.length) tags.push("favorites");
  if (payload.customRecipes?.length) tags.push("customRecipes");
  return tags;
};

export const capVaultPayload = (
  payload: VaultPayload,
  maxEntries: number = MAX_VAULT_ENTRIES_PER_BATCH,
): { payload: VaultPayload; kept: number; skipped: number } => {
  const total = countVaultPayloadEntries(payload);
  if (total <= maxEntries) {
    return { payload, kept: total, skipped: 0 };
  }

  const next: VaultPayload = {};
  if (payload.meals) next.meals = [];
  if (payload.waterIntakes) next.waterIntakes = [];
  if (payload.foodLogHistory) next.foodLogHistory = [];
  if (payload.weightHistories) next.weightHistories = [];
  if (payload.favorites) next.favorites = [];
  if (payload.customRecipes) next.customRecipes = [];

  const cursors = new Map<string, number>();
  const weightCursors = new Map<number, number>();
  let kept = 0;
  let progressed = true;
  while (kept < maxEntries && progressed) {
    progressed = false;
    for (const key of roundRobinKeys) {
      if (kept >= maxEntries) break;
      if (key === "meals" && payload.meals) {
        const cursor = cursors.get(key) ?? 0;
        if (cursor < payload.meals.length) {
          next.meals!.push(payload.meals[cursor]!);
          cursors.set(key, cursor + 1);
          kept += 1;
          progressed = true;
        }
      } else if (key === "waterIntakes" && payload.waterIntakes) {
        const cursor = cursors.get(key) ?? 0;
        if (cursor < payload.waterIntakes.length) {
          next.waterIntakes!.push(payload.waterIntakes[cursor]!);
          cursors.set(key, cursor + 1);
          kept += 1;
          progressed = true;
        }
      } else if (key === "foodLogHistory" && payload.foodLogHistory) {
        const cursor = cursors.get(key) ?? 0;
        if (cursor < payload.foodLogHistory.length) {
          next.foodLogHistory!.push(payload.foodLogHistory[cursor]!);
          cursors.set(key, cursor + 1);
          kept += 1;
          progressed = true;
        }
      } else if (key === "weightHistories" && payload.weightHistories) {
        for (let g = 0; g < payload.weightHistories.length; g += 1) {
          const group = payload.weightHistories[g]!;
          const entryCursor = weightCursors.get(g) ?? 0;
          if (entryCursor >= group.entries.length) continue;
          let target = next.weightHistories!.find(
            (candidate) => candidate.email === group.email,
          );
          if (!target) {
            target = { email: group.email, entries: [] };
            next.weightHistories!.push(target);
          }
          target.entries.push(group.entries[entryCursor]!);
          weightCursors.set(g, entryCursor + 1);
          kept += 1;
          progressed = true;
          break;
        }
      } else if (key === "favorites" && payload.favorites) {
        const cursor = cursors.get(key) ?? 0;
        if (cursor < payload.favorites.length) {
          next.favorites!.push(payload.favorites[cursor]!);
          cursors.set(key, cursor + 1);
          kept += 1;
          progressed = true;
        }
      } else if (key === "customRecipes" && payload.customRecipes) {
        const cursor = cursors.get(key) ?? 0;
        if (cursor < payload.customRecipes.length) {
          next.customRecipes!.push(payload.customRecipes[cursor]!);
          cursors.set(key, cursor + 1);
          kept += 1;
          progressed = true;
        }
      }
    }
  }

  return { payload: next, kept, skipped: total - kept };
};

const isVaultStore = (value: unknown): value is VaultStore =>
  Boolean(value) &&
  typeof value === "object" &&
  (value as VaultStore).version === 1 &&
  Array.isArray((value as VaultStore).batches);

const VALID_SCOPES = new Set<VaultScope>([
  "foodLog",
  "history",
  "weightLog",
  "allEntries",
]);

const finiteCount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

const sanitizeMetadata = (value: unknown): VaultBatchMetadata => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const metadata: VaultBatchMetadata = {};
  if (typeof raw.startDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDay)) {
    metadata.startDay = raw.startDay;
  }
  if (typeof raw.endDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDay)) {
    metadata.endDay = raw.endDay;
  }
  if (typeof raw.keepToday === "boolean") metadata.keepToday = raw.keepToday;
  if (typeof raw.count === "number" && Number.isFinite(raw.count)) {
    metadata.count = Math.max(0, Math.floor(raw.count));
  }
  if (typeof raw.labelKey === "string" && raw.labelKey) {
    metadata.labelKey = raw.labelKey;
  }
  if (Array.isArray(raw.contextTags)) {
    metadata.contextTags = raw.contextTags.filter(
      (tag): tag is string => typeof tag === "string" && tag.length > 0,
    );
  }
  if (Array.isArray(raw.itemTypes)) {
    metadata.itemTypes = raw.itemTypes.filter(
      (tag): tag is string => typeof tag === "string" && tag.length > 0,
    );
  }
  return metadata;
};

const sanitizeVaultBatch = (value: unknown): VaultBatch | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Partial<VaultBatch>;
  if (typeof raw.id !== "string" || !raw.id) return null;
  if (typeof raw.payload !== "string" || !raw.payload) return null;
  if (!raw.scope || !VALID_SCOPES.has(raw.scope)) return null;
  if (
    typeof raw.createdAt !== "number" ||
    !Number.isFinite(raw.createdAt) ||
    typeof raw.expiresAt !== "number" ||
    !Number.isFinite(raw.expiresAt)
  ) {
    return null;
  }
  const compressedBytes =
    typeof raw.compressedBytes === "number" &&
    Number.isFinite(raw.compressedBytes) &&
    raw.compressedBytes > 0
      ? Math.floor(raw.compressedBytes)
      : raw.payload.length;
  const entries = finiteCount(raw.entries);
  const deletedAt =
    typeof raw.deletedAt === "string" && raw.deletedAt
      ? raw.deletedAt
      : new Date(raw.createdAt).toISOString();
  return {
    id: raw.id,
    createdAt: raw.createdAt,
    deletedAt,
    expiresAt: raw.expiresAt,
    scope: raw.scope,
    metadata: sanitizeMetadata(raw.metadata),
    encoding: "zlib-base64",
    payload: raw.payload,
    compressedBytes,
    entries,
  };
};

export const readVaultStore = (): {
  store: VaultStore;
  failed: number;
  error?: string;
} => {
  try {
    const raw = Storage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return { store: { version: 1, batches: [] }, failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!isVaultStore(parsed)) {
      return {
        store: { version: 1, batches: [] },
        failed: 1,
        error: "corrupt_vault_store",
      };
    }
    const batches: VaultBatch[] = [];
    let dropped = 0;
    for (const candidate of parsed.batches) {
      const batch = sanitizeVaultBatch(candidate);
      if (!batch) {
        dropped += 1;
        continue;
      }
      batches.push(batch);
    }
    return {
      store: { version: 1, batches },
      failed: dropped > 0 ? 1 : 0,
      ...(dropped > 0 ? { error: "corrupt_vault_batch" } : {}),
    };
  } catch (error) {
    return {
      store: { version: 1, batches: [] },
      failed: 1,
      error: error instanceof Error ? error.message : "vault_read_failed",
    };
  }
};

const writeVaultStore = (store: VaultStore): { failed: number; error?: string } => {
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

export const pruneExpiredVaultBatches = (
  now: number = Date.now(),
): { removed: number; failed: number; batches: VaultBatch[] } => {
  const { store, failed: readFailed } = readVaultStore();
  if (readFailed > 0) {
    return { removed: 0, failed: readFailed, batches: [] };
  }
  const active = store.batches.filter(
    (batch) =>
      Number.isFinite(batch.expiresAt) &&
      batch.expiresAt > now &&
      batch.compressedBytes <= MAX_VAULT_COMPRESSED_BYTES,
  );
  const removed = store.batches.length - active.length;
  if (removed === 0) {
    return {
      removed: 0,
      failed: 0,
      batches: active.sort((a, b) => b.createdAt - a.createdAt),
    };
  }
  const write = writeVaultStore({ version: 1, batches: active });
  return {
    removed,
    failed: write.failed,
    batches: active.sort((a, b) => b.createdAt - a.createdAt),
  };
};

const createBatchId = (createdAt: number): string =>
  `vault-${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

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

  let encoded: string;
  try {
    encoded = compressVaultPayload(payload);
  } catch (error) {
    const report: VaultReport = {
      status: "failed",
      error: error instanceof Error ? error.message : "vault_compress_failed",
    };
    return {
      report,
      outcome: createOutcome({ failed: 1, vault: report, errors: [report.error!] }),
    };
  }

  const compressedBytes = encoded.length;
  if (compressedBytes > MAX_VAULT_COMPRESSED_BYTES) {
    const report: VaultReport = {
      status: "failed",
      error: "vault_capacity_exceeded",
    };
    return {
      report,
      outcome: createOutcome({ failed: 1, vault: report, errors: [report.error!] }),
    };
  }

  const read = readVaultStore();
  const existingBatches = read.store.batches.filter(
    (candidate) =>
      candidate.expiresAt > now &&
      candidate.compressedBytes <= MAX_VAULT_COMPRESSED_BYTES,
  );
  const prune = {
    removed: read.store.batches.length - existingBatches.length,
  };

  const batch: VaultBatch = {
    id: createBatchId(now),
    createdAt: now,
    deletedAt: new Date(now).toISOString(),
    expiresAt: now + VAULT_TTL_MS,
    scope,
    metadata: {
      ...metadata,
      count: entries,
      contextTags:
        metadata.contextTags && metadata.contextTags.length > 0
          ? metadata.contextTags
          : deriveVaultContextTags(payload),
    },
    encoding: "zlib-base64",
    payload: encoded,
    compressedBytes,
    entries,
  };
  const nextBatches = [batch, ...existingBatches].sort(
    (a, b) => b.createdAt - a.createdAt,
  );
  let evicted = 0;
  while (nextBatches.length > MAX_VAULT_BATCHES) {
    nextBatches.pop();
    evicted += 1;
  }
  const write = writeVaultStore({ version: 1, batches: nextBatches });
  if (write.failed > 0) {
    const report: VaultReport = {
      status: "failed",
      error: write.error ?? "vault_write_failed",
      pruned: prune.removed,
    };
    return {
      report,
      outcome: createOutcome({
        failed: 1,
        vault: report,
        errors: [report.error!],
      }),
    };
  }
  const report: VaultReport = {
    status: "written",
    batchId: batch.id,
    expiresAt: batch.expiresAt,
    writtenEntries: entries,
    skippedEntries: 0,
    pruned: prune.removed + evicted,
  };
  return { report, outcome: createOutcome({ vault: report }) };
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
  return {
    batchCount: batches.length,
    entryCount: batches.reduce((sum, batch) => sum + (batch.entries || 0), 0),
    nextExpiryAt: batches.length
      ? Math.min(...batches.map((batch) => batch.expiresAt))
      : null,
    batches,
    failed,
  };
};

export const readVaultBatchPayload = (
  batchId: string,
  now: number = Date.now(),
): { batch?: VaultBatch; payload?: VaultPayload; failed: number; skipped: number } => {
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
  try {
    Storage.removeItem(VAULT_STORAGE_KEY);
    return createOutcome({
      deleted: batches.length,
      vault: {
        status: "written",
        writtenEntries: 0,
        pruned: batches.length,
      },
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
