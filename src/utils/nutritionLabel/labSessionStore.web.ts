import type { NutritionLabSessionRecord } from "./labSessions";
import { getFeatureFlag } from "../../components/shared/featureFlags";

const DATABASE_NAME = "nufi-nutrition-label-lab";
const RECORD_STORE = "scan-records";
const CROP_CACHE = "nufi-nutrition-label-crops-v1";
const OCR_ASSET_CACHE = "nufi-nutrition-ocr-assets-v1";
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 50;

export const saveNutritionLabRecord = async (
  record: NutritionLabSessionRecord,
  cropBlob?: Blob,
  candidateBlobs: Record<string, Blob> = {},
): Promise<NutritionLabSessionRecord> => {
  assertLabEnabled();
  const cache = await caches.open(CROP_CACHE);
  const stored = {
    ...record,
    cropRef: cropBlob ? cropCacheKey(record) : null,
    result: {
      ...record.result,
      diagnostics: {
        ...record.result.diagnostics,
        cropUri: cropBlob ? cropCacheKey(record) : record.result.diagnostics.cropUri,
        candidateUris: record.result.diagnostics.candidateUris.map(({ variant, uri }) => ({
          variant,
          uri: candidateBlobs[variant]
            ? candidateCacheKey(record, variant)
            : uri,
        })),
      },
    },
  };
  if (cropBlob) {
    await cache.put(stored.cropRef!, new Response(cropBlob, { headers: { "Content-Type": "image/png" } }));
  }
  await Promise.all(
    Object.entries(candidateBlobs).map(([variant, blob]) =>
      cache.put(
        candidateCacheKey(record, variant),
        new Response(blob, { headers: { "Content-Type": "image/png" } }),
      ),
    ),
  );
  const database = await openDatabase();
  await transaction(database, "readwrite", (store) => store.put(stored));
  await cleanupNutritionLabRecords();
  return stored;
};

export const listNutritionLabRecords = async (
  sessionId: string,
): Promise<NutritionLabSessionRecord[]> => {
  assertLabEnabled();
  await cleanupNutritionLabRecords();
  return (await readAllRecords())
    .filter((record) => record.sessionId === sessionId)
    .sort((left, right) => left.createdAt - right.createdAt);
};

export const updateNutritionLabRecord = async (
  sessionId: string,
  frameId: string,
  update: (record: NutritionLabSessionRecord) => NutritionLabSessionRecord,
): Promise<void> => {
  assertLabEnabled();
  const database = await openDatabase();
  const record = (await transaction(
    database,
    "readonly",
    (store) => store.get(frameId),
  )) as NutritionLabSessionRecord | undefined;
  if (!record || record.sessionId !== sessionId) {
    throw new Error("The local nutrition scan record was not found.");
  }
  await transaction(database, "readwrite", (store) =>
    store.put(update(record)),
  );
};

export const getNutritionLabCrop = async (
  record: NutritionLabSessionRecord,
): Promise<Blob | null> => {
  assertLabEnabled();
  if (!record.cropRef) return null;
  const cache = await caches.open(CROP_CACHE);
  return (await cache.match(record.cropRef))?.blob() ?? null;
};

export const getNutritionLabArtifact = async (
  uri: string,
): Promise<Uint8Array | null> => {
  assertLabEnabled();
  const cache = await caches.open(CROP_CACHE);
  const response = await cache.match(uri);
  return response ? new Uint8Array(await response.arrayBuffer()) : null;
};

const clearIndexedDbLabRecords = async (): Promise<number> => {
  if (typeof indexedDB === "undefined") return 0;
  const database = await openDatabase();
  const records = await readAllRecords(database);
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(RECORD_STORE, "readwrite");
    const store = tx.objectStore(RECORD_STORE);
    for (const record of records) store.delete(record.frameId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Local lab storage delete failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Local lab storage delete aborted."));
  });
  return records.length;
};

const clearWebLabCaches = async (): Promise<void> => {
  if (typeof caches !== "undefined") {
    await caches.delete(CROP_CACHE);
    await caches.delete(OCR_ASSET_CACHE);
  }
};

const toLabErrorMessage = (cause: unknown, fallback: string): string =>
  cause instanceof Error ? cause.message : fallback;

export const clearAllNutritionLabRecords = async (): Promise<{
  deleted: number;
  failed: number;
  error?: string;
}> => {
  let deleted = 0;
  let failed = 0;
  let error: string | undefined;
  try {
    deleted = await clearIndexedDbLabRecords();
  } catch (cause) {
    failed += 1;
    error = toLabErrorMessage(cause, "lab_records_clear_failed");
  }
  try {
    await clearWebLabCaches();
  } catch (cause) {
    failed += 1;
    error = error ?? toLabErrorMessage(cause, "lab_cache_clear_failed");
  }
  return { deleted, failed, ...(error ? { error } : {}) };
};

export const cleanupNutritionLabRecords = async (): Promise<void> => {
  const database = await openDatabase();
  const records = await readAllRecords(database);
  const kept = records
    .filter((record) => Date.now() - record.createdAt <= RETENTION_MS)
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, MAX_RECORDS);
  const keptIds = new Set(kept.map(({ frameId }) => frameId));
  const removed = records.filter(({ frameId }) => !keptIds.has(frameId));
  if (removed.length === 0) return;
  const cache = await caches.open(CROP_CACHE);
  await Promise.all(
    removed.map(async (record) => {
      if (record.cropRef) await cache.delete(record.cropRef);
      await Promise.all(
        record.result.diagnostics.candidateUris.map(({ uri }) =>
          cache.delete(uri),
        ),
      );
    }),
  );
  await transaction(database, "readwrite", (store) => {
    for (const record of removed) store.delete(record.frameId);
  });
};

const cropCacheKey = (record: NutritionLabSessionRecord): string =>
  new URL(
    `/nutrition-lab/${encodeURIComponent(record.sessionId)}/${encodeURIComponent(record.frameId)}.png`,
    window.location.origin,
  ).href;

const candidateCacheKey = (
  record: NutritionLabSessionRecord,
  variant: string,
): string =>
  new URL(
    `/nutrition-lab/${encodeURIComponent(record.sessionId)}/${encodeURIComponent(record.frameId)}-${encodeURIComponent(variant)}.png`,
    window.location.origin,
  ).href;

const assertLabEnabled = (): void => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new Error("Nutrition-label lab mode is disabled.");
  }
};

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: "frameId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local lab storage."));
  });

const readAllRecords = async (
  database?: IDBDatabase,
): Promise<NutritionLabSessionRecord[]> => {
  const db = database ?? (await openDatabase());
  return (await transaction(db, "readonly", (store) => store.getAll())) as NutritionLabSessionRecord[];
};

const transaction = <T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> =>
  new Promise((resolve, reject) => {
    const tx = database.transaction(RECORD_STORE, mode);
    const request = run(tx.objectStore(RECORD_STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error ?? new Error("Local lab storage transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Local lab storage transaction was aborted."));
  });

