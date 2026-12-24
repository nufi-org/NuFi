import { GRID_COLUMNS } from "../layoutGrid";
import { isSafeExternalUrl } from "../addonRuntime";
import type { AddonAction } from "./contracts";
import {
  ADDON_CAPABILITY_PATTERN,
  ADDON_ID_PATTERN,
  ADDON_SCREEN_PATTERN,
  isAddonActionType,
  isAddonDeliveryTarget,
  isAddonRenderKind,
  isAddonSchemaVersion,
  isAddonSize,
} from "./addonSchemaContract";

type SchemaRule = {
  path: string;
  test: (value: Record<string, unknown>) => boolean;
};

const rejectedPaths = (
  value: Record<string, unknown>,
  rules: readonly SchemaRule[],
): string[] =>
  rules.filter((rule) => !rule.test(value)).map((rule) => rule.path);

const passes = (
  value: Record<string, unknown>,
  rules: readonly SchemaRule[],
): boolean => rules.every((rule) => rule.test(value));

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isValidAddonId = (id: string): boolean =>
  typeof id === "string" && ADDON_ID_PATTERN.test(id);

export const isValidAddonScreen = (screenId: string): boolean =>
  typeof screenId === "string" && ADDON_SCREEN_PATTERN.test(screenId);

export const isAddonDeliveryTargetValue = (
  value: unknown,
): value is import("./addonSchemaContract").AddonDeliveryTarget =>
  isAddonDeliveryTarget(value);

export const isValidCatalogEntry = (
  entry: unknown,
): entry is Record<string, unknown> & { id: string; file: string } =>
  isRecord(entry) &&
  typeof entry.id === "string" &&
  isValidAddonId(entry.id) &&
  typeof entry.file === "string";

export const isValidPositiveFiniteNumber = (
  value: unknown,
): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export const isValidOptionalString = (value: unknown): boolean =>
  value === undefined || typeof value === "string";

const optionalStringRule = (path: string): SchemaRule => ({
  path,
  test: (value) => isValidOptionalString(value[path]),
});

const OPTIONAL_CATALOG_RULES: readonly SchemaRule[] = [
  optionalStringRule("version"),
  {
    path: "deliveryTarget",
    test: (value) =>
      value.deliveryTarget === undefined ||
      isAddonDeliveryTarget(value.deliveryTarget),
  },
  optionalStringRule("category"),
  optionalStringRule("icon"),
  {
    path: "requiresNetwork",
    test: (value) =>
      value.requiresNetwork === undefined ||
      typeof value.requiresNetwork === "boolean",
  },
  optionalStringRule("type"),
  {
    path: "renderKind",
    test: (value) =>
      value.renderKind === undefined || isAddonRenderKind(value.renderKind),
  },
  optionalStringRule("domain"),
  {
    path: "capabilities",
    test: (value) =>
      value.capabilities === undefined ||
      (Array.isArray(value.capabilities) &&
        value.capabilities.every((capability) => typeof capability === "string")),
  },
  optionalStringRule("image"),
  optionalStringRule("imageUrl"),
  optionalStringRule("iconUrl"),
  optionalStringRule("thumbnail"),
  optionalStringRule("thumbnailUrl"),
  {
    path: "sizeBytes",
    test: (value) =>
      value.sizeBytes === undefined ||
      isValidPositiveFiniteNumber(value.sizeBytes),
  },
  {
    path: "sizeKb",
    test: (value) =>
      value.sizeKb === undefined || isValidPositiveFiniteNumber(value.sizeKb),
  },
  {
    path: "preview",
    test: (value) => value.preview === undefined || isRecord(value.preview),
  },
];

export const hasValidOptionalCatalogFields = (
  entry: Record<string, unknown>,
): boolean => passes(entry, OPTIONAL_CATALOG_RULES);

export const getOptionalCatalogFields = (
  entry: Record<string, unknown>,
): Partial<import("./contracts").AddonCatalogEntry> => {
  const { id: _id, file: _file, ...rest } = entry;
  return rest as Partial<import("./contracts").AddonCatalogEntry>;
};

const BASE_DEFINITION_RULES = (
  expectedId: string,
): readonly SchemaRule[] => [
  {
    path: "id",
    test: (value) =>
      isValidAddonId(expectedId) && value.id === expectedId,
  },
  {
    path: "schemaVersion",
    test: (value) =>
      value.schemaVersion === undefined ||
      isAddonSchemaVersion(value.schemaVersion),
  },
  {
    path: "version",
    test: (value) =>
      typeof value.version === "string" && value.version.trim().length > 0,
  },
  {
    path: "type",
    test: (value) =>
      typeof value.type === "string" && value.type.trim().length > 0,
  },
  {
    path: "requiresNetwork",
    test: (value) =>
      value.requiresNetwork === undefined ||
      typeof value.requiresNetwork === "boolean",
  },
  { path: "translations", test: (value) => isRecord(value.translations) },
  { path: "config", test: (value) => isRecord(value.config) },
  {
    path: "deliveryTarget",
    test: (value) =>
      value.deliveryTarget === undefined ||
      isAddonDeliveryTarget(value.deliveryTarget),
  },
];

export const hasValidAddonBaseFields = (
  value: Record<string, unknown>,
  expectedId: string,
): boolean => passes(value, BASE_DEFINITION_RULES(expectedId));

const validSizeOrAbsent = (value: unknown): boolean =>
  value === undefined || isAddonSize(value);

const SIZING_RULES: readonly SchemaRule[] = [
  {
    path: "defaultSize",
    test: (value) => validSizeOrAbsent(value.defaultSize),
  },
  {
    path: "supportedSizes",
    test: (value) =>
      value.supportedSizes === undefined ||
      (Array.isArray(value.supportedSizes) &&
        value.supportedSizes.every(isAddonSize)),
  },
  {
    path: "resizable",
    test: (value) =>
      value.resizable === undefined || typeof value.resizable === "boolean",
  },
  {
    path: "minHeight",
    test: (value) =>
      value.minHeight === undefined ||
      (typeof value.minHeight === "number" &&
        Number.isFinite(value.minHeight) &&
        value.minHeight >= 0),
  },
  {
    path: "columns",
    test: (value) => hasValidSizingColumns(value.columns),
  },
];

const hasValidSizingColumns = (columns: unknown): boolean => {
  if (columns === undefined) return true;
  if (isValidColumnCount(columns)) return true;
  if (!isRecord(columns)) return false;
  return Object.entries(columns).every(
    ([size, count]) => isAddonSize(size) && isValidColumnCount(count),
  );
};

const isValidColumnCount = (value: unknown): boolean =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= GRID_COLUMNS;

const hasValidSizingSizes = (value: Record<string, unknown>): boolean =>
  passes(value, SIZING_RULES.slice(0, 2));

const hasValidSizingBehavior = (value: Record<string, unknown>): boolean =>
  SIZING_RULES[2].test(value);

const hasValidSizingHeight = (value: Record<string, unknown>): boolean =>
  SIZING_RULES[3].test(value);

const hasValidSizingColumnsRule = (
  value: Record<string, unknown>,
): boolean => SIZING_RULES[4].test(value);

const hasValidSizing = (value: unknown): boolean =>
  isRecord(value) &&
  [
    hasValidSizingSizes,
    hasValidSizingBehavior,
    hasValidSizingHeight,
    hasValidSizingColumnsRule,
  ].every((validate) => validate(value));

const SCREEN_AND_SIZING_RULES: readonly SchemaRule[] = [
  {
    path: "domain",
    test: (value) =>
      value.domain === undefined ||
      (typeof value.domain === "string" && value.domain.trim().length > 0),
  },
  {
    path: "category",
    test: (value) =>
      value.category === undefined || typeof value.category === "string",
  },
  {
    path: "icon",
    test: (value) => value.icon === undefined || typeof value.icon === "string",
  },
  {
    path: "defaultScreen",
    test: (value) =>
      value.defaultScreen === undefined ||
      (typeof value.defaultScreen === "string" &&
        isValidAddonScreen(value.defaultScreen)),
  },
  {
    path: "targetScreens",
    test: (value) =>
      value.targetScreens === undefined ||
      (Array.isArray(value.targetScreens) &&
        value.targetScreens.every(
          (screen) =>
            typeof screen === "string" && isValidAddonScreen(screen),
        )),
  },
  {
    path: "supportedSizes",
    test: (value) =>
      value.supportedSizes === undefined ||
      (Array.isArray(value.supportedSizes) &&
        value.supportedSizes.every(isAddonSize)),
  },
  {
    path: "defaultSize",
    test: (value) =>
      typeof value.defaultSize !== "string" || isAddonSize(value.defaultSize),
  },
  {
    path: "sizing",
    test: (value) => value.sizing === undefined || hasValidSizing(value.sizing),
  },
];

export const isValidAddonScreenAndSizing = (
  value: Record<string, unknown>,
): boolean => passes(value, SCREEN_AND_SIZING_RULES);

const isValidAddonDataSources = (dataSources: unknown): boolean =>
  dataSources === undefined ||
  isValidDataSourceList(dataSources) ||
  isValidDataSourceRecord(dataSources);

const isValidDataSourceList = (dataSources: unknown): boolean =>
  Array.isArray(dataSources) &&
  dataSources.every((source) => typeof source === "string");

const DATA_SOURCE_RULES: readonly SchemaRule[] = [
  {
    path: "endpoint",
    test: (value) =>
      value.endpoint === undefined || typeof value.endpoint === "string",
  },
  {
    path: "refreshIntervalMinutes",
    test: (value) =>
      value.refreshIntervalMinutes === undefined ||
      isValidPositiveFiniteNumber(value.refreshIntervalMinutes),
  },
  {
    path: "queryParams",
    test: (value) =>
      value.queryParams === undefined || isRecord(value.queryParams),
  },
  {
    path: "method",
    test: (value) =>
      value.method === undefined || typeof value.method === "string",
  },
  {
    path: "dataPath",
    test: (value) =>
      value.dataPath === undefined || typeof value.dataPath === "string",
  },
  {
    path: "unitsPath",
    test: (value) =>
      value.unitsPath === undefined || typeof value.unitsPath === "string",
  },
];

const isValidDataSourceRecord = (dataSources: unknown): boolean =>
  isRecord(dataSources) && passes(dataSources, DATA_SOURCE_RULES);

const isValidAddonActionType = (type: unknown): boolean =>
  isAddonActionType(type);

const ACTION_RULES: readonly SchemaRule[] = [
  {
    path: "type",
    test: (value) => isValidAddonActionType(value.type),
  },
  {
    path: "screen",
    test: (value) => value.screen === undefined || typeof value.screen === "string",
  },
  {
    path: "url",
    test: (value) => value.url === undefined || isSafeExternalUrl(value.url),
  },
  {
    path: "label",
    test: (value) => value.label === undefined || typeof value.label === "string",
  },
  {
    path: "labelKey",
    test: (value) =>
      value.labelKey === undefined || typeof value.labelKey === "string",
  },
];

const isAddonAction = (value: unknown): value is AddonAction =>
  isRecord(value) && passes(value, ACTION_RULES);

const CAPABILITIES_INTEGRATION_ACTION_RULES: readonly SchemaRule[] = [
  {
    path: "capabilityPrefix",
    test: (value) =>
      value.capabilityPrefix === undefined ||
      (typeof value.capabilityPrefix === "string" &&
        ADDON_CAPABILITY_PATTERN.test(value.capabilityPrefix)),
  },
  {
    path: "allowMultipleInstances",
    test: (value) =>
      value.allowMultipleInstances === undefined ||
      typeof value.allowMultipleInstances === "boolean",
  },
  {
    path: "renderKind",
    test: (value) =>
      value.renderKind === undefined || isAddonRenderKind(value.renderKind),
  },
  {
    path: "dataSources",
    test: (value) => isValidAddonDataSources(value.dataSources),
  },
  {
    path: "capabilities",
    test: (value) =>
      value.capabilities === undefined ||
      (Array.isArray(value.capabilities) &&
        value.capabilities.every(
          (capability) =>
            typeof capability === "string" &&
            ADDON_CAPABILITY_PATTERN.test(capability),
        )),
  },
  {
    path: "integration",
    test: (value) => value.integration === undefined || isRecord(value.integration),
  },
  {
    path: "actions",
    test: (value) =>
      value.actions === undefined ||
      (Array.isArray(value.actions) &&
        value.actions.every(isAddonAction)),
  },
  {
    path: "actionButtonActions",
    test: (value) =>
      value.renderKind !== "action_button" ||
      (Array.isArray(value.actions) && value.actions.length > 0),
  },
];

export const isValidAddonCapabilitiesIntegrationAndActions = (
  value: Record<string, unknown>,
): boolean => passes(value, CAPABILITIES_INTEGRATION_ACTION_RULES);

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

const REQUIRED_WIDGET_RULES = (addonId: string): readonly SchemaRule[] => [
  {
    path: "id",
    test: (value) => isValidAddonId(addonId) && value.id === addonId,
  },
  {
    path: "schemaVersion",
    test: (value) =>
      value.schemaVersion === undefined ||
      isAddonSchemaVersion(value.schemaVersion),
  },
  {
    path: "version",
    test: (value) => typeof value.version === "string",
  },
  { path: "type", test: (value) => typeof value.type === "string" },
  {
    path: "requiresNetwork",
    test: (value) =>
      value.requiresNetwork === undefined ||
      typeof value.requiresNetwork === "boolean",
  },
  { path: "config", test: (value) => isRecord(value.config) },
];

const DISPLAY_RULES: readonly SchemaRule[] = [
  {
    path: "category",
    test: (value) => value.category === undefined || typeof value.category === "string",
  },
  {
    path: "icon",
    test: (value) => value.icon === undefined || typeof value.icon === "string",
  },
  {
    path: "defaultScreen",
    test: (value) =>
      value.defaultScreen === undefined ||
      typeof value.defaultScreen === "string",
  },
];

const SCREEN_RULES: readonly SchemaRule[] = [
  {
    path: "targetScreens",
    test: (value) =>
      value.targetScreens === undefined || isStringArray(value.targetScreens),
  },
  {
    path: "supportedSizes",
    test: (value) =>
      value.supportedSizes === undefined || Array.isArray(value.supportedSizes),
  },
];

const RENDER_RULES: readonly SchemaRule[] = [
  {
    path: "capabilityPrefix",
    test: (value) =>
      value.capabilityPrefix === undefined ||
      typeof value.capabilityPrefix === "string",
  },
  {
    path: "allowMultipleInstances",
    test: (value) =>
      value.allowMultipleInstances === undefined ||
      typeof value.allowMultipleInstances === "boolean",
  },
  {
    path: "renderKind",
    test: (value) =>
      value.renderKind === undefined || isAddonRenderKind(value.renderKind),
  },
  {
    path: "sizing",
    test: (value) => value.sizing === undefined || isRecord(value.sizing),
  },
];

const ACTION_FIELD_RULES: readonly SchemaRule[] = [
  {
    path: "dataSources",
    test: (value) => isValidAddonDataSources(value.dataSources),
  },
  {
    path: "actions",
    test: (value) =>
      value.actions === undefined ||
      (Array.isArray(value.actions) && value.actions.every(isAddonAction)),
  },
  {
    path: "deliveryTarget",
    test: (value) =>
      value.deliveryTarget === undefined ||
      isAddonDeliveryTarget(value.deliveryTarget),
  },
  {
    path: "capabilities",
    test: (value) =>
      value.capabilities === undefined || isStringArray(value.capabilities),
  },
  {
    path: "integration",
    test: (value) =>
      value.integration === undefined || isRecord(value.integration),
  },
];

const PLACEMENT_RULES: readonly SchemaRule[] = [
  {
    path: "screenPlacements",
    test: (value) =>
      value.screenPlacements === undefined || isRecord(value.screenPlacements),
  },
  {
    path: "instanceId",
    test: (value) =>
      value.instanceId === undefined || typeof value.instanceId === "string",
  },
];

const hasValidRequiredFields = (
  value: Record<string, unknown>,
  addonId: string,
): boolean => passes(value, REQUIRED_WIDGET_RULES(addonId));

const hasValidDisplayFields = (value: Record<string, unknown>): boolean =>
  passes(value, DISPLAY_RULES);

const hasValidScreenFields = (value: Record<string, unknown>): boolean =>
  passes(value, SCREEN_RULES);

const hasValidRenderFields = (value: Record<string, unknown>): boolean =>
  passes(value, RENDER_RULES);

const hasValidActionFields = (value: Record<string, unknown>): boolean =>
  passes(value, ACTION_FIELD_RULES);

const hasValidPlacementFields = (value: Record<string, unknown>): boolean =>
  passes(value, PLACEMENT_RULES);

export const isStandaloneWidgetIndexEntry = (
  value: unknown,
  addonId: string,
): value is import("./contracts").InstalledStandaloneWidget => {
  if (!isRecord(value)) return false;
  return [
    () => hasValidRequiredFields(value, addonId),
    () => hasValidDisplayFields(value),
    () => hasValidScreenFields(value),
    () => hasValidRenderFields(value),
    () => hasValidActionFields(value),
    () => hasValidPlacementFields(value),
  ].every((validate) => validate());
};

export const getAddonValidationRejectionReasons = (
  value: unknown,
  expectedId: string,
): string[] => {
  if (!isRecord(value)) return ["$"];
  const rules: SchemaRule[] = [
    ...BASE_DEFINITION_RULES(expectedId),
    {
      path: "screenAndSizing",
      test: isValidAddonScreenAndSizing,
    },
    {
      path: "capabilitiesIntegrationAndActions",
      test: isValidAddonCapabilitiesIntegrationAndActions,
    },
    {
      path: "translationsContent",
      test: (record) =>
        isRecord(record.translations) &&
        hasValidAddonTranslations(record.translations),
    },
  ];
  return rejectedPaths(value, rules);
};
