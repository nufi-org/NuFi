import { Ionicons } from "@expo/vector-icons";
import { CommonActions, NavigationContext } from "@react-navigation/native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { getAddonTranslationKey } from "@/src/i18n/addonTranslations";
import {
  isSafeExternalUrl,
  resolveAddonActionLabel,
  resolveAddonActionRoute,
} from "@/src/utils/addonRuntime";
import GridLayout from "@/src/components/GridLayout";
import {
  ItemActionsCollapseButton,
  useSetCustomizationItemActions,
  useSetCustomizationToolbar,
} from "@/src/components/CustomizationToolbarHost";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  useCustomizationStore,
  type LayoutItem,
  type CustomizationScreenId,
} from "@/src/store/customizationStore";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import {
  addStandaloneAddonToScreen,
  removeStandaloneAddonFromScreen,
  updateStandaloneAddonPlacement,
} from "@/src/utils/addonManager";
import { CUSTOMIZATION_SCREEN_ROUTES } from "@/src/screens/customization/screenRoutes";
import { getGridDimensions } from "@/src/utils/layoutGrid";

interface CustomizableScreenLayoutProps {
  screenId: CustomizationScreenId;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => React.ReactNode;
}

const actionButtonClass =
  "flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2";
const EDIT_FOOTER_CLEARANCE = 280;

const CustomizableScreenLayout = ({
  screenId,
  items,
  widgets,
  renderItem,
}: CustomizableScreenLayoutProps) => {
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

    let currentNavigation = navigation;
    while (currentNavigation) {
      const state = currentNavigation.getState();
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
        currentNavigation.dispatch(
          CommonActions.replaceParams({
            ...(params as Record<string, unknown>),
            customize: undefined,
            ...nestedParams,
          }),
        );
      }
      currentNavigation = currentNavigation.getParent() ?? undefined;
    }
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
    useCustomizationStore.getState().sanitizeDraftLayouts();
    const state = useCustomizationStore.getState();
    const previousItems = state.layouts[screenId] ?? [];
    const nextItems = state.draftLayouts?.[screenId] ?? previousItems;
    const previousById = new Map(
      previousItems.map((item) => [item.instanceId, item]),
    );
    const nextById = new Map(nextItems.map((item) => [item.instanceId, item]));
    setSaving(true);
    try {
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
            {
              text: t("customization.keepEditing"),
              style: "cancel" as const,
            },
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
      if (result.status === "conflict") {
        const resolveConflict = (conflictStrategy: "replace" | "keep_both") => {
          const resolved = store.resolveConflictAndAdd(
            screenId,
            widget,
            conflictStrategy,
            conflictStrategy === "replace" ? result.item.instanceId : undefined,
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
            {
              text: t("customization.cancelConflict"),
              style: "cancel",
            },
            {
              text: t("customization.keepBoth"),
              onPress: () => resolveConflict("keep_both"),
            },
            {
              text: t("customization.replace"),
              style: "destructive",
              onPress: () => resolveConflict("replace"),
            },
          ],
        );
        return;
      }
      if (result.status === "added") {
        setSelectedItemId(result.item.instanceId);
        setAddPickerOpen(false);
      } else if (
        result.status === "duplicate" ||
        result.status === "unsupported_screen"
      ) {
        Alert.alert(
          result.status === "duplicate"
            ? t("customization.duplicateTitle")
            : t("customization.unsupportedTitle"),
          result.status === "duplicate"
            ? t("customization.duplicateMessage")
            : t("customization.unsupportedMessage"),
        );
      }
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

  const invokeRegistryAction = useCallback(
    (widget: CustomizableWidget, actionIndex: number) => {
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
    },
    [],
  );

  const itemActions = useMemo(() => {
    if (!activeEditMode || !selectedItem) return null;
    const store = useCustomizationStore.getState();
    const allowMove = canMoveWidget(selectedWidget, selectedItem);
    const allowResize = canResizeWidget(selectedWidget, selectedItem);
    const allowHide = canHideWidget(selectedWidget, selectedItem);
    const allowRemove = canRemoveWidget(selectedWidget, selectedItem);
    const sizes =
      selectedWidget?.supportedSizes.filter(
        (size, index, all) => all.indexOf(size) === index,
      ) ?? [];
    const customActions = selectedWidget?.actions ?? [];
    const nudgeItem = (rowDelta: number, colDelta: number) => {
      if (!allowMove) return;
      store.moveGridItem(
        screenId,
        selectedItem.instanceId,
        Math.max(0, (selectedItem.row ?? 0) + rowDelta),
        Math.max(0, (selectedItem.col ?? 0) + colDelta),
        selectedWidget,
      );
    };

    return (
      <View
        testID="customization-item-action-bar"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="mx-3 mb-2 rounded-2xl border border-emerald-500/40 bg-white/95 px-3 py-2 shadow-xl dark:border-emerald-400/35 dark:bg-zinc-900/95"
      >
        <View className="mb-2 flex-row items-center justify-between gap-2">
          <Text
            numberOfLines={1}
            className="flex-1 text-sm font-bold text-zinc-900 dark:text-zinc-100"
          >
            {t("customization.itemActionsTitle", {
              item: selectedWidget
                ? resolveWidgetTitle(selectedWidget)
                : selectedItem.widgetId,
            })}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <ItemActionsCollapseButton />
            <Pressable
              testID="customization-deselect-item"
              accessibilityRole="button"
              accessibilityLabel={t("customization.deselectItem")}
              onPress={() => setSelectedItemId(null)}
              className="h-8 w-8 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800"
            >
              <Ionicons name="close" size={18} color="#71717a" />
            </Pressable>
          </View>
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          {allowMove ? (
            <>
              <View
                testID="customization-drag-selected"
                accessibilityRole="text"
                className="flex-row items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/50"
              >
                <Ionicons name="move-outline" size={16} color="#059669" />
                <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  {t("customization.dragSelectedItem")}
                </Text>
              </View>
              {(
                [
                  {
                    direction: "up",
                    icon: "arrow-up",
                    rowDelta: -1,
                    colDelta: 0,
                  },
                  {
                    direction: "down",
                    icon: "arrow-down",
                    rowDelta: 1,
                    colDelta: 0,
                  },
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
                ] as const
              ).map(({ direction, icon, rowDelta, colDelta }) => (
                <Pressable
                  key={direction}
                  testID={`customization-nudge-${direction}`}
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    `customization.nudge${direction[0].toUpperCase()}${direction.slice(1)}`,
                  )}
                  onPress={() => nudgeItem(rowDelta, colDelta)}
                  className="h-10 w-10 items-center justify-center rounded-xl border border-emerald-600/35 bg-emerald-50 dark:border-emerald-400/30 dark:bg-emerald-950/50"
                >
                  <Ionicons
                    name={icon}
                    size={18}
                    color={isRTL ? "#34d399" : "#059669"}
                  />
                </Pressable>
              ))}
            </>
          ) : null}
          {allowResize && sizes.length > 1
            ? sizes.map((size) => (
                <Pressable
                  key={size}
                  testID={`customization-resize-${size}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedItem.size === size }}
                  disabled={selectedItem.size === size}
                  onPress={() =>
                    store.resizeGridItem(
                      screenId,
                      selectedItem.instanceId,
                      size,
                      selectedWidget!,
                    )
                  }
                  className={`${actionButtonClass} ${
                    selectedItem.size === size
                      ? "border-emerald-600 bg-emerald-600"
                      : "border-gray-300 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-800"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      selectedItem.size === size
                        ? "text-white"
                        : "text-zinc-800 dark:text-zinc-200"
                    }`}
                  >
                    {t(`customization.sizes.${size}`)}
                  </Text>
                </Pressable>
              ))
            : null}
          {allowHide ? (
            <Pressable
              testID="customization-hide-selected"
              accessibilityRole="button"
              accessibilityLabel={t("customization.hide")}
              onPress={() => {
                store.toggleVisibility(screenId, selectedItem.instanceId);
                setSelectedItemId(null);
              }}
              className={`${actionButtonClass} border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40`}
            >
              <Ionicons name="eye-off-outline" size={16} color="#b45309" />
              <Text className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                {t("customization.hide")}
              </Text>
            </Pressable>
          ) : null}
          {allowRemove ? (
            <Pressable
              testID="customization-remove-selected"
              accessibilityRole="button"
              accessibilityLabel={t("customization.remove")}
              onPress={() => {
                store.removeItem(screenId, selectedItem.instanceId);
                setSelectedItemId(null);
              }}
              className={`${actionButtonClass} border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40`}
            >
              <Ionicons name="trash-outline" size={16} color="#dc2626" />
              <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
                {t("customization.remove")}
              </Text>
            </Pressable>
          ) : null}
          {customActions.map((action, index) => (
            <Pressable
              key={`${selectedWidget?.id}-action-${index}`}
              accessibilityRole="button"
              onPress={() => {
                if (selectedWidget) invokeRegistryAction(selectedWidget, index);
              }}
              className={`${actionButtonClass} border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/50`}
            >
              <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {resolveAddonActionLabel(
                  action,
                  (key, options) => {
                    if (!selectedWidget) return "";
                    const addonKey = `${getAddonTranslationKey(selectedWidget.id)}.${key}`;
                    const translated = i18n.t(addonKey, {
                      ...options,
                      ns: "addons",
                      defaultValue: "",
                    });
                    return translated && translated !== addonKey
                      ? translated
                      : "";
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
                )}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }, [
    activeEditMode,
    i18n,
    isRTL,
    invokeRegistryAction,
    resolveWidgetTitle,
    screenId,
    selectedItem,
    selectedWidget,
    t,
  ]);

  useEffect(() => {
    setActiveItemActions?.(screenId, itemActions);
    return () => setActiveItemActions?.(screenId, null);
  }, [itemActions, screenId, setActiveItemActions]);

  const availableWidgets = useMemo(
    () =>
      widgets.filter(
        (widget) =>
          widget.targetScreens?.includes(screenId) ??
          widget.screenId === screenId,
      ),
    [screenId, widgets],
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

  return (
    <View>
      <GridLayout
        items={items}
        grid={getGridDimensions(gridResolution)}
        editMode={activeEditMode}
        selectedItemId={selectedItemId}
        onSelectItem={handleSelectItem}
        renderItem={renderItem}
        canMoveItem={handleCanMoveItem}
        onMoveItem={handleMoveItem}
        onCommitGridMove={handleCommitGridMove}
        onMeasuredSpanChange={handleMeasuredSpanChange}
      />
      {activeEditMode ? (
        <View
          testID="customization-grid-footer-clearance"
          pointerEvents="none"
          style={{ height: EDIT_FOOTER_CLEARANCE }}
        />
      ) : null}
      {activeEditMode ? (
        <Modal
          visible={isAddPickerOpen}
          animationType="slide"
          transparent
          onRequestClose={() => setAddPickerOpen(false)}
        >
          <View className="flex-1 justify-end bg-black/40">
            <Pressable
              testID="customization-add-picker-backdrop"
              accessibilityRole="button"
              accessibilityLabel={t("customization.close")}
              onPress={() => setAddPickerOpen(false)}
              className="flex-1"
            />
            <View
              testID="customization-add-picker-sheet"
              style={{ maxHeight: "75%" }}
              className="overflow-hidden rounded-t-3xl bg-white p-4 dark:bg-zinc-900"
            >
              <View className="mb-3 flex-row items-center justify-between">
                <Text className="text-lg font-bold text-zinc-900 dark:text-white">
                  {t("customization.addPickerTitle")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("customization.close")}
                  onPress={() => setAddPickerOpen(false)}
                  className="rounded-full bg-gray-100 p-2 dark:bg-zinc-800"
                >
                  <Ionicons name="close" size={20} color="#71717a" />
                </Pressable>
              </View>
              {availableWidgets.length === 0 ? (
                <Text className="py-4 text-sm text-gray-500 dark:text-gray-400">
                  {t("customization.addPickerEmpty")}
                </Text>
              ) : (
                <ScrollView
                  testID="customization-add-picker-scroll"
                  style={{ flexShrink: 1 }}
                  contentContainerStyle={{ paddingBottom: 16 }}
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  {availableWidgets.map((widget) => (
                    <Pressable
                      key={widget.id}
                      testID={`customization-add-${widget.id}`}
                      accessibilityRole="button"
                      onPress={() => performAdd(widget)}
                      className="mb-2 flex-row items-center justify-between rounded-xl border border-gray-200 p-3 dark:border-zinc-700"
                    >
                      <Text className="flex-1 text-sm font-medium text-zinc-900 dark:text-white">
                        {resolveWidgetTitle(widget)}
                      </Text>
                      <Text className="ml-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {t("customization.add")}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
};

export default CustomizableScreenLayout;
