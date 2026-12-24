import {
  getBuiltInWidgets,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  getGridDimensions,
  normalizeGridLayout,
} from "@/src/utils/layoutGrid";
import {
  buildBuiltInWidgetMap,
  resolveReplacementSlot,
  type StoreGet,
  type StoreSet,
} from "./gridDraftActions";
import { createInstanceId, createLayoutItem } from "./layoutItems";
import {
  applyWorkingLayouts,
  getWorkingLayouts,
  normalizeOrder,
} from "./layoutNormalization";
import type {
  AddItemResult,
  ConflictStrategy,
  CustomizationState,
  LayoutItem,
} from "./types";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  findPrefixConflict,
  isLockedItem,
  isSupportedOnScreen,
} from "./widgetCapabilities";

type AddItemPlacement = NonNullable<Parameters<CustomizationState["addItem"]>[2]>;

export interface ConflictResolutionRequest {
  screenId: string;
  widget: CustomizableWidget;
  strategy: ConflictStrategy;
  conflictInstanceId?: string;
  targetScreen?: string;
}

const isNonNegativeInt = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const commitNormalizedScreen = (
  set: StoreSet,
  screenId: string,
  items: LayoutItem[],
  item: LayoutItem,
  grid: ReturnType<typeof getGridDimensions>,
): AddItemResult => {
  const normalized = normalizeGridLayout(
    items,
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
      normalized.find((entry) => entry.instanceId === item.instanceId) ?? item,
  };
};

const addWidgetUnchecked = (
  set: StoreSet,
  get: StoreGet,
  screenId: string,
  widget: CustomizableWidget,
  placement?: AddItemPlacement,
): AddItemResult => {
  const state = get();
  const current = getWorkingLayouts(state)[screenId] ?? [];
  const grid = getGridDimensions(state.gridResolution);
  const item = createLayoutItem({
    widget,
    order: isNonNegativeInt(placement?.order) ? placement.order : current.length,
    instanceId: placement?.instanceId,
    size: placement?.size,
    grid,
  });
  if (isNonNegativeInt(placement?.row)) item.row = placement.row;
  if (isNonNegativeInt(placement?.col)) item.col = placement.col;
  return commitNormalizedScreen(set, screenId, [...current, item], item, grid);
};

const addItemWithValidation = (
  set: StoreSet,
  get: StoreGet,
  screenId: string,
  widget: CustomizableWidget,
  placement?: AddItemPlacement,
): AddItemResult => {
  if (!isSupportedOnScreen(screenId, widget)) {
    return { status: "unsupported_screen" };
  }
  const current = getWorkingLayouts(get())[screenId] ?? [];
  const conflict =
    placement?.checkPrefixConflict === false
      ? undefined
      : findPrefixConflict(current, widget);
  if (conflict) return { status: "conflict", item: conflict, screenId };
  return addWidgetUnchecked(set, get, screenId, widget, placement);
};

const replaceItemOnScreen = (
  set: StoreSet,
  get: StoreGet,
  screenId: string,
  instanceId: string,
  widget: CustomizableWidget,
): AddItemResult => {
  const state = get();
  const current = getWorkingLayouts(state)[screenId] ?? [];
  const index = current.findIndex((item) => item.instanceId === instanceId);
  if (index < 0) return { status: "cancelled" };
  if (!isSupportedOnScreen(screenId, widget)) {
    return { status: "unsupported_screen" };
  }
  const existing = current[index];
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
  const slot = resolveReplacementSlot(item, widget, current, instanceId, grid);
  item.row = slot.row;
  item.col = slot.col;
  item.colSpan = slot.colSpan;
  item.rowSpan = slot.rowSpan;

  const updated = current.map((entry, i) => (i === index ? item : entry));
  return commitNormalizedScreen(
    set,
    screenId,
    normalizeOrder(updated),
    item,
    grid,
  );
};

const resolveConflictAndAddRequest = (
  set: StoreSet,
  get: StoreGet,
  request: ConflictResolutionRequest,
): AddItemResult => {
  if (request.strategy === "cancel") return { status: "cancelled" };
  if (request.strategy === "replace") {
    const current = getWorkingLayouts(get())[request.screenId] ?? [];
    const conflict =
      current.find(
        (item) =>
          item.instanceId === request.conflictInstanceId && item.visible,
      ) ?? findPrefixConflict(current, request.widget);
    if (!conflict) {
      return addItemWithValidation(set, get, request.screenId, request.widget);
    }
    return replaceItemOnScreen(
      set,
      get,
      request.screenId,
      conflict.instanceId,
      request.widget,
    );
  }
  const destination =
    request.strategy === "another_screen"
      ? request.targetScreen
      : request.screenId;
  if (!destination || !isSupportedOnScreen(destination, request.widget)) {
    return { status: "unsupported_screen" };
  }
  return addWidgetUnchecked(set, get, destination, request.widget);
};

const removeWidgetFromLayoutMap = (
  layouts: Record<string, LayoutItem[]>,
  widgetId: string,
): Record<string, LayoutItem[]> =>
  Object.fromEntries(
    Object.entries(layouts).map(([screenId, items]) => [
      screenId,
      items.filter(
        (item) => item.source !== "addon" || item.widgetId !== widgetId,
      ),
    ]),
  );

export const createItemLifecycleActions = (set: StoreSet, get: StoreGet) => ({
  addItem: (
    screenId: string,
    widget: CustomizableWidget,
    placement?: AddItemPlacement,
  ): AddItemResult => addItemWithValidation(set, get, screenId, widget, placement),

  resolveConflictAndAdd: (
    screenId: string,
    widget: CustomizableWidget,
    strategy: ConflictStrategy,
    conflictInstanceId?: string,
    targetScreen?: string,
  ): AddItemResult =>
    resolveConflictAndAddRequest(set, get, {
      screenId,
      widget,
      strategy,
      conflictInstanceId,
      targetScreen,
    }),

  replaceItem: (
    screenId: string,
    instanceId: string,
    widget: CustomizableWidget,
  ): AddItemResult => replaceItemOnScreen(set, get, screenId, instanceId, widget),

  rollbackReplacement: (
    screenId: string,
    replacementInstanceId: string,
    originalItem: LayoutItem,
  ) =>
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

  removeItem: (screenId: string, instanceId: string) =>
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

  removeAddonFromLayouts: (widgetId: string) =>
    set((state) => ({
      layouts: removeWidgetFromLayoutMap(state.layouts, widgetId),
      draftLayouts: state.draftLayouts
        ? removeWidgetFromLayoutMap(state.draftLayouts, widgetId)
        : null,
    })),

  moveItem: (screenId: string, instanceId: string, order: number) =>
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
      current.splice(Math.max(0, Math.min(order, current.length)), 0, item);
      return applyWorkingLayouts(state, {
        ...working,
        [screenId]: normalizeGridLayout(
          normalizeOrder(current),
          buildBuiltInWidgetMap(screenId),
          getGridDimensions(state.gridResolution),
        ),
      });
    }),

  toggleVisibility: (screenId: string, instanceId: string) =>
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
});
