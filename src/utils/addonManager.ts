import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { syncAddonTranslations } from "../i18n/addonTranslations";

export const ADDON_CATALOG_URL =
  "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json";

const ADDONS_DIR = `${FileSystem.documentDirectory}addons/`;
const INSTALLED_ADDONS_KEY = "@installed_addons";
const INSTALLED_STANDALONE_WIDGETS_KEY = "@installed_standalone_widgets";
const INSTALLED_EMBEDDED_DATA_KEY = "@installed_embedded_data";
const ADDON_CATALOG_CACHE_KEY = "@addon_catalog_cache";
const ADDON_DEFINITION_CACHE_PREFIX = "@addon_definition_cache:";
const ADDON_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*\.[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ADDON_FILE_PATTERN = /^addons\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;
const isStaticWebRender = () =>
  Platform.OS === "web" && typeof window === "undefined";

const getAddonStorageItem = (key: string) =>
  isStaticWebRender() ? Promise.resolve(null) : AsyncStorage.getItem(key);
const setAddonStorageItem = (key: string, value: string) =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.setItem(key, value);
const removeAddonStorageItem = (key: string) =>
  isStaticWebRender() ? Promise.resolve() : AsyncStorage.removeItem(key);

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
  dataSources?: string[];
  actions?: AddonAction[];
  capabilities?: string[];
  integration?: Record<string, unknown>;
  [key: string]: unknown;
}

export type AddonRenderKind =
  | "action_button"
  | "static_widget"
  | "dynamic_widget"
  | "interactive_screen";

export interface AddonAction {
  type: "open_store" | "navigate";
  screen?: string;
  label?: string;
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
  dataSources?: string[];
  actions?: AddonAction[];
  deliveryTarget?: AddonDeliveryTarget;
  capabilities?: string[];
  integration?: Record<string, unknown>;
  config: Record<string, unknown>;
  position?: unknown;
  size?: unknown;
  screenPlacements?: Record<string, unknown>;
}

export type AddonDeliveryTarget = "standalone_widget" | "embedded_data";
export type InstalledEmbeddedData = Record<string, AddonDefinition>;

export interface AddonDeliveryDescriptor {
  id: string;
  type: string;
  deliveryTarget?: AddonDeliveryTarget;
  defaultSize?: unknown;
  supportedSizes?: unknown[];
  defaultScreen?: string;
  domain?: string;
  capabilityPrefix?: string;
}

export interface AddonScreenPlacement {
  screenId: string;
  order: number;
  position: { x: number; y: number };
  size?: unknown;
  addedAt: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isValidAddonId = (id: string): boolean => ADDON_ID_PATTERN.test(id);
const isValidAddonScreen = (screenId: string): boolean =>
  /^[A-Za-z0-9_-]+$/.test(screenId);
export const normalizeAddonScreenId = (screenId: string): string => {
  const normalized = screenId.trim().toLowerCase();
  const aliases: Record<string, string> = {
    nutrition: "foods",
    achievements: "achivements",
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

export const parseAddonCatalog = (value: unknown): AddonCatalogEntry[] => {
  if (!isRecord(value) || !Array.isArray(value.addons)) {
    throw new Error("INVALID_ADDONS_CATALOG");
  }

  const ids = new Set<string>();
  return value.addons.map((entry: unknown) => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !isValidAddonId(entry.id) ||
      typeof entry.file !== "string"
    ) {
      throw new Error("INVALID_ADDONS_CATALOG");
    }

    getAddonFileUrl(entry.file);
    if (
      (entry.version !== undefined && typeof entry.version !== "string") ||
      (entry.deliveryTarget !== undefined &&
        entry.deliveryTarget !== "standalone_widget" &&
        entry.deliveryTarget !== "embedded_data") ||
      (entry.category !== undefined && typeof entry.category !== "string") ||
      (entry.icon !== undefined && typeof entry.icon !== "string") ||
      (entry.requiresNetwork !== undefined &&
        typeof entry.requiresNetwork !== "boolean")
    ) {
      throw new Error("INVALID_ADDONS_CATALOG");
    }
    if (ids.has(entry.id)) {
      throw new Error("DUPLICATE_ADDON_ID");
    }
    ids.add(entry.id);

    return {
      id: entry.id,
      file: entry.file,
      ...(typeof entry.version === "string" ? { version: entry.version } : {}),
      ...(entry.deliveryTarget
        ? { deliveryTarget: entry.deliveryTarget as AddonDeliveryTarget }
        : {}),
      ...(typeof entry.category === "string"
        ? { category: entry.category }
        : {}),
      ...(typeof entry.icon === "string" ? { icon: entry.icon } : {}),
      ...(typeof entry.requiresNetwork === "boolean"
        ? { requiresNetwork: entry.requiresNetwork }
        : {}),
    };
  });
};

export const parseAddonDefinition = (
  value: unknown,
  expectedId: string,
): AddonDefinition => {
  if (
    !isRecord(value) ||
    !isValidAddonId(expectedId) ||
    value.id !== expectedId ||
    !(
      (typeof value.schemaVersion === "string" &&
        value.schemaVersion.trim().length > 0) ||
      (typeof value.schemaVersion === "number" &&
        Number.isInteger(value.schemaVersion) &&
        value.schemaVersion > 0)
    ) ||
    typeof value.version !== "string" ||
    value.version.trim().length === 0 ||
    typeof value.type !== "string" ||
    value.type.trim().length === 0 ||
    typeof value.requiresNetwork !== "boolean" ||
    !isRecord(value.translations) ||
    !isRecord(value.config)
  ) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }

  if (
    value.deliveryTarget !== undefined &&
    value.deliveryTarget !== "standalone_widget" &&
    value.deliveryTarget !== "embedded_data"
  ) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }
  if (
    (value.domain !== undefined &&
      (typeof value.domain !== "string" || value.domain.trim().length === 0)) ||
    (value.category !== undefined && typeof value.category !== "string") ||
    (value.icon !== undefined && typeof value.icon !== "string") ||
    (value.defaultScreen !== undefined &&
      (typeof value.defaultScreen !== "string" ||
        !isValidAddonScreen(value.defaultScreen))) ||
    (value.targetScreens !== undefined &&
      (!Array.isArray(value.targetScreens) ||
        !value.targetScreens.every(
          (screen) =>
            typeof screen === "string" && isValidAddonScreen(screen),
        ))) ||
    (value.supportedSizes !== undefined &&
      (!Array.isArray(value.supportedSizes) ||
        !value.supportedSizes.every((size) =>
          ["compact", "half", "full"].includes(String(size)),
        ))) ||
    (typeof value.defaultSize === "string" &&
      !["compact", "half", "full"].includes(String(value.defaultSize))) ||
    (value.capabilityPrefix !== undefined &&
      (typeof value.capabilityPrefix !== "string" ||
        !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(
          value.capabilityPrefix,
        ))) ||
    (value.allowMultipleInstances !== undefined &&
      typeof value.allowMultipleInstances !== "boolean") ||
    (value.renderKind !== undefined &&
      ![
        "action_button",
        "static_widget",
        "dynamic_widget",
        "interactive_screen",
      ].includes(String(value.renderKind))) ||
    (value.sizing !== undefined && !isRecord(value.sizing)) ||
    (value.dataSources !== undefined &&
      (!Array.isArray(value.dataSources) ||
        !value.dataSources.every((source) => typeof source === "string"))) ||
    (value.capabilities !== undefined &&
      (!Array.isArray(value.capabilities) ||
        !value.capabilities.every(
          (capability) =>
            typeof capability === "string" &&
            /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(capability),
        ))) ||
    (value.integration !== undefined &&
      (!isRecord(value.integration) ||
        (value.integration.component !== undefined &&
          typeof value.integration.component !== "string") ||
        (value.integration.presentation !== undefined &&
          value.integration.presentation !== "inline" &&
          value.integration.presentation !== "floating"))) ||
    (value.sizing !== undefined &&
      (!isRecord(value.sizing) ||
        (value.sizing.defaultSize !== undefined &&
          !["compact", "half", "full"].includes(
            String(value.sizing.defaultSize),
          )) ||
        (value.sizing.supportedSizes !== undefined &&
          (!Array.isArray(value.sizing.supportedSizes) ||
            !value.sizing.supportedSizes.every((size) =>
              ["compact", "half", "full"].includes(String(size)),
            ))) ||
        (value.sizing.resizable !== undefined &&
          typeof value.sizing.resizable !== "boolean") ||
        (value.sizing.minHeight !== undefined &&
          (typeof value.sizing.minHeight !== "number" ||
            !Number.isFinite(value.sizing.minHeight) ||
            value.sizing.minHeight < 0)))) ||
    (value.actions !== undefined &&
      (!Array.isArray(value.actions) ||
        !value.actions.every(
          (action) =>
            isRecord(action) &&
            (action.type === "open_store" || action.type === "navigate") &&
            (action.screen === undefined ||
              typeof action.screen === "string") &&
            (action.label === undefined || typeof action.label === "string"),
        ))) ||
    (value.renderKind === "action_button" &&
      (!Array.isArray(value.actions) || value.actions.length === 0))
  ) {
    throw new Error("INVALID_ADDON_DEFINITION");
  }

  for (const translation of Object.values(value.translations)) {
    if (
      !isRecord(translation) ||
      (translation.title !== undefined &&
        typeof translation.title !== "string") ||
      (translation.description !== undefined &&
        typeof translation.description !== "string")
    ) {
      throw new Error("INVALID_ADDON_TRANSLATIONS");
    }
  }

  return value as AddonDefinition;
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

export const resolveAddonDeliveryTarget = (
  addon: AddonDeliveryDescriptor,
): AddonDeliveryTarget => {
  if (
    addon.deliveryTarget === "standalone_widget" ||
    addon.deliveryTarget === "embedded_data"
  ) {
    return addon.deliveryTarget;
  }

  const keywords = `${addon.type} ${addon.id}`
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  const type = addon.type.toLowerCase();
  const standaloneTypes = new Set([
    "dynamic_card",
    "builtin_component",
    "widget",
    "screen",
    "button",
  ]);
  if (
    standaloneTypes.has(type) ||
    addon.defaultSize !== undefined ||
    addon.supportedSizes !== undefined ||
    addon.defaultScreen !== undefined
  ) {
    return "standalone_widget";
  }

  if (
    type === "data_pack" ||
    (typeof addon.domain === "string" && addon.domain)
  ) {
    return "embedded_data";
  }

  if (/\b(widget|card|screen|button|quote|weather)\b/.test(keywords)) {
    return "standalone_widget";
  }
  if (/\b(meal|food|nutrition|pack|data)\b/.test(keywords)) {
    return "embedded_data";
  }

  return "embedded_data";
};

export const fetchAddonDefinition = async (
  entry: AddonCatalogEntry,
): Promise<AddonDefinition> => {
  if (entry.requiresNetwork && !(await checkAddonNetworkAvailability())) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(getAddonFileUrl(entry.file));
  } catch (error) {
    if (entry.requiresNetwork && !(await checkAddonNetworkAvailability())) {
      throw new Error("ADDON_NETWORK_UNAVAILABLE");
    }
    throw error;
  }
  if (!response.ok) {
    if (entry.requiresNetwork && !(await checkAddonNetworkAvailability())) {
      throw new Error("ADDON_NETWORK_UNAVAILABLE");
    }
    throw new Error("ADDON_REQUEST_FAILED");
  }

  const addon = parseAddonDefinition(await response.json(), entry.id);
  await cacheAddonDefinition(addon);
  return addon;
};

export const ensureAddonsDirExists = async () => {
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

export const loadAddonCatalog = async (): Promise<LoadedAddonCatalog> => {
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
  } catch (networkError) {
    const cachedCatalog = await getCachedAddonCatalog();
    if (cachedCatalog) return cachedCatalog;
    throw networkError;
  }
};

export const checkAddonNetworkAvailability = async (): Promise<boolean> => {
  try {
    const response = await fetchWithTimeout(
      ADDON_CATALOG_URL,
      { method: "HEAD" },
      5000,
    );
    return response.ok;
  } catch {
    return false;
  }
};

const cacheAddonDefinition = async (addon: AddonDefinition) => {
  try {
    await setAddonStorageItem(
      `${ADDON_DEFINITION_CACHE_PREFIX}${addon.id}`,
      JSON.stringify(addon),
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
) => {
  if (!previous) return {};
  return {
    ...(previous.position !== undefined ? { position: previous.position } : {}),
    ...(previous.size !== undefined ? { size: previous.size } : {}),
    ...(previous.screenPlacements !== undefined
      ? { screenPlacements: previous.screenPlacements }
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
        standaloneWidgets[id] = {
          id: addon.id,
          version: addon.version,
          type: addon.type,
          ...(typeof addon.category === "string"
            ? { category: addon.category }
            : {}),
          ...(typeof addon.icon === "string" ? { icon: addon.icon } : {}),
          requiresNetwork: addon.requiresNetwork,
          deliveryTarget: "standalone_widget",
          ...(typeof addon.defaultScreen === "string"
            ? { defaultScreen: addon.defaultScreen }
            : {}),
          ...(Array.isArray(addon.targetScreens)
            ? { targetScreens: addon.targetScreens as string[] }
            : {}),
          ...(addon.defaultSize !== undefined
            ? { defaultSize: addon.defaultSize }
            : {}),
          ...(Array.isArray(addon.supportedSizes)
            ? { supportedSizes: addon.supportedSizes }
            : {}),
          ...(typeof addon.capabilityPrefix === "string"
            ? { capabilityPrefix: addon.capabilityPrefix }
            : {}),
          ...(typeof addon.allowMultipleInstances === "boolean"
            ? { allowMultipleInstances: addon.allowMultipleInstances }
            : {}),
          ...(typeof addon.renderKind === "string"
            ? { renderKind: addon.renderKind as AddonRenderKind }
            : {}),
          ...(isRecord(addon.sizing) ? { sizing: addon.sizing } : {}),
          ...(Array.isArray(addon.dataSources)
            ? { dataSources: addon.dataSources as string[] }
            : {}),
          ...(Array.isArray(addon.actions)
            ? { actions: addon.actions as AddonAction[] }
            : {}),
          ...(Array.isArray(addon.capabilities)
            ? { capabilities: addon.capabilities as string[] }
            : {}),
          ...(isRecord(addon.integration)
            ? { integration: addon.integration }
            : {}),
          config: addon.config,
          ...getPreservedPlacement(previousWidgets[id]),
        };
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
  await setAddonStorageItem(INSTALLED_ADDONS_KEY, JSON.stringify(installed));
  await setAddonStorageItem(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    JSON.stringify(standaloneWidgets),
  );
  await setAddonStorageItem(
    INSTALLED_EMBEDDED_DATA_KEY,
    JSON.stringify(embeddedData),
  );
};

const syncTranslationsSafely = (installed: Record<string, InstalledAddon>) => {
  try {
    syncAddonTranslations(installed);
  } catch (error) {
    console.warn("Could not synchronize addon translations:", error);
  }
};

const removeLocalAddonFile = async (addonId: string) => {
  try {
    await FileSystem.deleteAsync(`${ADDONS_DIR}${addonId}.json`, {
      idempotent: true,
    });
  } catch (error) {
    console.warn(`Could not remove invalid addon file ${addonId}:`, error);
  }
};

export const downloadAddon = async (
  addonId: string,
  file: string,
  onProgress: (progress: number) => void,
  requiresNetwork = false,
): Promise<AddonDefinition> => {
  if (!isValidAddonId(addonId)) {
    throw new Error("INVALID_ADDON_ID");
  }

  const downloadUrl = getAddonFileUrl(file);
  if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
    throw new Error("ADDON_NETWORK_UNAVAILABLE");
  }
  await ensureAddonsDirExists();
  const fileUri = `${ADDONS_DIR}${addonId}.json`;
  const temporaryUri = `${ADDONS_DIR}${addonId}.${Date.now()}.download`;

  try {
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
      if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
        throw new Error("ADDON_NETWORK_UNAVAILABLE");
      }
      throw error;
    }
    if (!result?.uri || result.status < 200 || result.status >= 300) {
      if (requiresNetwork && !(await checkAddonNetworkAvailability())) {
        throw new Error("ADDON_NETWORK_UNAVAILABLE");
      }
      throw new Error("DOWNLOAD_FAILED");
    }

    const content = await FileSystem.readAsStringAsync(result.uri);
    const addon = parseAddonFileContent(content, addonId);
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(addon));

    const existing = await getInstalledAddons();
    const previousWidgets = await readStoredStandaloneWidgets();
    existing[addonId] = {
      installed: true,
      localUri: fileUri,
      file,
      addon,
      installedAt: Date.now(),
    };
    await saveInstalledState(existing, previousWidgets);
    await cacheAddonDefinition(addon);
    syncTranslationsSafely(existing);
    return addon;
  } finally {
    try {
      await FileSystem.deleteAsync(temporaryUri, { idempotent: true });
    } catch (error) {
      console.warn("Could not remove temporary addon file:", error);
    }
  }
};

export const getInstalledAddons = async (): Promise<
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
      if (
        !isValidAddonId(id) ||
        !isRecord(status) ||
        status.installed !== true ||
        status.localUri !== `${ADDONS_DIR}${id}.json`
      ) {
        shouldSyncTranslations = true;
        if (isValidAddonId(id)) {
          await removeLocalAddonFile(id);
        }
        continue;
      }

      try {
        const fileInfo = await FileSystem.getInfoAsync(status.localUri);
        if (!fileInfo.exists) {
          shouldSyncTranslations = true;
          continue;
        }

        const content = await FileSystem.readAsStringAsync(status.localUri);
        const addon = parseAddonFileContent(content, id);
        const previousAddon = isRecord(status.addon) ? status.addon : {};
        if (
          previousAddon.version !== addon.version ||
          JSON.stringify(previousAddon.translations) !==
            JSON.stringify(addon.translations)
        ) {
          shouldSyncTranslations = true;
        }
        installed[id] = {
          installed: true,
          localUri: status.localUri,
          ...(typeof status.file === "string" ? { file: status.file } : {}),
          ...(typeof status.installedAt === "number"
            ? { installedAt: status.installedAt }
            : {}),
          addon,
        };
      } catch (error) {
        shouldSyncTranslations = true;
        console.warn(`Removing invalid installed addon ${id}:`, error);
        await removeLocalAddonFile(id);
      }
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
  try {
    await saveInstalledState(installed, previousWidgets);
  } catch (error) {
    console.warn("Could not synchronize installed addon indexes:", error);
  }
  if (shouldSyncTranslations) {
    syncTranslationsSafely(installed);
  }

  return installed;
};

export const getInstalledStandaloneWidgets = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  const installed = await getInstalledAddons();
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
) => {
  const normalized = normalizeAddonScreenId(screenId);
  const aliases =
    normalized === "foods"
      ? ["nutrition"]
      : normalized === "achivements"
        ? ["achievements"]
        : [];
  const placement =
    widget.screenPlacements?.[normalized] ??
    aliases
      .map((alias) => widget.screenPlacements?.[alias])
      .find((candidate) => isRecord(candidate));
  return isRecord(placement) ? placement : undefined;
};

const getPlacementOrder = (
  widget: InstalledStandaloneWidget,
  screenId: string,
) => {
  const placement = getPlacement(widget, screenId);
  return isRecord(placement) && typeof placement.order === "number"
    ? placement.order
    : 0;
};

export const getInstalledStandaloneWidgetsForScreen = async (
  screenId: string,
): Promise<InstalledStandaloneWidget[]> => {
  const widgets = await getInstalledStandaloneWidgets();
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return Object.values(widgets)
    .filter((widget) => {
      const targetScreens = widget.targetScreens?.map(normalizeAddonScreenId);
      return (
        (!targetScreens?.length || targetScreens.includes(normalizedScreen)) &&
        getPlacement(widget, normalizedScreen) !== undefined
      );
    })
    .sort(
      (left, right) =>
        getPlacementOrder(left, normalizedScreen) -
        getPlacementOrder(right, normalizedScreen),
    );
};

export const addStandaloneAddonToScreen = async (
  addonId: string,
  screenId?: string,
): Promise<{ screenId: string; added: boolean }> => {
  const widgets = await getInstalledStandaloneWidgets();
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
  const existingPlacements = isRecord(widget.screenPlacements)
    ? widget.screenPlacements
    : {};
  if (getPlacement(widget, targetScreen)) {
    return { screenId: targetScreen, added: false };
  }

  const screenWidgets = Object.values(widgets).filter((candidate) =>
    getPlacement(candidate, targetScreen),
  );
  const order = screenWidgets.length;
  const placement: AddonScreenPlacement = {
    screenId: targetScreen,
    order,
    position: { x: 0, y: order },
    ...(widget.size !== undefined
      ? { size: widget.size }
      : widget.defaultSize !== undefined
        ? { size: widget.defaultSize }
        : {}),
    addedAt: Date.now(),
  };
  const updatedWidgets = {
    ...widgets,
    [addonId]: {
      ...widget,
      screenPlacements: {
        ...existingPlacements,
        [targetScreen]: placement,
      },
    },
  };

  await setAddonStorageItem(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    JSON.stringify(updatedWidgets),
  );
  return { screenId: targetScreen, added: true };
};

export const removeStandaloneAddonFromScreen = async (
  addonId: string,
  screenId: string,
): Promise<void> => {
  const rawScreen = screenId.trim().toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(rawScreen)) return;
  const normalizedScreen = normalizeAddonScreenId(screenId);
  const widgets = await getInstalledStandaloneWidgets();
  const widget = widgets[addonId];
  if (!widget || !getPlacement(widget, normalizedScreen)) return;

  const screenPlacements = { ...widget.screenPlacements };
  delete screenPlacements[normalizedScreen];
  if (normalizedScreen === "foods") delete screenPlacements.nutrition;
  if (normalizedScreen === "achivements") {
    delete screenPlacements.achievements;
  }
  await setAddonStorageItem(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    JSON.stringify({
      ...widgets,
      [addonId]: { ...widget, screenPlacements },
    }),
  );
};

export const getInstalledEmbeddedData = async (
  domain: string,
): Promise<InstalledEmbeddedData> => {
  const installed = await getInstalledAddons();
  const normalizedDomain = domain.toLowerCase();
  return (
    createAddonIndexes(installed, await readStoredStandaloneWidgets())
      .embeddedData[normalizedDomain] ?? {}
  );
};

export const removeAddon = async (addonId: string, localUri: string) => {
  if (!isValidAddonId(addonId)) {
    throw new Error("INVALID_ADDON_ID");
  }
  const expectedUri = `${ADDONS_DIR}${addonId}.json`;
  if (localUri !== expectedUri) {
    throw new Error("INVALID_ADDON_LOCAL_PATH");
  }

  await FileSystem.deleteAsync(expectedUri, { idempotent: true });
  const existing = await getInstalledAddons();
  const previousWidgets = await readStoredStandaloneWidgets();
  delete existing[addonId];
  delete previousWidgets[addonId];
  await saveInstalledState(existing, previousWidgets);
  syncTranslationsSafely(existing);
};
