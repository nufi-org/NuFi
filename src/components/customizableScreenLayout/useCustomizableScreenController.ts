import { CommonActions, NavigationContext } from "@react-navigation/native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Alert, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import {
  useSetCustomizationItemActions,
  useSetCustomizationToolbar,
} from "@/src/components/CustomizationToolbarHost";
import { getAddonTranslationKey } from "@/src/i18n/addonTranslations";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import { CUSTOMIZATION_SCREEN_ROUTES } from "@/src/screens/customization/screenRoutes";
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
import { getGridDimensions } from "@/src/utils/layoutGrid";
import {
  CustomizationItemActionBar,
  type CustomizationAddPickerModel,
  type CustomizationItemActionModel,
  type NudgeActionModel,
} from "./CustomizableScreenSections";

export interface UseCustomizableScreenControllerProps {
  screenId: CustomizationScreenId;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => React.ReactNode;
}

const clearCustomizeParamAlongAncestors = (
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

const syncAddonPlacementsForScreen = async (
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
    const previous = previousById.get(item.instanceId);
    const position = { x: item.col ?? 0, y: item.row ?? 0 };
    if (!previous) {
      await addStandaloneAddonToScreen(item.widgetId, screenId, {
        instanceId: item.instanceId,
        order: item.order,
        size: item.size,
        position,
      });
    } else if (
      previous.order !== item.order ||
      previous.size !== item.size ||
      previous.row !== item.row ||
      previous.col !== item.col
    ) {
      await updateStandaloneAddonPlacement(
        item.widgetId,
        screenId,
        item.instanceId,
        { order: item.order, size: item.size, position },
      );
    }
  }

  for (const item of previousItems) {
    if (item.source === "addon" && !nextById.has(item.instanceId)) {
      await removeStandaloneAddonFromScreen(
        item.widgetId,
        screenId,
        item.instanceId,
      );
    }
  }
};

const invokeWidgetAction = (
  widget: CustomizableWidget,
  actionIndex: number,
) => {
  const action = widget.actions?.[actionIndex];
  if (!action) return;
  if (action.type === "open_store") {
    router.push("/addonsStore");
    return;
  }
  if (action.type === "open_url") {
    if (isSafeExternalUrl(action.url)) {
      void Linking.openURL(action.url);
    }
    return;
  }
  if (action.type === "navigate") {
    const route = resolveAddonActionRoute(action.screen);
    if (route) router.push(route as Href);
  }
};

const buildNudgeDirections = (isRTL: boolean) =>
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

export const useCustomizableScreenController = ({
  screenId,
  items,
  widgets,
  renderItem,
}: UseCustomizableScreenControllerProps) => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const navigation = useContext(NavigationContext);
  const setActiveToolbar = useSetCustomizationToolbar();
  const setActiveItemActions = useSetCustomizationItemActions();

  const isEditing = useCustomizationStore((state) => state.isEditing);
  const draftLayouts = useCustomizationStore((state) => state.draftLayouts);
  const layouts = useCustomizationStore((state) => state.layouts);
  const screenDraftHistory = useCustomizationStore(
    (state) => state.draftHistory[screenId],
  );
  const gridResolution = useCustomizationStore((state) => state.gridResolution);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isAddPickerOpen, setAddPickerOpen] = useState(false);
  const [isSaving, setSaving] = useState(false);

  const activeEditMode = customize === "1" && isEditing;
  const canUndo = (screenDraftHistory?.past.length ?? 0) > 0;
  const canRedo = (screenDraftHistory?.future.length ?? 0) > 0;

  const visibleItems = useMemo(
    () => items.filter((item) => item.visible),
    [items],
  );
  const selectedItem = useMemo(
    () =>
      visibleItems.find((item) => item.instanceId === selectedItemId) ?? null,
    [selectedItemId, visibleItems],
  );
  const selectedWidget = useMemo(
    () => widgets.find((widget) => widget.id === selectedItem?.widgetId),
    [selectedItem, widgets],
  );
  const hasUnsavedChanges = useMemo(
    () =>
      JSON.stringify(draftLayouts?.[screenId] ?? []) !==
      JSON.stringify(layouts[screenId] ?? []),
    [draftLayouts, layouts, screenId],
  );
  const grid = useMemo(
    () => getGridDimensions(gridResolution),
    [gridResolution],
  );

  useEffect(() => {
    if (customize === "1" && !isEditing) {
      useCustomizationStore.getState().beginEditing();
    }
  }, [customize, isEditing]);

  useEffect(() => {
    if (!activeEditMode) {
      setActiveToolbar?.(screenId, null);
      setActiveItemActions?.(screenId, null);
    }
  }, [activeEditMode, screenId, setActiveItemActions, setActiveToolbar]);

  const exitEditMode = useCallback(() => {
    useCustomizationStore.getState().cancelEditing();
    setSelectedItemId(null);
    setActiveToolbar?.(screenId, null);
    setActiveItemActions?.(screenId, null);
    clearCustomizeParamAlongAncestors(navigation);
    router.setParams({ customize: undefined });
    if (typeof router.canGoBack === "function" && router.canGoBack()) {
      router.back();
      return;
    }
    const route =
      CUSTOMIZATION_SCREEN_ROUTES[
        screenId as keyof typeof CUSTOMIZATION_SCREEN_ROUTES
      ];
    if (route) router.replace(route as Href);
  }, [navigation, screenId, setActiveItemActions, setActiveToolbar]);

  const saveEditMode = useCallback(async () => {
    const store = useCustomizationStore.getState();
    store.sanitizeDraftLayouts();
    const refreshed = useCustomizationStore.getState();
    const previousItems = refreshed.layouts[screenId] ?? [];
    const nextItems = refreshed.draftLayouts?.[screenId] ?? previousItems;
    setSaving(true);
    try {
      await syncAddonPlacementsForScreen(screenId, previousItems, nextItems);
      useCustomizationStore.getState().saveEditing();
      exitEditMode();
    } catch (error) {
      console.error(`Could not save customization for ${screenId}:`, error);
      Alert.alert(
        t("customization.removeErrorTitle"),
        t("customization.placementError"),
      );
    } finally {
      setSaving(false);
    }
  }, [exitEditMode, screenId, t]);

  const openAddPicker = useCallback(() => setAddPickerOpen(true), []);
  const closeAddPicker = useCallback(() => setAddPickerOpen(false), []);

  const toolbarConfig = useMemo(
    () => ({
      screenId,
      hasUnsavedChanges,
      canUndo,
      canRedo,
      isSaving,
      onBack: () => {
        if (!hasUnsavedChanges) {
          exitEditMode();
          return;
        }
        Alert.alert(
          t("customization.unsavedChangesTitle"),
          t("customization.unsavedChangesMessage"),
          [
            { text: t("customization.keepEditing"), style: "cancel" as const },
            {
              text: t("customization.discardAndExit"),
              style: "destructive" as const,
              onPress: exitEditMode,
            },
            {
              text: t("customization.saveAndExit"),
              onPress: () => void saveEditMode(),
            },
          ],
        );
      },
      onUndo: () => useCustomizationStore.getState().undoDraft(screenId),
      onRedo: () => useCustomizationStore.getState().redoDraft(screenId),
      onSave: () => void saveEditMode(),
      onCancel: exitEditMode,
      onReset: () =>
        useCustomizationStore.getState().resetDraftScreen(screenId),
      onOpenAdd: openAddPicker,
    }),
    [
      canRedo,
      canUndo,
      exitEditMode,
      hasUnsavedChanges,
      isSaving,
      openAddPicker,
      saveEditMode,
      screenId,
      t,
    ],
  );

  useEffect(() => {
    setActiveToolbar?.(screenId, activeEditMode ? toolbarConfig : null);
    return () => setActiveToolbar?.(screenId, null);
  }, [activeEditMode, screenId, setActiveToolbar, toolbarConfig]);

  const performAdd = useCallback(
    (widget: CustomizableWidget) => {
      const store = useCustomizationStore.getState();
      const result = store.addItem(screenId, widget);
      if (result.status === "added") {
        setSelectedItemId(result.item.instanceId);
        setAddPickerOpen(false);
        return;
      }
      if (result.status === "conflict") {
        const resolve = (strategy: "replace" | "keep_both") => {
          const resolved = store.resolveConflictAndAdd(
            screenId,
            widget,
            strategy,
            strategy === "replace" ? result.item.instanceId : undefined,
          );
          if (resolved.status === "added") {
            setSelectedItemId(resolved.item.instanceId);
            setAddPickerOpen(false);
          }
        };
        Alert.alert(
          t("customization.prefixConflict"),
          t("customization.conflictMessage"),
          [
            { text: t("customization.cancelConflict"), style: "cancel" },
            {
              text: t("customization.keepBoth"),
              onPress: () => resolve("keep_both"),
            },
            {
              text: t("customization.replace"),
              style: "destructive",
              onPress: () => resolve("replace"),
            },
          ],
        );
        return;
      }
      Alert.alert(
        result.status === "duplicate"
          ? t("customization.duplicateTitle")
          : t("customization.unsupportedTitle"),
        result.status === "duplicate"
          ? t("customization.duplicateMessage")
          : t("customization.unsupportedMessage"),
      );
    },
    [screenId, t],
  );

  const resolveWidgetTitle = useCallback(
    (widget: CustomizableWidget) => {
      if (widget.source === "addon") {
        const addonKey = `${getAddonTranslationKey(widget.id)}.title`;
        const translated = i18n.t(addonKey, {
          ns: "addons",
          defaultValue: "",
        });
        if (translated && translated !== addonKey) return translated;
      }
      return t(widget.titleKey, { defaultValue: widget.id });
    },
    [i18n, t],
  );

  const itemActionModel = useMemo<CustomizationItemActionModel | null>(() => {
    if (!activeEditMode || !selectedItem) return null;
    const store = useCustomizationStore.getState();
    const allowMove = canMoveWidget(selectedWidget, selectedItem);
    const allowResize = canResizeWidget(selectedWidget, selectedItem);
    const sizes =
      selectedWidget?.supportedSizes.filter(
        (size, index, all) => all.indexOf(size) === index,
      ) ?? [];

    const nudgeActions: NudgeActionModel[] = allowMove
      ? buildNudgeDirections(isRTL).map((entry) => ({
          direction: entry.direction,
          icon: entry.icon,
          label: t(
            `customization.nudge${entry.direction[0].toUpperCase()}${entry.direction.slice(1)}`,
          ),
          onPress: () =>
            store.moveGridItem(
              screenId,
              selectedItem.instanceId,
              Math.max(0, (selectedItem.row ?? 0) + entry.rowDelta),
              Math.max(0, (selectedItem.col ?? 0) + entry.colDelta),
              selectedWidget,
            ),
        }))
      : [];

    const resizeActions =
      allowResize && sizes.length > 1 && selectedWidget
        ? sizes.map((size) => ({
            size,
            label: t(`customization.sizes.${size}`),
            selected: selectedItem.size === size,
            onPress: () =>
              store.resizeGridItem(
                screenId,
                selectedItem.instanceId,
                size,
                selectedWidget,
              ),
          }))
        : [];

    const customActions = (selectedWidget?.actions ?? []).map(
      (action, index) => ({
        key: `${selectedWidget?.id}-action-${index}`,
        label: resolveAddonActionLabel(
          action,
          (key, options) => {
            if (!selectedWidget) return "";
            const addonKey = `${getAddonTranslationKey(selectedWidget.id)}.${key}`;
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
        ),
        onPress: () => {
          if (selectedWidget) invokeWidgetAction(selectedWidget, index);
        },
      }),
    );

    return {
      isRTL,
      title: t("customization.itemActionsTitle", {
        item: selectedWidget
          ? resolveWidgetTitle(selectedWidget)
          : selectedItem.widgetId,
      }),
      deselectLabel: t("customization.deselectItem"),
      onDeselect: () => setSelectedItemId(null),
      allowMove,
      dragSelectedLabel: t("customization.dragSelectedItem"),
      nudgeActions,
      resizeActions,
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
      customActions,
    };
  }, [
    activeEditMode,
    i18n,
    isRTL,
    resolveWidgetTitle,
    screenId,
    selectedItem,
    selectedWidget,
    t,
  ]);

  useEffect(() => {
    setActiveItemActions?.(
      screenId,
      itemActionModel
        ? React.createElement(CustomizationItemActionBar, {
            model: itemActionModel,
          })
        : null,
    );
    return () => setActiveItemActions?.(screenId, null);
  }, [itemActionModel, screenId, setActiveItemActions]);

  const availableWidgets = useMemo(
    () =>
      widgets.filter(
        (widget) =>
          widget.targetScreens?.includes(screenId) ??
          widget.screenId === screenId,
      ),
    [screenId, widgets],
  );

  const addPickerModel = useMemo<CustomizationAddPickerModel>(
    () => ({
      visible: isAddPickerOpen,
      title: t("customization.addPickerTitle"),
      closeLabel: t("customization.close"),
      emptyLabel: t("customization.addPickerEmpty"),
      addLabel: t("customization.add"),
      onClose: closeAddPicker,
      widgets: availableWidgets.map((widget) => ({
        id: widget.id,
        title: resolveWidgetTitle(widget),
        onAdd: () => performAdd(widget),
      })),
    }),
    [
      availableWidgets,
      closeAddPicker,
      isAddPickerOpen,
      performAdd,
      resolveWidgetTitle,
      t,
    ],
  );

  const handleSelectItem = useCallback(
    (item: LayoutItem | null) =>
      setSelectedItemId((current) =>
        item?.instanceId === current ? null : (item?.instanceId ?? null),
      ),
    [],
  );

  const handleCanMoveItem = useCallback(
    (item: LayoutItem) =>
      canMoveWidget(
        widgets.find((widget) => widget.id === item.widgetId),
        item,
      ),
    [widgets],
  );

  const handleMoveItem = useCallback(
    (item: LayoutItem, row: number, col: number) =>
      useCustomizationStore.getState().moveGridItem(
        screenId,
        item.instanceId,
        row,
        col,
        widgets.find((widget) => widget.id === item.widgetId),
      ),
    [screenId, widgets],
  );

  const handleCommitGridMove = useCallback(
    (
      item: LayoutItem,
      row: number,
      col: number,
      pushedItems: { instanceId: string; row: number; col: number }[],
      span: { colSpan: number; rowSpan: number },
    ) =>
      useCustomizationStore.getState().applyGridMove(
        screenId,
        item.instanceId,
        row,
        col,
        pushedItems,
        span,
        widgets.find((widget) => widget.id === item.widgetId),
      ),
    [screenId, widgets],
  );

  const handleMeasuredSpanChange = useCallback(
    (item: LayoutItem, span: { colSpan: number; rowSpan: number }) => {
      useCustomizationStore
        .getState()
        .setMeasuredItemSpan(screenId, item.instanceId, span);
    },
    [screenId],
  );

  return {
    activeEditMode,
    addPickerModel,
    gridProps: {
      items,
      grid,
      editMode: activeEditMode,
      selectedItemId,
      onSelectItem: handleSelectItem,
      renderItem,
      canMoveItem: handleCanMoveItem,
      onMoveItem: handleMoveItem,
      onCommitGridMove: handleCommitGridMove,
      onMeasuredSpanChange: handleMeasuredSpanChange,
    },
  };
};
