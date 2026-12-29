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

const hasColumnRecord = ({
  sourceSizing,
}: {
  sourceSizing: InstalledStandaloneWidget["sizing"];
}): boolean => {
  const columns = sourceSizing?.columns;
  if (!columns) return false;
  return [typeof columns === "object", !Array.isArray(columns)].every(Boolean);
};

interface ValidColumnEntry {
  size: WidgetSize;
  count: number;
}

const resolveValidColumnCount = ({
  count,
}: {
  count: unknown;
}): number | null => {
  if (typeof count !== "number") return null;
  const checks = [
    Number.isInteger(count),
    count >= 1,
    count <= GRID_COLUMNS,
  ];
  if (!checks.every(Boolean)) return null;
  return count;
};

const resolveValidColumnEntry = ({
  size,
  count,
}: {
  size: string;
  count: unknown;
}): ValidColumnEntry | null => {
  if (!isWidgetSize(size)) return null;
  const validCount = resolveValidColumnCount({ count });
  if (validCount === null) return null;
  return { size, count: validCount };
};

const resolveAddonColumns = (
  sourceSizing: InstalledStandaloneWidget["sizing"],
): Partial<Record<WidgetSize, number>> => {
  const columns: Partial<Record<WidgetSize, number>> = {};
  if (!hasColumnRecord({ sourceSizing })) return columns;
  const columnEntries = Object.entries(sourceSizing?.columns ?? {});
  for (const [size, count] of columnEntries) {
    const entry = resolveValidColumnEntry({ size, count });
    if (entry) {
      columns[entry.size] = entry.count;
    }
  }
  return columns;
};

const resolveRequestedDefaultSize = ({
  addon,
  sourceSizing,
}: {
  addon: InstalledStandaloneWidget;
  sourceSizing: InstalledStandaloneWidget["sizing"];
}): WidgetSize => {
  const requestedDefault =
    sourceSizing?.defaultSize ?? addon.defaultSize ?? "full";
  if (isWidgetSize(requestedDefault)) return requestedDefault;
  return "full";
};

const resolveFilteredSizes = ({
  addon,
  sourceSizing,
}: {
  addon: InstalledStandaloneWidget;
  sourceSizing: InstalledStandaloneWidget["sizing"];
}): WidgetSize[] => {
  const requestedSizes = sourceSizing?.supportedSizes ?? addon.supportedSizes;
  if (!Array.isArray(requestedSizes)) return [...ALL_WIDGET_SIZES];
  return requestedSizes.filter(isWidgetSize);
};

const resolveSupportedSizes = ({
  filteredSizes,
  defaultSize,
}: {
  filteredSizes: WidgetSize[];
  defaultSize: WidgetSize;
}): WidgetSize[] => {
  if (filteredSizes.length === 0) return [defaultSize];
  return filteredSizes;
};

const resolveDefaultSupportedSize = ({
  defaultSize,
  supportedSizes,
}: {
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
}): WidgetSize => {
  if (supportedSizes.includes(defaultSize)) return defaultSize;
  return supportedSizes[0];
};

const resolveAddonSizes = (
  addon: InstalledStandaloneWidget,
  sourceSizing: InstalledStandaloneWidget["sizing"],
): { defaultSize: WidgetSize; supportedSizes: WidgetSize[] } => {
  const defaultSize = resolveRequestedDefaultSize({ addon, sourceSizing });
  const filteredSizes = resolveFilteredSizes({ addon, sourceSizing });
  const supportedSizes = resolveSupportedSizes({
    filteredSizes,
    defaultSize,
  });
  const resolvedDefault = resolveDefaultSupportedSize({
    defaultSize,
    supportedSizes,
  });
  return { defaultSize: resolvedDefault, supportedSizes };
};

const resolveTargetScreens = ({
  addon,
  targetScreens,
  placedScreens,
}: {
  addon: InstalledStandaloneWidget;
  targetScreens: CustomizationScreenId[] | undefined;
  placedScreens: CustomizationScreenId[];
}): CustomizationScreenId[] => {
  if (targetScreens?.length) return targetScreens;
  return [normalizeScreenId(addon.defaultScreen ?? placedScreens[0])];
};

const resolvePrimaryScreenId = ({
  addon,
  targetScreens,
  placedScreens,
}: {
  addon: InstalledStandaloneWidget;
  targetScreens: CustomizationScreenId[] | undefined;
  placedScreens: CustomizationScreenId[];
}): CustomizationScreenId => {
  const primarySource =
    addon.defaultScreen ?? targetScreens?.[0] ?? placedScreens[0];
  return normalizeScreenId(primarySource);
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
  return {
    screenId: resolvePrimaryScreenId({ addon, targetScreens, placedScreens }),
    targetScreens: resolveTargetScreens({
      addon,
      targetScreens,
      placedScreens,
    }),
  };
};

const resolveAddonResizable = ({
  sourceSizing,
  supportedSizes,
}: {
  sourceSizing: InstalledStandaloneWidget["sizing"];
  supportedSizes: WidgetSize[];
}): boolean => {
  if (typeof sourceSizing?.resizable === "boolean") {
    return sourceSizing.resizable;
  }
  return supportedSizes.length > 1;
};

const attachOptionalMinHeight = ({
  sizing,
  sourceSizing,
}: {
  sizing: WidgetSizing;
  sourceSizing: InstalledStandaloneWidget["sizing"];
}) => {
  if (typeof sourceSizing?.minHeight === "number") {
    sizing.minHeight = sourceSizing.minHeight;
  }
  return sizing;
};

const attachColumnsIfPresent = ({
  sizing,
  columns,
}: {
  sizing: WidgetSizing;
  columns: Partial<Record<WidgetSize, number>>;
}) => {
  if (Object.keys(columns).length > 0) {
    sizing.columns = columns;
  }
  return sizing;
};

const buildAddonSizing = (
  sourceSizing: InstalledStandaloneWidget["sizing"],
  defaultSize: WidgetSize,
  supportedSizes: WidgetSize[],
  columns: Partial<Record<WidgetSize, number>>,
): WidgetSizing => {
  const sizing: WidgetSizing = {
    defaultSize,
    supportedSizes,
    resizable: resolveAddonResizable({ sourceSizing, supportedSizes }),
  };
  attachOptionalMinHeight({ sizing, sourceSizing });
  return attachColumnsIfPresent({ sizing, columns });
};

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
