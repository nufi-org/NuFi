import {
  createDefaultLayout,
  getBuiltInWidgets,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  findFirstAvailableGridSlot,
  getEffectiveItemGridSpan,
  getGridDimensions,
  getLayoutItemGridSpan,
  gridItemsOverlap,
  isGridPositionValid,
  normalizeGridLayout,
  resolveGridDropWithPush,
  snapToGridPosition,
  type GridCell,
  type GridPushPlacement,
  type GridResolution,
  type GridSpan,
} from "@/src/utils/layoutGrid";
import {
  cloneLayoutItems,
  createInstanceId,
  createLayoutItem,
  defaultLayouts,
} from "./layoutItems";
import {
  MAX_DRAFT_HISTORY,
  applyWorkingLayouts,
  areLayoutListsEqual,
  getWorkingLayouts,
  normalizeOrder,
  rescaleLayouts,
  sanitizeLayoutsForGrid,
} from "./layoutNormalization";
import type {
  AddItemResult,
  ConflictStrategy,
  CustomizationState,
  LayoutItem,
  WidgetSize,
} from "./types";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  findPrefixConflict,
  isLockedItem,
  isSupportedOnScreen,
  resolveSupportedSize,
} from "./widgetCapabilities";

type StoreSet = (
  partial:
    | Partial<CustomizationState>
    | ((state: CustomizationState) => Partial<CustomizationState> | CustomizationState),
) => void;

type StoreGet = () => CustomizationState;

const buildBuiltInWidgetMap = (screenId: string) =>
  new Map(getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]));

export const createCustomizationActions = (
  set: StoreSet,
  get: StoreGet,
): Omit<
  CustomizationState,
  | "layouts"
  | "gridResolution"
  | "draftLayouts"
  | "draftHistory"
  | "measuredSpans"
  | "isEditing"
> => ({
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

  setGridResolution: (resolution: GridResolution) =>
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

  setMeasuredItemSpan: (screenId: string, instanceId: string, span: GridSpan) =>
    set((state) => {
      const grid = getGridDimensions(state.gridResolution);
      const rawColSpan = Number.isFinite(span.colSpan) ? span.colSpan : 1;
      const rawRowSpan = Number.isFinite(span.rowSpan) ? span.rowSpan : 1;
      const nextSpan: GridSpan = {
        colSpan: Math.min(grid.columns, Math.max(1, Math.round(rawColSpan))),
        rowSpan: Math.min(grid.rows, Math.max(1, Math.round(rawRowSpan))),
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

  resetDraftScreen: (screenId: string) =>
    set((state) => {
      if (!state.isEditing) return state;
      const grid = getGridDimensions(state.gridResolution);
      const defaultItems = normalizeGridLayout(
        createDefaultLayout(screenId, grid),
        buildBuiltInWidgetMap(screenId),
        grid,
      );
      const previousLayouts = getWorkingLayouts(state);
      if (areLayoutListsEqual(previousLayouts[screenId] ?? [], defaultItems)) {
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
    const item = createLayoutItem({
      widget,
      order:
        typeof requestedOrder === "number" &&
        Number.isInteger(requestedOrder) &&
        requestedOrder >= 0
          ? requestedOrder
          : current.length,
      instanceId: placement?.instanceId,
      size: placement?.size,
      grid: getGridDimensions(state.gridResolution),
    });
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
      buildBuiltInWidgetMap(screenId),
      getGridDimensions(state.gridResolution),
    );
    set((latestState) =>
      applyWorkingLayouts(latestState, {
        ...getWorkingLayouts(latestState),
        [screenId]: normalized,
      }),
    );
    return {
      status: "added",
      item:
        normalized.find((entry) => entry.instanceId === item.instanceId) ??
        item,
    };
  },

  resolveConflictAndAdd: (
    screenId: string,
    widget: CustomizableWidget,
    strategy: ConflictStrategy,
    conflictInstanceId?: string,
    targetScreen?: string,
  ): AddItemResult => {
    if (strategy === "cancel") return { status: "cancelled" };
    if (strategy === "replace") {
      const workingLayouts = getWorkingLayouts(get());
      const current = workingLayouts[screenId] ?? [];
      const conflict =
        current.find(
          (item) => item.instanceId === conflictInstanceId && item.visible,
        ) ?? findPrefixConflict(current, widget);
      if (!conflict) return get().addItem(screenId, widget);
      return get().replaceItem(screenId, conflict.instanceId, widget);
    }
    const destination =
      strategy === "another_screen" ? targetScreen : screenId;
    if (!destination || !isSupportedOnScreen(destination, widget)) {
      return { status: "unsupported_screen" };
    }
    const state = get();
    const workingLayouts = getWorkingLayouts(state);
    const current = workingLayouts[destination] ?? [];
    const item = createLayoutItem({
      widget,
      order: current.length,
      grid: getGridDimensions(state.gridResolution),
    });
    const normalized = normalizeGridLayout(
      [...current, item],
      buildBuiltInWidgetMap(destination),
      getGridDimensions(state.gridResolution),
    );
    set((latestState) =>
      applyWorkingLayouts(latestState, {
        ...getWorkingLayouts(latestState),
        [destination]: normalized,
      }),
    );
    return {
      status: "added",
      item:
        normalized.find((entry) => entry.instanceId === item.instanceId) ??
        item,
    };
  },

  replaceItem: (screenId, instanceId, widget) => {
    const state = get();
    const workingLayouts = getWorkingLayouts(state);
    const current = workingLayouts[screenId] ?? [];
    const index = current.findIndex((item) => item.instanceId === instanceId);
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

    const grid = getGridDimensions(state.gridResolution);
    const item = createLayoutItem({
      widget,
      order: existing.order,
      instanceId: createInstanceId(widget.id),
      size: existing.size,
      grid,
    });
    item.row = existing.row ?? 0;
    item.col = existing.col ?? 0;
    item.visible = true;

    const span = getLayoutItemGridSpan(item, widget, grid);
    const position = snapToGridPosition(item.row, item.col, span, grid);
    const occupied: GridCell[] = current
      .filter((entry) => entry.instanceId !== instanceId && entry.visible)
      .map((entry) => ({
        row: entry.row ?? 0,
        col: entry.col ?? 0,
        ...getLayoutItemGridSpan(entry, undefined, grid),
      }));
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
      buildBuiltInWidgetMap(screenId),
      grid,
    );
    set((latestState) =>
      applyWorkingLayouts(latestState, {
        ...getWorkingLayouts(latestState),
        [screenId]: normalized,
      }),
    );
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
      if (!current.some((item) => item.instanceId === originalItem.instanceId)) {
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
      const item = current.find((entry) => entry.instanceId === instanceId);
      const widget = item
        ? getBuiltInWidgets(screenId).find(
            (entry) => entry.id === item.widgetId,
          )
        : undefined;
      if (!item || isLockedItem(item) || !canRemoveWidget(widget, item)) {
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
      const removeFromLayouts = (layouts: Record<string, LayoutItem[]>) =>
        Object.fromEntries(
          Object.entries(layouts).map(([screenId, items]) => [
            screenId,
            items.filter(
              (item) => item.source !== "addon" || item.widgetId !== widgetId,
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
          buildBuiltInWidgetMap(screenId),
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
      return applyWorkingLayouts(state, {
        ...working,
        [screenId]: normalizeGridLayout(
          updated,
          buildBuiltInWidgetMap(screenId),
          getGridDimensions(state.gridResolution),
        ),
      });
    }),

  resetScreenToDefault: (screenId) =>
    set((state) => {
      const nextMeasured = { ...state.measuredSpans };
      delete nextMeasured[screenId];
      const grid = getGridDimensions(state.gridResolution);
      return {
        measuredSpans: nextMeasured,
        ...applyWorkingLayouts(state, {
          ...getWorkingLayouts(state),
          [screenId]: normalizeGridLayout(
            createDefaultLayout(screenId, grid),
            buildBuiltInWidgetMap(screenId),
            grid,
          ),
        }),
      };
    }),

  moveGridItem: (screenId, instanceId, row, col, widget) => {
    if (!get().isEditing) return false;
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
        .filter((entry) => entry.instanceId !== instanceId && entry.visible)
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
        pushedItems.map((pushed) => [pushed.instanceId, pushed]),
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
        const pushedPosition = pushedPositions.get(entry.instanceId);
        return pushedPosition ? { ...entry, row: pushedPosition.row } : entry;
      });
      if (
        updated.every(
          (entry, index) =>
            entry.row === items[index].row && entry.col === items[index].col,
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
  },

  applyGridMove: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
    pushedItems: GridPushPlacement[],
    span?: GridSpan,
    widget?: CustomizableWidget,
  ) => {
    if (!get().isEditing) return false;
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
              row: Number.isFinite(pushed.row)
                ? Math.max(0, Math.round(pushed.row))
                : (entry.row ?? 0),
              col: Number.isFinite(pushed.col)
                ? Math.max(0, Math.round(pushed.col))
                : (entry.col ?? 0),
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
  },

  resizeGridItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ) => {
    if (!canResizeWidget(widget)) return false;
    if (!widget.supportedSizes.includes(size)) return false;
    let resized = false;
    set((state) => {
      const working = getWorkingLayouts(state);
      const items = working[screenId] ?? [];
      const item = items.find((entry) => entry.instanceId === instanceId);
      if (!item || isLockedItem(item) || !canResizeWidget(widget, item)) {
        return state;
      }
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
      const snapped = snapToGridPosition(item.row ?? 0, item.col ?? 0, span, grid);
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
});
