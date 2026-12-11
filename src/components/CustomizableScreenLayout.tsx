import GridLayout from "@/src/components/GridLayout";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  useCustomizationStore,
  type LayoutItem,
  type WidgetSize,
} from "@/src/store/customizationStore";
import {
  addStandaloneAddonToScreen,
  removeStandaloneAddonFromScreen,
  updateStandaloneAddonPlacement,
} from "@/src/utils/addonManager";
import { router, useLocalSearchParams } from "expo-router";
import {
  NavigationContext,
  usePreventRemove,
} from "@react-navigation/native";
import type { NavigationAction } from "@react-navigation/routers";
import { useTranslation } from "react-i18next";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import type { ReactNode } from "react";

interface CustomizableScreenLayoutProps {
  screenId: string;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => ReactNode;
}

const PendingNavigationDispatcher = ({
  hasUnsavedChanges,
  pendingNavigationAction,
}: {
  hasUnsavedChanges: boolean;
  pendingNavigationAction: NavigationAction | null;
}) => {
  const navigation = useContext(NavigationContext) as {
    dispatch: (action: NavigationAction) => void;
  } | null;
  const handledNavigationAction = useRef<NavigationAction | null>(null);

  useEffect(() => {
    if (
      !hasUnsavedChanges &&
      pendingNavigationAction &&
      handledNavigationAction.current !== pendingNavigationAction
    ) {
      handledNavigationAction.current = pendingNavigationAction;
      if (navigation) navigation.dispatch(pendingNavigationAction);
      else router.back();
    }
  }, [hasUnsavedChanges, navigation, pendingNavigationAction]);

  return null;
};

const CustomizableScreenLayout = ({
  screenId,
  items,
  widgets,
  renderItem,
}: CustomizableScreenLayoutProps) => {
  const { t, i18n } = useTranslation();
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const isEditing = customize === "1";
  const [addItemsOpen, setAddItemsOpen] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{
    widget: CustomizableWidget;
    item: LayoutItem;
  }>();
  const [pendingNavigationAction, setPendingNavigationAction] =
    useState<NavigationAction | null>(null);
  const [registryError, setRegistryError] = useState(false);
  const [loadedWidgets, setLoadedWidgets] = useState<
    CustomizableWidget[] | null
  >(null);

  const storeIsEditing = useCustomizationStore((state) => state.isEditing);
  const persistedItems = useCustomizationStore(
    (state) => state.layouts[screenId] ?? [],
  );
  const draftItems = useCustomizationStore(
    (state) => state.draftLayouts?.[screenId] ?? [],
  );
  const beginEditing = useCustomizationStore((state) => state.beginEditing);
  const cancelEditing = useCustomizationStore((state) => state.cancelEditing);
  const saveEditing = useCustomizationStore((state) => state.saveEditing);
  const resetDraftScreen = useCustomizationStore(
    (state) => state.resetDraftScreen,
  );
  const addItem = useCustomizationStore((state) => state.addItem);
  const resolveConflictAndAdd = useCustomizationStore(
    (state) => state.resolveConflictAndAdd,
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const toggleVisibility = useCustomizationStore(
    (state) => state.toggleVisibility,
  );
  const moveGridItem = useCustomizationStore((state) => state.moveGridItem);
  const resizeGridItem = useCustomizationStore(
    (state) => state.resizeGridItem,
  );

  const activeEditMode = isEditing && storeIsEditing;
  const removeControlEdge = i18n.dir() === "rtl" ? "left-2" : "right-2";
  const displayedItems = activeEditMode ? draftItems : items;
  const resolvedWidgets = loadedWidgets ?? widgets;
  const hasUnsavedChanges =
    activeEditMode &&
    JSON.stringify(draftItems) !== JSON.stringify(persistedItems);

  const reloadRegistry = useCallback(() => {
    setRegistryError(false);
    void getUnifiedWidgetRegistry(screenId).then(
      setLoadedWidgets,
      (error: unknown) => {
        console.error(`Could not load customization registry for ${screenId}:`, error);
        setRegistryError(true);
      },
    );
  }, [screenId]);

  useEffect(() => {
    let active = true;
    void getUnifiedWidgetRegistry(screenId).then(
      (loaded) => {
        if (active) setLoadedWidgets(loaded);
      },
      (error: unknown) => {
        console.error(`Could not load customization registry for ${screenId}:`, error);
        if (active) setRegistryError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [screenId]);

  useEffect(() => {
    if (!isEditing) return;
    beginEditing();
    return () => cancelEditing();
  }, [beginEditing, cancelEditing, isEditing, screenId]);

  const persistDraft = useCallback(async () => {
    const state = useCustomizationStore.getState();
    const originalItems = state.layouts[screenId] ?? [];
    const nextItems = state.draftLayouts?.[screenId] ?? originalItems;
    const orderedItems = [...nextItems].sort(
      (left, right) => left.order - right.order,
    );
    try {
      for (const original of originalItems) {
        if (
          original.source === "addon" &&
          !nextItems.some((item) => item.instanceId === original.instanceId)
        ) {
          await removeStandaloneAddonFromScreen(
            original.widgetId,
            screenId,
            original.instanceId,
          );
        }
      }
      for (const [order, item] of orderedItems.entries()) {
        if (item.source !== "addon") continue;
        const existed = originalItems.some(
          (original) => original.instanceId === item.instanceId,
        );
        if (existed) {
          await updateStandaloneAddonPlacement(
            item.widgetId,
            screenId,
            item.instanceId,
            {
              order,
              size: item.size,
              position: { x: item.col ?? 0, y: item.row ?? order },
            },
          );
        } else {
          await addStandaloneAddonToScreen(item.widgetId, screenId, {
            instanceId: item.instanceId,
            order,
            size: item.size,
            position: { x: item.col ?? 0, y: item.row ?? order },
          });
        }
      }
      saveEditing();
      return true;
    } catch (error) {
      console.error("Could not save customization layout:", error);
      Alert.alert(
        t("customization.removeErrorTitle"),
        t("customization.placementError"),
      );
      return false;
    }
  }, [saveEditing, screenId, t]);

  usePreventRemove(hasUnsavedChanges, ({ data }) => {
    Alert.alert(
      t("customization.unsavedChangesTitle"),
      t("customization.unsavedChangesMessage"),
      [
        {
          text: t("customization.saveChanges"),
          onPress: () => {
            void persistDraft().then((saved) => {
              if (saved) {
                router.setParams({ customize: undefined });
                setPendingNavigationAction(data.action);
              }
            });
          },
        },
        {
          text: t("customization.discardChanges"),
          style: "destructive",
          onPress: () => {
            cancelEditing();
            router.setParams({ customize: undefined });
            setPendingNavigationAction(data.action);
          },
        },
        { text: t("General.CANCEL"), style: "cancel" },
      ],
    );
  });

  const onAddWidget = (widget: CustomizableWidget) => {
    const result = addItem(screenId, widget);
    if (result.status === "conflict") {
      setPendingConflict({ widget, item: result.item });
    } else if (result.status === "unsupported_screen") {
      Alert.alert(
        t("customization.unsupportedTitle"),
        t("customization.unsupportedMessage"),
      );
    } else if (result.status === "duplicate") {
      Alert.alert(
        t("customization.duplicateTitle"),
        t("customization.duplicateMessage"),
      );
    }
  };

  const onResolveConflict = (strategy: "replace" | "keep_both") => {
    if (!pendingConflict) return;
    const result = resolveConflictAndAdd(
      screenId,
      pendingConflict.widget,
      strategy,
      pendingConflict.item.instanceId,
    );
    if (result.status === "unsupported_screen") {
      Alert.alert(
        t("customization.unsupportedTitle"),
        t("customization.unsupportedMessage"),
      );
    } else if (result.status === "duplicate") {
      Alert.alert(
        t("customization.duplicateTitle"),
        t("customization.duplicateMessage"),
      );
    }
    setPendingConflict(undefined);
  };

  const resetToDefault = () =>
    Alert.alert(
      t("customization.resetTitle"),
      t("customization.resetMessage"),
      [
        {
          text: t("customization.reset"),
          style: "destructive",
          onPress: () => resetDraftScreen(screenId),
        },
        { text: t("General.CANCEL"), style: "cancel" },
      ],
    );

  if (!activeEditMode) {
    return (
      <>
        <PendingNavigationDispatcher
          hasUnsavedChanges={hasUnsavedChanges}
          pendingNavigationAction={pendingNavigationAction}
        />
        <GridLayout items={items} renderItem={renderItem} />
      </>
    );
  }

  const visibleItems = displayedItems.filter((item) => item.visible);
  const hiddenItems = displayedItems.filter((item) => !item.visible);

  return (
    <View className="gap-3">
      <PendingNavigationDispatcher
        hasUnsavedChanges={hasUnsavedChanges}
        pendingNavigationAction={pendingNavigationAction}
      />
      <Modal
        visible={Boolean(pendingConflict)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingConflict(undefined)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 p-5">
          <View className="w-full gap-3 rounded-2xl bg-white p-5 dark:bg-zinc-800">
            <Text className="text-lg font-bold text-black dark:text-white">
              {t("customization.prefixConflict")}
            </Text>
            <Text className="text-sm text-gray-700 dark:text-gray-300">
              {t("customization.conflictMessage")}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onResolveConflict("replace")}
              className="rounded-lg bg-emerald-600 p-3"
            >
              <Text className="text-center font-semibold text-white">
                {t("customization.replace")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onResolveConflict("keep_both")}
              className="rounded-lg border border-emerald-600 p-3"
            >
              <Text className="text-center font-semibold text-emerald-700 dark:text-lime-400">
                {t("customization.keepBoth")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPendingConflict(undefined)}
              className="rounded-lg bg-gray-100 p-3 dark:bg-zinc-700"
            >
              <Text className="text-center text-black dark:text-white">
                {t("customization.cancelConflict")}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <View className="gap-2 rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-900 dark:bg-zinc-900">
        <Text className="text-base font-bold text-black dark:text-white">
          {t("customization.editorTitle", {
            screen: t(`customization.screenNames.${screenId}`, {
              defaultValue: screenId,
            }),
          })}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void persistDraft().then((saved) => {
                if (saved) {
                  router.setParams({ customize: undefined });
                  router.back();
                }
              });
            }}
            className="rounded-lg bg-emerald-600 px-4 py-2"
          >
            <Text className="font-semibold text-white">
              {t("customization.save")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              cancelEditing();
              router.setParams({ customize: undefined });
              router.back();
            }}
            className="rounded-lg border border-gray-300 px-4 py-2 dark:border-zinc-600"
          >
            <Text className="font-semibold text-black dark:text-white">
              {t("General.CANCEL")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={resetToDefault}
            className="rounded-lg border border-gray-300 px-4 py-2 dark:border-zinc-600"
          >
            <Text className="font-semibold text-black dark:text-white">
              {t("customization.reset")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAddItemsOpen((open) => !open)}
            className="rounded-lg border border-emerald-600 px-4 py-2"
          >
            <Text className="font-semibold text-emerald-700 dark:text-lime-400">
              {t("customization.addWidget")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/(auth)/(tabs)/(home)/addonsStore")}
            className="rounded-lg border border-gray-300 px-4 py-2 dark:border-zinc-600"
          >
            <Text className="font-semibold text-black dark:text-white">
              {t("customization.openStore")}
            </Text>
          </Pressable>
        </View>
        {registryError ? (
          <Pressable
            accessibilityRole="button"
            onPress={reloadRegistry}
            className="rounded-lg bg-amber-100 p-3 dark:bg-amber-950"
          >
            <Text className="text-amber-900 dark:text-amber-100">
              {t("customization.registryError")}
            </Text>
          </Pressable>
        ) : null}
        {addItemsOpen
          ? resolvedWidgets
              .filter(
                (widget) =>
                  !widget.locked &&
                  widget.deliveryTarget === "standalone_widget",
              )
              .map((widget) => (
                <Pressable
                  key={widget.id}
                  accessibilityRole="button"
                  onPress={() => onAddWidget(widget)}
                  className="flex-row items-center justify-between rounded-lg border border-gray-200 p-3 dark:border-zinc-700"
                >
                  <Text className="flex-1 text-black dark:text-white">
                    {widget.source === "builtin" ? t(widget.titleKey) : widget.id}
                  </Text>
                  <Text className="font-semibold text-emerald-700 dark:text-lime-400">
                    {t("customization.add")}
                  </Text>
                </Pressable>
              ))
          : null}
        {hiddenItems.map((item) => (
          <Pressable
            key={item.instanceId}
            accessibilityRole="button"
            disabled={
              !canHideWidget(
                resolvedWidgets.find((widget) => widget.id === item.widgetId),
                item,
              )
            }
            onPress={() => toggleVisibility(screenId, item.instanceId)}
            className="rounded-lg border border-gray-200 p-3 dark:border-zinc-700"
          >
            <Text className="text-black dark:text-white">
              {t("customization.showItem", {
                item:
                  resolvedWidgets.find(
                    (widget) => widget.id === item.widgetId,
                  )?.source === "builtin"
                    ? t(
                        resolvedWidgets.find(
                          (widget) => widget.id === item.widgetId,
                        )!.titleKey,
                      )
                    : item.widgetId,
              })}
            </Text>
          </Pressable>
        ))}
      </View>

      <GridLayout
        items={visibleItems}
        editMode
        getSupportedSizes={(item) => {
          const widget = resolvedWidgets.find(
            (entry) => entry.id === item.widgetId,
          );
          return canResizeWidget(widget, item)
            ? (widget?.supportedSizes ?? [])
            : [];
        }}
        canMoveItem={(item) =>
          canMoveWidget(
            resolvedWidgets.find((widget) => widget.id === item.widgetId),
            item,
          )
        }
        canHideItem={(item) =>
          canHideWidget(
            resolvedWidgets.find((widget) => widget.id === item.widgetId),
            item,
          )
        }
        renderActions={(item) => {
          const widget = resolvedWidgets.find(
            (entry) => entry.id === item.widgetId,
          );
          return canRemoveWidget(widget, item) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("customization.remove")}
              onPress={() => removeItem(screenId, item.instanceId)}
              className={`absolute ${removeControlEdge} top-11 rounded-md bg-red-600 px-2 py-1`}
            >
              <Text className="text-xs font-semibold text-white">
                {t("customization.remove")}
              </Text>
            </Pressable>
          ) : null;
        }}
        onMoveItem={(item, row, col) =>
          moveGridItem(
            screenId,
            item.instanceId,
            row,
            col,
            resolvedWidgets.find((widget) => widget.id === item.widgetId),
          )
        }
        onHideItem={(item) => toggleVisibility(screenId, item.instanceId)}
        onResizeItem={(item, size: WidgetSize) => {
          const widget = resolvedWidgets.find(
            (entry) => entry.id === item.widgetId,
          );
          return widget
            ? resizeGridItem(screenId, item.instanceId, size, widget)
            : false;
        }}
        renderItem={renderItem}
      />
    </View>
  );
};

export default CustomizableScreenLayout;
