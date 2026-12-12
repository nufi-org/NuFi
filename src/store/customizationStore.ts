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
import {
  GRID_COLUMNS,
  findFirstAvailableGridSlot,
  getLayoutItemGridSpan,
  gridItemsOverlap,
  isGridPositionValid,
  normalizeGridLayout,
  resolveNearestGridSlot,
  snapToGridPosition,
  type GridCell,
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
  widget: Pick<CustomizableWidget, "locked" | "capabilities" | "supportedSizes" | "sizing"> | undefined,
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
): LayoutItem => {
  const resolvedSize = resolveSupportedSize(widget, size);
  const span = getLayoutItemGridSpan(
    { size: resolvedSize } as LayoutItem,
    widget,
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
    capabilities: [...widget.capabilities],
    dataSources: [...widget.dataSources],
    targetScreens: [...(widget.targetScreens ?? [widget.screenId])],
    integration: widget.integration,
  };
};

const defaultLayouts = () => {
  const widgetMap = new Map(
    getBuiltInWidgets().map((widget) => [widget.id, widget]),
  );
  return Object.fromEntries(
    CUSTOMIZATION_SCREENS.map(({ id }) => [
      id,
      normalizeGridLayout(createDefaultLayout(id), widgetMap),
    ]),
  ) as Record<string, LayoutItem[]>;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getWorkingLayouts = (state: CustomizationState) =>
  state.isEditing && state.draftLayouts
    ? state.draftLayouts
    : state.layouts;

const applyWorkingLayouts = (
  state: CustomizationState,
  layouts: Record<string, LayoutItem[]>,
) =>
  state.isEditing
    ? { draftLayouts: layouts }
    : { layouts };

export const normalizePersistedLayouts = (
  persistedLayouts: unknown,
): Record<string, LayoutItem[]> => {
  const layouts: Record<string, LayoutItem[]> = {};
  if (
    !isRecord(persistedLayouts) ||
    Object.keys(persistedLayouts).length === 0
  ) {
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
                value <= GRID_COLUMNS,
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
            (rawItem.colSpan as number) <= GRID_COLUMNS &&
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
    for (const widget of getBuiltInWidgets(screenId).filter(
      (entry) => entry.locked,
    )) {
      if (items.some((item) => item.widgetId === widget.id)) continue;
      items.push(
        createLayoutItem(widget, items.length, `${widget.id}:restored`),
      );
    }
    layouts[screenId] = items;
  }
  for (const [screenId, items] of Object.entries(layouts)) {
    const widgetMap = new Map(
      getBuiltInWidgets(screenId).map((widget) => [widget.id, widget]),
    );
    layouts[screenId] = normalizeGridLayout(normalizeOrder(items), widgetMap);
  }
  return layouts;
};

export interface CustomizationState {
  layouts: Record<string, LayoutItem[]>;
  draftLayouts: Record<string, LayoutItem[]> | null;
  isEditing: boolean;
  beginEditing: () => void;
  cancelEditing: () => void;
  saveEditing: () => void;
  resetDraftScreen: (screenId: string) => void;
  moveGridItem: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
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
        draftLayouts: null,
        isEditing: false,
        beginEditing: () =>
          set((state) => ({
            isEditing: true,
            draftLayouts: Object.fromEntries(
              Object.entries(state.layouts).map(([screenId, items]) => [
                screenId,
                items.map((item) => ({ ...item })),
              ]),
            ),
          })),
        cancelEditing: () =>
          set({
            isEditing: false,
            draftLayouts: null,
          }),
        saveEditing: () =>
          set((state) =>
            state.draftLayouts
              ? {
                  layouts: state.draftLayouts,
                  draftLayouts: null,
                  isEditing: false,
                }
              : {
                  draftLayouts: null,
                  isEditing: false,
                },
          ),
        resetDraftScreen: (screenId) =>
          set((state) => ({
            draftLayouts: state.isEditing
              ? {
                  ...(state.draftLayouts ?? state.layouts),
                  [screenId]: normalizeGridLayout(
                    createDefaultLayout(screenId),
                    new Map(
                      getBuiltInWidgets(screenId).map((widget) => [
                        widget.id,
                        widget,
                      ]),
                    ),
                  ),
                }
              : state.draftLayouts,
          })),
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
          const item = createLayoutItem(widget, current.length);
          const normalized = normalizeGridLayout(
            [...current, item],
            new Map(
              getBuiltInWidgets(destination).map((entry) => [entry.id, entry]),
            ),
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
          const item = createLayoutItem(
            widget,
            existing.order,
            createInstanceId(widget.id),
            existing.size,
          );
          item.row = existing.row ?? 0;
          item.col = existing.col ?? 0;
          item.visible = true;
          const span = getLayoutItemGridSpan(item, widget);
          const position = snapToGridPosition(item.row, item.col, span);
          const occupied: GridCell[] = current
            .filter((entry) => entry.instanceId !== instanceId && entry.visible)
            .map((entry) => {
              const entrySpan = getLayoutItemGridSpan(entry);
              return {
                row: entry.row ?? 0,
                col: entry.col ?? 0,
                ...entrySpan,
              };
            });
          const candidate: GridCell = { ...position, ...span };
          if (
            !isGridPositionValid(position, span) ||
            occupied.some((entry) => gridItemsOverlap(candidate, entry))
          ) {
            const available = findFirstAvailableGridSlot(span, occupied);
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
              [screenId]: normalizeGridLayout(updated, widgetMap),
            });
          }),
        resetScreenToDefault: (screenId) =>
          set((state) => ({
            ...applyWorkingLayouts(state, {
              ...getWorkingLayouts(state),
              [screenId]: normalizeGridLayout(
                createDefaultLayout(screenId),
                new Map(
                  getBuiltInWidgets(screenId).map((entry) => [entry.id, entry]),
                ),
              ),
            }),
          })),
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
                  const span = getLayoutItemGridSpan(
                    item,
                    widget,
                  );
                  const snapped = snapToGridPosition(row, col, span);
                  const occupied: GridCell[] = items
                    .filter((entry) => entry.instanceId !== instanceId)
                    .filter((entry) => entry.visible)
                    .map((entry) => ({
                      row: entry.row ?? 0,
                      col: entry.col ?? 0,
                      colSpan: entry.colSpan ?? 1,
                      rowSpan: entry.rowSpan ?? 1,
                    }));
                  let resolved = resolveNearestGridSlot(
                    snapped.row,
                    snapped.col,
                    span,
                    occupied,
                  );
                  const isBlockedByFullStack =
                    resolved.row === (item.row ?? 0) &&
                    resolved.col === (item.col ?? 0) &&
                    (snapped.row !== (item.row ?? 0) ||
                      snapped.col !== (item.col ?? 0));

                  if (isBlockedByFullStack) {
                    const currentIndex = items.findIndex(
                      (entry) => entry.instanceId === instanceId,
                    );
                    const targetIndex = items.findIndex(
                      (entry) =>
                        entry.instanceId !== instanceId &&
                        entry.visible &&
                        snapped.row >= (entry.row ?? 0) &&
                        snapped.row <
                          (entry.row ?? 0) + (entry.rowSpan ?? 1),
                    );
                    if (
                      currentIndex !== -1 &&
                      targetIndex !== -1 &&
                      currentIndex !== targetIndex
                    ) {
                      const nextItems = [...items];
                      const [movedItem] = nextItems.splice(currentIndex, 1);
                      nextItems.splice(targetIndex, 0, movedItem);
                      const clearedItems = nextItems.map((entry, idx) => ({
                        ...entry,
                        order: idx,
                        row: undefined,
                        col: undefined,
                      }));
                      const screenWidgetMap = new Map(
                        getBuiltInWidgets(screenId).map((entry) => [
                          entry.id,
                          entry,
                        ]),
                      );
                      const normalized = normalizeGridLayout(
                        clearedItems,
                        screenWidgetMap,
                      );
                      moved = true;
                      return applyWorkingLayouts(state, {
                        ...working,
                        [screenId]: normalized,
                      });
                    }
                  }

                  const updated = items.map((entry) =>
                    entry.instanceId === instanceId
                      ? {
                          ...entry,
                          row: resolved.row,
                          col: resolved.col,
                          colSpan: span.colSpan,
                          rowSpan: span.rowSpan,
                        }
                      : entry,
                  );
                  moved = true;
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
            const span = getLayoutItemGridSpan(
              { ...item, size: resolvedSize },
              widget,
            );
            const row = item.row ?? 0;
            const col = item.col ?? 0;
            const snapped = snapToGridPosition(row, col, span);
            const candidate: GridCell = { ...snapped, ...span };
            const collision = items
              .filter((entry) => entry.instanceId !== instanceId && entry.visible)
              .some((entry) =>
                gridItemsOverlap(candidate, {
                  row: entry.row ?? 0,
                  col: entry.col ?? 0,
                  colSpan: entry.colSpan ?? 1,
                  rowSpan: entry.rowSpan ?? 1,
                }),
              );
            if (collision) return state;
            resized = true;
            return applyWorkingLayouts(state, {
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
            });
          });
          return resized;
        },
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
        partialize: (state) =>
          ({ layouts: state.layouts }) as CustomizationState,
      },
    ),
  );

export const useCustomizationStore = createCustomizationStore();
