import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import {
  getFallbackAddonCatalog,
  getFallbackAddonDefinition,
} from "../addonFallbacks";
import {
  getOptionalCatalogFields,
  hasValidOptionalCatalogFields,
  isRecord,
  isValidAddonId,
  isValidCatalogEntry,
} from "../addonManager.validation";
import {
  getUtf8ByteLength,
  resolveStoreItemSizeBytes,
} from "../storeItemMetadata";
import {
  ADDONS_DIR,
  ADDON_CATALOG_CACHE_KEY,
  ADDON_CATALOG_URL,
  ADDON_DEFINITION_CACHE_PREFIX,
  ADDON_FILE_PATTERN,
  WEB_ADDON_STORAGE_PREFIX,
  type AddonCatalogEntry,
  type AddonDefinition,
  type InstalledStandaloneWidget,
  type LoadAddonCatalogOptions,
  type LoadedAddonCatalog,
  type LoadedAddonDefinition,
  getAddonDomain,
  getAddonDeliveryKeywords,
  hasStandaloneAddonMetadata,
  hasEmbeddedAddonMetadata,
  resolveAddonDeliveryTarget,
  resolveAddonDefaultScreen,
} from "./contracts";
import {
  auditInstalledAddonsInternal,
  ensureAddonsDirExists,
  parseAddonDefinition,
  parseAddonFileContent,
  saveInstalledState,
} from "./inspectionAndAudit";
import {
  readStoredStandaloneWidgets,
  removeAddonPlacementArchive,
  restoreArchivedAddonPlacements,
} from "./placementsAndArchive";
import {
  getAddonStorageItem,
  removeAddonStorageItem,
  setAddonStorageItem,
  setAddonStorageItemIfChanged,
  syncTranslationsSafely,
  withAddonStateLock,
} from "./storageAndTranslations";

export { getFallbackAddonCatalog, getFallbackAddonDefinition };
export {
  getAddonDomain,
  getAddonDeliveryKeywords,
  hasStandaloneAddonMetadata,
  hasEmbeddedAddonMetadata,
  resolveAddonDeliveryTarget,
  resolveAddonDefaultScreen,
};

export const fetchWithTimeout = async (
  ...args: [url: string, options?: RequestInit, timeoutMs?: number]
): Promise<Response> => {
  const [url, options = {}, timeoutMs = 10000] = args;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
};

export const getAddonFileUrl = (...args: [file: string]): string => {
  const [file] = args;
  if (!ADDON_FILE_PATTERN.test(file)) {
    throw new Error("INVALID_ADDON_FILE_PATH");
  }

  const catalogUrl = new URL(ADDON_CATALOG_URL);
  const fileUrl = new URL(file, catalogUrl);
  const addonsPath = `${catalogUrl.pathname.slice(
    0,
    catalogUrl.pathname.lastIndexOf("/") + 1,
  )}addons/`;

  if (
    fileUrl.origin !== catalogUrl.origin ||
    !fileUrl.pathname.startsWith(addonsPath)
  ) {
    throw new Error("INVALID_ADDON_FILE_PATH");
  }

  return fileUrl.toString();
};

const parseAddonCatalogEntry = ({
  entry,
  ids,
}: {
  entry: unknown;
  ids: Set<string>;
}): AddonCatalogEntry => {
  if (!isValidCatalogEntry(entry)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }
  getAddonFileUrl(entry.file);
  if (!hasValidOptionalCatalogFields(entry)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }
  if (ids.has(entry.id)) {
    throw new Error("DUPLICATE_ADDON_ID");
  }
  ids.add(entry.id);
  return {
    id: entry.id,
    file: entry.file,
    ...getOptionalCatalogFields(entry),
  };
};

const collectValidCatalogEntries = (
  rawEntries: unknown[],
): { validEntries: AddonCatalogEntry[]; firstError: unknown } => {
  const ids = new Set<string>();
  const validEntries: AddonCatalogEntry[] = [];
  let firstError: unknown = null;

  for (const entry of rawEntries) {
    try {
      validEntries.push(parseAddonCatalogEntry({ entry, ids }));
    } catch (error) {
      firstError ??= error;
      console.warn("Skipping invalid addon catalog entry:", error);
    }
  }

  return { validEntries, firstError };
};

const hasOnlyInvalidCatalogEntries = (
  rawCount: number,
  validCount: number,
  firstError: unknown,
): boolean =>
  validCount === 0 && rawCount > 0 && Boolean(firstError);

export const parseAddonCatalog = (value: unknown): AddonCatalogEntry[] => {
  if (!isRecord(value)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }
  if (!Array.isArray(value.addons)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }
  const { validEntries, firstError } = collectValidCatalogEntries(value.addons);
  if (hasOnlyInvalidCatalogEntries(value.addons.length, validEntries.length, firstError)) {
    throw firstError;
  }
  return validEntries;
};

const persistCatalogCache = async ({
  catalog,
  cachedAt,
}: {
  catalog: unknown;
  cachedAt: number;
}): Promise<void> => {
  try {
    await setAddonStorageItem(
      ADDON_CATALOG_CACHE_KEY,
      JSON.stringify({ catalog, cachedAt }),
    );
  } catch (error) {
    console.warn("Could not cache the addon catalog:", error);
  }
};

export const getCachedAddonCatalog = async (): Promise<
  LoadedAddonCatalog | undefined
> => {
  try {
    const cachedValue = await getAddonStorageItem(ADDON_CATALOG_CACHE_KEY);
    if (!cachedValue) return undefined;
    const cached: unknown = JSON.parse(cachedValue);
    if (!isRecord(cached) || typeof cached.cachedAt !== "number") {
      throw new Error("INVALID_ADDON_CATALOG_CACHE");
    }
    return {
      entries: parseAddonCatalog(cached.catalog),
      source: "cache",
      cachedAt: cached.cachedAt,
    };
  } catch (error) {
    console.warn("Could not load a cached addon catalog:", error);
    return undefined;
  }
};

export const loadAddonCatalog = async (
  options: LoadAddonCatalogOptions = {},
): Promise<LoadedAddonCatalog> => {
  const { allowBundledFallback = true } = options;
  try {
    const response = await fetchWithTimeout(ADDON_CATALOG_URL);
    if (!response.ok) throw new Error("CATALOG_REQUEST_FAILED");
    const catalog: unknown = await response.json();
    const entries = parseAddonCatalog(catalog);
    const cachedAt = Date.now();
    await persistCatalogCache({ catalog, cachedAt });
    return { entries, source: "network", cachedAt };
  } catch {
    const cachedCatalog = await getCachedAddonCatalog();
    if (cachedCatalog) return cachedCatalog;
    if (allowBundledFallback) return getFallbackAddonCatalog();
    throw new Error("LIVE_STORE_UNAVAILABLE");
  }
};

export const loadLiveAddonCatalog = (): Promise<LoadedAddonCatalog> =>
  loadAddonCatalog({ allowBundledFallback: false });

const probeUrlWithGet = async (probeUrl: string): Promise<boolean> => {
  try {
    const response = await fetchWithTimeout(probeUrl, { method: "GET" }, 5000);
    return response.ok;
  } catch {
    return false;
  }
};

export const checkAddonNetworkAvailability = async (
  ...args: [targetUrl?: string]
): Promise<boolean> => {
  const [targetUrl] = args;
  const probeUrl =
    typeof targetUrl === "string" && targetUrl.startsWith("https://")
      ? targetUrl
      : ADDON_CATALOG_URL;
  const allowGetFallback = probeUrl !== ADDON_CATALOG_URL;

  try {
    const response = await fetchWithTimeout(probeUrl, { method: "HEAD" }, 5000);
    if (response.ok) return true;
  } catch {
    // Fall through to optional GET probe for custom HTTPS targets
  }

  return allowGetFallback ? probeUrlWithGet(probeUrl) : false;
};

export const ensureAddonNetwork = async (
  ...args: [requiresNetwork: boolean]
): Promise<void> => {
  const [requiresNetwork] = args;
  if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }
};

export const throwDownloadFailure = async (
  ...args: [error: unknown, requiresNetwork: boolean]
): Promise<never> => {
  const [error, requiresNetwork] = args;
  await ensureAddonNetwork(requiresNetwork);
  throw error;
};

const cacheAddonDefinition = async (addon: AddonDefinition): Promise<void> => {
  try {
    await setAddonStorageItemIfChanged(
      `${ADDON_DEFINITION_CACHE_PREFIX}${addon.id}`,
      addon,
    );
  } catch (error) {
    console.warn(`Could not cache addon definition ${addon.id}:`, error);
  }
};

const clearCorruptCachedDefinition = async ({
  addonId,
  cacheKey,
}: {
  addonId: string;
  cacheKey: string;
}): Promise<void> => {
  try {
    await removeAddonStorageItem(cacheKey);
  } catch (removeError) {
    console.warn(
      `Could not clear cached addon definition ${addonId}:`,
      removeError,
    );
  }
};

export const getCachedAddonDefinition = async (
  ...args: [addonId: string]
): Promise<AddonDefinition | undefined> => {
  const [addonId] = args;
  const cacheKey = `${ADDON_DEFINITION_CACHE_PREFIX}${addonId}`;
  try {
    const data = await getAddonStorageItem(cacheKey);
    if (!data) return undefined;
    return parseAddonDefinition(JSON.parse(data), addonId);
  } catch (error) {
    console.warn(`Could not read cached addon definition ${addonId}:`, error);
    await clearCorruptCachedDefinition({ addonId, cacheKey });
    return undefined;
  }
};

const readResponseJsonAndSize = async (
  response: Response,
): Promise<{ rawJson: unknown; measuredBytes: number }> => {
  if (typeof response.text !== "function") {
    const rawJson: unknown = await response.json();
    return { rawJson, measuredBytes: getUtf8ByteLength(JSON.stringify(rawJson)) };
  }
  const rawText = await response.text();
  try {
    return {
      rawJson: JSON.parse(rawText),
      measuredBytes: getUtf8ByteLength(rawText),
    };
  } catch {
    throw new Error("INVALID_ADDON_DEFINITION");
  }
};

export const fetchAddonDefinitionWithMetadata = async (
  entry: AddonCatalogEntry,
): Promise<LoadedAddonDefinition> => {
  const requiresNetwork = Boolean(entry.requiresNetwork);
  await ensureAddonNetwork(requiresNetwork);

  let response: Response;
  try {
    response = await fetchWithTimeout(getAddonFileUrl(entry.file));
  } catch (error) {
    return throwDownloadFailure(error, requiresNetwork);
  }
  if (!response.ok) {
    return throwDownloadFailure(
      new Error("ADDON_REQUEST_FAILED"),
      requiresNetwork,
    );
  }

  const { rawJson, measuredBytes } = await readResponseJsonAndSize(response);
  const addon = parseAddonDefinition(rawJson, entry.id);
  const explicitBytes =
    resolveStoreItemSizeBytes(addon) ?? resolveStoreItemSizeBytes(entry);
  const sizeBytes = explicitBytes ?? Math.max(1, measuredBytes);
  await cacheAddonDefinition(addon);
  return { addon, sizeBytes };
};

export const fetchAddonDefinition = async (
  entry: AddonCatalogEntry,
): Promise<AddonDefinition> => {
  const { addon } = await fetchAddonDefinitionWithMetadata(entry);
  return addon;
};

const toDownloadProgress = ({
  totalBytesWritten,
  totalBytesExpectedToWrite,
}: {
  totalBytesWritten: number;
  totalBytesExpectedToWrite: number;
}): number => {
  if (totalBytesExpectedToWrite <= 0) return 0;
  return Math.min(
    100,
    Math.round((totalBytesWritten / totalBytesExpectedToWrite) * 100),
  );
};

const isSuccessfulDownloadStatus = (status: number | undefined): boolean =>
  status !== undefined && status >= 200 && status < 300;

const isValidDownloadResult = (
  result: { uri?: string; status?: number } | undefined,
): result is { uri: string; status: number } =>
  typeof result?.uri === "string" && isSuccessfulDownloadStatus(result.status);

const downloadAddonToTemporaryFile = async ({
  downloadUrl,
  temporaryUri,
  onProgress,
  requiresNetwork,
}: {
  downloadUrl: string;
  temporaryUri: string;
  onProgress: (progress: number) => void;
  requiresNetwork: boolean;
}) => {
  const downloadResumable = FileSystem.createDownloadResumable(
    downloadUrl,
    temporaryUri,
    {},
    (progress) => {
      onProgress(
        toDownloadProgress({
          totalBytesWritten: progress.totalBytesWritten,
          totalBytesExpectedToWrite: progress.totalBytesExpectedToWrite,
        }),
      );
    },
  );

  let result: Awaited<ReturnType<typeof downloadResumable.downloadAsync>>;
  try {
    result = await downloadResumable.downloadAsync();
  } catch (error) {
    return throwDownloadFailure(error, requiresNetwork);
  }
  if (!isValidDownloadResult(result)) {
    return throwDownloadFailure(new Error("DOWNLOAD_FAILED"), requiresNetwork);
  }
  return result;
};

const cleanTemporaryAddonFile = async ({
  temporaryUri,
}: {
  temporaryUri: string;
}): Promise<void> => {
  if (Platform.OS === "web") return;
  try {
    await FileSystem.deleteAsync(temporaryUri, { idempotent: true });
  } catch (error) {
    console.warn("Could not remove temporary addon file:", error);
  }
};

const writeAddonPayloadFile = async ({
  addon,
  addonId,
  fileUri,
}: {
  addon: AddonDefinition;
  addonId: string;
  fileUri: string;
}): Promise<void> => {
  const serialized = JSON.stringify(addon);
  if (Platform.OS === "web") {
    await setAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${addonId}`, serialized);
    return;
  }
  await FileSystem.writeAsStringAsync(fileUri, serialized);
};

const applyRestoredArchivePlacements = async ({
  addon,
  addonId,
  previousWidgets,
}: {
  addon: AddonDefinition;
  addonId: string;
  previousWidgets: Record<string, InstalledStandaloneWidget>;
}): Promise<boolean> => {
  if (resolveAddonDeliveryTarget(addon) !== "standalone_widget") return false;
  const archivedPlacements = await restoreArchivedAddonPlacements(addonId);
  if (!archivedPlacements) return false;

  const previousWidget = previousWidgets[addonId];
  previousWidgets[addonId] = previousWidget
    ? { ...previousWidget, screenPlacements: archivedPlacements }
    : {
        id: addon.id,
        version: addon.version,
        type: addon.type,
        requiresNetwork: addon.requiresNetwork,
        config: addon.config,
        screenPlacements: archivedPlacements,
      };
  return true;
};

const clearRestoredArchiveSafely = async ({
  addonId,
}: {
  addonId: string;
}): Promise<void> => {
  try {
    await removeAddonPlacementArchive(addonId);
  } catch (error) {
    console.warn(`Could not clear restored addon placements ${addonId}:`, error);
  }
};

const shouldSyncTranslations = (
  previousTranslations: AddonDefinition["translations"] | undefined,
  nextTranslations: AddonDefinition["translations"],
): boolean => {
  if (previousTranslations === undefined) return true;
  return JSON.stringify(previousTranslations) !== JSON.stringify(nextTranslations);
};

const saveDownloadedAddon = async ({
  addon,
  addonId,
  file,
  fileUri,
}: {
  addon: AddonDefinition;
  addonId: string;
  file: string;
  fileUri: string;
}): Promise<void> => {
  await writeAddonPayloadFile({ addon, addonId, fileUri });
  const existing = await auditInstalledAddonsInternal();
  const previousWidgets = await readStoredStandaloneWidgets();
  const previousTranslations = existing[addonId]?.addon?.translations;
  const restoredArchive = await applyRestoredArchivePlacements({
    addon,
    addonId,
    previousWidgets,
  });

  existing[addonId] = {
    installed: true,
    localUri: fileUri,
    file,
    addon,
    installedAt: Date.now(),
  };

  await saveInstalledState(existing, previousWidgets);
  if (restoredArchive) await clearRestoredArchiveSafely({ addonId });
  await cacheAddonDefinition(addon);
  if (shouldSyncTranslations(previousTranslations, addon.translations)) {
    syncTranslationsSafely(existing);
  }
};

interface DownloadAddonTarget {
  addonId: string;
  file: string;
  downloadUrl: string;
  onProgress: (progress: number) => void;
  requiresNetwork: boolean;
}

const downloadAddonOnWeb = async ({
  addonId,
  file,
  downloadUrl,
  onProgress,
  requiresNetwork,
}: DownloadAddonTarget): Promise<AddonDefinition> => {
  onProgress(15);
  const response = await fetchWithTimeout(downloadUrl).catch((error) =>
    throwDownloadFailure(error, requiresNetwork),
  );
  if (!response.ok) {
    return throwDownloadFailure(new Error("ADDON_FETCH_FAILED"), requiresNetwork);
  }
  onProgress(60);
  const json: unknown = await response.json();
  const addon = parseAddonFileContent(JSON.stringify(json), addonId);
  onProgress(85);
  await saveDownloadedAddon({
    addon,
    addonId,
    file,
    fileUri: `web://${addonId}.json`,
  });
  onProgress(100);
  return addon;
};

const downloadAddonOnNative = async ({
  addonId,
  file,
  downloadUrl,
  onProgress,
  requiresNetwork,
}: DownloadAddonTarget): Promise<AddonDefinition> => {
  await ensureAddonsDirExists();
  const fileUri = `${ADDONS_DIR}${addonId}.json`;
  const temporaryUri = `${ADDONS_DIR}${addonId}.${Date.now()}.download`;

  try {
    const result = await downloadAddonToTemporaryFile({
      downloadUrl,
      temporaryUri,
      onProgress,
      requiresNetwork,
    });
    const content = await FileSystem.readAsStringAsync(result.uri);
    const addon = parseAddonFileContent(content, addonId);
    await saveDownloadedAddon({ addon, addonId, file, fileUri });
    return addon;
  } finally {
    await cleanTemporaryAddonFile({ temporaryUri });
  }
};

export const downloadAddon = async (
  ...args: [
    addonId: string,
    file: string,
    onProgress: (progress: number) => void,
    requiresNetwork?: boolean,
  ]
): Promise<AddonDefinition> => {
  const [addonId, file, onProgress, requiresNetwork = false] = args;
  return withAddonStateLock(async () => {
    if (!isValidAddonId(addonId)) {
      throw new Error("INVALID_ADDON_ID");
    }
    const downloadUrl = getAddonFileUrl(file);
    await ensureAddonNetwork(requiresNetwork);
    const target: DownloadAddonTarget = {
      addonId,
      file,
      downloadUrl,
      onProgress,
      requiresNetwork,
    };
    return Platform.OS === "web"
      ? downloadAddonOnWeb(target)
      : downloadAddonOnNative(target);
  });
};
