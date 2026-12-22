import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import Storage from "@/src/storage";
import {
  CUSTOMIZATION_SCREENS,
  canonicalizeBuiltinWidgetId,
  createDefaultLayout,
  getBuiltInWidgets,
  getWidgetSize,
  normalizeCustomizationScreen,
  type CustomizableWidget,
  type WidgetIntegration,
  type WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { AddonRenderKind } from "@/src/utils/addonManager";
import { normalizeStringArray } from "@/src/utils/arrayUtils";
import {
  GRID_RESOLUTIONS,
  findFirstAvailableGridSlot,
  getEffectiveItemGridSpan,
  getLayoutItemGridSpan,
  getGridDimensions,
  getGridScale,
  getWidgetGridSpan,
  gridItemsOverlap,
  isGridPositionValid,
  normalizeGridLayout,
  resolveGridDropWithPush,
  sanitizeLayout,
  snapToGridPosition,
  type GridCell,
  type GridPushPlacement,
  type GridResolution,
  type GridSpan,
} from "@/src/utils/layoutGrid";

export type CustomizationScreenId =
  | "home"
  | "foods"
  | "transformation"
  | "achievements"
  | "profile"
  | (string & {});
export type WidgetSize = "compact" | "half" | "full";
export type WidgetSource = "builtin" | "addon";

export interface LayoutItem {
  instanceId: string;
  widgetId: string;
  capabilityPrefix: string;
  source: WidgetSource;
  size: WidgetSize;
  visible: boolean;
  order: number;
  locked?: boolean;
  row?: number;
  col?: number;
  colSpan?: number;
  rowSpan?: number;
  sizing?: WidgetSizing;
  renderKind?: AddonRenderKind;
  capabilities?: string[];
  dataSources?: string[];
  targetScreens?: string[];
  integration?: WidgetIntegration;
}

export type ConflictStrategy =
  "replace" | "keep_both" | "another_screen" | "cancel";
export type AddItemResult =
  | { status: "added"; item: LayoutItem }
  | { status: "conflict"; item: LayoutItem; screenId: string }
  | { status: "duplicate"; item: LayoutItem }
  | { status: "unsupported_screen" }
  | { status: "cancelled" };

export const getCapabilityFamily = (capabilityPrefix: string) => {
  const separator = capabilityPrefix.indexOf(".");
  return separator < 0
    ? capabilityPrefix
    : capabilityPrefix.slice(0, separator);
};

export const resolveSupportedSize = (
  widget: Pick<CustomizableWidget, "defaultSize" | "supportedSizes">,
  requestedSize: unknown,
): WidgetSize => getWidgetSize(widget, requestedSize);

type LayoutPermissionItem = Pick<LayoutItem, "locked" | "capabilities">;

export const canMoveWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !(widget?.capabilities ?? item?.capabilities ?? []).includes(
    "layout.move.disabled",
  );

export const canResizeWidget = (
  widget:
    | Pick<
        CustomizableWidget,
        "locked" | "capabilities" | "supportedSizes" | "sizing"
      >
    | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  Boolean(widget) &&
  !widget?.locked &&
  !item?.locked &&
  (widget?.supportedSizes.length ?? 0) > 1 &&
  Boolean(widget?.sizing.resizable) &&
  !widget?.capabilities.includes("layout.resize.disabled");

export const canHideWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !(widget?.capabilities ?? item?.capabilities ?? []).includes(
    "layout.hide.disabled",
  );

export const canRemoveWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !(widget?.capabilities ?? item?.capabilities ?? []).includes(
    "layout.remove.disabled",
  );


const createInstanceId = (widgetId: string) =>
  `${widgetId}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 9)}`;

const normalizeOrder = (items: LayoutItem[]) =>
  items.map((item, order) => ({ ...item, order }));

const isLockedItem = (item: LayoutItem) =>
  item.locked ||
  (item.source === "builtin" &&
    getBuiltInWidgets().some(
      (widget) => widget.id === item.widgetId && widget.locked,
    ));

const isSupportedOnScreen = (screenId: string, widget: CustomizableWidget) =>
  widget.targetScreens
    ? widget.targetScreens.includes(screenId)
    : widget.screenId === screenId;

const findPrefixConflict = (
  items: LayoutItem[],
  widget: CustomizableWidget,
) => {
  const prefix = widget.id.split(".")[0];
  const item = items.find(
    (candidate) =>
      candidate.visible &&
      candidate.widgetId.split(".")[0] === prefix,
  );
  return item;
};

const createLayoutItem = (
  widget: CustomizableWidget,
  order: number,
  instanceId = createInstanceId(widget.id),
  size: unknown = widget.defaultSize,
  grid = GRID_RESOLUTIONS.standard,
): LayoutItem => {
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

const defaultLayouts = (resolution: GridResolution = "standard") => {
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

const sanitizeLayoutsForGrid = (
  layouts: Record<string, LayoutItem[]>,
  resolution: GridResolution,
) => {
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

const rescaleLayouts = (
  layouts: Record<string, LayoutItem[]>,
  ratio: number,
  resolution: GridResolution,
) =>
  sanitizeLayoutsForGrid(
    Object.fromEntries(
      Object.entries(layouts).map(([screenId, items]) => [
        screenId,
        items.map((item) => ({
          ...item,
          row: Math.round((item.row ?? 0) * ratio),
          col: Math.round((item.col ?? 0) * ratio),
          colSpan:
            typeof item.colSpan === "number"
              ? Math.round(item.colSpan * ratio)
              : item.colSpan,
          rowSpan:
            typeof item.rowSpan === "number"
              ? Math.round(item.rowSpan * ratio)
              : item.rowSpan,
        })),
      ]),
    ),
    resolution,
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isGridResolution = (value: unknown): value is GridResolution =>
  value === "standard" || value === "highPrecision";

const MAX_DRAFT_HISTORY = 100;

export interface DraftHistoryEntry {
  past: LayoutItem[][];
  future: LayoutItem[][];
}

const cloneLayoutItems = (items: LayoutItem[]): LayoutItem[] =>
  items.map((item) => ({
    ...item,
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

const areLayoutListsEqual = (a: LayoutItem[], b: LayoutItem[]) =>
  JSON.stringify(a) === JSON.stringify(b);

const getWorkingLayouts = (state: CustomizationState) =>
  state.isEditing && state.draftLayouts
    ? state.draftLayouts
    : state.layouts;

const applyWorkingLayouts = (
  state: CustomizationState,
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

export const normalizePersistedLayouts = (
  persistedLayouts: unknown,
  resolution: GridResolution = "standard",
): Record<string, LayoutItem[]> => {
  const grid = getGridDimensions(resolution);
  const layouts: Record<string, LayoutItem[]> = {};
  if (
    !isRecord(persistedLayouts) ||
    Object.keys(persistedLayouts).length === 0
  ) {
    return defaultLayouts(resolution);
  }

  for (const [storedScreen, rawItems] of Object.entries(persistedLayouts)) {
    if (!Array.isArray(rawItems)) continue;
    const screenId = normalizeCustomizationScreen(storedScreen);
    const widgets = getBuiltInWidgets(screenId);
    const nextItems = rawItems.flatMap((rawItem, index) => {
      if (!isRecord(rawItem) || typeof rawItem.widgetId !== "string") {
        return [];
      }
      const oldWidgetId = rawItem.widgetId;
      const widgetId =
        rawItem.source === "builtin"
          ? canonicalizeBuiltinWidgetId(oldWidgetId)
          : oldWidgetId;
      const widget = widgets.find((entry) => entry.id === widgetId);
      if (rawItem.source !== "addon" && !widget) return [];
      const savedTargetScreens = Array.isArray(rawItem.targetScreens)
        ? rawItem.targetScreens
            .filter(
              (target): target is string =>
                typeof target === "string" &&
                /^[A-Za-z0-9_-]+$/.test(target),
            )
            .map(normalizeCustomizationScreen)
        : undefined;
      const targetScreens =
        widget?.targetScreens?.map(normalizeCustomizationScreen) ??
        savedTargetScreens;
      if (targetScreens?.length && !targetScreens.includes(screenId)) {
        return [];
      }

      const source =
        widget?.source ?? (rawItem.source === "addon" ? "addon" : "builtin");
      const size = widget
        ? resolveSupportedSize(widget, rawItem.size)
        : rawItem.size === "compact" ||
            rawItem.size === "half" ||
            rawItem.size === "full"
          ? rawItem.size
          : "full";
      const isLegacy4ColumnSpan =
        rawItem.colSpan === (size === "compact" ? 1 : size === "half" ? 2 : 4);
      const isLegacy9ColumnSpan =
        rawItem.colSpan === (size === "compact" ? 2 : size === "half" ? 5 : 9);
      const isLegacyColumnSpan = isLegacy4ColumnSpan || isLegacy9ColumnSpan;
      const rawSizing = isRecord(rawItem.sizing) ? rawItem.sizing : undefined;
      const rawSupportedSizes = Array.isArray(rawSizing?.supportedSizes)
        ? rawSizing.supportedSizes.filter(
            (value): value is WidgetSize =>
              value === "compact" || value === "half" || value === "full",
          )
        : undefined;
      const rawColumns = isRecord(rawSizing?.columns)
        ? Object.fromEntries(
            Object.entries(rawSizing.columns).filter(
              ([key, value]) =>
                (key === "compact" || key === "half" || key === "full") &&
                typeof value === "number" &&
                Number.isInteger(value) &&
                value >= 1 &&
                value <= grid.columns,
            ),
          )
        : undefined;
      const savedSizing: WidgetSizing | undefined = rawSizing
        ? {
            defaultSize:
              rawSizing.defaultSize === "compact" ||
              rawSizing.defaultSize === "half" ||
              rawSizing.defaultSize === "full"
                ? rawSizing.defaultSize
                : size,
            supportedSizes:
              rawSupportedSizes?.length
                ? rawSupportedSizes
                : [size],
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
          }
        : undefined;
      const integration =
        isRecord(rawItem.integration) &&
        typeof rawItem.integration.component === "string"
          ? {
              component: rawItem.integration.component,
              presentation:
                rawItem.integration.presentation === "floating"
                  ? "floating" as const
                  : "inline" as const,
            }
          : undefined;
      const rawRenderKind = rawItem.renderKind;
      const renderKind =
        rawRenderKind === "action_button" ||
        rawRenderKind === "static_widget" ||
        rawRenderKind === "dynamic_widget" ||
        rawRenderKind === "interactive_screen"
          ? rawRenderKind
          : undefined;
      const stringArray = (value: unknown) =>
        Array.isArray(value)
          ? value.filter((entry): entry is string => typeof entry === "string")
          : undefined;
      return [
        {
          instanceId:
            typeof rawItem.instanceId === "string"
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
          order:
            Number.isInteger(rawItem.order) && (rawItem.order as number) >= 0
              ? (rawItem.order as number)
              : index,
          locked: widget?.locked ?? false,
          row:
            Number.isInteger(rawItem.row) && (rawItem.row as number) >= 0
              ? (rawItem.row as number)
              : undefined,
          col:
            Number.isInteger(rawItem.col) && (rawItem.col as number) >= 0
              ? (rawItem.col as number)
              : undefined,
          colSpan:
            Number.isInteger(rawItem.colSpan) &&
            (rawItem.colSpan as number) > 0 &&
            (rawItem.colSpan as number) <= grid.columns &&
            !isLegacyColumnSpan
              ? (rawItem.colSpan as number)
              : undefined,
          rowSpan:
            Number.isInteger(rawItem.rowSpan) &&
            (rawItem.rowSpan as number) > 0
              ? (rawItem.rowSpan as number)
              : undefined,
          sizing: widget?.sizing ?? savedSizing,
          renderKind: widget?.renderKind ?? renderKind,
          capabilities:
            widget?.capabilities ?? stringArray(rawItem.capabilities) ?? [],
          dataSources:
            widget?.dataSources ?? stringArray(rawItem.dataSources) ?? [],
          targetScreens: targetScreens ?? [screenId],
          integration: widget?.integration ?? integration,
        },
      ];
    });
    const restoredItems =
      nextItems.length === 0 && rawItems.length > 0
        ? createDefaultLayout(screenId, grid)
        : nextItems;
    const existing = layouts[screenId] ?? [];
    const existingInstances = new Set(existing.map((item) => item.instanceId));
    layouts[screenId] = [
      ...existing,
      ...restoredItems.filter((item) => {
        if (existingInstances.has(item.instanceId)) return false;
        existingInstances.add(item.instanceId);
        return true;
      }),
    ];
  }

  for (const { id: screenId } of CUSTOMIZATION_SCREENS) {
    const items = layouts[screenId] ?? createDefaultLayout(screenId, grid);
    for (const widget of getBuiltInWidgets(screenId).filter(
      (entry) => entry.locked,
    )) {
      if (items.some((item) => item.widgetId === widget.id)) continue;
      items.push(
        createLayoutItem(
          widget,
          items.length,
          `${widget.id}:restored`,
          undefined,
          grid,
        ),
      );
    }
    layouts[screenId] = items;
  }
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

export interface CustomizationState {
  layouts: Record<string, LayoutItem[]>;
  gridResolution: GridResolution;
  draftLayouts: Record<string, LayoutItem[]> | null;
  draftHistory: Record<string, DraftHistoryEntry>;
  measuredSpans: Record<string, Record<string, GridSpan>>;
  isEditing: boolean;
  beginEditing: () => void;
  cancelEditing: () => void;
  undoDraft: (screenId: string) => void;
  redoDraft: (screenId: string) => void;
  sanitizeDraftLayouts: () => void;
  saveEditing: () => void;
  setGridResolution: (resolution: GridResolution) => void;
  setMeasuredItemSpan: (
    screenId: string,
    instanceId: string,
    span: GridSpan,
  ) => void;
  resetDraftScreen: (screenId: string) => void;
  moveGridItem: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
    widget?: CustomizableWidget,
  ) => boolean;
  applyGridMove: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
    pushedItems: GridPushPlacement[],
    span?: GridSpan,
    widget?: CustomizableWidget,
  ) => boolean;
  resizeGridItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ) => boolean;
  addItem: (
    screenId: string,
    widget: CustomizableWidget,
    placement?: {
      order?: number;
      size?: unknown;
      instanceId?: string;
      row?: number;
      col?: number;
      checkPrefixConflict?: boolean;
    },
  ) => AddItemResult;
  resolveConflictAndAdd: (
    screenId: string,
    widget: CustomizableWidget,
    strategy: ConflictStrategy,
    conflictInstanceId?: string,
    targetScreen?: string,
  ) => AddItemResult;
  replaceItem: (
    screenId: string,
    instanceId: string,
    widget: CustomizableWidget,
  ) => AddItemResult;
  rollbackReplacement: (
    screenId: string,
    replacementInstanceId: string,
    originalItem: LayoutItem,
  ) => void;
  removeItem: (screenId: string, instanceId: string) => void;
  removeAddonFromLayouts: (widgetId: string) => void;
  moveItem: (screenId: string, instanceId: string, order: number) => void;
  resizeItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ) => void;
  toggleVisibility: (screenId: string, instanceId: string) => void;
  resetScreenToDefault: (screenId: string) => void;
  resetAllLayouts: () => void;
}

export const createCustomizationStore = () =>
  create<CustomizationState>()(
    persist(
      (set, get) => ({
        layouts: defaultLayouts(),
        gridResolution: "standard",
        draftLayouts: null,
        draftHistory: {},
        measuredSpans: {},
        isEditing: false,
        beginEditing: () =>
          set((state) => ({
            isEditing: true,
            draftHistory: {},
            measuredSpans: {},
            draftLayouts: Object.fromEntries(
              Object.entries(state.layouts).map(([screenId, items]) => [
                screenId,
                cloneLayoutItems(items),
              ]),
            ),
          })),
        cancelEditing: () =>
          set({
            isEditing: false,
            draftLayouts: null,
            draftHistory: {},
            measuredSpans: {},
          }),
        undoDraft: (screenId) =>
          set((state) => {
            if (!state.isEditing) return state;
            const history = state.draftHistory[screenId];
            if (!history || history.past.length === 0) return state;
            const previousLayouts = state.draftLayouts ?? state.layouts;
            const currentItems = previousLayouts[screenId] ?? [];
            const restoredItems = cloneLayoutItems(
              history.past[history.past.length - 1],
            );
            const nextMeasured = { ...state.measuredSpans };
            delete nextMeasured[screenId];
            return {
              measuredSpans: nextMeasured,
              draftLayouts: {
                ...previousLayouts,
                [screenId]: restoredItems,
              },
              draftHistory: {
                ...state.draftHistory,
                [screenId]: {
                  past: history.past.slice(0, -1),
                  future: [...history.future, cloneLayoutItems(currentItems)],
                },
              },
            };
          }),
        redoDraft: (screenId) =>
          set((state) => {
            if (!state.isEditing) return state;
            const history = state.draftHistory[screenId];
            if (!history || history.future.length === 0) return state;
            const previousLayouts = state.draftLayouts ?? state.layouts;
            const currentItems = previousLayouts[screenId] ?? [];
            const restoredItems = cloneLayoutItems(
              history.future[history.future.length - 1],
            );
            const nextMeasured = { ...state.measuredSpans };
            delete nextMeasured[screenId];
            return {
              measuredSpans: nextMeasured,
              draftLayouts: {
                ...previousLayouts,
                [screenId]: restoredItems,
              },
              draftHistory: {
                ...state.draftHistory,
                [screenId]: {
                  past: [...history.past, cloneLayoutItems(currentItems)].slice(
                    -MAX_DRAFT_HISTORY,
                  ),
                  future: history.future.slice(0, -1),
                },
              },
            };
          }),
        sanitizeDraftLayouts: () =>
          set((state) =>
            state.draftLayouts
              ? {
                  draftLayouts: sanitizeLayoutsForGrid(
                    state.draftLayouts,
                    state.gridResolution,
                  ),
                }
              : state,
          ),
        saveEditing: () =>
          set((state) => {
            const sanitized = state.draftLayouts
              ? sanitizeLayoutsForGrid(state.draftLayouts, state.gridResolution)
              : null;
            return sanitized
              ? {
                  layouts: sanitized,
                  draftLayouts: null,
                  draftHistory: {},
                  measuredSpans: {},
                  isEditing: false,
                }
              : {
                  draftLayouts: null,
                  draftHistory: {},
                  measuredSpans: {},
                  isEditing: false,
                };
          }),
        setGridResolution: (resolution) =>
          set((state) => {
            if (state.gridResolution === resolution) return state;
            const currentGrid = getGridDimensions(state.gridResolution);
            const nextGrid = getGridDimensions(resolution);
            const ratio = nextGrid.columns / currentGrid.columns;
            const layouts = rescaleLayouts(state.layouts, ratio, resolution);
            return {
              gridResolution: resolution,
              layouts,
              measuredSpans: {},
              draftHistory: state.draftLayouts ? {} : state.draftHistory,
              draftLayouts: state.draftLayouts
                ? rescaleLayouts(state.draftLayouts, ratio, resolution)
                : null,
            };
          }),
        setMeasuredItemSpan: (screenId, instanceId, span) =>
          set((state) => {
            const grid = getGridDimensions(state.gridResolution);
            const nextSpan: GridSpan = {
              colSpan: Math.min(grid.columns, Math.max(1, Math.round(span.colSpan))),
              rowSpan: Math.min(grid.rows, Math.max(1, Math.round(span.rowSpan))),
            };
            const screenMeasured = state.measuredSpans[screenId];
            const prev = screenMeasured?.[instanceId];
            if (
              prev &&
              prev.colSpan === nextSpan.colSpan &&
              prev.rowSpan === nextSpan.rowSpan
            ) {
              return state;
            }
            return {
              measuredSpans: {
                ...state.measuredSpans,
                [screenId]: {
                  ...(screenMeasured ?? {}),
                  [instanceId]: nextSpan,
                },
              },
            };
          }),
        resetDraftScreen: (screenId) =>
          set((state) => {
            if (!state.isEditing) return state;
            const grid = getGridDimensions(state.gridResolution);
            const defaultItems = normalizeGridLayout(
              createDefaultLayout(screenId, grid),
              new Map(
                getBuiltInWidgets(screenId).map((widget) => [
                  widget.id,
                  widget,
                ]),
              ),
              grid,
            );
            const previousLayouts = getWorkingLayouts(state);
            if (
              areLayoutListsEqual(previousLayouts[screenId] ?? [], defaultItems)
            ) {
              return state;
            }
            const nextMeasured = { ...state.measuredSpans };
            delete nextMeasured[screenId];
            return {
              measuredSpans: nextMeasured,
              ...applyWorkingLayouts(state, {
                ...previousLayouts,
                [screenId]: defaultItems,
              }),
            };
          }),
        addItem: (screenId, widget, placement) => {
          if (!isSupportedOnScreen(screenId, widget)) {
            return { status: "unsupported_screen" };
          }
          const state = get();
          const workingLayouts = getWorkingLayouts(state);
          const current = workingLayouts[screenId] ?? [];
          const conflict =
            placement?.checkPrefixConflict === false
              ? undefined
              : findPrefixConflict(current, widget);
          if (conflict) return { status: "conflict", item: conflict, screenId };

          const requestedOrder = placement?.order;
          const item = createLayoutItem(
            widget,
            Number.isInteger(requestedOrder) && (requestedOrder ?? -1) >= 0
              ? requestedOrder!
              : current.length,
            placement?.instanceId,
            placement?.size,
            getGridDimensions(state.gridResolution),
          );
          if (
            typeof placement?.row === "number" &&
            Number.isInteger(placement.row) &&
            placement.row >= 0
          ) {
            item.row = placement.row;
          }
          if (
            typeof placement?.col === "number" &&
            Number.isInteger(placement.col) &&
            placement.col >= 0
          ) {
            item.col = placement.col;
          }
          const normalized = normalizeGridLayout(
            [...current, item],
            new Map(
              getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
            ),
            getGridDimensions(state.gridResolution),
          );
          set((state) => ({
            ...applyWorkingLayouts(state, {
              ...getWorkingLayouts(state),
              [screenId]: normalized,
            }),
          }));
          return {
            status: "added",
            item:
              normalized.find((entry) => entry.instanceId === item.instanceId) ??
              item,
          };
        },
        resolveConflictAndAdd: (
          screenId,
          widget,
          strategy,
          conflictInstanceId,
          targetScreen,
        ) => {
          if (strategy === "cancel") return { status: "cancelled" };
          if (strategy === "replace") {
            const workingLayouts = getWorkingLayouts(get());
            const current = workingLayouts[screenId] ?? [];
            const conflict =
              current.find(
                (item) =>
                  item.instanceId === conflictInstanceId && item.visible,
              ) ?? findPrefixConflict(current, widget);
            if (!conflict) return get().addItem(screenId, widget);
            return get().replaceItem(
              screenId,
              conflict.instanceId,
              widget,
            );
          }
          const destination =
            strategy === "another_screen" ? targetScreen : screenId;
          if (!destination || !isSupportedOnScreen(destination, widget)) {
            return { status: "unsupported_screen" };
          }
          const workingLayouts = getWorkingLayouts(get());
          const current = workingLayouts[destination] ?? [];
          const state = get();
          const item = createLayoutItem(
            widget,
            current.length,
            undefined,
            undefined,
            getGridDimensions(state.gridResolution),
          );
          const normalized = normalizeGridLayout(
            [...current, item],
            new Map(
              getBuiltInWidgets(destination).map((entry) => [entry.id, entry]),
            ),
            getGridDimensions(state.gridResolution),
          );
          set((state) => ({
            ...applyWorkingLayouts(state, {
              ...getWorkingLayouts(state),
              [destination]: normalized,
            }),
          }));
          return {
            status: "added",
            item:
              normalized.find((entry) => entry.instanceId === item.instanceId) ??
              item,
          };
        },
        replaceItem: (screenId, instanceId, widget) => {
          const workingLayouts = getWorkingLayouts(get());
          const current = workingLayouts[screenId] ?? [];
          const index = current.findIndex(
            (item) => item.instanceId === instanceId,
          );
          if (index < 0) return { status: "cancelled" };
          const existing = current[index];
          if (!isSupportedOnScreen(screenId, widget)) {
            return { status: "unsupported_screen" };
          }
          const existingWidget = getBuiltInWidgets(screenId).find(
            (entry) => entry.id === existing.widgetId,
          );
          if (
            isLockedItem(existing) ||
            !canRemoveWidget(existingWidget, existing) ||
            (widget.locked && widget.id !== existing.widgetId)
          ) {
            return { status: "duplicate", item: existing };
          }
          const state = get();
          const grid = getGridDimensions(state.gridResolution);
          const item = createLayoutItem(
            widget,
            existing.order,
            createInstanceId(widget.id),
            existing.size,
            grid,
          );
          item.row = existing.row ?? 0;
          item.col = existing.col ?? 0;
          item.visible = true;
          const span = getLayoutItemGridSpan(item, widget, grid);
          const position = snapToGridPosition(item.row, item.col, span, grid);
          const occupied: GridCell[] = current
            .filter((entry) => entry.instanceId !== instanceId && entry.visible)
            .map((entry) => {
              const entrySpan = getLayoutItemGridSpan(entry, undefined, grid);
              return {
                row: entry.row ?? 0,
                col: entry.col ?? 0,
                ...entrySpan,
              };
            });
          const candidate: GridCell = { ...position, ...span };
          if (
            !isGridPositionValid(position, span, grid) ||
            occupied.some((entry) => gridItemsOverlap(candidate, entry))
          ) {
            const available = findFirstAvailableGridSlot(span, occupied, grid);
            item.row = available.row;
            item.col = available.col;
          } else {
            item.row = position.row;
            item.col = position.col;
          }
          item.colSpan = span.colSpan;
          item.rowSpan = span.rowSpan;
          const updated = current.map((entry, currentIndex) =>
            currentIndex === index ? item : entry,
          );
          const normalized = normalizeGridLayout(
            normalizeOrder(updated),
            new Map(
              getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
            ),
            grid,
          );
          set((state) => ({
            ...applyWorkingLayouts(state, {
              ...getWorkingLayouts(state),
              [screenId]: normalized,
            }),
          }));
          return {
            status: "added",
            item:
              normalized.find((entry) => entry.instanceId === item.instanceId) ??
              item,
          };
        },
        rollbackReplacement: (screenId, replacementInstanceId, originalItem) =>
          set((state) => {
            const working = getWorkingLayouts(state);
            const current = (working[screenId] ?? []).filter(
              (item) => item.instanceId !== replacementInstanceId,
            );
            if (
              !current.some(
                (item) => item.instanceId === originalItem.instanceId,
              )
            ) {
              current.push(originalItem);
            }
            return applyWorkingLayouts(state, {
              ...working,
              [screenId]: normalizeOrder(
                current.sort((left, right) => left.order - right.order),
              ),
            });
          }),
        removeItem: (screenId, instanceId) =>
          set((state) => {
            const working = getWorkingLayouts(state);
            const current = working[screenId] ?? [];
            const item = current.find(
              (entry) => entry.instanceId === instanceId,
            );
            const widget = item
              ? getBuiltInWidgets(screenId).find(
                  (entry) => entry.id === item.widgetId,
                )
              : undefined;
            if (
              !item ||
              isLockedItem(item) ||
              !canRemoveWidget(widget, item)
            ) {
              return state;
            }
            return applyWorkingLayouts(state, {
              ...working,
              [screenId]: normalizeOrder(
                current.filter((entry) => entry.instanceId !== instanceId),
              ),
            });
          }),
        removeAddonFromLayouts: (widgetId) =>
          set((state) => {
            const removeFromLayouts = (
              layouts: Record<string, LayoutItem[]>,
            ) =>
              Object.fromEntries(
                Object.entries(layouts).map(([screenId, items]) => [
                  screenId,
                  items.filter(
                    (item) =>
                      item.source !== "addon" || item.widgetId !== widgetId,
                  ),
                ]),
              );
            return {
              layouts: removeFromLayouts(state.layouts),
              draftLayouts: state.draftLayouts
                ? removeFromLayouts(state.draftLayouts)
                : null,
            };
          }),
        moveItem: (screenId, instanceId, order) =>
          set((state) => {
            const working = getWorkingLayouts(state);
            const current = [...(working[screenId] ?? [])].sort(
              (left, right) => left.order - right.order,
            );
            const oldIndex = current.findIndex(
              (item) => item.instanceId === instanceId,
            );
            if (oldIndex < 0 || !Number.isInteger(order)) return state;
            const movingItem = current[oldIndex];
            const widget = getBuiltInWidgets(screenId).find(
              (entry) => entry.id === movingItem.widgetId,
            );
            if (!canMoveWidget(widget, movingItem)) return state;
            const [item] = current.splice(oldIndex, 1);
            current.splice(
              Math.max(0, Math.min(order, current.length)),
              0,
              item,
            );
            return applyWorkingLayouts(state, {
              ...working,
              [screenId]: normalizeGridLayout(
                normalizeOrder(current),
                new Map(
                  getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
                ),
                getGridDimensions(state.gridResolution),
              ),
            });
          }),
        resizeItem: (screenId, instanceId, size, widget) => {
          get().resizeGridItem(screenId, instanceId, size, widget);
        },
        toggleVisibility: (screenId, instanceId) =>
          set((state) => {
            const working = getWorkingLayouts(state);
            const items = working[screenId] ?? [];
            const target = items.find((item) => item.instanceId === instanceId);
            if (!target || isLockedItem(target)) return state;
            const widget = getBuiltInWidgets(screenId).find(
              (entry) => entry.id === target.widgetId,
            );
            if (!canHideWidget(widget, target)) return state;
            const updated = items.map((item) =>
              item.instanceId === instanceId
                ? { ...item, visible: !item.visible }
                : item,
            );
            const widgetMap = new Map(
              getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
            );
            return applyWorkingLayouts(state, {
              ...working,
              [screenId]: normalizeGridLayout(
                updated,
                widgetMap,
                getGridDimensions(state.gridResolution),
              ),
            });
          }),
        resetScreenToDefault: (screenId) =>
          set((state) => {
            const nextMeasured = { ...state.measuredSpans };
            delete nextMeasured[screenId];
            return {
              measuredSpans: nextMeasured,
              ...applyWorkingLayouts(state, {
                ...getWorkingLayouts(state),
                [screenId]: normalizeGridLayout(
                  createDefaultLayout(
                    screenId,
                    getGridDimensions(state.gridResolution),
                  ),
                  new Map(
                    getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
                  ),
                  getGridDimensions(state.gridResolution),
                ),
              }),
            };
          }),
        moveGridItem: (screenId, instanceId, row, col, widget) =>
          get().isEditing
            ? (() => {
                let moved = false;
                set((state) => {
                  const working = getWorkingLayouts(state);
                  const items = working[screenId] ?? [];
                  const item = items.find((entry) => entry.instanceId === instanceId);
                  if (
                    !item ||
                    !canMoveWidget(widget, item) ||
                    (widget && !isSupportedOnScreen(screenId, widget))
                  ) {
                    return state;
                  }
                  const grid = getGridDimensions(state.gridResolution);
                  const screenMeasured = state.measuredSpans[screenId] ?? {};
                  const span = getEffectiveItemGridSpan(
                    item,
                    widget,
                    grid,
                    screenMeasured[item.instanceId],
                  );
                  const snapped = snapToGridPosition(row, col, span, grid);
                  const occupied = items
                    .filter((entry) => entry.instanceId !== instanceId)
                    .filter((entry) => entry.visible)
                    .map((entry) => ({
                      instanceId: entry.instanceId,
                      row: entry.row ?? 0,
                      col: entry.col ?? 0,
                      ...getEffectiveItemGridSpan(
                        entry,
                        undefined,
                        grid,
                        screenMeasured[entry.instanceId],
                      ),
                    }));
                  const { position, pushedItems } = resolveGridDropWithPush(
                    snapped.row,
                    snapped.col,
                    span,
                    occupied,
                    instanceId,
                    grid,
                  );
                  const pushedPositions = new Map(
                    pushedItems.map((pushed) => [
                      pushed.instanceId,
                      pushed,
                    ]),
                  );
                  const updated = items.map((entry) => {
                    if (entry.instanceId === instanceId) {
                      return {
                        ...entry,
                        row: position.row,
                        col: position.col,
                        colSpan: span.colSpan,
                        rowSpan: span.rowSpan,
                      };
                    }
                    const pushedPosition = pushedPositions.get(
                      entry.instanceId,
                    );
                    return pushedPosition
                      ? { ...entry, row: pushedPosition.row }
                      : entry;
                  });
                  if (
                    updated.every(
                      (entry, index) =>
                        entry.row === items[index].row &&
                        entry.col === items[index].col,
                    )
                  ) {
                    moved = true;
                    return state;
                  }
                  moved = true;
                  return applyWorkingLayouts(state, {
                    ...working,
                    [screenId]: updated,
                  });
                });
                return moved;
              })()
            : false,
        applyGridMove: (
          screenId,
          instanceId,
          row,
          col,
          pushedItems,
          span,
          widget,
        ) =>
          get().isEditing
            ? (() => {
                let moved = false;
                set((state) => {
                  const working = getWorkingLayouts(state);
                  const items = working[screenId] ?? [];
                  const item = items.find(
                    (entry) => entry.instanceId === instanceId,
                  );
                  if (
                    !item ||
                    !canMoveWidget(widget, item) ||
                    (widget && !isSupportedOnScreen(screenId, widget))
                  ) {
                    return state;
                  }
                  const grid = getGridDimensions(state.gridResolution);
                  const screenMeasured = state.measuredSpans[screenId] ?? {};
                  const resolvedSpan =
                    span ??
                    getEffectiveItemGridSpan(
                      item,
                      widget,
                      grid,
                      screenMeasured[item.instanceId],
                    );
                  const snapped = snapToGridPosition(
                    row,
                    col,
                    {
                      colSpan: Math.min(
                        grid.columns,
                        Math.max(1, Math.round(resolvedSpan.colSpan)),
                      ),
                      rowSpan: Math.min(
                        grid.rows,
                        Math.max(1, Math.round(resolvedSpan.rowSpan)),
                      ),
                    },
                    grid,
                  );
                  const pushedPositions = new Map(
                    pushedItems.map((pushed) => [pushed.instanceId, pushed]),
                  );
                  const updated = items.map((entry) => {
                    if (entry.instanceId === instanceId) {
                      return {
                        ...entry,
                        row: snapped.row,
                        col: snapped.col,
                        colSpan: resolvedSpan.colSpan,
                        rowSpan: resolvedSpan.rowSpan,
                      };
                    }
                    const pushed = pushedPositions.get(entry.instanceId);
                    return pushed
                      ? {
                          ...entry,
                          row: Math.max(0, Math.round(pushed.row)),
                          col: Math.max(0, Math.round(pushed.col)),
                        }
                      : entry;
                  });
                  moved = true;
                  if (
                    updated.every(
                      (entry, index) =>
                        entry.row === items[index].row &&
                        entry.col === items[index].col &&
                        entry.colSpan === items[index].colSpan &&
                        entry.rowSpan === items[index].rowSpan,
                    )
                  ) {
                    return state;
                  }
                  return applyWorkingLayouts(state, {
                    ...working,
                    [screenId]: updated,
                  });
                });
                return moved;
              })()
            : false,
        resizeGridItem: (screenId, instanceId, size, widget) => {
          if (!canResizeWidget(widget)) return false;
          if (!widget.supportedSizes.includes(size)) return false;
          let resized = false;
          set((state) => {
            const working = getWorkingLayouts(state);
            const items = working[screenId] ?? [];
            const item = items.find((entry) => entry.instanceId === instanceId);
            if (!item || isLockedItem(item)) return state;
            const resolvedSize = resolveSupportedSize(widget, size);
            const grid = getGridDimensions(state.gridResolution);
            const span = getLayoutItemGridSpan(
              {
                ...item,
                size: resolvedSize,
                colSpan: undefined,
                rowSpan: undefined,
              },
              widget,
              grid,
            );
            const row = item.row ?? 0;
            const col = item.col ?? 0;
            const snapped = snapToGridPosition(row, col, span, grid);
            const candidate: GridCell = { ...snapped, ...span };
            const screenMeasured = state.measuredSpans[screenId] ?? {};
            const collision = items
              .filter((entry) => entry.instanceId !== instanceId && entry.visible)
              .some((entry) =>
                gridItemsOverlap(candidate, {
                  row: entry.row ?? 0,
                  col: entry.col ?? 0,
                  ...getEffectiveItemGridSpan(
                    entry,
                    undefined,
                    grid,
                    screenMeasured[entry.instanceId],
                  ),
                }),
              );
            if (collision) return state;
            if (
              item.size === resolvedSize &&
              (item.row ?? 0) === snapped.row &&
              (item.col ?? 0) === snapped.col &&
              item.colSpan === span.colSpan &&
              item.rowSpan === span.rowSpan
            ) {
              return state;
            }
            resized = true;
            const nextScreenMeasured = { ...screenMeasured };
            delete nextScreenMeasured[instanceId];
            return {
              measuredSpans: {
                ...state.measuredSpans,
                [screenId]: nextScreenMeasured,
              },
              ...applyWorkingLayouts(state, {
                ...working,
                [screenId]: items.map((entry) =>
                  entry.instanceId === instanceId
                    ? {
                        ...entry,
                        size: resolvedSize,
                        row: snapped.row,
                        col: snapped.col,
                        colSpan: span.colSpan,
                        rowSpan: span.rowSpan,
                      }
                    : entry,
                ),
              }),
            };
          });
          return resized;
        },
        resetAllLayouts: () =>
          set((state) => ({
            layouts: defaultLayouts(state.gridResolution),
            measuredSpans: {},
          })),
      }),
      {
        name: "customization-layouts",
        version: 3,
        storage: createJSONStorage(() => ({
          getItem: () => Storage.getItem("CUSTOMIZATION_LAYOUTS") ?? null,
          setItem: (_name, value) =>
            Storage.setItem("CUSTOMIZATION_LAYOUTS", value),
          removeItem: () => Storage.removeItem("CUSTOMIZATION_LAYOUTS"),
        })),
        migrate: (persistedState, version) => {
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
          const scale = getGridScale(grid);
          const homeWidgets = getBuiltInWidgets("home");
          let nextHome = rawHome;

          if (version < 2) {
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
            const missingShortcuts: CustomizableWidget[] = [];
            for (const widget of [mealHistoryWidget, addonStoreWidget]) {
              if (widget && !existingIds.has(widget.id)) {
                missingShortcuts.push(widget);
              }
            }
            if (missingShortcuts.length > 0) {
              const rowShift = 2 * scale;
              const hasRowZeroConflict = nextHome.some(
                (entry) =>
                  isRecord(entry) &&
                  entry.visible !== false &&
                  (typeof entry.row !== "number" || entry.row < rowShift),
              );
              const shiftedHome = nextHome.map((entry, index) =>
                isRecord(entry)
                  ? {
                      ...entry,
                      row:
                        (typeof entry.row === "number" ? entry.row : index) +
                        (hasRowZeroConflict ? rowShift : 0),
                      order:
                        (typeof entry.order === "number"
                          ? entry.order
                          : index) + missingShortcuts.length,
                    }
                  : entry,
              );
              const prepended = missingShortcuts.map((widget, index) => {
                const base = createLayoutItem(
                  widget,
                  index,
                  `${widget.id}:default`,
                  widget.defaultSize,
                  grid,
                );
                const isTrailing = widget.id === "addons_store.shortcut";
                return {
                  ...base,
                  row: 0,
                  col: isTrailing
                    ? Math.max(0, grid.columns - (base.colSpan ?? 2))
                    : 0,
                };
              });
              nextHome = [...prepended, ...shiftedHome];
            }
          }

          if (version < 3) {
            const micWidget = homeWidgets.find(
              (widget) => widget.id === "voice_input.floating_mic",
            );
            const micSpan = micWidget
              ? getWidgetGridSpan(micWidget.defaultSize, micWidget.sizing, grid)
              : null;
            if (micSpan) {
              nextHome = nextHome.map((entry) => {
                if (
                  !isRecord(entry) ||
                  canonicalizeBuiltinWidgetId(String(entry.widgetId ?? "")) !==
                    "voice_input.floating_mic"
                ) {
                  return entry;
                }
                const wasSingleRow =
                  entry.rowSpan === undefined || entry.rowSpan === 1;
                return {
                  ...entry,
                  ...(wasSingleRow ? { rowSpan: micSpan.rowSpan } : null),
                  ...(wasSingleRow && entry.col === 0
                    ? { col: Math.max(0, grid.columns - micSpan.colSpan) }
                    : null),
                };
              });
            }
          }

          return {
            ...persistedState,
            layouts: {
              ...persistedState.layouts,
              home: nextHome,
            },
          } as Partial<CustomizationState>;
        },
        merge: (persistedState, currentState) => {
          if (!isRecord(persistedState)) return currentState;
          const gridResolution = isGridResolution(persistedState.gridResolution)
            ? persistedState.gridResolution
            : "standard";
          return {
            ...currentState,
            gridResolution,
            layouts: normalizePersistedLayouts(
              persistedState.layouts,
              gridResolution,
            ),
          };
        },
        partialize: (state) =>
          ({
            layouts: state.layouts,
            gridResolution: state.gridResolution,
          }) as CustomizationState,
      },
    ),
  );

export const useCustomizationStore = createCustomizationStore();
export const canWidgetBeRemoved = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean => canWidgetBeRemoved(widget, item);


