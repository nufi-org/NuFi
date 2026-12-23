import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { resolveAddonRenderKind } from "@/src/utils/addonRuntime";
import { normalizeStringArray } from "@/src/utils/arrayUtils";
import type {
  CustomizationScreenId,
  WidgetSize,
} from "@/src/store/customizationStore";
import { GRID_COLUMNS } from "@/src/utils/layoutGrid";
import {
  isWidgetSize,
  normalizeScreenId,
  type CustomizableWidget,
  type WidgetSizing,
} from "./widgetFactory";

const ALL_WIDGET_SIZES: WidgetSize[] = ["compact", "half", "full"];

const resolveAddonColumns = (
  sourceSizing: InstalledStandaloneWidget["sizing"],
): Partial<Record<WidgetSize, number>> => {
  const columns: Partial<Record<WidgetSize, number>> = {};
  if (
    !sourceSizing?.columns ||
    typeof sourceSizing.columns !== "object" ||
    Array.isArray(sourceSizing.columns)
  ) {
    return columns;
  }

  for (const [size, count] of Object.entries(sourceSizing.columns)) {
    if (
      isWidgetSize(size) &&
      typeof count === "number" &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= GRID_COLUMNS
    ) {
      columns[size] = count;
    }
  }
  return columns;
};

const resolveAddonSizes = (
  addon: InstalledStandaloneWidget,
  sourceSizing: InstalledStandaloneWidget["sizing"],
): { defaultSize: WidgetSize; supportedSizes: WidgetSize[] } => {
  const requestedDefault =
    sourceSizing?.defaultSize ?? addon.defaultSize ?? "full";
  const defaultSize = isWidgetSize(requestedDefault)
    ? requestedDefault
    : "full";
  const requestedSizes = sourceSizing?.supportedSizes ?? addon.supportedSizes;
  const filteredSizes = Array.isArray(requestedSizes)
    ? requestedSizes.filter(isWidgetSize)
    : [...ALL_WIDGET_SIZES];
  const supportedSizes: WidgetSize[] =
    filteredSizes.length > 0 ? filteredSizes : [defaultSize];
  const resolvedDefault = supportedSizes.includes(defaultSize)
    ? defaultSize
    : supportedSizes[0];

  return { defaultSize: resolvedDefault, supportedSizes };
};

const resolveAddonScreens = (
  addon: InstalledStandaloneWidget,
): {
  screenId: CustomizationScreenId;
  targetScreens: CustomizationScreenId[];
} => {
  const targetScreens = addon.targetScreens?.map(normalizeScreenId);
  const placedScreens = Object.keys(addon.screenPlacements ?? {}).map(
    normalizeScreenId,
  );
  const screenId = normalizeScreenId(
    addon.defaultScreen ?? targetScreens?.[0] ?? placedScreens[0],
  );
  const resolvedTargets =
    (targetScreens?.length ?? 0) > 0
      ? targetScreens!
      : [normalizeScreenId(addon.defaultScreen ?? placedScreens[0])];

  return { screenId, targetScreens: resolvedTargets };
};

const buildAddonSizing = (
  sourceSizing: InstalledStandaloneWidget["sizing"],
  defaultSize: WidgetSize,
  supportedSizes: WidgetSize[],
  columns: Partial<Record<WidgetSize, number>>,
): WidgetSizing => ({
  defaultSize,
  supportedSizes,
  resizable:
    typeof sourceSizing?.resizable === "boolean"
      ? sourceSizing.resizable
      : supportedSizes.length > 1,
  ...(typeof sourceSizing?.minHeight === "number"
    ? { minHeight: sourceSizing.minHeight }
    : {}),
  ...(Object.keys(columns).length > 0 ? { columns } : {}),
});

export const toAddonWidget = (
  addon: InstalledStandaloneWidget,
): CustomizableWidget => {
  const sourceSizing = addon.sizing;
  const columns = resolveAddonColumns(sourceSizing);
  const { defaultSize, supportedSizes } = resolveAddonSizes(
    addon,
    sourceSizing,
  );
  const { screenId, targetScreens } = resolveAddonScreens(addon);

  return {
    id: addon.id,
    titleKey: addon.id,
    screenId,
    capabilityPrefix: addon.capabilityPrefix ?? addon.id,
    source: "addon",
    deliveryTarget: "standalone_widget",
    renderKind: resolveAddonRenderKind(addon),
    sizing: buildAddonSizing(
      sourceSizing,
      defaultSize,
      supportedSizes,
      columns,
    ),
    defaultSize,
    supportedSizes,
    capabilities: normalizeStringArray(addon.capabilities),
    dataSources: normalizeStringArray(addon.dataSources),
    ...(addon.actions ? { actions: addon.actions } : {}),
    allowMultipleInstances: addon.allowMultipleInstances ?? false,
    locked: false,
    requiresNetwork: addon.requiresNetwork,
    installedWidget: addon,
    targetScreens,
  };
};
