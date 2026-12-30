import {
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
  type GridDimensions,
  type GridPushPlacement,
  type GridResolution,
  type GridSpan,
} from "@/src/utils/layoutGrid";
import { createDefaultLayout } from "@/src/screens/customization/builtInRegistry";
import { defaultLayouts } from "./layoutItems";
import { withLayoutWriteGate } from "./layoutPersistenceLock";
import {
  applyWorkingLayouts,
  areLayoutListsEqual,
  getWorkingLayouts,
  rescaleLayouts,
  sanitizeLayoutsForGrid,
} from "./layoutNormalization";
import type { CustomizationState, LayoutItem, WidgetSize } from "./types";
import {
  canMoveWidget,
  canResizeWidget,
  isLockedItem,
  isSupportedOnScreen,
  resolveSupportedSize,
} from "./widgetCapabilities";

export type StoreSet = (
  partial:
    | Partial<CustomizationState>
    | ((
        state: CustomizationState,
      ) => Partial<CustomizationState> | CustomizationState),
) => void;

export type StoreGet = () => CustomizationState;

export const buildBuiltInWidgetMap = (screenId: string) =>
  new Map(getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]));

export interface MoveGridItemCommand {
  screenId: string;
  instanceId: string;
  row: number;
  col: number;
  widget?: CustomizableWidget;
}

export interface ApplyGridMoveCommand extends MoveGridItemCommand {
  pushedItems: GridPushPlacement[];
  span?: GridSpan;
}

export interface ResizeGridItemCommand {
  screenId: string;
  instanceId: string;
  size: WidgetSize;
  widget: CustomizableWidget;
}

export interface MeasuredSpanCommand {
  screenId: string;
  instanceId: string;
  span: GridSpan;
}

interface GridPatchResult {
  updatedItems?: LayoutItem[];
  nextMeasuredSpans?: CustomizationState["measuredSpans"];
  changed: boolean;
  succeeded: boolean;
}

const NO_OP_FAILURE: GridPatchResult = { changed: false, succeeded: false };

const validateMovableTarget = ({
  items,
  screenId,
  instanceId,
  widget,
}: {
  items: LayoutItem[];
  screenId: string;
  instanceId: string;
  widget?: CustomizableWidget;
}): LayoutItem | null => {
  const item = items.find((entry) => entry.instanceId === instanceId);
  if (!item) return null;
  if (!canMoveWidget(widget, item)) return null;
  if (widget && !isSupportedOnScreen(screenId, widget)) return null;
  return item;
};

const clampSpan = (span: GridSpan, grid: GridDimensions): GridSpan => ({
  colSpan: Math.min(
    grid.columns,
    Math.max(1, Math.round(Number.isFinite(span.colSpan) ? span.colSpan : 1)),
  ),
  rowSpan: Math.min(
    grid.rows,
    Math.max(1, Math.round(Number.isFinite(span.rowSpan) ? span.rowSpan : 1)),
  ),
});

const hasPositionChanged = (
  next: LayoutItem[],
  prev: LayoutItem[],
  includeSpan: boolean,
): boolean =>
  next.some((entry, index) => {
    const old = prev[index];
    if (entry.row !== old.row || entry.col !== old.col) return true;
    return includeSpan
      ? entry.colSpan !== old.colSpan || entry.rowSpan !== old.rowSpan
      : false;
  });

const computeMoveGridPatch = (
  state: CustomizationState,
  command: MoveGridItemCommand,
): GridPatchResult => {
  const items = getWorkingLayouts(state)[command.screenId] ?? [];
  const item = validateMovableTarget({
    items,
    screenId: command.screenId,
    instanceId: command.instanceId,
    widget: command.widget,
  });
  if (!item) return NO_OP_FAILURE;

  const grid = getGridDimensions(state.gridResolution);
  const screenMeasured = state.measuredSpans[command.screenId] ?? {};
  const span = getEffectiveItemGridSpan(
    item,
    command.widget,
    grid,
    screenMeasured[item.instanceId],
  );
  const snapped = snapToGridPosition(command.row, command.col, span, grid);
  const occupied = items
    .filter((entry) => entry.instanceId !== command.instanceId && entry.visible)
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
    command.instanceId,
    grid,
  );
  const pushedMap = new Map(
    pushedItems.map((pushed) => [pushed.instanceId, pushed]),
  );
  const updatedItems = items.map((entry) => {
    if (entry.instanceId === command.instanceId) {
      return {
        ...entry,
        row: position.row,
        col: position.col,
        colSpan: span.colSpan,
        rowSpan: span.rowSpan,
      };
    }
    const pushed = pushedMap.get(entry.instanceId);
    return pushed ? { ...entry, row: pushed.row } : entry;
  });
  return {
    updatedItems,
    changed: hasPositionChanged(updatedItems, items, false),
    succeeded: true,
  };
};

const normalizePushedCoord = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;

const computeApplyGridMovePatch = (
  state: CustomizationState,
  command: ApplyGridMoveCommand,
): GridPatchResult => {
  const items = getWorkingLayouts(state)[command.screenId] ?? [];
  const item = validateMovableTarget({
    items,
    screenId: command.screenId,
    instanceId: command.instanceId,
    widget: command.widget,
  });
  if (!item) return NO_OP_FAILURE;

  const grid = getGridDimensions(state.gridResolution);
  const screenMeasured = state.measuredSpans[command.screenId] ?? {};
  const resolvedSpan =
    command.span ??
    getEffectiveItemGridSpan(
      item,
      command.widget,
      grid,
      screenMeasured[item.instanceId],
    );
  const snapped = snapToGridPosition(
    command.row,
    command.col,
    clampSpan(resolvedSpan, grid),
    grid,
  );
  const pushedMap = new Map(
    command.pushedItems.map((pushed) => [pushed.instanceId, pushed]),
  );
  const updatedItems = items.map((entry) => {
    if (entry.instanceId === command.instanceId) {
      return {
        ...entry,
        row: snapped.row,
        col: snapped.col,
        colSpan: resolvedSpan.colSpan,
        rowSpan: resolvedSpan.rowSpan,
      };
    }
    const pushed = pushedMap.get(entry.instanceId);
    return pushed
      ? {
          ...entry,
          row: normalizePushedCoord(pushed.row, entry.row ?? 0),
          col: normalizePushedCoord(pushed.col, entry.col ?? 0),
        }
      : entry;
  });
  return {
    updatedItems,
    changed: hasPositionChanged(updatedItems, items, true),
    succeeded: true,
  };
};

const hasResizeCollision = ({
  items,
  instanceId,
  candidate,
  screenMeasured,
  grid,
}: {
  items: LayoutItem[];
  instanceId: string;
  candidate: GridCell;
  screenMeasured: Record<string, GridSpan>;
  grid: GridDimensions;
}): boolean =>
  items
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

const isResizableTarget = (
  item: LayoutItem,
  widget: CustomizableWidget,
): boolean => !isLockedItem(item) && canResizeWidget(widget, item);

const isUnchangedResize = ({
  item,
  resolvedSize,
  snapped,
  span,
}: {
  item: LayoutItem;
  resolvedSize: WidgetSize;
  snapped: { row: number; col: number };
  span: GridSpan;
}): boolean =>
  item.size === resolvedSize &&
  (item.row ?? 0) === snapped.row &&
  (item.col ?? 0) === snapped.col &&
  item.colSpan === span.colSpan &&
  item.rowSpan === span.rowSpan;

const computeResizeGridPatch = (
  state: CustomizationState,
  command: ResizeGridItemCommand,
): GridPatchResult => {
  const items = getWorkingLayouts(state)[command.screenId] ?? [];
  const item = items.find((entry) => entry.instanceId === command.instanceId);
  if (!item) return NO_OP_FAILURE;
  if (!isResizableTarget(item, command.widget)) return NO_OP_FAILURE;

  const resolvedSize = resolveSupportedSize(command.widget, command.size);
  const grid = getGridDimensions(state.gridResolution);
  const span = getLayoutItemGridSpan(
    { ...item, size: resolvedSize, colSpan: undefined, rowSpan: undefined },
    command.widget,
    grid,
  );
  const snapped = snapToGridPosition(item.row ?? 0, item.col ?? 0, span, grid);
  const screenMeasured = state.measuredSpans[command.screenId] ?? {};
  const candidate = { ...snapped, ...span };
  if (hasResizeCollision({
    items,
    instanceId: command.instanceId,
    candidate,
    screenMeasured,
    grid,
  })) {
    return NO_OP_FAILURE;
  }
  if (isUnchangedResize({ item, resolvedSize, snapped, span })) {
    return NO_OP_FAILURE;
  }

  const nextScreenMeasured = { ...screenMeasured };
  delete nextScreenMeasured[command.instanceId];
  return {
    succeeded: true,
    changed: true,
    nextMeasuredSpans: {
      ...state.measuredSpans,
      [command.screenId]: nextScreenMeasured,
    },
    updatedItems: items.map((entry) =>
      entry.instanceId === command.instanceId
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
  };
};

const commitDraftWithHistory = (
  state: CustomizationState,
  screenId: string,
  patch: GridPatchResult,
): Partial<CustomizationState> | CustomizationState => {
  if (!patch.changed || !patch.updatedItems) return state;
  const working = getWorkingLayouts(state);
  return {
    ...(patch.nextMeasuredSpans ? { measuredSpans: patch.nextMeasuredSpans } : {}),
    ...applyWorkingLayouts(state, {
      ...working,
      [screenId]: patch.updatedItems,
    }),
  };
};

const runGridCommand = (
  set: StoreSet,
  screenId: string,
  compute: (state: CustomizationState) => GridPatchResult,
): boolean => {
  let succeeded = false;
  set((state) => {
    const patch = compute(state);
    succeeded = patch.succeeded;
    return commitDraftWithHistory(state, screenId, patch);
  });
  return succeeded;
};

const needsReplacementFallback = ({
  position,
  span,
  occupied,
  grid,
}: {
  position: { row: number; col: number };
  span: GridSpan;
  occupied: GridCell[];
  grid: GridDimensions;
}): boolean => {
  if (!isGridPositionValid(position, span, grid)) return true;
  const candidate: GridCell = { ...position, ...span };
  return occupied.some((entry) => gridItemsOverlap(candidate, entry));
};

export const resolveReplacementSlot = (
  ...args: [
    item: LayoutItem,
    widget: CustomizableWidget,
    current: LayoutItem[],
    replacedInstanceId: string,
    grid: GridDimensions,
  ]
): GridCell => {
  const [item, widget, current, replacedInstanceId, grid] = args;
  const span = getLayoutItemGridSpan(item, widget, grid);
  const position = snapToGridPosition(item.row ?? 0, item.col ?? 0, span, grid);
  const occupied: GridCell[] = current
    .filter((entry) => entry.instanceId !== replacedInstanceId && entry.visible)
    .map((entry) => ({
      row: entry.row ?? 0,
      col: entry.col ?? 0,
      ...getLayoutItemGridSpan(entry, undefined, grid),
    }));
  const resolved = needsReplacementFallback({
    position,
    span,
    occupied,
    grid,
  })
    ? findFirstAvailableGridSlot(span, occupied, grid)
    : position;
  return { ...resolved, ...span };
};

const hasSameMeasuredSpan = (
  prev: GridSpan | undefined,
  next: GridSpan,
): boolean =>
  prev !== undefined &&
  prev.colSpan === next.colSpan &&
  prev.rowSpan === next.rowSpan;

export const createGridDraftActions = (set: StoreSet, get: StoreGet) => ({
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

  setGridResolution: (resolution: GridResolution) =>
    withLayoutWriteGate("CUSTOMIZE_SAVE", () =>
      set((state) => {
        if (state.gridResolution === resolution) return state;
        const currentGrid = getGridDimensions(state.gridResolution);
        const nextGrid = getGridDimensions(resolution);
        const ratio = nextGrid.columns / currentGrid.columns;
        return {
          gridResolution: resolution,
          layouts: rescaleLayouts(state.layouts, ratio, resolution),
          measuredSpans: {},
          draftHistory: state.draftLayouts ? {} : state.draftHistory,
          draftLayouts: state.draftLayouts
            ? rescaleLayouts(state.draftLayouts, ratio, resolution)
            : null,
        };
      }),
    ),

  setMeasuredItemSpan: (
    screenId: string,
    instanceId: string,
    span: GridSpan,
  ) =>
    set((state) => {
      const nextSpan = clampSpan(span, getGridDimensions(state.gridResolution));
      const screenMeasured = state.measuredSpans[screenId];
      const prev = screenMeasured?.[instanceId];
      if (hasSameMeasuredSpan(prev, nextSpan)) {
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

  resetScreenToDefault: (screenId: string) => {
    const applyReset = () =>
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
      });
    if (get().isEditing) {
      applyReset();
      return;
    }
    withLayoutWriteGate("RESET_SCREEN", applyReset);
  },

  resetAllLayouts: () =>
    withLayoutWriteGate("FACTORY_RESET", () =>
      set((state) => ({
        layouts: defaultLayouts(state.gridResolution),
        measuredSpans: {},
      })),
    ),

  moveGridItem: (
    ...args: [
      screenId: string,
      instanceId: string,
      row: number,
      col: number,
      widget?: CustomizableWidget,
    ]
  ): boolean => {
    const [screenId, instanceId, row, col, widget] = args;
    if (!get().isEditing) return false;
    return runGridCommand(set, screenId, (state) =>
      computeMoveGridPatch(state, { screenId, instanceId, row, col, widget }),
    );
  },

  applyGridMove: (
    ...args: [
      screenId: string,
      instanceId: string,
      row: number,
      col: number,
      pushedItems: GridPushPlacement[],
      span?: GridSpan,
      widget?: CustomizableWidget,
    ]
  ): boolean => {
    const [screenId, instanceId, row, col, pushedItems, span, widget] = args;
    if (!get().isEditing) return false;
    return runGridCommand(set, screenId, (state) =>
      computeApplyGridMovePatch(state, {
        screenId,
        instanceId,
        row,
        col,
        pushedItems,
        span,
        widget,
      }),
    );
  },

  resizeGridItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ): boolean => {
    if (!canResizeWidget(widget) || !widget.supportedSizes.includes(size)) {
      return false;
    }
    const applyResize = () =>
      runGridCommand(set, screenId, (state) =>
        computeResizeGridPatch(state, { screenId, instanceId, size, widget }),
      );
    if (get().isEditing) return applyResize();
    return withLayoutWriteGate("CUSTOMIZE_SAVE", applyResize);
  },
});
