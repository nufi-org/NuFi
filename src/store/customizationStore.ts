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
} from "@/src/screens/customization/builtInRegistry";

export type CustomizationScreenId =
  | "home"
  | "foods"
  | "transformation"
  | "achivements"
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
}

export type ConflictStrategy =
  | "replace"
  | "keep_both"
  | "another_screen"
  | "cancel";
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

const isSupportedOnScreen = (
  screenId: string,
  widget: CustomizableWidget,
) =>
  widget.targetScreens
    ? widget.targetScreens.includes(screenId)
    : widget.screenId === screenId;

const findPrefixConflict = (
  layouts: Record<string, LayoutItem[]>,
  widget: CustomizableWidget,
) => {
  const family = getCapabilityFamily(widget.capabilityPrefix);
  for (const [screenId, items] of Object.entries(layouts)) {
    const item = items.find(
      (candidate) =>
        getCapabilityFamily(candidate.capabilityPrefix) === family &&
        candidate.capabilityPrefix !== widget.capabilityPrefix,
    );
    if (item) return { item, screenId };
  }
  return undefined;
};

const createLayoutItem = (
  widget: CustomizableWidget,
  order: number,
  instanceId = createInstanceId(widget.id),
  size: unknown = widget.defaultSize,
): LayoutItem => ({
  instanceId,
  widgetId: widget.id,
  capabilityPrefix: widget.capabilityPrefix,
  source: widget.source,
  size: resolveSupportedSize(widget, size),
  visible: true,
  order,
  locked: widget.locked,
});

const defaultLayouts = () =>
  Object.fromEntries(
    CUSTOMIZATION_SCREENS.map(({ id }) => [id, createDefaultLayout(id)]),
  ) as Record<string, LayoutItem[]>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const normalizePersistedLayouts = (
  persistedLayouts: unknown,
): Record<string, LayoutItem[]> => {
  const layouts: Record<string, LayoutItem[]> = {};
  if (!isRecord(persistedLayouts) || Object.keys(persistedLayouts).length === 0) {
    return defaultLayouts();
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
      if (rawItem.source === "builtin" && !widget) return [];

      const source =
        widget?.source ??
        (rawItem.source === "addon" ? "addon" : "builtin");
      const size = widget
        ? resolveSupportedSize(widget, rawItem.size)
        : rawItem.size === "compact" ||
            rawItem.size === "half" ||
            rawItem.size === "full"
          ? rawItem.size
          : "full";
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
        },
      ];
    });
    const restoredItems =
      nextItems.length === 0 && rawItems.length > 0
        ? createDefaultLayout(screenId)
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
    const items = layouts[screenId] ?? createDefaultLayout(screenId);
    for (const widget of getBuiltInWidgets(screenId).filter((entry) => entry.locked)) {
      if (items.some((item) => item.widgetId === widget.id)) continue;
      items.push(
        createLayoutItem(
          widget,
          items.length,
          `${widget.id}:restored`,
        ),
      );
    }
    layouts[screenId] = normalizeOrder(items);
  }
  return layouts;
};

interface CustomizationState {
  layouts: Record<string, LayoutItem[]>;
  addItem: (
    screenId: string,
    widget: CustomizableWidget,
    placement?: { order?: number; size?: unknown },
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
        addItem: (screenId, widget, placement) => {
          if (!isSupportedOnScreen(screenId, widget)) {
            return { status: "unsupported_screen" };
          }
          const current = get().layouts[screenId] ?? [];
          const duplicate = current.find(
            (item) => item.widgetId === widget.id,
          );
          if (duplicate && !widget.allowMultipleInstances) {
            return { status: "duplicate", item: duplicate };
          }
          const conflict = findPrefixConflict(get().layouts, widget);
          if (conflict) return { status: "conflict", ...conflict };

          const requestedOrder = placement?.order;
          const item = createLayoutItem(
            widget,
            Number.isInteger(requestedOrder) && (requestedOrder ?? -1) >= 0
              ? requestedOrder!
              : current.length,
            undefined,
            placement?.size,
          );
          set((state) => ({
            layouts: {
              ...state.layouts,
              [screenId]: [...current, item],
            },
          }));
          return { status: "added", item };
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
            const conflict =
              Object.entries(get().layouts).flatMap(([existingScreen, items]) =>
                items
                  .filter(
                    (item) => item.instanceId === conflictInstanceId,
                  )
                  .map((item) => ({ item, screenId: existingScreen })),
              )[0] ??
              findPrefixConflict(get().layouts, widget);
            if (!conflict) return get().addItem(screenId, widget);
            return get().replaceItem(
              conflict.screenId,
              conflict.item.instanceId,
              widget,
            );
          }
          const destination =
            strategy === "another_screen" ? targetScreen : screenId;
          if (!destination || !isSupportedOnScreen(destination, widget)) {
            return { status: "unsupported_screen" };
          }
          const current = get().layouts[destination] ?? [];
          if (
            !widget.allowMultipleInstances &&
            current.some((item) => item.widgetId === widget.id)
          ) {
            return {
              status: "duplicate",
              item: current.find((item) => item.widgetId === widget.id)!,
            };
          }
          const item = createLayoutItem(widget, current.length);
          set((state) => ({
            layouts: {
              ...state.layouts,
              [destination]: [...current, item],
            },
          }));
          return { status: "added", item };
        },
        replaceItem: (screenId, instanceId, widget) => {
          const current = get().layouts[screenId] ?? [];
          const index = current.findIndex(
            (item) => item.instanceId === instanceId,
          );
          if (index < 0) return { status: "cancelled" };
          const existing = current[index];
          if (!isSupportedOnScreen(screenId, widget)) {
            return { status: "unsupported_screen" };
          }
          if (
            isLockedItem(existing) ||
            (widget.locked && widget.id !== existing.widgetId) ||
            (!widget.allowMultipleInstances &&
              current.some(
                (item) =>
                  item.widgetId === widget.id &&
                  item.instanceId !== instanceId,
              ))
          ) {
            return { status: "duplicate", item: existing };
          }
          const item = createLayoutItem(
            widget,
            existing.order,
            createInstanceId(widget.id),
            existing.size,
          );
          item.visible = existing.visible;
          const updated = current.map((entry, currentIndex) =>
            currentIndex === index ? item : entry,
          );
          set((state) => ({
            layouts: { ...state.layouts, [screenId]: normalizeOrder(updated) },
          }));
          return { status: "added", item };
        },
        rollbackReplacement: (screenId, replacementInstanceId, originalItem) =>
          set((state) => {
            const current = (state.layouts[screenId] ?? []).filter(
              (item) => item.instanceId !== replacementInstanceId,
            );
            if (
              !current.some(
                (item) => item.instanceId === originalItem.instanceId,
              )
            ) {
              current.push(originalItem);
            }
            return {
              layouts: {
                ...state.layouts,
                [screenId]: normalizeOrder(
                  current.sort((left, right) => left.order - right.order),
                ),
              },
            };
          }),
        removeItem: (screenId, instanceId) =>
          set((state) => {
            const current = state.layouts[screenId] ?? [];
            const item = current.find(
              (entry) => entry.instanceId === instanceId,
            );
            if (!item || isLockedItem(item)) return state;
            return {
              layouts: {
                ...state.layouts,
                [screenId]: normalizeOrder(
                  current.filter((entry) => entry.instanceId !== instanceId),
                ),
              },
            };
          }),
        moveItem: (screenId, instanceId, order) =>
          set((state) => {
            const current = [...(state.layouts[screenId] ?? [])].sort(
              (left, right) => left.order - right.order,
            );
            const oldIndex = current.findIndex(
              (item) => item.instanceId === instanceId,
            );
            if (oldIndex < 0 || !Number.isInteger(order)) return state;
            const [item] = current.splice(oldIndex, 1);
            current.splice(Math.max(0, Math.min(order, current.length)), 0, item);
            return {
              layouts: {
                ...state.layouts,
                [screenId]: normalizeOrder(current),
              },
            };
          }),
        resizeItem: (screenId, instanceId, size, widget) =>
          set((state) => ({
            layouts: {
              ...state.layouts,
              [screenId]: (state.layouts[screenId] ?? []).map((item) =>
                item.instanceId === instanceId
                  ? { ...item, size: resolveSupportedSize(widget, size) }
                  : item,
              ),
            },
          })),
        toggleVisibility: (screenId, instanceId) =>
          set((state) => ({
            layouts: {
              ...state.layouts,
              [screenId]: (state.layouts[screenId] ?? []).map((item) =>
                item.instanceId === instanceId && !isLockedItem(item)
                  ? { ...item, visible: !item.visible }
                  : item,
              ),
            },
          })),
        resetScreenToDefault: (screenId) =>
          set((state) => ({
            layouts: {
              ...state.layouts,
              [screenId]: createDefaultLayout(screenId),
            },
          })),
        resetAllLayouts: () => set({ layouts: defaultLayouts() }),
      }),
      {
        name: "customization-layouts",
        storage: createJSONStorage(() => ({
          getItem: () => Storage.getItem("CUSTOMIZATION_LAYOUTS") ?? null,
          setItem: (_name, value) =>
            Storage.setItem("CUSTOMIZATION_LAYOUTS", value),
          removeItem: () => Storage.removeItem("CUSTOMIZATION_LAYOUTS"),
        })),
        merge: (persistedState, currentState) => {
          if (!isRecord(persistedState)) return currentState;
          return {
            ...currentState,
            layouts: normalizePersistedLayouts(persistedState.layouts),
          };
        },
        partialize: (state) => ({ layouts: state.layouts }) as CustomizationState,
      },
    ),
  );

export const useCustomizationStore = createCustomizationStore();
