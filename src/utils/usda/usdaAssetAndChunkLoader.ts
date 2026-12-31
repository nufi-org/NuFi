import { strFromU8, unzlibSync } from "fflate";
import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearchEngine";
import { cleanupSearchIndexWorker } from "./buildSearchIndexOffThread";

export type UsdaAssetKey =
  | "usda_search_index.bin"
  | "usda_chunk_0.bin"
  | "usda_chunk_1.bin"
  | "usda_chunk_2.bin"
  | "usda_chunk_3.bin"
  | "usda_chunk_4.bin"
  | "usda_chunk_5.bin"
  | "usda_chunk_6.bin"
  | "usda_chunk_7.bin"
  | "usda_chunk_8.bin"
  | "usda_chunk_9.bin"
  | "usda_chunk_10.bin"
  | "usda_chunk_11.bin"
  | "usda_chunk_12.bin"
  | "usda_chunk_13.bin";

export type PackedSearchRow = [
  fdcId: number,
  categoryId: number,
  nameEn: string,
  nameAr: string,
  aliases: string[],
  energy: number,
  protein: number,
  carbohydrate: number,
  fat: number,
  source?: "foundation" | "sr_legacy" | "fndds",
];

export type PackedPortion = [
  amount: number,
  measureUnitId: number,
  iconType: string,
  enLabel: string,
  arLabel: string,
  gramWeight: number,
];

export type PackedChunkRecord = [
  ndbNumber: string,
  categoryId: number,
  nameEn: string,
  nameAr: string,
  aliases: string[],
  nutrients: [number, number][],
  portions: PackedPortion[],
  source?: "foundation" | "sr_legacy" | "fndds",
];

export type UsdaAssetByteLoader = (key: UsdaAssetKey) => Promise<Uint8Array>;

export interface FoodCategoryFilterOption {
  id: number;
  en: string;
  ar: string;
  icon: string;
  count: number;
}

interface UsdaCacheContainer {
  customByteLoader: UsdaAssetByteLoader | null;
  searchIndexPromise: Promise<FoodSearchIndex> | null;
  cachedSearchIndex: FoodSearchIndex | null;
  searchIndexSignature: string | null;
  cachedAvailableCategories: FoodCategoryFilterOption[] | null;
  chunkPromises: Map<number, Promise<Record<string, PackedChunkRecord>>>;
  chunkCaches: Map<number, Record<string, PackedChunkRecord>>;
}

function createUsdaCacheContainer(): UsdaCacheContainer {
  return {
    customByteLoader: null,
    searchIndexPromise: null,
    cachedSearchIndex: null,
    searchIndexSignature: null,
    cachedAvailableCategories: null,
    chunkPromises: new Map(),
    chunkCaches: new Map(),
  };
}

const cacheState = createUsdaCacheContainer();

// Lazy static require() entries ensure Metro bundles .bin assets while keeping Node/tsx tests from parsing binary files at import time.
/* eslint-disable @typescript-eslint/no-require-imports */
const USDA_ASSET_MODULE_LOADERS: Readonly<Record<UsdaAssetKey, () => number>> = {
  "usda_search_index.bin": () => require("@/src/assets/data/usda_search_index.bin"),
  "usda_chunk_0.bin": () => require("@/src/assets/data/usda_chunk_0.bin"),
  "usda_chunk_1.bin": () => require("@/src/assets/data/usda_chunk_1.bin"),
  "usda_chunk_2.bin": () => require("@/src/assets/data/usda_chunk_2.bin"),
  "usda_chunk_3.bin": () => require("@/src/assets/data/usda_chunk_3.bin"),
  "usda_chunk_4.bin": () => require("@/src/assets/data/usda_chunk_4.bin"),
  "usda_chunk_5.bin": () => require("@/src/assets/data/usda_chunk_5.bin"),
  "usda_chunk_6.bin": () => require("@/src/assets/data/usda_chunk_6.bin"),
  "usda_chunk_7.bin": () => require("@/src/assets/data/usda_chunk_7.bin"),
  "usda_chunk_8.bin": () => require("@/src/assets/data/usda_chunk_8.bin"),
  "usda_chunk_9.bin": () => require("@/src/assets/data/usda_chunk_9.bin"),
  "usda_chunk_10.bin": () => require("@/src/assets/data/usda_chunk_10.bin"),
  "usda_chunk_11.bin": () => require("@/src/assets/data/usda_chunk_11.bin"),
  "usda_chunk_12.bin": () => require("@/src/assets/data/usda_chunk_12.bin"),
  "usda_chunk_13.bin": () => require("@/src/assets/data/usda_chunk_13.bin"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

export function getAssetModule(key: UsdaAssetKey): number {
  return USDA_ASSET_MODULE_LOADERS[key]();
}

export function clearUsdaDerivedCaches(): void {
  cleanupSearchIndexWorker();
  cacheState.searchIndexPromise = null;
  cacheState.cachedSearchIndex = null;
  cacheState.searchIndexSignature = null;
  cacheState.cachedAvailableCategories = null;
  cacheState.chunkPromises.clear();
  cacheState.chunkCaches.clear();
}

export function setUsdaAssetByteLoader(loader: UsdaAssetByteLoader | null): void {
  cacheState.customByteLoader = loader;
  clearUsdaDerivedCaches();
}

export function resetUsdaDatabaseCache(): void {
  clearUsdaDerivedCaches();
}

export function getCachedUsdaSearchEntry(
  foodId: string,
): SearchableFoodInput | undefined {
  return cacheState.cachedSearchIndex?.idToEntry.get(foodId)?.raw;
}

export function getCachedAvailableCategories():
  | FoodCategoryFilterOption[]
  | null {
  return cacheState.cachedAvailableCategories;
}

export function setCachedAvailableCategories(
  categories: FoodCategoryFilterOption[] | null,
): void {
  cacheState.cachedAvailableCategories = categories;
}

const clearSearchIndexDerivedData = (): void => {
  cacheState.cachedSearchIndex = null;
  cacheState.cachedAvailableCategories = null;
};

const canReuseSearchIndexPromise = (signature: string | null): boolean => {
  if (!cacheState.searchIndexPromise) return false;
  return cacheState.searchIndexSignature === signature;
};

const clearMismatchedSearchIndex = (signature: string | null): void => {
  if (!cacheState.cachedSearchIndex) return;
  if (cacheState.searchIndexSignature === signature) return;
  clearSearchIndexDerivedData();
};

const resetFailedSearchIndex = (
  promise: Promise<FoodSearchIndex>,
): void => {
  if (cacheState.searchIndexPromise !== promise) return;
  cacheState.searchIndexPromise = null;
  cacheState.cachedSearchIndex = null;
  cacheState.searchIndexSignature = null;
  cacheState.cachedAvailableCategories = null;
};

export function loadOrReuseSearchIndex(
  factory: () => Promise<FoodSearchIndex>,
  signature?: string,
): Promise<FoodSearchIndex> {
  const normalizedSignature = signature ?? null;
  if (canReuseSearchIndexPromise(normalizedSignature)) {
    return cacheState.searchIndexPromise as Promise<FoodSearchIndex>;
  }
  clearMismatchedSearchIndex(normalizedSignature);
  cacheState.searchIndexSignature = normalizedSignature;
  const promise = factory()
    .then((built) => {
      if (cacheState.searchIndexPromise === promise) {
        cacheState.cachedSearchIndex = built;
      }
      return built;
    })
    .catch((err) => {
      resetFailedSearchIndex(promise);
      throw err;
    });
  cacheState.searchIndexPromise = promise;
  return promise;
}

function tryReadNodeAssetBytes(key: UsdaAssetKey): Uint8Array | null {
  const isNodeEnv =
    typeof process !== "undefined" &&
    Boolean(process.versions?.node || process.env.JEST_WORKER_ID !== undefined);
  if (!isNodeEnv) return null;

  /* eslint-disable @typescript-eslint/no-require-imports */
  try {
    const fs = require("fs");
    const path = require("path");
    const localPath = path.resolve(process.cwd(), "src/assets/data", key);
    return fs.existsSync(localPath) ? new Uint8Array(fs.readFileSync(localPath)) : null;
  } catch {
    return null;
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

function resolveRuntimePlatformOs(): string {
  /* eslint-disable @typescript-eslint/no-require-imports */
  try {
    const rn = require("react-native");
    return rn?.Platform?.OS ?? "web";
  } catch {
    return "web";
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

async function tryReadNativeExpoFileBytes(
  localUri: string,
): Promise<Uint8Array | null> {
  /* eslint-disable @typescript-eslint/no-require-imports */
  try {
    const { File: FSFile } = require("expo-file-system");
    const buffer = await new FSFile(localUri).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

async function fetchAssetUriBytes(
  key: UsdaAssetKey,
  targetUri: string | null | undefined,
): Promise<Uint8Array> {
  if (!targetUri) {
    throw new Error(`Unable to resolve offline database asset: ${key}`);
  }
  const response = await fetch(targetUri);
  if (!response.ok) {
    throw new Error(`Failed to read offline database asset ${key} (${response.status})`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

const readNativeAssetBytesIfAvailable = async (
  asset: { localUri?: string | null; downloadAsync: () => Promise<void> },
): Promise<Uint8Array | null> => {
  if (resolveRuntimePlatformOs() === "web") return null;
  if (!asset.localUri) await asset.downloadAsync();
  if (!asset.localUri) return null;
  return tryReadNativeExpoFileBytes(asset.localUri);
};

export async function readAssetBytes(key: UsdaAssetKey): Promise<Uint8Array> {
  if (cacheState.customByteLoader) {
    return cacheState.customByteLoader(key);
  }
  const nodeBytes = tryReadNodeAssetBytes(key);
  if (nodeBytes) return nodeBytes;

  /* eslint-disable @typescript-eslint/no-require-imports */
  const { Asset } = require("expo-asset");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const asset = Asset.fromModule(getAssetModule(key));
  const nativeBytes = await readNativeAssetBytesIfAvailable(asset);
  if (nativeBytes) return nativeBytes;
  return fetchAssetUriBytes(key, asset.localUri ?? asset.uri);
}

export function inflateJson<T>(bytes: Uint8Array): T {
  const decompressed = unzlibSync(bytes);
  const text = strFromU8(decompressed);
  return JSON.parse(text) as T;
}

export async function loadValidatedSearchIndexRows(): Promise<PackedSearchRow[]> {
  const bytes = await readAssetBytes("usda_search_index.bin");
  const rows = inflateJson<PackedSearchRow[]>(bytes);
  if (!Array.isArray(rows)) {
    throw new Error("Invalid USDA search index payload");
  }
  return rows;
}

const isRecordObject = (value: unknown): value is Record<string, PackedChunkRecord> => {
  if (!value) return false;
  if (typeof value !== "object") return false;
  return !Array.isArray(value);
};

const startChunkLoad = (
  chunkIdx: number,
): Promise<Record<string, PackedChunkRecord>> => {
  const key = `usda_chunk_${chunkIdx}.bin` as UsdaAssetKey;
  const pending = readAssetBytes(key)
    .then((bytes) => {
      const parsed = inflateJson<unknown>(bytes);
      if (!isRecordObject(parsed)) {
        throw new Error(`Invalid USDA chunk payload: ${key}`);
      }
      cacheState.chunkCaches.set(chunkIdx, parsed);
      return parsed;
    })
    .catch((err) => {
      cacheState.chunkPromises.delete(chunkIdx);
      throw err;
    });
  cacheState.chunkPromises.set(chunkIdx, pending);
  return pending;
};

export async function loadChunk(
  chunkIdx: number,
): Promise<Record<string, PackedChunkRecord>> {
  const cached = cacheState.chunkCaches.get(chunkIdx);
  if (cached) return cached;
  const pending = cacheState.chunkPromises.get(chunkIdx);
  if (pending) return pending;
  return startChunkLoad(chunkIdx);
}
