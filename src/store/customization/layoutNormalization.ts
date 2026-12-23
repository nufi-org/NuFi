import {
  CUSTOMIZATION_SCREENS,
  canonicalizeBuiltinWidgetId,
  createDefaultLayout,
  getBuiltInWidgets,
  normalizeCustomizationScreen,
  type CustomizableWidget,
  type WidgetIntegration,
  type WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { AddonRenderKind } from "@/src/utils/addonManager";
import {
  getGridDimensions,
  getGridScale,
  getWidgetGridSpan,
  normalizeGridLayout,
  sanitizeLayout,
  type GridDimensions,
  type GridResolution,
} from "@/src/utils/layoutGrid";
import {
  cloneLayoutItems,
  createInstanceId,
  createLayoutItem,
  defaultLayouts,
} from "./layoutItems";
import type { CustomizationState, LayoutItem, WidgetSize } from "./types";
import { resolveSupportedSize } from "./widgetCapabilities";

export const MAX_DRAFT_HISTORY = 100;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isGridResolution = (value: unknown): value is GridResolution =>
  value === "standard" || value === "highPrecision";

export const normalizeOrder = (items: LayoutItem[]): LayoutItem[] =>
  items.map((item, order) => ({ ...item, order }));

export const areLayoutListsEqual = (a: LayoutItem[], b: LayoutItem[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export const getWorkingLayouts = (
  state: Pick<CustomizationState, "isEditing" | "draftLayouts" | "layouts">,
): Record<string, LayoutItem[]> =>
  state.isEditing && state.draftLayouts ? state.draftLayouts : state.layouts;

export const applyWorkingLayouts = (
  state: Pick<
    CustomizationState,
    "isEditing" | "draftLayouts" | "layouts" | "draftHistory"
  >,
  layouts: Record<string, LayoutItem[]>,
): Partial<CustomizationState> => {
  if (!state.isEditing) {
    return { layouts };
  }
  const previousLayouts = state.draftLayouts ?? state.layouts;
  const nextHistory = { ...state.draftHistory };
  let changedAny = false;
  for (const [screenId, nextItems] of Object.entries(layouts)) {
    const prevItems = previousLayouts[screenId] ?? [];
    if (areLayoutListsEqual(prevItems, nextItems)) continue;
    changedAny = true;
    const entry = nextHistory[screenId] ?? { past: [], future: [] };
    nextHistory[screenId] = {
      past: [...entry.past, cloneLayoutItems(prevItems)].slice(
        -MAX_DRAFT_HISTORY,
      ),
      future: [],
    };
  }
  if (!changedAny) {
    return {};
  }
  return {
    draftLayouts: layouts,
    draftHistory: nextHistory,
  };
};

export const sanitizeLayoutsForGrid = (
  layouts: Record<string, LayoutItem[]>,
  resolution: GridResolution,
): Record<string, LayoutItem[]> => {
  const grid = getGridDimensions(resolution);
  return Object.fromEntries(
    Object.entries(layouts).map(([screenId, items]) => [
      screenId,
      sanitizeLayout(
        items,
        new Map(
          getBuiltInWidgets(screenId).map((widget) => [widget.id, widget]),
        ),
        grid,
      ),
    ]),
  );
};

export const rescaleLayouts = (
  layouts: Record<string, LayoutItem[]>,
  ratio: number,
  resolution: GridResolution,
): Record<string, LayoutItem[]> =>
  sanitizeLayoutsForGrid(
    Object.fromEntries(
      Object.entries(layouts).map(([screenId, items]) => [
        screenId,
        items.map((item) => {
          const safeRow =
            typeof item.row === "number" && Number.isFinite(item.row)
              ? item.row
              : 0;
          const safeCol =
            typeof item.col === "number" && Number.isFinite(item.col)
              ? item.col
              : 0;
          return {
            ...item,
            row: Math.round(safeRow * ratio),
            col: Math.round(safeCol * ratio),
            colSpan:
              typeof item.colSpan === "number" && Number.isFinite(item.colSpan)
                ? Math.round(item.colSpan * ratio)
                : item.colSpan,
            rowSpan:
              typeof item.rowSpan === "number" && Number.isFinite(item.rowSpan)
                ? Math.round(item.rowSpan * ratio)
                : item.rowSpan,
          };
        }),
      ]),
    ),
    resolution,
  );

const isWidgetSizeValue = (value: unknown): value is WidgetSize =>
  value === "compact" || value === "half" || value === "full";

const toStringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : undefined;

const toNonNegativeInt = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : undefined;

const isLegacySpanForSize = (colSpan: unknown, size: WidgetSize): boolean => {
  const isLegacy4 =
    colSpan === (size === "compact" ? 1 : size === "half" ? 2 : 4);
  const isLegacy9 =
    colSpan === (size === "compact" ? 2 : size === "half" ? 5 : 9);
  return isLegacy4 || isLegacy9;
};

const normalizeSavedTargetScreens = (rawTargetScreens: unknown): string[] | undefined =>
  Array.isArray(rawTargetScreens)
    ? rawTargetScreens
        .filter(
          (target): target is string =>
            typeof target === "string" && /^[A-Za-z0-9_-]+$/.test(target),
        )
        .map(normalizeCustomizationScreen)
    : undefined;

const normalizeSavedSizing = (
  rawSizing: unknown,
  fallbackSize: WidgetSize,
  grid: GridDimensions,
): WidgetSizing | undefined => {
  if (!isRecord(rawSizing)) return undefined;

  const rawSupportedSizes = Array.isArray(rawSizing.supportedSizes)
    ? rawSizing.supportedSizes.filter(isWidgetSizeValue)
    : undefined;
  const rawColumns = isRecord(rawSizing.columns)
    ? Object.fromEntries(
        Object.entries(rawSizing.columns).filter(
          ([key, value]) =>
            isWidgetSizeValue(key) &&
            typeof value === "number" &&
            Number.isInteger(value) &&
            value >= 1 &&
            value <= grid.columns,
        ),
      )
    : undefined;

  return {
    defaultSize: isWidgetSizeValue(rawSizing.defaultSize)
      ? rawSizing.defaultSize
      : fallbackSize,
    supportedSizes: rawSupportedSizes?.length ? rawSupportedSizes : [fallbackSize],
    resizable:
      typeof rawSizing.resizable === "boolean"
        ? rawSizing.resizable
        : (rawSupportedSizes?.length ?? 0) > 1,
    ...(rawColumns ? { columns: rawColumns } : {}),
    ...(typeof rawSizing.minHeight === "number" &&
    Number.isFinite(rawSizing.minHeight) &&
    rawSizing.minHeight >= 0
      ? { minHeight: rawSizing.minHeight }
      : {}),
  };
};

const normalizeSavedIntegration = (
  rawIntegration: unknown,
): WidgetIntegration | undefined => {
  if (!isRecord(rawIntegration) || typeof rawIntegration.component !== "string") {
    return undefined;
  }
  return {
    component: rawIntegration.component,
    presentation:
      rawIntegration.presentation === "floating" ? "floating" : "inline",
  };
};

const normalizeSavedRenderKind = (
  rawRenderKind: unknown,
): AddonRenderKind | undefined =>
  rawRenderKind === "action_button" ||
  rawRenderKind === "static_widget" ||
  rawRenderKind === "dynamic_widget" ||
  rawRenderKind === "interactive_screen"
    ? rawRenderKind
    : undefined;

const normalizePersistedItem = (
  rawItem: unknown,
  index: number,
  screenId: string,
  widgets: CustomizableWidget[],
  grid: GridDimensions,
): LayoutItem | null => {
  if (
    !isRecord(rawItem) ||
    typeof rawItem.widgetId !== "string" ||
    !rawItem.widgetId.trim()
  ) {
    return null;
  }

  const rawWidgetId = rawItem.widgetId;
  const widgetId =
    rawItem.source === "builtin"
      ? canonicalizeBuiltinWidgetId(rawWidgetId)
      : rawWidgetId;
  const widget = widgets.find((entry) => entry.id === widgetId);
  if (rawItem.source !== "addon" && !widget) {
    return null;
  }

  const savedTargetScreens = normalizeSavedTargetScreens(rawItem.targetScreens);
  const targetScreens =
    widget?.targetScreens?.map(normalizeCustomizationScreen) ??
    savedTargetScreens;
  if (targetScreens?.length && !targetScreens.includes(screenId)) {
    return null;
  }

  const source =
    widget?.source ?? (rawItem.source === "addon" ? "addon" : "builtin");
  const size: WidgetSize = widget
    ? resolveSupportedSize(widget, rawItem.size)
    : isWidgetSizeValue(rawItem.size)
      ? rawItem.size
      : "full";

  const colSpan =
    typeof rawItem.colSpan === "number" &&
    Number.isInteger(rawItem.colSpan) &&
    rawItem.colSpan > 0 &&
    rawItem.colSpan <= grid.columns &&
    !isLegacySpanForSize(rawItem.colSpan, size)
      ? rawItem.colSpan
      : undefined;

  const rowSpan =
    typeof rawItem.rowSpan === "number" &&
    Number.isInteger(rawItem.rowSpan) &&
    rawItem.rowSpan > 0
      ? rawItem.rowSpan
      : undefined;

  return {
    instanceId:
      typeof rawItem.instanceId === "string" && rawItem.instanceId.trim()
        ? rawItem.instanceId
        : createInstanceId(widgetId),
    widgetId,
    capabilityPrefix:
      widget?.capabilityPrefix ??
      (typeof rawItem.capabilityPrefix === "string"
        ? rawItem.capabilityPrefix
        : widgetId),
    source,
    size,
    visible:
      widget?.locked || typeof rawItem.visible !== "boolean"
        ? true
        : rawItem.visible,
    order: toNonNegativeInt(rawItem.order) ?? index,
    locked: widget?.locked ?? false,
    row: toNonNegativeInt(rawItem.row),
    col: toNonNegativeInt(rawItem.col),
    colSpan,
    rowSpan,
    sizing: widget?.sizing ?? normalizeSavedSizing(rawItem.sizing, size, grid),
    renderKind: widget?.renderKind ?? normalizeSavedRenderKind(rawItem.renderKind),
    capabilities: widget?.capabilities ?? toStringArray(rawItem.capabilities) ?? [],
    dataSources: widget?.dataSources ?? toStringArray(rawItem.dataSources) ?? [],
    targetScreens: targetScreens ?? [screenId],
    integration: widget?.integration ?? normalizeSavedIntegration(rawItem.integration),
  };
};

const mergeScreenItems = (
  existing: LayoutItem[],
  restored: LayoutItem[],
): LayoutItem[] => {
  const seenInstances = new Set(existing.map((item) => item.instanceId));
  return [
    ...existing,
    ...restored.filter((item) => {
      if (seenInstances.has(item.instanceId)) return false;
      seenInstances.add(item.instanceId);
      return true;
    }),
  ];
};

const restoreMissingLockedWidgets = (
  layouts: Record<string, LayoutItem[]>,
  grid: GridDimensions,
): void => {
  for (const { id: screenId } of CUSTOMIZATION_SCREENS) {
    const items = layouts[screenId] ?? createDefaultLayout(screenId, grid);
    for (const widget of getBuiltInWidgets(screenId).filter(
      (entry) => entry.locked,
    )) {
      if (items.some((item) => item.widgetId === widget.id)) continue;
      items.push(
        createLayoutItem({
          widget,
          order: items.length,
          instanceId: `${widget.id}:restored`,
          grid,
        }),
      );
    }
    layouts[screenId] = items;
  }
};

export const normalizePersistedLayouts = (
  persistedLayouts: unknown,
  resolution: GridResolution = "standard",
): Record<string, LayoutItem[]> => {
  if (
    !isRecord(persistedLayouts) ||
    Object.keys(persistedLayouts).length === 0
  ) {
    return defaultLayouts(resolution);
  }

  const grid = getGridDimensions(resolution);
  const layouts: Record<string, LayoutItem[]> = {};

  for (const [storedScreen, rawItems] of Object.entries(persistedLayouts)) {
    if (!Array.isArray(rawItems)) continue;
    const screenId = normalizeCustomizationScreen(storedScreen);
    const widgets = getBuiltInWidgets(screenId);
    const nextItems = rawItems
      .map((rawItem, index) =>
        normalizePersistedItem(rawItem, index, screenId, widgets, grid),
      )
      .filter((item): item is LayoutItem => item !== null);

    const restoredItems =
      nextItems.length === 0 && rawItems.length > 0
        ? createDefaultLayout(screenId, grid)
        : nextItems;

    layouts[screenId] = mergeScreenItems(
      layouts[screenId] ?? [],
      restoredItems,
    );
  }

  restoreMissingLockedWidgets(layouts, grid);

  for (const [screenId, items] of Object.entries(layouts)) {
    const widgetMap = new Map(
      getBuiltInWidgets(screenId).map((widget) => [widget.id, widget]),
    );
    layouts[screenId] = normalizeGridLayout(
      normalizeOrder(items),
      widgetMap,
      grid,
    );
  }

  return layouts;
};

const migrateHomeShortcutsV2 = (
  nextHome: unknown[],
  homeWidgets: CustomizableWidget[],
  grid: GridDimensions,
): unknown[] => {
  const mealHistoryWidget = homeWidgets.find(
    (widget) => widget.id === "navigation.meal_history",
  );
  const addonStoreWidget = homeWidgets.find(
    (widget) => widget.id === "addons_store.shortcut",
  );
  const existingIds = new Set(
    nextHome
      .map((entry) =>
        isRecord(entry) && typeof entry.widgetId === "string"
          ? canonicalizeBuiltinWidgetId(entry.widgetId)
          : null,
      )
      .filter((id): id is string => Boolean(id)),
  );
  const missingShortcuts = [mealHistoryWidget, addonStoreWidget].filter(
    (widget): widget is CustomizableWidget =>
      Boolean(widget) && !existingIds.has(widget!.id),
  );
  if (missingShortcuts.length === 0) {
    return nextHome;
  }

  const rowShift = 2 * getGridScale(grid);
  const hasRowZeroConflict = nextHome.some(
    (entry) =>
      isRecord(entry) &&
      entry.visible !== false &&
      (typeof entry.row !== "number" ||
        !Number.isFinite(entry.row) ||
        entry.row < rowShift),
  );
  const shiftedHome = nextHome.map((entry, index) =>
    isRecord(entry)
      ? {
          ...entry,
          row:
            (typeof entry.row === "number" && Number.isFinite(entry.row)
              ? entry.row
              : index) + (hasRowZeroConflict ? rowShift : 0),
          order:
            (typeof entry.order === "number" && Number.isFinite(entry.order)
              ? entry.order
              : index) + missingShortcuts.length,
        }
      : entry,
  );
  const prepended = missingShortcuts.map((widget, index) => {
    const base = createLayoutItem({
      widget,
      order: index,
      instanceId: `${widget.id}:default`,
      size: widget.defaultSize,
      grid,
    });
    const isTrailing = widget.id === "addons_store.shortcut";
    return {
      ...base,
      row: 0,
      col: isTrailing
        ? Math.max(0, grid.columns - (base.colSpan ?? 2))
        : 0,
    };
  });
  return [...prepended, ...shiftedHome];
};

const migrateVoiceMicV3 = (
  nextHome: unknown[],
  homeWidgets: CustomizableWidget[],
  grid: GridDimensions,
): unknown[] => {
  const micWidget = homeWidgets.find(
    (widget) => widget.id === "voice_input.floating_mic",
  );
  const micSpan = micWidget
    ? getWidgetGridSpan(micWidget.defaultSize, micWidget.sizing, grid)
    : null;
  if (!micSpan) {
    return nextHome;
  }

  return nextHome.map((entry) => {
    if (
      !isRecord(entry) ||
      canonicalizeBuiltinWidgetId(String(entry.widgetId ?? "")) !==
        "voice_input.floating_mic"
    ) {
      return entry;
    }
    const wasSingleRow = entry.rowSpan === undefined || entry.rowSpan === 1;
    return {
      ...entry,
      ...(wasSingleRow ? { rowSpan: micSpan.rowSpan } : null),
      ...(wasSingleRow && entry.col === 0
        ? { col: Math.max(0, grid.columns - micSpan.colSpan) }
        : null),
    };
  });
};

export const migratePersistedCustomizationState = (
  persistedState: unknown,
  version: number,
): Partial<CustomizationState> => {
  if (!isRecord(persistedState) || version >= 3) {
    return persistedState as Partial<CustomizationState>;
  }
  if (!isRecord(persistedState.layouts)) {
    return persistedState as Partial<CustomizationState>;
  }
  const rawHome = persistedState.layouts.home;
  if (!Array.isArray(rawHome)) {
    return persistedState as Partial<CustomizationState>;
  }

  const resolution = isGridResolution(persistedState.gridResolution)
    ? persistedState.gridResolution
    : "standard";
  const grid = getGridDimensions(resolution);
  const homeWidgets = getBuiltInWidgets("home");

  let nextHome = rawHome;
  if (version < 2) {
    nextHome = migrateHomeShortcutsV2(nextHome, homeWidgets, grid);
  }
  if (version < 3) {
    nextHome = migrateVoiceMicV3(nextHome, homeWidgets, grid);
  }

  return {
    ...persistedState,
    layouts: {
      ...persistedState.layouts,
      home: nextHome,
    },
  } as Partial<CustomizationState>;
};
