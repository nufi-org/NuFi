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
import { withLayoutWriteGate } from "./layoutPersistenceLock";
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

interface LifecycleContext {
  set: StoreSet;
  get: StoreGet;
}

const commitNormalizedScreen = ({
  context,
  screenId,
  items,
  item,
  grid,
}: {
  context: LifecycleContext;
  screenId: string;
  items: LayoutItem[];
  item: LayoutItem;
  grid: ReturnType<typeof getGridDimensions>;
}): AddItemResult => {
  const normalized = normalizeGridLayout(
    items,
    buildBuiltInWidgetMap(screenId),
    grid,
  );
  context.set((latestState) =>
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

const isNonNegativeInt = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const resolvePlacementOrder = ({
  placement,
  fallbackOrder,
}: {
  placement: AddItemPlacement | undefined;
  fallbackOrder: number;
}): number =>
  isNonNegativeInt(placement?.order) ? placement.order : fallbackOrder;

const applyPlacementCoordinates = ({
  item,
  placement,
}: {
  item: LayoutItem;
  placement: AddItemPlacement | undefined;
}): LayoutItem => {
  if (isNonNegativeInt(placement?.row)) item.row = placement.row;
  if (isNonNegativeInt(placement?.col)) item.col = placement.col;
  return item;
};

const addWidgetUnchecked = ({
  context,
  screenId,
  widget,
  placement,
}: {
  context: LifecycleContext;
  screenId: string;
  widget: CustomizableWidget;
  placement?: AddItemPlacement;
}): AddItemResult => {
  const state = context.get();
  const current = getWorkingLayouts(state)[screenId] ?? [];
  const grid = getGridDimensions(state.gridResolution);
  const item = applyPlacementCoordinates({
    item: createLayoutItem({
      widget,
      order: resolvePlacementOrder({ placement, fallbackOrder: current.length }),
      instanceId: placement?.instanceId,
      size: placement?.size,
      grid,
    }),
    placement,
  });
  return commitNormalizedScreen({
    context,
    screenId,
    items: [...current, item],
    item,
    grid,
  });
};

const addItemWithValidation = (params: {
  context: LifecycleContext;
  screenId: string;
  widget: CustomizableWidget;
  placement?: AddItemPlacement;
}): AddItemResult => {
  const { context, screenId, widget, placement } = params;
  if (!isSupportedOnScreen(screenId, widget)) {
    return { status: "unsupported_screen" };
  }
  const current = getWorkingLayouts(context.get())[screenId] ?? [];
  const conflict =
    placement?.checkPrefixConflict === false
      ? undefined
      : findPrefixConflict(current, widget);
  if (conflict) return { status: "conflict", item: conflict, screenId };
  return addWidgetUnchecked({ context, screenId, widget, placement });
};

const canReplaceExistingItem = (
  item: LayoutItem,
  widget: CustomizableWidget,
  existingWidget: CustomizableWidget | undefined,
): boolean => {
  if (isLockedItem(item)) return false;
  if (!canRemoveWidget(existingWidget, item)) return false;
  if (widget.locked && widget.id !== item.widgetId) return false;
  return true;
};

const replaceItemOnScreen = ({
  context,
  screenId,
  instanceId,
  widget,
}: {
  context: LifecycleContext;
  screenId: string;
  instanceId: string;
  widget: CustomizableWidget;
}): AddItemResult => {
  const state = context.get();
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
  if (!canReplaceExistingItem(existing, widget, existingWidget)) {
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
  return commitNormalizedScreen({
    context,
    screenId,
    items: normalizeOrder(updated),
    item,
    grid,
  });
};

const resolveConflictAndAddRequest = ({
  context,
  request,
}: {
  context: LifecycleContext;
  request: ConflictResolutionRequest;
}): AddItemResult => {
  if (request.strategy === "cancel") return { status: "cancelled" };
  if (request.strategy === "replace") {
    const current = getWorkingLayouts(context.get())[request.screenId] ?? [];
    const conflict =
      current.find(
        (item) =>
          item.instanceId === request.conflictInstanceId && item.visible,
      ) ?? findPrefixConflict(current, request.widget);
    if (!conflict) {
      return addItemWithValidation({
        context,
        screenId: request.screenId,
        widget: request.widget,
      });
    }
    return replaceItemOnScreen({
      context,
      screenId: request.screenId,
      instanceId: conflict.instanceId,
      widget: request.widget,
    });
  }
  const destination =
    request.strategy === "another_screen"
      ? request.targetScreen
      : request.screenId;
  if (!destination || !isSupportedOnScreen(destination, request.widget)) {
    return { status: "unsupported_screen" };
  }
  return addWidgetUnchecked({
    context,
    screenId: destination,
    widget: request.widget,
  });
};

const removeWidgetFromLayoutMap = ({
  layouts,
  widgetId,
}: {
  layouts: Record<string, LayoutItem[]>;
  widgetId: string;
}): Record<string, LayoutItem[]> =>
  Object.fromEntries(
    Object.entries(layouts).map(([screenId, items]) => [
      screenId,
      items.filter(
        (item) => item.source !== "addon" || item.widgetId !== widgetId,
      ),
    ]),
  );

const isItemRemovable = (
  item: LayoutItem | undefined,
  widget: CustomizableWidget | undefined,
): boolean => {
  if (!item) return false;
  if (isLockedItem(item)) return false;
  return canRemoveWidget(widget, item);
};

type StateUpdater = Parameters<StoreSet>[0];

const runLifecycleSet = (
  get: StoreGet,
  set: StoreSet,
  updater: StateUpdater,
): void => {
  const apply = () => set(updater);
  if (get().isEditing) {
    apply();
    return;
  }
  withLayoutWriteGate("CUSTOMIZE_SAVE", apply);
};

export const createItemLifecycleActions = (set: StoreSet, get: StoreGet) => {
  const gatedSet: StoreSet = (updater) =>
    runLifecycleSet(get, set, updater as StateUpdater);
  const context: LifecycleContext = { set: gatedSet, get };
  return {
  addItem: (
    ...args: [string, CustomizableWidget, AddItemPlacement?]
  ): AddItemResult => {
    const [screenId, widget, placement] = args;
    return addItemWithValidation({ context, screenId, widget, placement });
  },

  resolveConflictAndAdd: (
    ...args: [string, CustomizableWidget, ConflictStrategy, string?, string?]
  ): AddItemResult => {
    const [screenId, widget, strategy, conflictInstanceId, targetScreen] = args;
    return resolveConflictAndAddRequest({
      context,
      request: {
        screenId,
        widget,
        strategy,
        conflictInstanceId,
        targetScreen,
      },
    });
  },

  replaceItem: (
    ...args: [string, string, CustomizableWidget]
  ): AddItemResult => {
    const [screenId, instanceId, widget] = args;
    return replaceItemOnScreen({ context, screenId, instanceId, widget });
  },

  rollbackReplacement: (
    ...args: [string, string, LayoutItem]
  ) =>
    runLifecycleSet(get, set, (state) => {
      const [screenId, replacementInstanceId, originalItem] = args;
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

  removeItem: (...args: [string, string]) =>
    runLifecycleSet(get, set, (state) => {
      const [screenId, instanceId] = args;
      const working = getWorkingLayouts(state);
      const current = working[screenId] ?? [];
      const item = current.find((entry) => entry.instanceId === instanceId);
      const widget = item
        ? getBuiltInWidgets(screenId).find(
            (entry) => entry.id === item.widgetId,
          )
        : undefined;
      if (!isItemRemovable(item, widget)) {
        return state;
      }
      return applyWorkingLayouts(state, {
        ...working,
        [screenId]: normalizeOrder(
          current.filter((entry) => entry.instanceId !== instanceId),
        ),
      });
    }),

  removeAddonFromLayouts: (...args: [string]) =>
    withLayoutWriteGate("CUSTOMIZE_SAVE", () =>
      set((state) => {
        const [widgetId] = args;
        return {
          layouts: removeWidgetFromLayoutMap({
            layouts: state.layouts,
            widgetId,
          }),
          draftLayouts: state.draftLayouts
            ? removeWidgetFromLayoutMap({
                layouts: state.draftLayouts,
                widgetId,
              })
            : null,
        };
      }),
    ),

  moveItem: (...args: [string, string, number]) =>
    runLifecycleSet(get, set, (state) => {
      const [screenId, instanceId, order] = args;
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

  toggleVisibility: (...args: [string, string]) =>
    runLifecycleSet(get, set, (state) => {
      const [screenId, instanceId] = args;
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
};
};
