import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { syncAddonTranslations } from "../i18n/addonTranslations";
import { buildStandaloneWidgetIndexEntry } from "./addonManager.index";
import type { AddonDataSources } from "./addonRuntime";
import {
  getFallbackAddonCatalog,
  getFallbackAddonDefinition,
} from "./addonFallbacks";
import {
  getUtf8ByteLength,
  resolveStoreItemSizeBytes,
} from "./storeItemMetadata";
import {
  getOptionalCatalogFields,
  hasValidAddonBaseFields,
  hasValidAddonTranslations,
  hasValidOptionalCatalogFields,
  isAddonDeliveryTarget,
  isRecord,
  isStandaloneWidgetIndexEntry,
  isValidAddonCapabilitiesIntegrationAndActions,
  isValidAddonId,
  isValidAddonScreen,
  isValidAddonScreenAndSizing,
  isValidCatalogEntry,
} from "./addonManager.validation";

export const ADDON_CATALOG_URL =
  "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json";

const ADDONS_DIR =
  Platform.OS === "web"
    ? "web-addons/"
    : `${FileSystem.documentDirectory ?? ""}addons/`;
const WEB_ADDON_STORAGE_PREFIX = "@web_addon_data:";
const INSTALLED_ADDONS_KEY = "@installed_addons";
export const INSTALLED_STANDALONE_WIDGETS_KEY = "@installed_standalone_widgets";
const INSTALLED_EMBEDDED_DATA_KEY = "@installed_embedded_data";
const ADDON_PLACEMENT_ARCHIVE_KEY = "@addon_placement_archive";
const MAX_ARCHIVED_ADDON_PLACEMENTS = 50;
const ADDON_CATALOG_CACHE_KEY = "@addon_catalog_cache";
const ADDON_DEFINITION_CACHE_PREFIX = "@addon_definition_cache:";
const ADDON_FILE_PATTERN = /^addons\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;
const isStaticWebRender = () =>
  Platform.OS === "web" && typeof window === "undefined";

export const getAddonStorageItem = (key: string) =>
  isStaticWebRender() ? Promise.resolve(null) : AsyncStorage.getItem(key);
const setAddonStorageItem = (key: string, value: string) =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.setItem(key, value);
const removeAddonStorageItem = (key: string) =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.removeItem(key);

let addonStateQueue: Promise<void> = Promise.resolve();
let scheduledAddonAudit: Promise<Record<string, InstalledAddon>> | undefined;

export const withAddonStateLock = <T>(
  operation: () => Promise<T>,
): Promise<T> => {
  const result = addonStateQueue.then(operation, operation);
  addonStateQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
};


export interface AddonTranslation {
  title?: string;
  description?: string;
}

export interface AddonDefinition {
  schemaVersion: string | number;
  id: string;
  version: string;
  type: string;
  requiresNetwork: boolean;
  translations: Record<string, AddonTranslation>;
  config: Record<string, unknown>;
  capabilityPrefix?: string;
  allowMultipleInstances?: boolean;
  renderKind?: AddonRenderKind;
  sizing?: Record<string, unknown>;
  dataSources?: AddonDataSources;
  actions?: AddonAction[];
  capabilities?: string[];
  integration?: Record<string, unknown>;
  [key: string]: unknown;
}

export type AddonRenderKind =
  "action_button" | "static_widget" | "dynamic_widget" | "interactive_screen";

export type AddonActionType =
  "open_store" | "navigate" | "refresh" | "open_url";

export interface AddonAction {
  type: AddonActionType;
  screen?: string;
  url?: string;
  label?: string;
  labelKey?: string;
}

export interface AddonSizing {
  defaultSize?: "compact" | "half" | "full";
  supportedSizes?: ("compact" | "half" | "full")[];
  resizable?: boolean;
  columns?: Partial<Record<"compact" | "half" | "full", number>>;
  minHeight?: number;
}

export interface AddonCatalogEntry {
  id: string;
  file: string;
  version?: string;
  deliveryTarget?: AddonDeliveryTarget;
  category?: string;
  icon?: string;
  requiresNetwork?: boolean;
  type?: string;
  renderKind?: AddonRenderKind;
  domain?: string;
  capabilities?: string[];
  image?: string;
  imageUrl?: string;
  iconUrl?: string;
  thumbnail?: string;
  thumbnailUrl?: string;
  sizeBytes?: number;
  sizeKb?: number;
  preview?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LoadedAddonCatalog {
  entries: AddonCatalogEntry[];
  source: "network" | "cache";
  cachedAt: number;
}

export interface InstalledAddon {
  installed: boolean;
  localUri: string;
  installedAt?: number;
  file?: string;
  addon?: AddonDefinition;
}

export interface InstalledStandaloneWidget {
  id: string;
  version: string;
  type: string;
  category?: string;
  icon?: string;
  requiresNetwork: boolean;
  defaultScreen?: string;
  targetScreens?: string[];
  defaultSize?: unknown;
  supportedSizes?: unknown[];
  capabilityPrefix?: string;
  allowMultipleInstances?: boolean;
  renderKind?: AddonRenderKind;
  sizing?: Record<string, unknown>;
  dataSources?: AddonDataSources;
  actions?: AddonAction[];
  deliveryTarget?: AddonDeliveryTarget;
  capabilities?: string[];
  integration?: Record<string, unknown>;
  config: Record<string, unknown>;
  position?: unknown;
  size?: unknown;
  screenPlacements?: Record<string, AddonScreenPlacement[] | unknown>;
  instanceId?: string;
  [key: string]: unknown;
}

export type AddonDeliveryTarget = "standalone_widget" | "embedded_data";
export type InstalledEmbeddedData = Record<string, AddonDefinition>;

export interface AddonDeliveryDescriptor {
  id: string;
  type?: string;
  deliveryTarget?: AddonDeliveryTarget;
  defaultSize?: unknown;
  supportedSizes?: unknown[];
  defaultScreen?: string;
  targetScreens?: unknown[];
  domain?: string;
  capabilityPrefix?: string;
  renderKind?: string;
  sizing?: unknown;
  integration?: unknown;
  [key: string]: unknown;
}

export interface AddonScreenPlacement {
  instanceId: string;
  screenId: string;
  order: number;
  position: { x: number; y: number };
  size?: unknown;
  addedAt: number;
}

export const createAddonInstanceId = (addonId: string) =>
  `${addonId}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 9)}`;

export const normalizeAddonScreenId = (screenId: string): string => {
  const normalized = screenId.trim().toLowerCase();
  const aliases: Record<string, string> = {
    nutrition: "foods",
    achivements: "achievements",
  };
  const canonical = aliases[normalized] ?? normalized;
  return /^[a-z0-9_-]+$/.test(canonical) ? canonical : "home";
};

const fetchWithTimeout = async (
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000,
) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
};

const getAddonDomain = (addon: AddonDefinition): string => {
  if (typeof addon.domain === "string" && addon.domain.trim()) {
    return addon.domain.toLowerCase();
  }
  return addon.id.split(".", 1)[0].toLowerCase();
};

const getPlacementOrder = (
  rawPlacement: Record<string, unknown>,
  current: AddonScreenPlacement[],
): number =>
  typeof rawPlacement.order === "number" && Number.isFinite(rawPlacement.order)
    ? rawPlacement.order
    : current.length;

const getPlacementPosition = (
  rawPlacement: Record<string, unknown>,
  order: number,
): { x: number; y: number } => {
  const position = rawPlacement.position;
  if (
    isRecord(position) &&
    typeof position.x === "number" &&
    typeof position.y === "number"
  ) {
    return { x: position.x, y: position.y };
  }
  if (
    typeof rawPlacement.x === "number" &&
    typeof rawPlacement.y === "number"
  ) {
    return { x: rawPlacement.x, y: rawPlacement.y };
  }
  return { x: 0, y: order };
};

interface NormalizeScreenPlacementOptions {
  rawPlacement: unknown;
  storedScreen: string;
  screenId: string;
  addonId: string;
  index: number;
  current: AddonScreenPlacement[];
}

const normalizeScreenPlacement = (
  options: NormalizeScreenPlacementOptions,
): AddonScreenPlacement | undefined => {
  const { rawPlacement, storedScreen, screenId, addonId, index, current } =
    options;
  if (!isRecord(rawPlacement)) return undefined;

  const order = getPlacementOrder(rawPlacement, current);
  const instanceId =
    typeof rawPlacement.instanceId === "string" &&
    rawPlacement.instanceId.length > 0
      ? rawPlacement.instanceId
      : `${addonId}:${screenId}:${storedScreen}:${index}`;
  if (current.some((placement) => placement.instanceId === instanceId)) {
    return undefined;
  }

  return {
    instanceId,
    screenId,
    order,
    position: getPlacementPosition(rawPlacement, order),
    ...(rawPlacement.size !== undefined ? { size: rawPlacement.size } : {}),
    addedAt:
      typeof rawPlacement.addedAt === "number" ? rawPlacement.addedAt : 0,
  };
};

export const normalizeScreenPlacements = (
  placements: unknown,
  addonId: string,
): Record<string, AddonScreenPlacement[]> => {
  if (!isRecord(placements)) return {};

  const normalized: Record<string, AddonScreenPlacement[]> = {};
  for (const [storedScreen, rawPlacements] of Object.entries(placements)) {
    if (!isValidAddonScreen(storedScreen)) continue;
    const screenId = normalizeAddonScreenId(storedScreen);
    const entries = Array.isArray(rawPlacements)
      ? rawPlacements
      : [rawPlacements];
    const current = normalized[screenId] ?? [];

    entries.forEach((rawPlacement, index) => {
      const placement = normalizeScreenPlacement({
        rawPlacement,
        storedScreen,
        screenId,
        addonId,
        index,
        current,
      });
      if (placement) current.push(placement);
    });

    if (current.length > 0) normalized[screenId] = current;
  }
  return normalized;
};

export const getAddonScreenPlacements = (
  widget: Pick<InstalledStandaloneWidget, "id" | "screenPlacements">,
  screenId: string,
): AddonScreenPlacement[] => {
  const normalizedScreen = normalizeAddonScreenId(screenId);
  const placements = normalizeScreenPlacements(
    widget.screenPlacements,
    widget.id,
  );
  return placements[normalizedScreen] ?? [];
};

export const getAddonFileUrl = (file: string): string => {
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

const parseAddonCatalogEntry = (
  entry: unknown,
  ids: Set<string>,
): AddonCatalogEntry => {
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

export const parseAddonCatalog = (value: unknown): AddonCatalogEntry[] => {
  if (!isRecord(value) || !Array.isArray(value.addons)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }

  const ids = new Set<string>();
  const validEntries: AddonCatalogEntry[] = [];
  let firstError: unknown = null;

  for (const entry of value.addons) {
    try {
      validEntries.push(parseAddonCatalogEntry(entry, ids));
    } catch (error) {
      if (!firstError) firstError = error;
      console.warn("Skipping invalid addon catalog entry:", error);
    }
  }

  if (validEntries.length === 0 && value.addons.length > 0 && firstError) {
    throw firstError;
  }

  return validEntries;
};

const isValidAddonBase = (
  value: unknown,
  expectedId: string,
): value is Record<string, unknown> => {
  if (!isRecord(value)) return false;
  if (!hasValidAddonBaseFields(value, expectedId)) return false;
  if (!isRecord(value.translations)) return false;
  if (!isValidAddonScreenAndSizing(value)) return false;
  if (!isValidAddonCapabilitiesIntegrationAndActions(value)) return false;
  return true;
};

const isValidAddonTranslations = (translations: unknown): boolean => {
  if (!isRecord(translations)) return false;
  return hasValidAddonTranslations(translations as Record<string, unknown>);
};

export const parseAddonDefinition = (
  value: unknown,
  expectedId: string,
): AddonDefinition => {
  if (!isValidAddonBase(value, expectedId)) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }
  if (!isValidAddonTranslations(value.translations)) {
    throw new Error("INVALID_ADDON_TRANSLATIONS");
  }
  const raw = value as Record<string, unknown>;
  return {
    ...raw,
    schemaVersion: raw.schemaVersion ?? 1,
    id: expectedId,
    version: typeof raw.version === "string" ? raw.version : "1.0.0",
    type: typeof raw.type === "string" ? raw.type : "addon",
    requiresNetwork: Boolean(raw.requiresNetwork),
    translations: isRecord(raw.translations)
      ? (raw.translations as Record<string, AddonTranslation>)
      : {},
    config: isRecord(raw.config)
      ? (raw.config as Record<string, unknown>)
      : {},
  } as AddonDefinition;
};

const parseAddonFileContent = (
  content: string,
  expectedId: string,
): AddonDefinition => {
  try {
    return parseAddonDefinition(JSON.parse(content), expectedId);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("INVALID_ADDON_DEFINITION");
    }
    throw error;
  }
};

const hasStandaloneAddonMetadata = (
  addon: AddonDeliveryDescriptor,
): boolean => {
  const type = (addon.type ?? "").toLowerCase();
  const renderKind = (addon.renderKind ?? "").toLowerCase();
  return (
    new Set([
      "dynamic_card",
      "builtin_component",
      "widget",
      "screen",
      "button",
      "action_button",
      "static_widget",
      "dynamic_widget",
      "interactive_screen",
    ]).has(type) ||
    Boolean(renderKind) ||
    addon.defaultSize !== undefined ||
    addon.supportedSizes !== undefined ||
    addon.defaultScreen !== undefined ||
    addon.targetScreens !== undefined ||
    addon.sizing !== undefined
  );
};

const hasEmbeddedAddonMetadata = (
  addon: AddonDeliveryDescriptor,
): boolean => {
  const type = (addon.type ?? "").toLowerCase();
  return (
    type === "data_pack" ||
    type === "text_pack" ||
    type === "content_pack" ||
    (typeof addon.domain === "string" && Boolean(addon.domain.trim())) ||
    Boolean(addon.integration && isRecord(addon.integration))
  );
};

export const resolveAddonDeliveryTarget = (
  addon: AddonDeliveryDescriptor,
): AddonDeliveryTarget => {
  if (isAddonDeliveryTarget(addon.deliveryTarget)) {
    return addon.deliveryTarget;
  }

  if (hasStandaloneAddonMetadata(addon)) {
    return "standalone_widget";
  }
  if (hasEmbeddedAddonMetadata(addon)) {
    return "embedded_data";
  }

  const keywords = getAddonDeliveryKeywords(addon);
  if (
    /\b(widget|card|screen|button|component|tool|action|timer|calculator|tracker|clock|quote|weather)\b/.test(
      keywords,
    )
  ) {
    return "standalone_widget";
  }
  if (
    /\b(pack|data|dataset|items|content|food|meal|recipe|tips|facts|nutrition)\b/.test(
      keywords,
    )
  ) {
    return "embedded_data";
  }

  return "embedded_data";
};

const getAddonDeliveryKeywords = (addon: AddonDeliveryDescriptor): string =>
  `${addon.type} ${addon.id}`
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");

export interface LoadedAddonDefinition {
  addon: AddonDefinition;
  sizeBytes: number;
}

export const fetchAddonDefinitionWithMetadata = async (
  entry: AddonCatalogEntry,
): Promise<LoadedAddonDefinition> => {
  const isNetworkUnavailable = async () =>
    entry.requiresNetwork && !(await checkAddonNetworkAvailability());
  const getFetchError = async (error: unknown): Promise<unknown> =>
    (await isNetworkUnavailable())
      ? new Error("ADDON_NETWORK_UNAVAILABLE")
      : error;

  if (await isNetworkUnavailable()) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(getAddonFileUrl(entry.file));
  } catch (error) {
    throw await getFetchError(error);
  }
  if (!response.ok) {
    throw await getFetchError(new Error("ADDON_REQUEST_FAILED"));
  }

  let rawJson: unknown;
  let measuredBytes = 0;
  if (typeof response.text === "function") {
    const rawText = await response.text();
    measuredBytes = getUtf8ByteLength(rawText);
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      throw new Error("INVALID_ADDON_DEFINITION");
    }
  } else {
    rawJson = await response.json();
    measuredBytes = getUtf8ByteLength(JSON.stringify(rawJson));
  }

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

export const ensureAddonsDirExists = async () => {
  if (Platform.OS === "web") {
    return;
  }
  const dirInfo = await FileSystem.getInfoAsync(ADDONS_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(ADDONS_DIR, { intermediates: true });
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

export interface LoadAddonCatalogOptions {
  allowBundledFallback?: boolean;
}

export const loadAddonCatalog = async (
  options: LoadAddonCatalogOptions = {},
): Promise<LoadedAddonCatalog> => {
  const { allowBundledFallback = true } = options;
  try {
    const response = await fetchWithTimeout(ADDON_CATALOG_URL);
    if (!response.ok) {
      throw new Error("CATALOG_REQUEST_FAILED");
    }

    const catalog: unknown = await response.json();
    const entries = parseAddonCatalog(catalog);
    const cachedAt = Date.now();
    try {
      await setAddonStorageItem(
        ADDON_CATALOG_CACHE_KEY,
        JSON.stringify({ catalog, cachedAt }),
      );
    } catch (error) {
      console.warn("Could not cache the addon catalog:", error);
    }
    return { entries, source: "network", cachedAt };
  } catch {
    const cachedCatalog = await getCachedAddonCatalog();
    if (cachedCatalog) return cachedCatalog;
    if (allowBundledFallback) {
      return getFallbackAddonCatalog();
    }
    throw new Error("LIVE_STORE_UNAVAILABLE");
  }
};

export const loadLiveAddonCatalog = (): Promise<LoadedAddonCatalog> =>
  loadAddonCatalog({ allowBundledFallback: false });

export { getFallbackAddonCatalog, getFallbackAddonDefinition };

export const checkAddonNetworkAvailability = async (
  targetUrl?: string,
): Promise<boolean> => {
  const probeUrl =
    typeof targetUrl === "string" && targetUrl.startsWith("https://")
      ? targetUrl
      : ADDON_CATALOG_URL;
  try {
    const response = await fetchWithTimeout(
      probeUrl,
      { method: "HEAD" },
      5000,
    );
    if (response.ok) return true;
    if (probeUrl !== ADDON_CATALOG_URL) {
      const getResponse = await fetchWithTimeout(
        probeUrl,
        { method: "GET" },
        5000,
      );
      return getResponse.ok;
    }
    return false;
  } catch {
    if (probeUrl !== ADDON_CATALOG_URL) {
      try {
        const getResponse = await fetchWithTimeout(
          probeUrl,
          { method: "GET" },
          5000,
        );
        return getResponse.ok;
      } catch {
        return false;
      }
    }
    return false;
  }
};

const cacheAddonDefinition = async (addon: AddonDefinition) => {
  try {
    await setAddonStorageItemIfChanged(
      `${ADDON_DEFINITION_CACHE_PREFIX}${addon.id}`,
      addon,
    );
  } catch (error) {
    console.warn(`Could not cache addon definition ${addon.id}:`, error);
  }
};

export const getCachedAddonDefinition = async (
  addonId: string,
): Promise<AddonDefinition | undefined> => {
  const cacheKey = `${ADDON_DEFINITION_CACHE_PREFIX}${addonId}`;
  try {
    const data = await getAddonStorageItem(cacheKey);
    if (!data) return undefined;
    return parseAddonDefinition(JSON.parse(data), addonId);
  } catch (error) {
    console.warn(`Could not read cached addon definition ${addonId}:`, error);
    try {
      await removeAddonStorageItem(cacheKey);
    } catch (removeError) {
      console.warn(
        `Could not clear cached addon definition ${addonId}:`,
        removeError,
      );
    }
    return undefined;
  }
};

const readStoredStandaloneWidgets = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_STANDALONE_WIDGETS_KEY);
    if (!data) return {};
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([id, widget]) =>
          isValidAddonId(id) && isRecord(widget) && widget.id === id,
      ),
    ) as Record<string, InstalledStandaloneWidget>;
  } catch (error) {
    console.warn("Could not read installed standalone widgets:", error);
    throw new Error("INSTALLED_WIDGETS_READ_FAILED");
  }
};

const getPreservedPlacement = (
  previous: InstalledStandaloneWidget | undefined,
  addonId: string,
) => {
  if (!previous) return {};
  return {
    ...(previous.position !== undefined ? { position: previous.position } : {}),
    ...(previous.size !== undefined ? { size: previous.size } : {}),
    ...(previous.screenPlacements !== undefined
      ? {
          screenPlacements: normalizeScreenPlacements(
            previous.screenPlacements,
            addonId,
          ),
        }
      : {}),
  };
};

const createAddonIndexes = (
  installed: Record<string, InstalledAddon>,
  previousWidgets: Record<string, InstalledStandaloneWidget>,
) => {
  const standaloneWidgets: Record<string, InstalledStandaloneWidget> = {};
  const embeddedData: Record<string, InstalledEmbeddedData> = {};

  Object.entries(installed).forEach(([id, status]) => {
    try {
      const addon = status.addon;
      if (!addon) return;

      if (resolveAddonDeliveryTarget(addon) === "standalone_widget") {
        standaloneWidgets[id] = buildStandaloneWidgetIndexEntry(
          addon,
          getPreservedPlacement(previousWidgets[id], addon.id),
        );
        return;
      }

      const domain = getAddonDomain(addon);
      embeddedData[domain] ??= {};
      embeddedData[domain][id] = addon;
    } catch (error) {
      console.warn(`Could not index installed addon ${id}:`, error);
    }
  });

  return { standaloneWidgets, embeddedData };
};

const saveInstalledState = async (
  installed: Record<string, InstalledAddon>,
  previousWidgets: Record<string, InstalledStandaloneWidget>,
) => {
  const { standaloneWidgets, embeddedData } = createAddonIndexes(
    installed,
    previousWidgets,
  );
  await setAddonStorageItemIfChanged(INSTALLED_ADDONS_KEY, installed);
  await setAddonStorageItemIfChanged(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    standaloneWidgets,
  );
  await setAddonStorageItemIfChanged(INSTALLED_EMBEDDED_DATA_KEY, embeddedData);
};

export const setAddonStorageItemIfChanged = async (
  key: string,
  value: unknown,
): Promise<boolean> => {
  const serialized = JSON.stringify(value);
  if ((await getAddonStorageItem(key)) === serialized) return false;
  await setAddonStorageItem(key, serialized);
  return true;
};

const syncTranslationsSafely = (installed: Record<string, InstalledAddon>) => {
  try {
    syncAddonTranslations(installed);
  } catch (error) {
    console.warn("Could not synchronize addon translations:", error);
  }
};

const removeLocalAddonFile = async (addonId: string) => {
  if (Platform.OS === "web") {
    try {
      await removeAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${addonId}`);
    } catch (error) {
      console.warn(`Could not remove web addon ${addonId}:`, error);
    }
    return;
  }
  try {
    await FileSystem.deleteAsync(`${ADDONS_DIR}${addonId}.json`, {
      idempotent: true,
    });
  } catch (error) {
    console.warn(`Could not remove invalid addon file ${addonId}:`, error);
  }
};

const ensureAddonNetwork = async (requiresNetwork: boolean) => {
  if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }
};

const throwDownloadFailure = async (
  error: unknown,
  requiresNetwork: boolean,
): Promise<never> => {
  if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }
  throw error;
};

const downloadAddonToTemporaryFile = async (
  downloadUrl: string,
  temporaryUri: string,
  onProgress: (progress: number) => void,
  requiresNetwork: boolean,
) => {
  const downloadResumable = FileSystem.createDownloadResumable(
    downloadUrl,
    temporaryUri,
    {},
    (downloadProgress) => {
      const total = downloadProgress.totalBytesExpectedToWrite;
      const progress =
        total > 0
          ? Math.min(
              100,
              Math.round((downloadProgress.totalBytesWritten / total) * 100),
            )
          : 0;
      onProgress(progress);
    },
  );

  let result: Awaited<ReturnType<typeof downloadResumable.downloadAsync>>;
  try {
    result = await downloadResumable.downloadAsync();
  } catch (error) {
    return throwDownloadFailure(error, requiresNetwork);
  }
  if (!result?.uri || result.status < 200 || result.status >= 300) {
    return throwDownloadFailure(new Error("DOWNLOAD_FAILED"), requiresNetwork);
  }
  return result;
};

interface ArchivedAddonPlacement {
  s: string;
  o: number;
  i: string;
  z?: "compact" | "half" | "full";
  w?: number;
  h?: number;
}

interface ArchivedAddonPlacementRecord {
  t: number;
  p: ArchivedAddonPlacement[];
}

const readAddonPlacementArchive = async (): Promise<
  Record<string, ArchivedAddonPlacementRecord>
> => {
  try {
    const stored = await getAddonStorageItem(ADDON_PLACEMENT_ARCHIVE_KEY);
    if (!stored) return {};
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([id, record]) =>
          isValidAddonId(id) &&
          isRecord(record) &&
          typeof record.t === "number" &&
          Array.isArray(record.p),
      ),
    ) as Record<string, ArchivedAddonPlacementRecord>;
  } catch (error) {
    console.warn("Could not read archived addon placements:", error);
    return {};
  }
};

const toArchivedPlacement = (
  screenId: string,
  placement: AddonScreenPlacement,
): ArchivedAddonPlacement => {
  const archived: ArchivedAddonPlacement = {
    s: screenId,
    o: placement.order,
    i: placement.instanceId,
  };
  if (
    placement.size === "compact" ||
    placement.size === "half" ||
    placement.size === "full"
  ) {
    archived.z = placement.size;
  } else if (isRecord(placement.size)) {
    if (
      typeof placement.size.width === "number" &&
      Number.isFinite(placement.size.width)
    ) {
      archived.w = placement.size.width;
    }
    if (
      typeof placement.size.height === "number" &&
      Number.isFinite(placement.size.height)
    ) {
      archived.h = placement.size.height;
    }
  }
  return archived;
};

const archiveAddonPlacements = async (
  addonId: string,
  widget: InstalledStandaloneWidget | undefined,
) => {
  if (!widget) return;
  const placements = normalizeScreenPlacements(
    widget.screenPlacements,
    addonId,
  );
  const compactPlacements = Object.entries(placements).flatMap(
    ([screenId, screenItems]) =>
      screenItems.map((placement) => toArchivedPlacement(screenId, placement)),
  );
  if (compactPlacements.length === 0) return;

  const archive = await readAddonPlacementArchive();
  archive[addonId] = { t: Date.now(), p: compactPlacements };
  const limitedArchive = Object.fromEntries(
    Object.entries(archive)
      .sort(([, left], [, right]) => left.t - right.t)
      .slice(-MAX_ARCHIVED_ADDON_PLACEMENTS),
  );
  await setAddonStorageItemIfChanged(
    ADDON_PLACEMENT_ARCHIVE_KEY,
    limitedArchive,
  );
};

const restoreArchivedAddonPlacements = async (
  addonId: string,
): Promise<Record<string, AddonScreenPlacement[]> | undefined> => {
  const archive = await readAddonPlacementArchive();
  const record = archive[addonId];
  if (!record) return undefined;

  const placements: Record<string, AddonScreenPlacement[]> = {};
  for (const archived of record.p) {
    if (
      !isRecord(archived) ||
      typeof archived.s !== "string" ||
      !isValidAddonScreen(archived.s) ||
      typeof archived.o !== "number" ||
      !Number.isFinite(archived.o)
    ) {
      continue;
    }
    const screenId = normalizeAddonScreenId(archived.s);
    const size =
      archived.z === "compact" || archived.z === "half" || archived.z === "full"
        ? archived.z
        : typeof archived.w === "number" || typeof archived.h === "number"
          ? {
              ...(typeof archived.w === "number" ? { width: archived.w } : {}),
              ...(typeof archived.h === "number" ? { height: archived.h } : {}),
            }
          : undefined;
    const placement: AddonScreenPlacement = {
      instanceId:
        typeof archived.i === "string" && archived.i
          ? archived.i
          : createAddonInstanceId(addonId),
      screenId,
      order: archived.o,
      position: { x: 0, y: archived.o },
      ...(size !== undefined ? { size } : {}),
      addedAt: record.t,
    };
    placements[screenId] ??= [];
    placements[screenId].push(placement);
  }
  return placements;
};

const removeAddonPlacementArchive = async (addonId: string) => {
  const archive = await readAddonPlacementArchive();
  if (!archive[addonId]) return;
  delete archive[addonId];
  await setAddonStorageItemIfChanged(ADDON_PLACEMENT_ARCHIVE_KEY, archive);
};

const saveDownloadedAddon = async (
  addon: AddonDefinition,
  addonId: string,
  file: string,
  fileUri: string,
) => {
  if (Platform.OS === "web") {
    await setAddonStorageItem(
      `${WEB_ADDON_STORAGE_PREFIX}${addonId}`,
      JSON.stringify(addon),
    );
  } else {
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(addon));
  }

  const existing = await auditInstalledAddonsInternal();
  const previousWidgets = await readStoredStandaloneWidgets();
  const previousTranslations = existing[addonId]?.addon?.translations;
  const archivedPlacements =
    resolveAddonDeliveryTarget(addon) === "standalone_widget"
      ? await restoreArchivedAddonPlacements(addonId)
      : undefined;
  if (archivedPlacements) {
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
  }
  existing[addonId] = {
    installed: true,
    localUri: fileUri,
    file,
    addon,
    installedAt: Date.now(),
  };
  await saveInstalledState(existing, previousWidgets);
  if (archivedPlacements) {
    try {
      await removeAddonPlacementArchive(addonId);
    } catch (error) {
      console.warn(
        `Could not clear restored addon placements ${addonId}:`,
        error,
      );
    }
  }
  await cacheAddonDefinition(addon);
  if (
    previousTranslations === undefined ||
    JSON.stringify(previousTranslations) !== JSON.stringify(addon.translations)
  ) {
    syncTranslationsSafely(existing);
  }
};

const cleanTemporaryAddonFile = async (temporaryUri: string) => {
  if (Platform.OS === "web") return;
  try {
    await FileSystem.deleteAsync(temporaryUri, { idempotent: true });
  } catch (error) {
    console.warn("Could not remove temporary addon file:", error);
  }
};

export const downloadAddon = async (
  addonId: string,
  file: string,
  onProgress: (progress: number) => void,
  requiresNetwork = false,
): Promise<AddonDefinition> =>
  withAddonStateLock(async () => {
    if (!isValidAddonId(addonId)) {
      throw new Error("INVALID_ADDON_ID");
    }

    const downloadUrl = getAddonFileUrl(file);
    await ensureAddonNetwork(requiresNetwork);

    if (Platform.OS === "web") {
      onProgress(15);
      const response = await fetchWithTimeout(downloadUrl).catch((error) =>
        throwDownloadFailure(error, requiresNetwork),
      );
      if (!response.ok) {
        return throwDownloadFailure(
          new Error("ADDON_FETCH_FAILED"),
          requiresNetwork,
        );
      }
      onProgress(60);
      const json = await response.json();
      const addon = parseAddonFileContent(JSON.stringify(json), addonId);
      onProgress(85);
      const webUri = `web://${addonId}.json`;
      await saveDownloadedAddon(addon, addonId, file, webUri);
      onProgress(100);
      return addon;
    }

    await ensureAddonsDirExists();
    const fileUri = `${ADDONS_DIR}${addonId}.json`;
    const temporaryUri = `${ADDONS_DIR}${addonId}.${Date.now()}.download`;

    try {
      const result = await downloadAddonToTemporaryFile(
        downloadUrl,
        temporaryUri,
        onProgress,
        requiresNetwork,
      );
      const content = await FileSystem.readAsStringAsync(result.uri);
      const addon = parseAddonFileContent(content, addonId);
      await saveDownloadedAddon(addon, addonId, file, fileUri);
      return addon;
    } finally {
      await cleanTemporaryAddonFile(temporaryUri);
    }
  });

const auditInstalledAddonsInternal = async (): Promise<
  Record<string, InstalledAddon>
> => {
  let parsed: unknown;
  let shouldSyncTranslations = false;
  try {
    const data = await getAddonStorageItem(INSTALLED_ADDONS_KEY);
    if (!data) {
      parsed = {};
    } else {
      parsed = JSON.parse(data);
    }
  } catch (error) {
    console.warn("Could not read installed addons:", error);
    throw new Error("INSTALLED_ADDONS_READ_FAILED");
  }

  const installed: Record<string, InstalledAddon> = {};
  if (isRecord(parsed)) {
    for (const [id, status] of Object.entries(parsed)) {
      const inspection = await inspectInstalledAddonEntry(id, status);
      shouldSyncTranslations ||= inspection.shouldSyncTranslations;
      if (inspection.installed) installed[id] = inspection.installed;
    }
  } else {
    shouldSyncTranslations = true;
    try {
      await removeAddonStorageItem(INSTALLED_ADDONS_KEY);
    } catch (error) {
      console.warn("Could not clear the invalid installed addon list:", error);
    }
  }

  const previousWidgets = await readStoredStandaloneWidgets();
  await saveInstalledState(installed, previousWidgets);
  if (shouldSyncTranslations) {
    syncTranslationsSafely(installed);
  }

  return installed;
};

export const auditInstalledAddons = (): Promise<
  Record<string, InstalledAddon>
> => withAddonStateLock(auditInstalledAddonsInternal);

const scheduleAddonAudit = () => {
  if (scheduledAddonAudit) return scheduledAddonAudit;
  const audit = withAddonStateLock(auditInstalledAddonsInternal);
  let scheduledPromise: Promise<Record<string, InstalledAddon>>;
  scheduledPromise = audit.finally(() => {
    if (scheduledAddonAudit === scheduledPromise) {
      scheduledAddonAudit = undefined;
    }
  });
  scheduledAddonAudit = scheduledPromise;
  return scheduledPromise;
};

const isValidInstalledAddonStatus = (
  id: string,
  status: Record<string, unknown>,
): status is Record<string, unknown> & { localUri: string } =>
  status.installed === true &&
  (status.localUri === `${ADDONS_DIR}${id}.json` ||
    (Platform.OS === "web" && typeof status.localUri === "string"));

const inspectInstalledAddonEntry = async (
  id: string,
  status: unknown,
): Promise<{
  installed?: InstalledAddon;
  shouldSyncTranslations: boolean;
}> => {
  if (!isValidAddonId(id)) {
    return { shouldSyncTranslations: true };
  }

  if (!isRecord(status) || !isValidInstalledAddonStatus(id, status)) {
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }

  if (Platform.OS === "web") {
    let addon = (status as Record<string, unknown>).addon as
      | AddonDefinition
      | undefined;
    if (!addon) {
      try {
        const stored = await getAddonStorageItem(
          `${WEB_ADDON_STORAGE_PREFIX}${id}`,
        );
        if (stored) {
          addon = parseAddonFileContent(stored, id);
        }
      } catch {
        // ignore
      }
    }
    if (!addon) {
      const fallback = getFallbackAddonDefinition(id);
      if (fallback) addon = fallback;
    }
    if (!addon) {
      await removeLocalAddonFile(id);
      return { shouldSyncTranslations: true };
    }
    return {
      installed: {
        installed: true,
        localUri:
          typeof status.localUri === "string"
            ? status.localUri
            : `web://${id}.json`,
        ...(typeof status.file === "string" ? { file: status.file } : {}),
        ...(typeof status.installedAt === "number"
          ? { installedAt: status.installedAt }
          : {}),
        addon,
      },
      shouldSyncTranslations: haveAddonTranslationsChanged(
        (status as Record<string, unknown>).addon,
        addon,
      ),
    };
  }

  let fileInfo: Awaited<ReturnType<typeof FileSystem.getInfoAsync>>;
  try {
    fileInfo = await FileSystem.getInfoAsync(status.localUri);
  } catch (error) {
    console.warn(`Removing invalid installed addon ${id}:`, error);
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }
  if (!fileInfo.exists) return { shouldSyncTranslations: true };

  try {
    const content = await FileSystem.readAsStringAsync(status.localUri);
    const addon = parseAddonFileContent(content, id);
    return {
      installed: {
        installed: true,
        localUri: status.localUri,
        ...(typeof status.file === "string" ? { file: status.file } : {}),
        ...(typeof status.installedAt === "number"
          ? { installedAt: status.installedAt }
          : {}),
        addon,
      },
      shouldSyncTranslations: haveAddonTranslationsChanged(status.addon, addon),
    };
  } catch (error) {
    console.warn(`Removing invalid installed addon ${id}:`, error);
    await removeLocalAddonFile(id);
    return { shouldSyncTranslations: true };
  }
};

const haveAddonTranslationsChanged = (
  previousAddon: unknown,
  addon: AddonDefinition,
): boolean =>
  !isRecord(previousAddon) ||
  JSON.stringify(previousAddon.translations) !==
    JSON.stringify(addon.translations);

const readFastInstalledAddons = async (): Promise<
  Record<string, InstalledAddon> | undefined
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_ADDONS_KEY);
    if (!data) return undefined;
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return undefined;
    const installed: Record<string, InstalledAddon> = {};
    for (const [id, status] of Object.entries(parsed)) {
      if (
        !isValidAddonId(id) ||
        !isRecord(status) ||
        !isValidInstalledAddonStatus(id, status) ||
        !isRecord(status.addon)
      ) {
        return undefined;
      }
      installed[id] = {
        installed: true,
        localUri: status.localUri,
        ...(typeof status.file === "string" ? { file: status.file } : {}),
        ...(typeof status.installedAt === "number"
          ? { installedAt: status.installedAt }
          : {}),
        addon: parseAddonDefinition(status.addon, id),
      };
    }
    return installed;
  } catch (error) {
    console.warn("Could not read the installed addon cache:", error);
    return undefined;
  }
};

export const getInstalledAddons = async (): Promise<
  Record<string, InstalledAddon>
> => {
  const cached = await readFastInstalledAddons();
  if (cached) {
    void scheduleAddonAudit().catch((error) => {
      console.warn(
        "Could not audit installed addons in the background:",
        error,
      );
    });
    return cached;
  }
  return auditInstalledAddons();
};

const readFastStandaloneWidgetIndex = async (): Promise<
  Record<string, InstalledStandaloneWidget> | undefined
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_STANDALONE_WIDGETS_KEY);
    if (!data) return undefined;
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return undefined;
    const widgets: Record<string, InstalledStandaloneWidget> = {};
    for (const [id, widget] of Object.entries(parsed)) {
      if (!isValidAddonId(id) || !isStandaloneWidgetIndexEntry(widget, id)) {
        return undefined;
      }
      widgets[id] = widget;
    }
    return widgets;
  } catch (error) {
    console.warn("Could not read the standalone addon cache:", error);
    return undefined;
  }
};

export const getInstalledStandaloneWidgets = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  const cached = await readFastStandaloneWidgetIndex();
  if (cached) {
    void scheduleAddonAudit().catch((error) => {
      console.warn(
        "Could not audit installed addons in the background:",
        error,
      );
    });
    return cached;
  }
  const installed = await auditInstalledAddons();
  return createAddonIndexes(installed, await readStoredStandaloneWidgets())
    .standaloneWidgets;
};

export const getStandaloneWidgetsForMutation = async () => {
  const installed = await readFastInstalledAddons();
  if (!installed) {
    const audited = await auditInstalledAddonsInternal();
    return createAddonIndexes(audited, await readStoredStandaloneWidgets())
      .standaloneWidgets;
  }
  return createAddonIndexes(installed, await readStoredStandaloneWidgets())
    .standaloneWidgets;
};

export const resolveAddonDefaultScreen = (
  widget: Pick<InstalledStandaloneWidget, "defaultScreen" | "targetScreens">,
): string =>
  normalizeAddonScreenId(
    widget.defaultScreen?.trim() ||
      widget.targetScreens?.find((screen) => screen.trim()) ||
      "home",
  );

const getPlacement = (
  widget: InstalledStandaloneWidget,
  screenId: string,
): AddonScreenPlacement[] => getAddonScreenPlacements(widget, screenId);

const getPlacementDuplicateInfo = (
  placements: AddonScreenPlacement[],
): { isDuplicate: boolean; warningKey?: string } => {
  const isDuplicate = placements.length > 0;
  return {
    isDuplicate,
    ...(isDuplicate
      ? { warningKey: "customization.duplicateAddonWarning" }
      : {}),
  };
};

const getRequestedPlacementInstanceId = (
  addonId: string,
  options: AddStandaloneAddonPlacementOptions,
): string => options.instanceId ?? createAddonInstanceId(addonId);

interface BuildScreenPlacementEntryOptions {
  targetScreen: string;
  instanceId: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  placementOptions: AddStandaloneAddonPlacementOptions;
}

const buildScreenPlacementEntry = ({
  targetScreen,
  instanceId,
  widgets,
  widget,
  placementOptions,
}: BuildScreenPlacementEntryOptions): AddonScreenPlacement => {
  const screenWidgets = Object.values(widgets).flatMap((candidate) =>
    getPlacement(candidate, targetScreen),
  );
  const order =
    Number.isInteger(placementOptions.order) &&
    (placementOptions.order ?? -1) >= 0
      ? placementOptions.order!
      : screenWidgets.length;

  return {
    instanceId,
    screenId: targetScreen,
    order,
    position: { x: 0, y: order },
    ...(placementOptions.size !== undefined
      ? { size: placementOptions.size }
      : widget.size !== undefined
        ? { size: widget.size }
        : widget.defaultSize !== undefined
          ? { size: widget.defaultSize }
          : {}),
    addedAt: Date.now(),
  };
};

interface SaveScreenPlacementOptions {
  addonId: string;
  targetScreen: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  existingPlacements: Record<string, AddonScreenPlacement[]>;
  currentPlacements: AddonScreenPlacement[];
  placement: AddonScreenPlacement;
}

const saveScreenPlacement = async ({
  addonId,
  targetScreen,
  widgets,
  widget,
  existingPlacements,
  currentPlacements,
  placement,
}: SaveScreenPlacementOptions): Promise<void> => {
  const updatedWidgets = {
    ...widgets,
    [addonId]: {
      ...widget,
      screenPlacements: {
        ...existingPlacements,
        [targetScreen]: [...currentPlacements, placement],
      },
    },
  };
  await setAddonStorageItemIfChanged(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    updatedWidgets,
  );
};

export const getInstalledStandaloneWidgetsForScreen = async (
  screenId: string,
): Promise<InstalledStandaloneWidget[]> => {
  const widgets = await getInstalledStandaloneWidgets();
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return Object.values(widgets)
    .flatMap((widget) => {
      const targetScreens = widget.targetScreens?.map(normalizeAddonScreenId);
      const placements = getPlacement(widget, normalizedScreen);
      if (
        (!targetScreens?.length || targetScreens.includes(normalizedScreen)) &&
        placements.length > 0
      ) {
        return placements.map((placement) => ({
          ...widget,
          instanceId: placement.instanceId,
          size: placement.size ?? widget.size ?? widget.defaultSize,
        }));
      }
      return [];
    })
    .sort((left, right) => {
      const leftOrder =
        getPlacement(left, normalizedScreen).find(
          (placement) => placement.instanceId === left.instanceId,
        )?.order ?? 0;
      const rightOrder =
        getPlacement(right, normalizedScreen).find(
          (placement) => placement.instanceId === right.instanceId,
        )?.order ?? 0;
      return leftOrder - rightOrder;
    });
};

export interface AddStandaloneAddonPlacementOptions {
  instanceId?: string;
  order?: number;
  size?: unknown;
  position?: { x: number; y: number };
}

export interface AddStandaloneAddonPlacementResult {
  screenId: string;
  instanceId: string;
  added: boolean;
  isDuplicate: boolean;
  warningKey?: string;
}

export const addStandaloneAddonToScreen = async (
  addonId: string,
  screenId?: string,
  options: AddStandaloneAddonPlacementOptions = {},
): Promise<AddStandaloneAddonPlacementResult> =>
  withAddonStateLock(async () => {
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) {
      throw new Error("STANDALONE_ADDON_NOT_INSTALLED");
    }

    const targetScreen = normalizeAddonScreenId(
      screenId?.trim() || resolveAddonDefaultScreen(widget),
    );
    const allowedScreens = (
      widget.targetScreens?.length
        ? widget.targetScreens
        : [resolveAddonDefaultScreen(widget)]
    ).map(normalizeAddonScreenId);
    if (!allowedScreens.includes(targetScreen)) {
      throw new Error("ADDON_SCREEN_NOT_SUPPORTED");
    }
    const existingPlacements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = existingPlacements[targetScreen] ?? [];
    const duplicateInfo = getPlacementDuplicateInfo(currentPlacements);
    const requestedInstanceId = getRequestedPlacementInstanceId(
      addonId,
      options,
    );
    if (
      currentPlacements.some(
        (placement) => placement.instanceId === requestedInstanceId,
      )
    ) {
      return {
        screenId: targetScreen,
        instanceId: requestedInstanceId,
        added: false,
        ...duplicateInfo,
      };
    }

    const placement = buildScreenPlacementEntry({
      targetScreen,
      instanceId: requestedInstanceId,
      widgets,
      widget,
      placementOptions: options,
    });
    await saveScreenPlacement({
      addonId,
      targetScreen,
      widgets,
      widget,
      existingPlacements,
      currentPlacements,
      placement,
    });
    return {
      screenId: targetScreen,
      instanceId: requestedInstanceId,
      added: true,
      ...duplicateInfo,
    };
  });

export const removeStandaloneAddonFromScreen = async (
  addonId: string,
  screenId: string,
  instanceId?: string,
): Promise<void> =>
  withAddonStateLock(async () => {
    const rawScreen = screenId.trim().toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(rawScreen)) return;
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;
    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    if (currentPlacements.length === 0) return;
    const latestPlacement = currentPlacements.reduce((latest, placement) =>
      placement.addedAt >= latest.addedAt ? placement : latest,
    );
    const removeInstanceId = instanceId ?? latestPlacement.instanceId;
    const remainingPlacements = currentPlacements.filter(
      (placement) => placement.instanceId !== removeInstanceId,
    );
    if (remainingPlacements.length > 0) {
      placements[normalizedScreen] = remainingPlacements;
    } else {
      delete placements[normalizedScreen];
    }
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });

export const updateStandaloneAddonPlacement = async (
  addonId: string,
  screenId: string,
  instanceId: string,
  updates: Pick<
    AddStandaloneAddonPlacementOptions,
    "order" | "size" | "position"
  >,
): Promise<void> =>
  withAddonStateLock(async () => {
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;

    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    const updatedPlacements = currentPlacements.map((placement) =>
      placement.instanceId === instanceId
        ? {
            ...placement,
            ...(Number.isInteger(updates.order) && updates.order! >= 0
              ? {
                  order: updates.order!,
                  position: { ...placement.position, y: updates.order! },
                }
              : {}),
            ...(updates.size !== undefined ? { size: updates.size } : {}),
            ...(updates.position &&
            Number.isFinite(updates.position.x) &&
            Number.isFinite(updates.position.y)
              ? { position: updates.position }
              : {}),
          }
        : placement,
    );
    if (
      updatedPlacements.every(
        (placement, index) => placement === currentPlacements[index],
      )
    ) {
      return;
    }
    placements[normalizedScreen] = updatedPlacements;
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });

export const migrateStandaloneAddonPlacementInstanceId = async (
  addonId: string,
  screenId: string,
  previousInstanceId: string,
  instanceId: string,
): Promise<void> =>
  withAddonStateLock(async () => {
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;

    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    if (
      currentPlacements.some((placement) => placement.instanceId === instanceId)
    ) {
      return;
    }
    const index = currentPlacements.findIndex(
      (placement) => placement.instanceId === previousInstanceId,
    );
    if (index < 0) return;
    placements[normalizedScreen] = currentPlacements.map(
      (placement, itemIndex) =>
        itemIndex === index ? { ...placement, instanceId } : placement,
    );
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });

const parseFastEmbeddedData = (
  value: unknown,
): InstalledEmbeddedData | undefined => {
  if (!isRecord(value)) return undefined;
  const parsed: InstalledEmbeddedData = {};
  try {
    for (const [id, addon] of Object.entries(value)) {
      if (!isValidAddonId(id)) return undefined;
      parsed[id] = parseAddonDefinition(addon, id);
    }
    return parsed;
  } catch {
    return undefined;
  }
};

export const getInstalledEmbeddedData = async (
  domain: string,
): Promise<InstalledEmbeddedData> => {
  const normalizedDomain = domain.toLowerCase();
  try {
    const data = await getAddonStorageItem(INSTALLED_EMBEDDED_DATA_KEY);
    if (data) {
      const parsed: unknown = JSON.parse(data);
      if (isRecord(parsed)) {
        const domainData = parsed[normalizedDomain];
        const embeddedData =
          domainData === undefined ? {} : parseFastEmbeddedData(domainData);
        if (embeddedData) {
          void scheduleAddonAudit().catch((error) => {
            console.warn(
              "Could not audit installed addons in the background:",
              error,
            );
          });
          return embeddedData;
        }
      }
    }
  } catch (error) {
    console.warn("Could not read the embedded addon cache:", error);
  }

  const installed = await auditInstalledAddons();
  return (
    createAddonIndexes(installed, await readStoredStandaloneWidgets())
      .embeddedData[normalizedDomain] ?? {}
  );
};

export const removeAddon = async (
  addonId: string,
  localUri: string,
): Promise<void> =>
  withAddonStateLock(async () => {
    if (!isValidAddonId(addonId)) {
      throw new Error("INVALID_ADDON_ID");
    }
    const expectedUri = `${ADDONS_DIR}${addonId}.json`;
    if (Platform.OS !== "web" && localUri !== expectedUri) {
      throw new Error("INVALID_ADDON_LOCAL_PATH");
    }

    const existing = await auditInstalledAddonsInternal();
    const previousWidgets = await readStoredStandaloneWidgets();
    await archiveAddonPlacements(addonId, previousWidgets[addonId]);
    if (Platform.OS === "web") {
      await removeAddonStorageItem(`${WEB_ADDON_STORAGE_PREFIX}${addonId}`);
    } else {
      await FileSystem.deleteAsync(expectedUri, { idempotent: true });
    }
    const wasInstalled = existing[addonId] !== undefined;
    delete existing[addonId];
    delete previousWidgets[addonId];
    await saveInstalledState(existing, previousWidgets);
    if (wasInstalled) syncTranslationsSafely(existing);
  });
