import type {
  AddonAction,
  AddonCatalogEntry,
  AddonDeliveryTarget,
  InstalledStandaloneWidget,
} from "./addonManager";
import { GRID_COLUMNS } from "./layoutGrid";
import { isSafeExternalUrl } from "./addonRuntime";

const ADDON_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*\.[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isValidAddonId = (id: string): boolean =>
  ADDON_ID_PATTERN.test(id);

export const isValidAddonScreen = (screenId: string): boolean =>
  /^[A-Za-z0-9_-]+$/.test(screenId);

export const isAddonDeliveryTarget = (
  value: unknown,
): value is AddonDeliveryTarget =>
  value === "standalone_widget" || value === "embedded_data";

export const isValidCatalogEntry = (
  entry: unknown,
): entry is Record<string, unknown> & { id: string; file: string } =>
  isRecord(entry) &&
  typeof entry.id === "string" &&
  isValidAddonId(entry.id) &&
  typeof entry.file === "string";

const isValidPositiveFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const isValidOptionalString = (value: unknown): boolean =>
  value === undefined || typeof value === "string";

export const hasValidOptionalCatalogFields = (
  entry: Record<string, unknown>,
): boolean =>
  isValidOptionalString(entry.version) &&
  (entry.deliveryTarget === undefined ||
    isAddonDeliveryTarget(entry.deliveryTarget)) &&
  isValidOptionalString(entry.category) &&
  isValidOptionalString(entry.icon) &&
  (entry.requiresNetwork === undefined ||
    typeof entry.requiresNetwork === "boolean") &&
  isValidOptionalString(entry.type) &&
  (entry.renderKind === undefined ||
    entry.renderKind === "action_button" ||
    entry.renderKind === "static_widget" ||
    entry.renderKind === "dynamic_widget" ||
    entry.renderKind === "interactive_screen") &&
  isValidOptionalString(entry.domain) &&
  (entry.capabilities === undefined ||
    (Array.isArray(entry.capabilities) &&
      entry.capabilities.every((cap) => typeof cap === "string"))) &&
  isValidOptionalString(entry.image) &&
  isValidOptionalString(entry.imageUrl) &&
  isValidOptionalString(entry.iconUrl) &&
  isValidOptionalString(entry.thumbnail) &&
  isValidOptionalString(entry.thumbnailUrl) &&
  (entry.sizeBytes === undefined || isValidPositiveFiniteNumber(entry.sizeBytes)) &&
  (entry.sizeKb === undefined || isValidPositiveFiniteNumber(entry.sizeKb)) &&
  (entry.preview === undefined || isRecord(entry.preview));

export const getOptionalCatalogFields = (
  entry: Record<string, unknown>,
): Partial<AddonCatalogEntry> => {
  const { id: _id, file: _file, ...rest } = entry;
  return rest as Partial<AddonCatalogEntry>;
};

const isValidSchemaVersion = (schemaVersion: unknown): boolean =>
  (typeof schemaVersion === "string" && schemaVersion.trim().length > 0) ||
  (typeof schemaVersion === "number" &&
    Number.isInteger(schemaVersion) &&
    schemaVersion > 0);

const hasValidAddonIdentity = (
  value: Record<string, unknown>,
  expectedId: string,
): boolean =>
  isValidAddonId(expectedId) &&
  value.id === expectedId &&
  (value.schemaVersion === undefined ||
    isValidSchemaVersion(value.schemaVersion));

const hasValidAddonVersionAndType = (value: Record<string, unknown>): boolean =>
  typeof value.version === "string" &&
  value.version.trim().length > 0 &&
  typeof value.type === "string" &&
  value.type.trim().length > 0 &&
  (value.requiresNetwork === undefined ||
    typeof value.requiresNetwork === "boolean");

const hasValidAddonPayload = (value: Record<string, unknown>): boolean =>
  isRecord(value.translations) &&
  isRecord(value.config) &&
  (value.deliveryTarget === undefined ||
    isAddonDeliveryTarget(value.deliveryTarget));

export const hasValidAddonBaseFields = (
  value: Record<string, unknown>,
  expectedId: string,
): boolean =>
  hasValidAddonIdentity(value, expectedId) &&
  hasValidAddonVersionAndType(value) &&
  hasValidAddonPayload(value);

const isValidAddonSize = (size: unknown): boolean =>
  size === "compact" || size === "half" || size === "full";

const hasValidSizingSizes = (value: Record<string, unknown>): boolean =>
  (value.defaultSize === undefined || isValidAddonSize(value.defaultSize)) &&
  (value.supportedSizes === undefined ||
    (Array.isArray(value.supportedSizes) &&
      value.supportedSizes.every(isValidAddonSize)));

const hasValidSizingBehavior = (value: Record<string, unknown>): boolean =>
  value.resizable === undefined || typeof value.resizable === "boolean";

const hasValidSizingHeight = (value: Record<string, unknown>): boolean =>
  value.minHeight === undefined ||
  (typeof value.minHeight === "number" &&
    Number.isFinite(value.minHeight) &&
    value.minHeight >= 0);

const hasValidSizingColumns = (value: Record<string, unknown>): boolean =>
  value.columns === undefined ||
  (typeof value.columns === "number" &&
    Number.isInteger(value.columns) &&
    value.columns >= 1 &&
    value.columns <= GRID_COLUMNS) ||
  (isRecord(value.columns) &&
    Object.entries(value.columns).every(
      ([size, columns]) =>
        isValidAddonSize(size) &&
        typeof columns === "number" &&
        Number.isInteger(columns) &&
        columns >= 1 &&
        columns <= GRID_COLUMNS,
    ));

const isValidAddonSizing = (value: unknown): boolean =>
  isRecord(value) &&
  hasValidSizingSizes(value) &&
  hasValidSizingBehavior(value) &&
  hasValidSizingHeight(value) &&
  hasValidSizingColumns(value);

export const isValidAddonScreenAndSizing = (
  value: Record<string, unknown>,
): boolean =>
  (value.domain === undefined ||
    (typeof value.domain === "string" && value.domain.trim().length > 0)) &&
  (value.category === undefined || typeof value.category === "string") &&
  (value.icon === undefined || typeof value.icon === "string") &&
  (value.defaultScreen === undefined ||
    (typeof value.defaultScreen === "string" &&
      isValidAddonScreen(value.defaultScreen))) &&
  (value.targetScreens === undefined ||
    (Array.isArray(value.targetScreens) &&
      value.targetScreens.every(
        (screen) => typeof screen === "string" && isValidAddonScreen(screen),
      ))) &&
  (value.supportedSizes === undefined ||
    (Array.isArray(value.supportedSizes) &&
      value.supportedSizes.every(isValidAddonSize))) &&
  (typeof value.defaultSize !== "string" ||
    isValidAddonSize(value.defaultSize)) &&
  (value.sizing === undefined || isValidAddonSizing(value.sizing));

const isValidAddonDataSources = (dataSources: unknown): boolean =>
  dataSources === undefined ||
  (Array.isArray(dataSources) &&
    dataSources.every((source) => typeof source === "string")) ||
  (isRecord(dataSources) &&
    (dataSources.endpoint === undefined ||
      typeof dataSources.endpoint === "string") &&
    (dataSources.refreshIntervalMinutes === undefined ||
      isValidPositiveFiniteNumber(dataSources.refreshIntervalMinutes)) &&
    (dataSources.queryParams === undefined ||
      isRecord(dataSources.queryParams)) &&
    (dataSources.method === undefined ||
      typeof dataSources.method === "string") &&
    (dataSources.dataPath === undefined ||
      typeof dataSources.dataPath === "string") &&
    (dataSources.unitsPath === undefined ||
      typeof dataSources.unitsPath === "string"));

const isValidAddonActionType = (type: unknown): boolean =>
  type === "open_store" ||
  type === "navigate" ||
  type === "refresh" ||
  type === "open_url";

export const isValidAddonCapabilitiesIntegrationAndActions = (
  value: Record<string, unknown>,
): boolean =>
  (value.capabilityPrefix === undefined ||
    (typeof value.capabilityPrefix === "string" &&
      /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(value.capabilityPrefix))) &&
  (value.allowMultipleInstances === undefined ||
    typeof value.allowMultipleInstances === "boolean") &&
  (value.renderKind === undefined ||
    value.renderKind === "action_button" ||
    value.renderKind === "static_widget" ||
    value.renderKind === "dynamic_widget" ||
    value.renderKind === "interactive_screen") &&
  isValidAddonDataSources(value.dataSources) &&
  (value.capabilities === undefined ||
    (Array.isArray(value.capabilities) &&
      value.capabilities.every(
        (capability) =>
          typeof capability === "string" &&
          /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(capability),
      ))) &&
  (value.integration === undefined || isRecord(value.integration)) &&
  (value.actions === undefined ||
    (Array.isArray(value.actions) &&
      value.actions.every(
        (action) =>
          isRecord(action) &&
          isValidAddonActionType(action.type) &&
          (action.screen === undefined || typeof action.screen === "string") &&
          (action.url === undefined || isSafeExternalUrl(action.url)) &&
          (action.label === undefined || typeof action.label === "string") &&
          (action.labelKey === undefined ||
            typeof action.labelKey === "string"),
      ))) &&
  (value.renderKind !== "action_button" ||
    (Array.isArray(value.actions) && value.actions.length > 0));

export const hasValidAddonTranslations = (
  translations: Record<string, unknown>,
): boolean =>
  Object.values(translations).every(
    (translation) =>
      isRecord(translation) &&
      (translation.title === undefined ||
        typeof translation.title === "string") &&
      (translation.description === undefined ||
        typeof translation.description === "string"),
  );

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isAddonAction = (value: unknown): value is AddonAction =>
  isRecord(value) &&
  isValidAddonActionType(value.type) &&
  (value.screen === undefined || typeof value.screen === "string") &&
  (value.url === undefined || isSafeExternalUrl(value.url)) &&
  (value.label === undefined || typeof value.label === "string") &&
  (value.labelKey === undefined || typeof value.labelKey === "string");

const hasValidRequiredFields = (
  value: Record<string, unknown>,
  addonId: string,
): boolean =>
  value.id === addonId &&
  typeof value.version === "string" &&
  typeof value.type === "string" &&
  (value.requiresNetwork === undefined ||
    typeof value.requiresNetwork === "boolean") &&
  isRecord(value.config);

const hasValidDisplayFields = (value: Record<string, unknown>): boolean =>
  (value.category === undefined || typeof value.category === "string") &&
  (value.icon === undefined || typeof value.icon === "string") &&
  (value.defaultScreen === undefined ||
    typeof value.defaultScreen === "string");

const hasValidScreenFields = (value: Record<string, unknown>): boolean =>
  (value.targetScreens === undefined || isStringArray(value.targetScreens)) &&
  (value.supportedSizes === undefined || Array.isArray(value.supportedSizes));

const hasValidRenderFields = (value: Record<string, unknown>): boolean =>
  (value.capabilityPrefix === undefined ||
    typeof value.capabilityPrefix === "string") &&
  (value.allowMultipleInstances === undefined ||
    typeof value.allowMultipleInstances === "boolean") &&
  (value.renderKind === undefined ||
    value.renderKind === "action_button" ||
    value.renderKind === "static_widget" ||
    value.renderKind === "dynamic_widget" ||
    value.renderKind === "interactive_screen") &&
  (value.sizing === undefined || isRecord(value.sizing));

const hasValidActionFields = (value: Record<string, unknown>): boolean =>
  isValidAddonDataSources(value.dataSources) &&
  (value.actions === undefined ||
    (Array.isArray(value.actions) && value.actions.every(isAddonAction))) &&
  (value.deliveryTarget === undefined ||
    isAddonDeliveryTarget(value.deliveryTarget)) &&
  (value.capabilities === undefined || isStringArray(value.capabilities)) &&
  (value.integration === undefined || isRecord(value.integration));

const hasValidPlacementFields = (value: Record<string, unknown>): boolean =>
  (value.screenPlacements === undefined || isRecord(value.screenPlacements)) &&
  (value.instanceId === undefined || typeof value.instanceId === "string");

export const isStandaloneWidgetIndexEntry = (
  value: unknown,
  addonId: string,
): value is InstalledStandaloneWidget => {
  if (!isRecord(value)) return false;

  return (
    hasValidRequiredFields(value, addonId) &&
    hasValidDisplayFields(value) &&
    hasValidScreenFields(value) &&
    hasValidRenderFields(value) &&
    hasValidActionFields(value) &&
    hasValidPlacementFields(value)
  );
};
