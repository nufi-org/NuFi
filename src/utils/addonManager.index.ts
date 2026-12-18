import type {
  AddonAction,
  AddonDefinition,
  AddonRenderKind,
  InstalledStandaloneWidget,
} from "./addonManager";
import { normalizeStringArray } from "./arrayUtils";
import { sanitizeDataSourceObject } from "./addonRuntime";

type PreservedWidgetPlacement = Partial<
  Pick<InstalledStandaloneWidget, "position" | "size" | "screenPlacements">
>;

const getAddonDisplayFields = (
  addon: AddonDefinition,
): Partial<InstalledStandaloneWidget> => ({
  ...(typeof addon.category === "string" ? { category: addon.category } : {}),
  ...(typeof addon.icon === "string" ? { icon: addon.icon } : {}),
});

const getAddonScreenFields = (
  addon: AddonDefinition,
): Partial<InstalledStandaloneWidget> => ({
  ...(typeof addon.defaultScreen === "string"
    ? { defaultScreen: addon.defaultScreen }
    : {}),
  ...(addon.targetScreens !== undefined
    ? { targetScreens: normalizeStringArray(addon.targetScreens) }
    : {}),
  ...(addon.defaultSize !== undefined
    ? { defaultSize: addon.defaultSize }
    : {}),
  ...(Array.isArray(addon.supportedSizes)
    ? { supportedSizes: addon.supportedSizes }
    : {}),
});

const getAddonRenderFields = (
  addon: AddonDefinition,
): Partial<InstalledStandaloneWidget> => ({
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
});

const getAddonIntegrationFields = (
  addon: AddonDefinition,
): Partial<InstalledStandaloneWidget> => ({
  ...(Array.isArray(addon.dataSources)
    ? { dataSources: normalizeStringArray(addon.dataSources) }
    : isRecord(addon.dataSources)
      ? { dataSources: sanitizeDataSourceObject(addon.dataSources) }
      : {}),
  ...(Array.isArray(addon.actions)
    ? { actions: addon.actions as AddonAction[] }
    : {}),
  ...(addon.capabilities !== undefined
    ? { capabilities: normalizeStringArray(addon.capabilities) }
    : {}),
  ...(isRecord(addon.integration) ? { integration: addon.integration } : {}),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const buildStandaloneWidgetIndexEntry = (
  addon: AddonDefinition,
  preservedPlacement: PreservedWidgetPlacement,
): InstalledStandaloneWidget => {
  const {
    schemaVersion: _schemaVersion,
    translations: _translations,
    ...rest
  } = addon;
  return {
    ...rest,
    id: addon.id,
    version: addon.version,
    type: addon.type,
    ...getAddonDisplayFields(addon),
    requiresNetwork: Boolean(addon.requiresNetwork),
    deliveryTarget: "standalone_widget",
    ...getAddonScreenFields(addon),
    ...getAddonRenderFields(addon),
    ...getAddonIntegrationFields(addon),
    config: isRecord(addon.config) ? addon.config : {},
    ...preservedPlacement,
  };
};
