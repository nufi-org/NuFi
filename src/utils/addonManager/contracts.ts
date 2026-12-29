import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import type { AddonDataSources } from "../addonRuntime";
import {
  hasValidAddonBaseFields,
  hasValidAddonTranslations,
  isRecord,
  isAddonDeliveryTarget,
  isValidAddonCapabilitiesIntegrationAndActions,
  isValidAddonScreenAndSizing,
} from "../addonManager.validation";
import type {
  AddonActionType,
  AddonDeliveryTarget,
  AddonId,
  AddonRenderKind,
  AddonSchemaVersion,
  AddonSize,
} from "./addonSchemaContract";

export type {
  AddonActionType,
  AddonDeliveryTarget,
  AddonId,
  AddonRenderKind,
  AddonSchemaVersion,
  AddonSize,
} from "./addonSchemaContract";

export const ADDON_CATALOG_URL =
  "https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json";

export const ADDONS_DIR =
  Platform.OS === "web"
    ? "web-addons/"
    : `${FileSystem.documentDirectory ?? ""}addons/`;

export const WEB_ADDON_STORAGE_PREFIX = "@web_addon_data:";
export const INSTALLED_ADDONS_KEY = "@installed_addons";
export const INSTALLED_STANDALONE_WIDGETS_KEY = "@installed_standalone_widgets";
export const INSTALLED_EMBEDDED_DATA_KEY = "@installed_embedded_data";
export const ADDON_PLACEMENT_ARCHIVE_KEY = "@addon_placement_archive";
export const MAX_ARCHIVED_ADDON_PLACEMENTS = 50;
export const ADDON_CATALOG_CACHE_KEY = "@addon_catalog_cache";
export const ADDON_DEFINITION_CACHE_PREFIX = "@addon_definition_cache:";
export const ADDON_FILE_PATTERN = /^addons\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

export interface AddonTranslation {
  title?: string;
  description?: string;
}

export interface AddonAction {
  type: AddonActionType;
  screen?: string;
  url?: string;
  label?: string;
  labelKey?: string;
}

export interface AddonSizing {
  defaultSize?: AddonSize;
  supportedSizes?: AddonSize[];
  resizable?: boolean;
  columns?: Partial<Record<AddonSize, number>>;
  minHeight?: number;
}

export interface AddonDefinition {
  schemaVersion: AddonSchemaVersion;
  id: AddonId;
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

export interface AddonCatalogEntry {
  id: AddonId;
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

export interface AddonScreenPlacement {
  instanceId: string;
  screenId: string;
  order: number;
  position: { x: number; y: number };
  size?: unknown;
  addedAt: number;
}

export interface InstalledStandaloneWidget {
  id: AddonId;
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

export type InstalledEmbeddedData = Record<string, AddonDefinition>;

export interface AddonDeliveryDescriptor {
  id: AddonId;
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

export interface LoadedAddonDefinition {
  addon: AddonDefinition;
  sizeBytes: number;
}

export interface LoadAddonCatalogOptions {
  allowBundledFallback?: boolean;
}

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

// Screen-facing view/status contracts decoupled from src/screens/addons/index.tsx.
export type AddonInstallState =
  | "not_installed"
  | "installed"
  | "update_available";

export type AddonDownloadProgressMap = Record<string, number>;

export type AddonErrorCode =
  | "ADDON_NETWORK_UNAVAILABLE"
  | "ADDON_REQUEST_FAILED"
  | "ADDON_FETCH_FAILED"
  | "DOWNLOAD_FAILED"
  | "CATALOG_REQUEST_FAILED"
  | "LIVE_STORE_UNAVAILABLE"
  | "INVALID_ADDONS_CATALOG"
  | "INVALID_ADDON_ID"
  | "INVALID_ADDON_FILE_PATH"
  | "INVALID_ADDON_LOCAL_PATH"
  | "INVALID_ADDON_DEFINITION"
  | "INVALID_ADDON_TRANSLATIONS"
  | "DUPLICATE_ADDON_ID"
  | "INSTALLED_ADDONS_READ_FAILED"
  | "INSTALLED_WIDGETS_READ_FAILED"
  | "STANDALONE_ADDON_NOT_INSTALLED"
  | "ADDON_SCREEN_NOT_SUPPORTED"
  | "ADDON_UNKNOWN_ERROR";

const KNOWN_ADDON_ERROR_CODES = new Set<AddonErrorCode>([
  "ADDON_NETWORK_UNAVAILABLE",
  "ADDON_REQUEST_FAILED",
  "ADDON_FETCH_FAILED",
  "DOWNLOAD_FAILED",
  "CATALOG_REQUEST_FAILED",
  "LIVE_STORE_UNAVAILABLE",
  "INVALID_ADDONS_CATALOG",
  "INVALID_ADDON_ID",
  "INVALID_ADDON_FILE_PATH",
  "INVALID_ADDON_LOCAL_PATH",
  "INVALID_ADDON_DEFINITION",
  "INVALID_ADDON_TRANSLATIONS",
  "DUPLICATE_ADDON_ID",
  "INSTALLED_ADDONS_READ_FAILED",
  "INSTALLED_WIDGETS_READ_FAILED",
  "STANDALONE_ADDON_NOT_INSTALLED",
  "ADDON_SCREEN_NOT_SUPPORTED",
]);

export interface AddonStoreItemStatusView {
  installState: AddonInstallState;
  deliveryTarget: AddonDeliveryTarget;
  installedVersion?: string;
  progress?: number;
  errorCode?: AddonErrorCode;
}

export const normalizeAddonErrorCode = (error: unknown): AddonErrorCode => {
  if (!(error instanceof Error)) return "ADDON_UNKNOWN_ERROR";
  if (KNOWN_ADDON_ERROR_CODES.has(error.message as AddonErrorCode)) {
    return error.message as AddonErrorCode;
  }
  return "ADDON_UNKNOWN_ERROR";
};

const SCREEN_ALIASES: Record<string, string> = {
  nutrition: "foods",
  achivements: "achievements",
};

export const isStaticWebRender = (): boolean =>
  Platform.OS === "web" && typeof window === "undefined";

export const createAddonInstanceId = (addonId: string): string =>
  `${addonId}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 9)}`;

export const normalizeAddonScreenId = (screenId: string): string => {
  const normalized = screenId.trim().toLowerCase();
  const canonical = SCREEN_ALIASES[normalized] ?? normalized;
  return /^[a-z0-9_-]+$/.test(canonical) ? canonical : "home";
};

const STANDALONE_TYPE_KEYWORDS = new Set([
  "dynamic_card",
  "builtin_component",
  "widget",
  "screen",
  "button",
  "action_button",
  "static_widget",
  "dynamic_widget",
  "interactive_screen",
]);

const STANDALONE_PATTERN =
  /\b(widget|card|screen|button|component|tool|action|timer|calculator|tracker|clock|quote|weather)\b/;
const EMBEDDED_PATTERN =
  /\b(pack|data|dataset|items|content|food|meal|recipe|tips|facts|nutrition)\b/;

export const getAddonDomain = (addon: AddonDefinition): string => {
  if (typeof addon.domain === "string" && addon.domain.trim()) {
    return addon.domain.toLowerCase();
  }
  return addon.id.split(".", 1)[0].toLowerCase();
};

export const getAddonDeliveryKeywords = (
  addon: AddonDeliveryDescriptor,
): string =>
  `${addon.type} ${addon.id}`
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");

export const hasStandaloneAddonMetadata = (
  addon: AddonDeliveryDescriptor,
): boolean => {
  const type = (addon.type ?? "").toLowerCase();
  if (STANDALONE_TYPE_KEYWORDS.has(type)) return true;
  if (Boolean((addon.renderKind ?? "").toLowerCase())) return true;
  return (
    addon.defaultSize !== undefined ||
    addon.supportedSizes !== undefined ||
    addon.defaultScreen !== undefined ||
    addon.targetScreens !== undefined ||
    addon.sizing !== undefined
  );
};

const EMBEDDED_PACK_TYPES = ["data_pack", "text_pack", "content_pack"];

export const hasEmbeddedAddonMetadata = (
  addon: AddonDeliveryDescriptor,
): boolean => {
  const type = (addon.type ?? "").toLowerCase();
  if (EMBEDDED_PACK_TYPES.includes(type)) return true;
  if (typeof addon.domain !== "string") return isRecord(addon.integration);
  if (addon.domain.trim()) return true;
  return isRecord(addon.integration);
};

export const resolveAddonDeliveryTarget = (
  addon: AddonDeliveryDescriptor,
): AddonDeliveryTarget => {
  if (isAddonDeliveryTarget(addon.deliveryTarget)) return addon.deliveryTarget;
  if (hasStandaloneAddonMetadata(addon)) return "standalone_widget";
  if (hasEmbeddedAddonMetadata(addon)) return "embedded_data";

  const keywords = getAddonDeliveryKeywords(addon);
  if (STANDALONE_PATTERN.test(keywords)) return "standalone_widget";
  if (EMBEDDED_PATTERN.test(keywords)) return "embedded_data";
  return "embedded_data";
};

export const resolveAddonDefaultScreen = (
  widget: Pick<InstalledStandaloneWidget, "defaultScreen" | "targetScreens">,
): string =>
  normalizeAddonScreenId(
    widget.defaultScreen?.trim() ||
      widget.targetScreens?.find((screen) => screen.trim()) ||
      "home",
  );

export const isValidAddonBase = (
  value: unknown,
  expectedId: string,
): value is Record<string, unknown> => {
  if (!isRecord(value)) return false;
  if (!hasValidAddonBaseFields(value, expectedId)) return false;
  if (!isRecord(value.translations)) return false;
  if (!isValidAddonScreenAndSizing(value)) return false;
  return isValidAddonCapabilitiesIntegrationAndActions(value);
};

export const isValidAddonTranslations = (translations: unknown): boolean => {
  if (!isRecord(translations)) return false;
  return hasValidAddonTranslations(translations);
};

export const isValidInstalledAddonStatus = (
  id: string,
  status: Record<string, unknown>,
): status is Record<string, unknown> & { localUri: string } => {
  if (status.installed !== true) return false;
  if (status.localUri === `${ADDONS_DIR}${id}.json`) return true;
  return Platform.OS === "web" && typeof status.localUri === "string";
};
