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

const resolveFiniteNumberOr = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: number;
}): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return fallback;
};

const rescaleOptionalSpan = ({
  value,
  ratio,
}: {
  value: number | undefined;
  ratio: number;
}): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * ratio);
  }
  return value;
};

const rescaleLayoutItem = ({
  item,
  ratio,
}: {
  item: LayoutItem;
  ratio: number;
}): LayoutItem => ({
  ...item,
  row: Math.round(
    resolveFiniteNumberOr({ value: item.row, fallback: 0 }) * ratio,
  ),
  col: Math.round(
    resolveFiniteNumberOr({ value: item.col, fallback: 0 }) * ratio,
  ),
  colSpan: rescaleOptionalSpan({ value: item.colSpan, ratio }),
  rowSpan: rescaleOptionalSpan({ value: item.rowSpan, ratio }),
});

export const rescaleLayouts = (
  layouts: Record<string, LayoutItem[]>,
  ratio: number,
  resolution: GridResolution,
): Record<string, LayoutItem[]> =>
  sanitizeLayoutsForGrid(
    Object.fromEntries(
      Object.entries(layouts).map(([screenId, items]) => [
        screenId,
        items.map((item) => rescaleLayoutItem({ item, ratio })),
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

const normalizeSavedSupportedSizes = ({
  rawSupportedSizes,
}: {
  rawSupportedSizes: unknown;
}): WidgetSize[] | undefined => {
  if (!Array.isArray(rawSupportedSizes)) return undefined;
  return rawSupportedSizes.filter(isWidgetSizeValue);
};

const isValidSavedColumnEntry = ({
  key,
  value,
  columns,
}: {
  key: string;
  value: unknown;
  columns: number;
}): boolean => {
  if (!isWidgetSizeValue(key)) return false;
  if (typeof value !== "number") return false;
  if (!Number.isInteger(value)) return false;
  if (value < 1) return false;
  return value <= columns;
};

const normalizeSavedColumns = ({
  rawColumns,
  columns,
}: {
  rawColumns: unknown;
  columns: number;
}): Record<string, unknown> | undefined => {
  if (!isRecord(rawColumns)) return undefined;
  return Object.fromEntries(
    Object.entries(rawColumns).filter(([key, value]) =>
      isValidSavedColumnEntry({ key, value, columns }),
    ),
  );
};

const resolveWidgetSizeValue = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: WidgetSize;
}): WidgetSize => (isWidgetSizeValue(value) ? value : fallback);

const resolveSavedResizable = ({
  value,
  supportedSizes,
}: {
  value: unknown;
  supportedSizes: WidgetSize[] | undefined;
}): boolean => {
  if (typeof value === "boolean") return value;
  return (supportedSizes?.length ?? 0) > 1;
};

const resolveSavedMinHeight = ({
  value,
}: {
  value: unknown;
}): number | undefined => {
  if (typeof value !== "number") return undefined;
  if (!Number.isFinite(value)) return undefined;
  if (value < 0) return undefined;
  return value;
};

const normalizeSavedSizing = ({
  rawSizing,
  fallbackSize,
  grid,
}: {
  rawSizing: unknown;
  fallbackSize: WidgetSize;
  grid: GridDimensions;
}): WidgetSizing | undefined => {
  if (!isRecord(rawSizing)) return undefined;
  const rawSupportedSizes = normalizeSavedSupportedSizes({
    rawSupportedSizes: rawSizing.supportedSizes,
  });
  const rawColumns = normalizeSavedColumns({
    rawColumns: rawSizing.columns,
    columns: grid.columns,
  });
  const minHeight = resolveSavedMinHeight({ value: rawSizing.minHeight });

  return {
    defaultSize: resolveWidgetSizeValue({
      value: rawSizing.defaultSize,
      fallback: fallbackSize,
    }),
    supportedSizes: rawSupportedSizes?.length
      ? rawSupportedSizes
      : [fallbackSize],
    resizable: resolveSavedResizable({
      value: rawSizing.resizable,
      supportedSizes: rawSupportedSizes,
    }),
    ...(rawColumns ? { columns: rawColumns } : {}),
    ...(minHeight !== undefined ? { minHeight } : {}),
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

const resolveRawWidgetId = ({
  rawItem,
}: {
  rawItem: Record<string, unknown>;
}): string | null => {
  if (typeof rawItem.widgetId !== "string") return null;
  if (!rawItem.widgetId.trim()) return null;
  return rawItem.widgetId;
};

const resolvePersistedWidgetIdentity = ({
  rawItem,
  rawWidgetId,
  widgets,
}: {
  rawItem: Record<string, unknown>;
  rawWidgetId: string;
  widgets: CustomizableWidget[];
}): { widgetId: string; widget: CustomizableWidget | undefined } | null => {
  const widgetId =
    rawItem.source === "builtin"
      ? canonicalizeBuiltinWidgetId(rawWidgetId)
      : rawWidgetId;
  const widget = widgets.find((entry) => entry.id === widgetId);
  if (rawItem.source !== "addon" && !widget) return null;
  return { widgetId, widget };
};

const resolvePersistedTargetScreens = ({
  rawItem,
  widget,
  screenId,
}: {
  rawItem: Record<string, unknown>;
  widget: CustomizableWidget | undefined;
  screenId: string;
}): { targetScreens: string[] | undefined } | null => {
  const savedTargetScreens = normalizeSavedTargetScreens(rawItem.targetScreens);
  const targetScreens =
    widget?.targetScreens?.map(normalizeCustomizationScreen) ??
    savedTargetScreens;
  if (targetScreens?.length && !targetScreens.includes(screenId)) return null;
  return { targetScreens };
};

const resolvePersistedSize = ({
  widget,
  rawSize,
}: {
  widget: CustomizableWidget | undefined;
  rawSize: unknown;
}): WidgetSize => {
  if (widget) return resolveSupportedSize(widget, rawSize);
  if (isWidgetSizeValue(rawSize)) return rawSize;
  return "full";
};

const resolvePersistedColSpan = ({
  rawColSpan,
  size,
  grid,
}: {
  rawColSpan: unknown;
  size: WidgetSize;
  grid: GridDimensions;
}): number | undefined => {
  if (typeof rawColSpan !== "number") return undefined;
  if (!Number.isInteger(rawColSpan)) return undefined;
  if (rawColSpan <= 0) return undefined;
  if (rawColSpan > grid.columns) return undefined;
  if (isLegacySpanForSize(rawColSpan, size)) return undefined;
  return rawColSpan;
};

const resolvePersistedRowSpan = ({
  rawRowSpan,
}: {
  rawRowSpan: unknown;
}): number | undefined => {
  if (typeof rawRowSpan !== "number") return undefined;
  if (!Number.isInteger(rawRowSpan)) return undefined;
  if (rawRowSpan <= 0) return undefined;
  return rawRowSpan;
};

const resolveSavedInstanceId = ({
  rawItem,
  widgetId,
}: {
  rawItem: Record<string, unknown>;
  widgetId: string;
}): string => {
  if (typeof rawItem.instanceId === "string" && rawItem.instanceId.trim()) {
    return rawItem.instanceId;
  }
  return createInstanceId(widgetId);
};

const resolveSavedCapabilityPrefix = ({
  rawItem,
  widget,
  widgetId,
}: {
  rawItem: Record<string, unknown>;
  widget: CustomizableWidget | undefined;
  widgetId: string;
}): string => {
  const widgetPrefix = widget?.capabilityPrefix;
  if (widgetPrefix !== undefined) return widgetPrefix;
  if (typeof rawItem.capabilityPrefix === "string") {
    return rawItem.capabilityPrefix;
  }
  return widgetId;
};

const resolveSavedVisibility = ({
  rawItem,
  widget,
}: {
  rawItem: Record<string, unknown>;
  widget: CustomizableWidget | undefined;
}): boolean => {
  if (widget?.locked) return true;
  if (typeof rawItem.visible !== "boolean") return true;
  return rawItem.visible;
};

const resolvePersistedSource = ({
  rawItem,
  widget,
}: {
  rawItem: Record<string, unknown>;
  widget: CustomizableWidget | undefined;
}): LayoutItem["source"] => {
  if (widget?.source !== undefined) return widget.source;
  if (rawItem.source === "addon") return "addon";
  return "builtin";
};

const resolvePersistedOrder = ({
  rawItem,
  index,
}: {
  rawItem: Record<string, unknown>;
  index: number;
}): number => toNonNegativeInt(rawItem.order) ?? index;

const resolvePersistedSizing = ({
  rawItem,
  widget,
  size,
  grid,
}: {
  rawItem: Record<string, unknown>;
  widget: CustomizableWidget | undefined;
  size: WidgetSize;
  grid: GridDimensions;
}): WidgetSizing | undefined => {
  if (widget?.sizing !== undefined) return widget.sizing;
  return normalizeSavedSizing({ rawSizing: rawItem.sizing, fallbackSize: size, grid });
};

const resolveWithWidgetOverride = <T>({
  widgetValue,
  fallback,
}: {
  widgetValue: T | undefined;
  fallback: () => T;
}): T => {
  if (widgetValue !== undefined) return widgetValue;
  return fallback();
};

const resolvePersistedItemContext = ({
  rawItem,
  screenId,
  widgets,
}: {
  rawItem: unknown;
  screenId: string;
  widgets: CustomizableWidget[];
}): {
  rawItem: Record<string, unknown>;
  widgetId: string;
  widget: CustomizableWidget | undefined;
  targetScreens: string[] | undefined;
} | null => {
  if (!isRecord(rawItem)) return null;
  const rawWidgetId = resolveRawWidgetId({ rawItem });
  if (!rawWidgetId) return null;
  const identity = resolvePersistedWidgetIdentity({
    rawItem,
    rawWidgetId,
    widgets,
  });
  if (!identity) return null;
  const targetState = resolvePersistedTargetScreens({
    rawItem,
    widget: identity.widget,
    screenId,
  });
  if (!targetState) return null;
  return {
    rawItem,
    widgetId: identity.widgetId,
    widget: identity.widget,
    targetScreens: targetState.targetScreens,
  };
};

const normalizePersistedItem = ({
  rawItem,
  index,
  screenId,
  widgets,
  grid,
}: {
  rawItem: unknown;
  index: number;
  screenId: string;
  widgets: CustomizableWidget[];
  grid: GridDimensions;
}): LayoutItem | null => {
  const context = resolvePersistedItemContext({
    rawItem,
    screenId,
    widgets,
  });
  if (!context) return null;
  const savedItem = context.rawItem;
  const { widgetId, widget, targetScreens } = context;

  const source = resolvePersistedSource({ rawItem: savedItem, widget });
  const size = resolvePersistedSize({ widget, rawSize: savedItem.size });
  const colSpan = resolvePersistedColSpan({
    rawColSpan: savedItem.colSpan,
    size,
    grid,
  });
  const rowSpan = resolvePersistedRowSpan({ rawRowSpan: savedItem.rowSpan });

  return {
    instanceId: resolveSavedInstanceId({ rawItem: savedItem, widgetId }),
    widgetId,
    capabilityPrefix: resolveSavedCapabilityPrefix({
      rawItem: savedItem,
      widget,
      widgetId,
    }),
    source,
    size,
    visible: resolveSavedVisibility({ rawItem: savedItem, widget }),
    order: resolvePersistedOrder({ rawItem: savedItem, index }),
    locked: widget?.locked ?? false,
    row: toNonNegativeInt(savedItem.row),
    col: toNonNegativeInt(savedItem.col),
    colSpan,
    rowSpan,
    sizing: resolvePersistedSizing({ rawItem: savedItem, widget, size, grid }),
    renderKind: resolveWithWidgetOverride({
      widgetValue: widget?.renderKind,
      fallback: () => normalizeSavedRenderKind(savedItem.renderKind),
    }),
    capabilities: resolveWithWidgetOverride({
      widgetValue: widget?.capabilities,
      fallback: () => toStringArray(savedItem.capabilities) ?? [],
    }),
    dataSources: resolveWithWidgetOverride({
      widgetValue: widget?.dataSources,
      fallback: () => toStringArray(savedItem.dataSources) ?? [],
    }),
    targetScreens: targetScreens ?? [screenId],
    integration: resolveWithWidgetOverride({
      widgetValue: widget?.integration,
      fallback: () => normalizeSavedIntegration(savedItem.integration),
    }),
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
        normalizePersistedItem({
          rawItem,
          index,
          screenId,
          widgets,
          grid,
        }),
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

const collectExistingHomeWidgetIds = ({
  nextHome,
}: {
  nextHome: unknown[];
}): Set<string> => {
  const existingIds = new Set<string>();
  for (const entry of nextHome) {
    if (!isRecord(entry)) continue;
    if (typeof entry.widgetId !== "string") continue;
    const id = canonicalizeBuiltinWidgetId(entry.widgetId);
    if (id) existingIds.add(id);
  }
  return existingIds;
};

const resolveMissingHomeShortcuts = ({
  homeWidgets,
  existingIds,
}: {
  homeWidgets: CustomizableWidget[];
  existingIds: ReadonlySet<string>;
}): CustomizableWidget[] => {
  const mealHistoryWidget = homeWidgets.find(
    (widget) => widget.id === "navigation.meal_history",
  );
  const addonStoreWidget = homeWidgets.find(
    (widget) => widget.id === "addons_store.shortcut",
  );
  const missing: CustomizableWidget[] = [];
  for (const widget of [mealHistoryWidget, addonStoreWidget]) {
    if (!widget) continue;
    if (existingIds.has(widget.id)) continue;
    missing.push(widget);
  }
  return missing;
};

const isHomeEntryRowZeroConflict = ({
  entry,
  rowShift,
}: {
  entry: unknown;
  rowShift: number;
}): boolean => {
  if (!isRecord(entry)) return false;
  if (entry.visible === false) return false;
  if (typeof entry.row !== "number") return true;
  if (!Number.isFinite(entry.row)) return true;
  return entry.row < rowShift;
};

const shiftHomeEntries = ({
  nextHome,
  missingCount,
  rowShift,
  hasConflict,
}: {
  nextHome: unknown[];
  missingCount: number;
  rowShift: number;
  hasConflict: boolean;
}): unknown[] =>
  nextHome.map((entry, index) => {
    if (!isRecord(entry)) return entry;
    return {
      ...entry,
      row:
        resolveFiniteNumberOr({ value: entry.row, fallback: index }) +
        (hasConflict ? rowShift : 0),
      order:
        resolveFiniteNumberOr({ value: entry.order, fallback: index }) + missingCount,
    };
  });

const resolveTrailingShortcutCol = ({
  isTrailing,
  baseColSpan,
  gridColumns,
}: {
  isTrailing: boolean;
  baseColSpan: number | undefined;
  gridColumns: number;
}): number => {
  if (!isTrailing) return 0;
  return Math.max(0, gridColumns - (baseColSpan ?? 2));
};

const buildPrependedHomeShortcuts = ({
  missingShortcuts,
  grid,
}: {
  missingShortcuts: CustomizableWidget[];
  grid: GridDimensions;
}): unknown[] =>
  missingShortcuts.map((widget, index) => {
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
      col: resolveTrailingShortcutCol({
        isTrailing,
        baseColSpan: base.colSpan,
        gridColumns: grid.columns,
      }),
    };
  });

const migrateHomeShortcutsV2 = (
  nextHome: unknown[],
  homeWidgets: CustomizableWidget[],
  grid: GridDimensions,
): unknown[] => {
  const existingIds = collectExistingHomeWidgetIds({ nextHome });
  const missingShortcuts = resolveMissingHomeShortcuts({
    homeWidgets,
    existingIds,
  });
  if (missingShortcuts.length === 0) {
    return nextHome;
  }

  const rowShift = 2 * getGridScale(grid);
  const hasRowZeroConflict = nextHome.some((entry) =>
    isHomeEntryRowZeroConflict({ entry, rowShift }),
  );
  const shiftedHome = shiftHomeEntries({
    nextHome,
    missingCount: missingShortcuts.length,
    rowShift,
    hasConflict: hasRowZeroConflict,
  });
  const prepended = buildPrependedHomeShortcuts({ missingShortcuts, grid });
  return [...prepended, ...shiftedHome];
};

const resolveVoiceMicEntry = ({
  entry,
  micSpan,
  grid,
}: {
  entry: unknown;
  micSpan: { rowSpan: number; colSpan: number };
  grid: GridDimensions;
}): unknown => {
  if (!isRecord(entry)) return entry;
  if (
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

  return nextHome.map((entry) =>
    resolveVoiceMicEntry({ entry, micSpan, grid }),
  );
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
