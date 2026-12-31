import { CommonActions, NavigationContext } from "@react-navigation/native";
import type { TFunction, i18n as I18n } from "i18next";
import { router, type Href } from "expo-router";
import { Linking } from "react-native";
import { getAddonTranslationKey } from "@/src/i18n/addonTranslations";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  useCustomizationStore,
  type CustomizationScreenId,
  type LayoutItem,
} from "@/src/store/customizationStore";
import {
  addStandaloneAddonToScreen,
  removeStandaloneAddonFromScreen,
  updateStandaloneAddonPlacement,
} from "@/src/utils/addonManager";
import {
  isSafeExternalUrl,
  resolveAddonActionLabel,
  resolveAddonActionRoute,
} from "@/src/utils/addonRuntime";
import { GRID_RESOLUTIONS } from "@/src/utils/layoutGrid";
import type {
  CustomActionModel,
  CustomizationItemActionModel,
  NudgeActionModel,
  ResizeActionModel,
} from "./CustomizableScreenSections";

type CutomizationStore = ReturnType<typeof useCustomizationStore.getState>;

export const clearCustomizeParamAlongAncestors = (
  initialNavigation: React.ContextType<typeof NavigationContext>,
) => {
  let current = initialNavigation;
  while (current) {
    const state = current.getState();
    const route = state.routes[state.index];
    const params = route?.params;
    if (params && typeof params === "object") {
      const nestedParams =
        "params" in params &&
        params.params &&
        typeof params.params === "object"
          ? {
              params: {
                ...(params.params as Record<string, unknown>),
                customize: undefined,
              },
            }
          : {};
      current.dispatch(
        CommonActions.replaceParams({
          ...(params as Record<string, unknown>),
          customize: undefined,
          ...nestedParams,
        }),
      );
    }
    current = current.getParent() ?? undefined;
  }
};

const getPlacementPosition = (item: LayoutItem) => ({
  x: item.col ?? 0,
  y: item.row ?? 0,
});

const hasPlacementChanged = (
  previous: LayoutItem,
  next: LayoutItem,
): boolean => {
  if (previous.order !== next.order) return true;
  if (previous.size !== next.size) return true;
  if (previous.row !== next.row) return true;
  return previous.col !== next.col;
};

const syncAddonItemPlacement = async ({
  screenId,
  item,
  previous,
}: {
  screenId: CustomizationScreenId;
  item: LayoutItem;
  previous: LayoutItem | undefined;
}) => {
  const position = getPlacementPosition(item);
  if (!previous) {
    await addStandaloneAddonToScreen(item.widgetId, screenId, {
      instanceId: item.instanceId,
      order: item.order,
      size: item.size,
      position,
    });
    return;
  }
  if (!hasPlacementChanged(previous, item)) return;
  await updateStandaloneAddonPlacement(item.widgetId, screenId, item.instanceId, {
    order: item.order,
    size: item.size,
    position,
  });
};

const removeMissingAddons = async ({
  screenId,
  previousItems,
  nextById,
}: {
  screenId: CustomizationScreenId;
  previousItems: LayoutItem[];
  nextById: Map<string, LayoutItem>;
}) => {
  for (const item of previousItems) {
    if (item.source !== "addon" || nextById.has(item.instanceId)) continue;
    await removeStandaloneAddonFromScreen(
      item.widgetId,
      screenId,
      item.instanceId,
    );
  }
};

export const syncAddonPlacementsForScreen = async (
  screenId: CustomizationScreenId,
  previousItems: LayoutItem[],
  nextItems: LayoutItem[],
) => {
  const previousById = new Map(
    previousItems.map((item) => [item.instanceId, item]),
  );
  const nextById = new Map(nextItems.map((item) => [item.instanceId, item]));
  for (const item of nextItems) {
    if (item.source !== "addon") continue;
    await syncAddonItemPlacement({
      screenId,
      item,
      previous: previousById.get(item.instanceId),
    });
  }
  await removeMissingAddons({ screenId, previousItems, nextById });
};

const invokeOpenUrlAction = (url?: string) => {
  if (url && isSafeExternalUrl(url)) void Linking.openURL(url);
};

const invokeNavigateAction = (screen?: string) => {
  if (!screen) return;
  const route = resolveAddonActionRoute(screen);
  if (route) router.push(route as Href);
};

export const invokeWidgetAction = (
  widget: CustomizableWidget,
  actionIndex: number,
) => {
  const action = widget.actions?.[actionIndex];
  if (!action) return;
  switch (action.type) {
    case "open_store":
      router.push("/addonsStore");
      return;
    case "open_url":
      invokeOpenUrlAction(action.url);
      return;
    case "navigate":
      invokeNavigateAction(action.screen);
      return;
  }
};

export const buildNudgeDirections = (isRTL: boolean) =>
  [
    { direction: "up", icon: "arrow-up", rowDelta: -1, colDelta: 0 },
    { direction: "down", icon: "arrow-down", rowDelta: 1, colDelta: 0 },
    {
      direction: "left",
      icon: "arrow-back",
      rowDelta: 0,
      colDelta: isRTL ? 1 : -1,
    },
    {
      direction: "right",
      icon: "arrow-forward",
      rowDelta: 0,
      colDelta: isRTL ? -1 : 1,
    },
  ] as const;

const formatNudgeLabelKey = (direction: string): string =>
  `customization.nudge${direction[0].toUpperCase()}${direction.slice(1)}`;

const createNudgePressHandler = ({
  store,
  screenId,
  item,
  widget,
  rowDelta,
  colDelta,
}: {
  store: CutomizationStore;
  screenId: CustomizationScreenId;
  item: LayoutItem;
  widget: CustomizableWidget | undefined;
  rowDelta: number;
  colDelta: number;
}) =>
  () =>
    store.moveGridItem(
      screenId,
      item.instanceId,
      Math.max(0, (item.row ?? 0) + rowDelta),
      Math.max(0, (item.col ?? 0) + colDelta),
      widget,
    );

const buildNudgeActions = ({
  allowMove,
  isRTL,
  screenId,
  store,
  t,
  selectedItem,
  selectedWidget,
}: {
  allowMove: boolean;
  isRTL: boolean;
  screenId: CustomizationScreenId;
  store: CutomizationStore;
  t: TFunction;
  selectedItem: LayoutItem;
  selectedWidget: CustomizableWidget | undefined;
}): NudgeActionModel[] => {
  if (!allowMove) return [];
  const dimensions = GRID_RESOLUTIONS[store.gridResolution];
  const currentRow = selectedItem.row ?? 0;
  const currentCol = selectedItem.col ?? 0;
  return buildNudgeDirections(isRTL).map((entry) => {
    const nextRow = currentRow + entry.rowDelta;
    const nextCol = currentCol + entry.colDelta;
    const outOfBounds =
      nextRow < 0 ||
      nextCol < 0 ||
      nextRow >= dimensions.rows ||
      nextCol >= dimensions.columns;
    return {
      direction: entry.direction,
      icon: entry.icon,
      label: t(formatNudgeLabelKey(entry.direction)),
      disabled: outOfBounds,
      onPress: createNudgePressHandler({
        store,
        screenId,
        item: selectedItem,
        widget: selectedWidget,
        rowDelta: entry.rowDelta,
        colDelta: entry.colDelta,
      }),
    };
  });
};

const buildResizeActions = ({
  allowResize,
  sizes,
  screenId,
  store,
  t,
  selectedItem,
  selectedWidget,
}: {
  allowResize: boolean;
  sizes: CustomizableWidget["supportedSizes"];
  screenId: CustomizationScreenId;
  store: CutomizationStore;
  t: TFunction;
  selectedItem: LayoutItem;
  selectedWidget: CustomizableWidget | undefined;
}): ResizeActionModel[] => {
  if (!allowResize) return [];
  if (sizes.length <= 1) return [];
  if (!selectedWidget) return [];
  return sizes.map((size) => ({
    size,
    label: t(`customization.sizes.${size}`),
    selected: selectedItem.size === size,
    onPress: () =>
      store.resizeGridItem(screenId, selectedItem.instanceId, size, selectedWidget),
  }));
};

const resolveCustomActionLabel = ({
  widget,
  action,
  i18n,
  t,
}: {
  widget: CustomizableWidget;
  action: NonNullable<CustomizableWidget["actions"]>[number];
  i18n: I18n;
  t: TFunction;
}): string =>
  resolveAddonActionLabel(
    action,
    (key, options) => {
      const addonKey = `${getAddonTranslationKey(widget.id)}.${key}`;
      const translated = i18n.t(addonKey, {
        ...options,
        ns: "addons",
        defaultValue: "",
      });
      return translated && translated !== addonKey ? translated : "";
    },
    (key, options) =>
      String(
        t(key, {
          ...options,
          defaultValue:
            typeof options?.defaultValue === "string"
              ? options.defaultValue
              : key,
        }),
      ),
  );

const buildCustomActions = ({
  selectedWidget,
  i18n,
  t,
}: {
  selectedWidget: CustomizableWidget | undefined;
  i18n: I18n;
  t: TFunction;
}): CustomActionModel[] =>
  (selectedWidget?.actions ?? []).map((action, index) => ({
    key: `${selectedWidget?.id}-action-${index}`,
    label: selectedWidget
      ? resolveCustomActionLabel({ widget: selectedWidget, action, i18n, t })
      : "",
    onPress: () => {
      if (selectedWidget) invokeWidgetAction(selectedWidget, index);
    },
  }));

export const resolveWidgetTitle = ({
  widget,
  i18n,
  t,
}: {
  widget: CustomizableWidget;
  i18n: I18n;
  t: TFunction;
}): string => {
  if (widget.source === "addon") {
    const addonKey = `${getAddonTranslationKey(widget.id)}.title`;
    const translated = i18n.t(addonKey, {
      ns: "addons",
      defaultValue: "",
    });
    if (translated && translated !== addonKey) return translated;
  }
  return t(widget.titleKey, { defaultValue: widget.id });
};

const collectUniqueWidgetSizes = (
  widget: CustomizableWidget | undefined,
): CustomizableWidget["supportedSizes"] =>
  widget?.supportedSizes.filter(
    (size, index, all) => all.indexOf(size) === index,
  ) ?? [];

const buildVisibilityActionFields = ({
  selectedItem,
  selectedWidget,
  screenId,
  setSelectedItemId,
  store,
  t,
}: {
  selectedItem: LayoutItem;
  selectedWidget: CustomizableWidget | undefined;
  screenId: CustomizationScreenId;
  setSelectedItemId: (id: string | null) => void;
  store: CutomizationStore;
  t: TFunction;
}) => ({
  allowHide: canHideWidget(selectedWidget, selectedItem),
  hideLabel: t("customization.hide"),
  onHide: () => {
    store.toggleVisibility(screenId, selectedItem.instanceId);
    setSelectedItemId(null);
  },
  allowRemove: canRemoveWidget(selectedWidget, selectedItem),
  removeLabel: t("customization.remove"),
  onRemove: () => {
    store.removeItem(screenId, selectedItem.instanceId);
    setSelectedItemId(null);
  },
});

export const buildCustomizationItemActionModel = ({
  activeEditMode,
  selectedItem,
  selectedWidget,
  isRTL,
  screenId,
  setSelectedItemId,
  i18n,
  t,
}: {
  activeEditMode: boolean;
  selectedItem: LayoutItem | null;
  selectedWidget: CustomizableWidget | undefined;
  isRTL: boolean;
  screenId: CustomizationScreenId;
  setSelectedItemId: (id: string | null) => void;
  i18n: I18n;
  t: TFunction;
}): CustomizationItemActionModel | null => {
  if (!activeEditMode || !selectedItem) return null;
  const store = useCustomizationStore.getState();
  const allowMove = canMoveWidget(selectedWidget, selectedItem);
  const allowResize = canResizeWidget(selectedWidget, selectedItem);
  const sizes = collectUniqueWidgetSizes(selectedWidget);
  const itemTitle = selectedWidget
    ? resolveWidgetTitle({ widget: selectedWidget, i18n, t })
    : selectedItem.widgetId;
  return {
    isRTL,
    title: t("customization.itemActionsTitle", { item: itemTitle }),
    deselectLabel: t("customization.deselectItem"),
    onDeselect: () => setSelectedItemId(null),
    allowMove,
    dragSelectedLabel: t("customization.dragSelectedItem"),
    moveStatusMessage: t("customization.moveStatus", {
      item: itemTitle,
      row: (selectedItem.row ?? 0) + 1,
      col: (selectedItem.col ?? 0) + 1,
    }),
    nudgeActions: buildNudgeActions({
      allowMove,
      isRTL,
      screenId,
      store,
      t,
      selectedItem,
      selectedWidget,
    }),
    resizeActions: buildResizeActions({
      allowResize,
      sizes,
      screenId,
      store,
      t,
      selectedItem,
      selectedWidget,
    }),
    ...buildVisibilityActionFields({
      selectedItem,
      selectedWidget,
      screenId,
      setSelectedItemId,
      store,
      t,
    }),
    customActions: buildCustomActions({ selectedWidget, i18n, t }),
  };
};
