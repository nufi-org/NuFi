import {
  CUSTOMIZATION_SCREENS,
  createDefaultLayout,
  getBuiltInWidgets,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { normalizeStringArray } from "@/src/utils/arrayUtils";
import {
  GRID_RESOLUTIONS,
  getGridDimensions,
  getLayoutItemGridSpan,
  normalizeGridLayout,
  type GridDimensions,
  type GridResolution,
} from "@/src/utils/layoutGrid";
import type { LayoutItem } from "./types";
import { resolveSupportedSize } from "./widgetCapabilities";

let instanceCounter = 0;

export const createInstanceId = (widgetId: string): string => {
  instanceCounter = (instanceCounter + 1) % Number.MAX_SAFE_INTEGER;
  return `${widgetId}:${Date.now().toString(36)}:${instanceCounter.toString(36)}`;
};

export const cloneLayoutItems = (items: LayoutItem[]): LayoutItem[] =>
  items.map((item) => ({
    ...item,
    ...(item.sizing
      ? {
          sizing: {
            ...item.sizing,
            supportedSizes: [...item.sizing.supportedSizes],
            ...(item.sizing.columns
              ? { columns: { ...item.sizing.columns } }
              : {}),
          },
        }
      : null),
    ...(item.integration ? { integration: { ...item.integration } } : null),
    ...(item.capabilities
      ? { capabilities: normalizeStringArray(item.capabilities) }
      : null),
    ...(item.dataSources
      ? { dataSources: normalizeStringArray(item.dataSources) }
      : null),
    ...(item.targetScreens
      ? { targetScreens: normalizeStringArray(item.targetScreens) }
      : null),
  }));

export interface CreateLayoutItemOptions {
  widget: CustomizableWidget;
  order: number;
  instanceId?: string;
  size?: unknown;
  grid?: GridDimensions;
}

export const createLayoutItem = ({
  widget,
  order,
  instanceId = createInstanceId(widget.id),
  size = widget.defaultSize,
  grid = GRID_RESOLUTIONS.standard,
}: CreateLayoutItemOptions): LayoutItem => {
  const resolvedSize = resolveSupportedSize(widget, size);
  const span = getLayoutItemGridSpan(
    { size: resolvedSize } as LayoutItem,
    widget,
    grid,
  );
  return {
    instanceId,
    widgetId: widget.id,
    capabilityPrefix: widget.capabilityPrefix,
    source: widget.source,
    size: resolvedSize,
    visible: true,
    order,
    locked: widget.locked,
    row: 0,
    col: 0,
    colSpan: span.colSpan,
    rowSpan: span.rowSpan,
    sizing: widget.sizing,
    renderKind: widget.renderKind,
    capabilities: normalizeStringArray(widget.capabilities),
    dataSources: normalizeStringArray(widget.dataSources),
    targetScreens: normalizeStringArray(
      widget.targetScreens?.length ? widget.targetScreens : [widget.screenId],
    ),
    integration: widget.integration,
  };
};

export const defaultLayouts = (
  resolution: GridResolution = "standard",
): Record<string, LayoutItem[]> => {
  const grid = getGridDimensions(resolution);
  const widgetMap = new Map(
    getBuiltInWidgets().map((widget) => [widget.id, widget]),
  );
  return Object.fromEntries(
    CUSTOMIZATION_SCREENS.map(({ id }) => [
      id,
      normalizeGridLayout(createDefaultLayout(id, grid), widgetMap, grid),
    ]),
  ) as Record<string, LayoutItem[]>;
};
