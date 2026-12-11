import type {
  AddonAction,
  AddonCatalogEntry,
  AddonDeliveryTarget,
  InstalledStandaloneWidget,
} from "./addonManager";
import { GRID_COLUMNS } from "./layoutGrid";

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

export const hasValidOptionalCatalogFields = (
  entry: Record<string, unknown>,
): boolean =>
  (entry.version === undefined || typeof entry.version === "string") &&
  (entry.deliveryTarget === undefined ||
    isAddonDeliveryTarget(entry.deliveryTarget)) &&
  (entry.category === undefined || typeof entry.category === "string") &&
  (entry.icon === undefined || typeof entry.icon === "string") &&
  (entry.requiresNetwork === undefined ||
    typeof entry.requiresNetwork === "boolean");

export const getOptionalCatalogFields = (
  entry: Record<string, unknown>,
): Partial<AddonCatalogEntry> => ({
  ...(typeof entry.version === "string" ? { version: entry.version } : {}),
  ...(isAddonDeliveryTarget(entry.deliveryTarget)
    ? { deliveryTarget: entry.deliveryTarget }
    : {}),
  ...(typeof entry.category === "string" ? { category: entry.category } : {}),
  ...(typeof entry.icon === "string" ? { icon: entry.icon } : {}),
  ...(typeof entry.requiresNetwork === "boolean"
    ? { requiresNetwork: entry.requiresNetwork }
    : {}),
});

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
  isValidSchemaVersion(value.schemaVersion);

const hasValidAddonVersionAndType = (value: Record<string, unknown>): boolean =>
  typeof value.version === "string" &&
  value.version.trim().length > 0 &&
  typeof value.type === "string" &&
  value.type.trim().length > 0 &&
  typeof value.requiresNetwork === "boolean";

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

export const isValidAddonCapabilitiesIntegrationAndActions = (
  value: Record<string, unknown>,
): boolean =>
  (value.capabilityPrefix === undefined ||
    (typeof value.capabilityPrefix === "string" &&
      /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(value.capabilityPrefix))) &&
  (value.allowMultipleInstances === undefined ||
    typeof value.allowMultipleInstances === "boolean") &&
  (value.renderKind === undefined ||
    value.renderKind === "action_button" ||
    value.renderKind === "static_widget" ||
    value.renderKind === "dynamic_widget" ||
    value.renderKind === "interactive_screen") &&
  (value.dataSources === undefined ||
    (Array.isArray(value.dataSources) &&
      value.dataSources.every((source) => typeof source === "string"))) &&
  (value.capabilities === undefined ||
    (Array.isArray(value.capabilities) &&
      value.capabilities.every(
        (capability) =>
          typeof capability === "string" &&
          /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(capability),
      ))) &&
  (value.integration === undefined ||
    (isRecord(value.integration) &&
      (value.integration.component === undefined ||
        typeof value.integration.component === "string") &&
      (value.integration.presentation === undefined ||
        value.integration.presentation === "inline" ||
        value.integration.presentation === "floating"))) &&
  (value.actions === undefined ||
    (Array.isArray(value.actions) &&
      value.actions.every(
        (action) =>
          isRecord(action) &&
          (action.type === "open_store" || action.type === "navigate") &&
          (action.screen === undefined || typeof action.screen === "string") &&
          (action.label === undefined || typeof action.label === "string"),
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
  (value.type === "open_store" || value.type === "navigate") &&
  (value.screen === undefined || typeof value.screen === "string") &&
  (value.label === undefined || typeof value.label === "string");

const hasValidRequiredFields = (
  value: Record<string, unknown>,
  addonId: string,
): boolean =>
  value.id === addonId &&
  typeof value.version === "string" &&
  typeof value.type === "string" &&
  typeof value.requiresNetwork === "boolean" &&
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
  (value.dataSources === undefined || isStringArray(value.dataSources)) &&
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
