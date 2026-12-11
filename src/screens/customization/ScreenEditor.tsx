import ScreenView from "@/src/components/ScreenView";
import {
  getUnifiedWidgetRegistry,
  normalizeCustomizationScreen,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  addStandaloneAddonToScreen,
  getAddonScreenPlacements,
  removeStandaloneAddonFromScreen,
  updateStandaloneAddonPlacement,
} from "@/src/utils/addonManager";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import {
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
} from "@/src/store/customizationStore";
import {
  NavigationContext,
  usePreventRemove,
} from "@react-navigation/native";
import type { NavigationAction } from "@react-navigation/routers";
import { router, useLocalSearchParams } from "expo-router";
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import GridLayout from "@/src/components/GridLayout";

const GuardedPreventRemove = ({
  hasUnsavedChanges,
  persistDraftEdits,
  cancelEditing,
  setPendingNavigationAction,
}: {
  hasUnsavedChanges: boolean;
  persistDraftEdits: () => Promise<boolean>;
  cancelEditing: () => void;
  setPendingNavigationAction: (action: NavigationAction | null) => void;
}) => {
  const { t } = useTranslation();

  usePreventRemove(hasUnsavedChanges, ({ data }) => {
    Alert.alert(
      t("customization.unsavedChangesTitle"),
      t("customization.unsavedChangesMessage"),
      [
        {
          text: t("customization.saveChanges"),
          onPress: () => {
            void persistDraftEdits().then((saved) => {
              if (saved) setPendingNavigationAction(data.action);
            });
          },
        },
        {
          text: t("customization.discardChanges"),
          style: "destructive",
          onPress: () => {
            cancelEditing();
            setPendingNavigationAction(data.action);
          },
        },
        { text: t("General.CANCEL"), style: "cancel" },
      ],
    );
  });

  return null;
};

const EditorNavigationController = ({
  hasUnsavedChanges,
  persistDraftEdits,
  cancelEditing,
  setPendingNavigationAction,
  pendingNavigationAction,
  pendingBack,
}: {
  hasUnsavedChanges: boolean;
  persistDraftEdits: () => Promise<boolean>;
  cancelEditing: () => void;
  setPendingNavigationAction: (action: NavigationAction | null) => void;
  pendingNavigationAction: NavigationAction | null;
  pendingBack: boolean;
}) => {
  const navigation = useContext(NavigationContext) as any;
  const handledNavigationAction = useRef<NavigationAction | null>(null);
  const handledBackRequest = useRef(false);

  useEffect(() => {
    if (hasUnsavedChanges) return;
    if (
      pendingNavigationAction &&
      handledNavigationAction.current !== pendingNavigationAction
    ) {
      handledNavigationAction.current = pendingNavigationAction;
      if (navigation && typeof navigation.dispatch === "function") {
        navigation.dispatch(pendingNavigationAction);
      } else {
        router.back();
      }
    } else if (pendingBack && !handledBackRequest.current) {
      handledBackRequest.current = true;
      router.back();
    }
  }, [hasUnsavedChanges, navigation, pendingBack, pendingNavigationAction]);

  if (!navigation) {
    return null;
  }

  return (
    <GuardedPreventRemove
      hasUnsavedChanges={hasUnsavedChanges}
      persistDraftEdits={persistDraftEdits}
      cancelEditing={cancelEditing}
      setPendingNavigationAction={setPendingNavigationAction}
    />
  );
};

const ScreenEditor = () => {
  const { t } = useTranslation();
  const { screen } = useLocalSearchParams<{ screen?: string }>();
  const screenId = normalizeCustomizationScreen(screen);

  const [registry, setRegistry] = useState<CustomizableWidget[]>([]);
  const [registryError, setRegistryError] = useState(false);
  const [pendingNavigationAction, setPendingNavigationAction] =
    useState<NavigationAction | null>(null);
  const [pendingBack, setPendingBack] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{
    widget: CustomizableWidget;
    item: LayoutItem;
    screenId: string;
  }>();

  const items = useCustomizationStore((state) =>
    (state.isEditing
      ? state.draftLayouts?.[screenId]
      : state.layouts[screenId]) ?? [],
  );
  const persistedItems = useCustomizationStore(
    (state) => state.layouts[screenId] ?? [],
  );
  const isEditing = useCustomizationStore((state) => state.isEditing);
  const hasUnsavedChanges =
    isEditing && JSON.stringify(items) !== JSON.stringify(persistedItems);
  const beginEditing = useCustomizationStore((state) => state.beginEditing);
  const cancelEditing = useCustomizationStore((state) => state.cancelEditing);
  const saveEditing = useCustomizationStore((state) => state.saveEditing);
  const resetDraftScreen = useCustomizationStore(
    (state) => state.resetDraftScreen,
  );
  const moveGridItem = useCustomizationStore(
    (state) => state.moveGridItem,
  );
  const resizeGridItem = useCustomizationStore(
    (state) => state.resizeGridItem,
  );
  const addItem = useCustomizationStore((state) => state.addItem);
  const resolveConflictAndAdd = useCustomizationStore(
    (state) => state.resolveConflictAndAdd,
  );
  const replaceItem = useCustomizationStore((state) => state.replaceItem);
  const rollbackReplacement = useCustomizationStore(
    (state) => state.rollbackReplacement,
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const moveItem = useCustomizationStore((state) => state.moveItem);
  const toggleVisibility = useCustomizationStore(
    (state) => state.toggleVisibility,
  );
  const resetScreenToDefault = useCustomizationStore(
    (state) => state.resetScreenToDefault,
  );

  const loadRegistry = useCallback(() => {
    setRegistryError(false);
    void getUnifiedWidgetRegistry(screenId).then(setRegistry, () =>
      setRegistryError(true),
    );
  }, [screenId]);

  useEffect(() => {
    let active = true;
    void getUnifiedWidgetRegistry(screenId).then(setRegistry, () => {
      if (active) setRegistryError(true);
    });
    return () => {
      active = false;
    };
  }, [screenId]);

  useEffect(() => {
    beginEditing();
    return () => cancelEditing();
  }, [beginEditing, cancelEditing, screenId]);

  const displayedItems = useMemo(
    () => [...items].sort((left, right) => left.order - right.order),
    [items],
  );
  const visibleItems = displayedItems.filter((item) => item.visible);
  const hiddenItems = displayedItems.filter((item) => !item.visible);
  const availableWidgets = registry.filter((widget) => !widget.locked);

  const addWidget = (widget: CustomizableWidget) => {
    const result = addItem(screenId, widget);
    if (result.status === "conflict") {
      setPendingConflict({
        widget,
        item: result.item,
        screenId: result.screenId,
      });
    } else if (result.status === "duplicate") {
      Alert.alert(
        t("customization.duplicateTitle"),
        t("customization.duplicateMessage"),
      );
    } else if (result.status === "unsupported_screen") {
      Alert.alert(
        t("customization.unsupportedTitle"),
        t("customization.unsupportedMessage"),
      );
    } else if (result.status === "added") {
      syncAddonPlacement(widget, screenId, result);
    }
  };

  const syncAddonPlacement = (
    widget: CustomizableWidget,
    destination: string,
    result: ReturnType<typeof addItem>,
    replaced?: { item: LayoutItem; screenId: string },
  ) => {
    if (result.status !== "added") return;
    if (useCustomizationStore.getState().isEditing) return;
    void (async () => {
      let newlyAddedPlacement = false;
      try {
        if (widget.source === "addon") {
          const placement = await addStandaloneAddonToScreen(
            widget.id,
            destination,
            {
              instanceId: result.item.instanceId,
              order: result.item.order,
              size: result.item.size,
            },
          );
          newlyAddedPlacement = placement.added;
          if (placement.isDuplicate) {
            Alert.alert(
              t("customization.duplicateTitle"),
              t(placement.warningKey ?? "customization.duplicateAddonWarning"),
            );
          }
        }
        if (replaced?.item.source === "addon") {
          await removeStandaloneAddonFromScreen(
            replaced.item.widgetId,
            replaced.screenId,
            replaced.item.instanceId,
          );
        }
      } catch {
        if (newlyAddedPlacement) {
          try {
            await removeStandaloneAddonFromScreen(
              widget.id,
              destination,
              result.item.instanceId,
            );
          } catch {
            console.error("Could not roll back an addon placement.");
          }
        }
        if (replaced) {
          rollbackReplacement(
            replaced.screenId,
            result.item.instanceId,
            replaced.item,
          );
        } else {
          removeItem(destination, result.item.instanceId);
        }
        Alert.alert(
          t("customization.removeErrorTitle"),
          t("customization.placementError"),
        );
      }
    })();
  };

  const persistAddonOrders = async (targetScreen: string) => {
    const currentItems =
      useCustomizationStore.getState().layouts[targetScreen] ?? [];
    for (const [order, item] of currentItems.entries()) {
      if (item.source !== "addon") continue;
      await updateStandaloneAddonPlacement(
        item.widgetId,
        targetScreen,
        item.instanceId,
        { order },
      );
    }
  };

  const moveWidget = async (
    targetScreen: string,
    instanceId: string,
    order: number,
  ) => {
    moveItem(targetScreen, instanceId, order);
    if (useCustomizationStore.getState().isEditing) return;
    try {
      await persistAddonOrders(targetScreen);
    } catch (error) {
      console.error("Could not save addon placement order:", error);
      Alert.alert(
        t("customization.removeErrorTitle"),
        t("customization.placementError"),
      );
    }
  };

  const resolveConflict = (strategy: "replace" | "keep_both") => {
    if (!pendingConflict) return;
    const result = resolveConflictAndAdd(
      screenId,
      pendingConflict.widget,
      strategy,
      pendingConflict.item.instanceId,
    );
    if (result.status === "added") {
      const target =
        strategy === "replace" ? pendingConflict.screenId : screenId;
      syncAddonPlacement(
        pendingConflict.widget,
        target,
        result,
        strategy === "replace" ? pendingConflict : undefined,
      );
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
    setPendingConflict(undefined);
  };

  const chooseReplacement = (item: LayoutItem) => {
    const alternatives = registry.filter(
      (widget) => widget.id !== item.widgetId && !widget.locked,
    );
    if (alternatives.length === 0) return;
    Alert.alert(
      t("customization.replace"),
      t("customization.chooseReplacement"),
      [
        ...alternatives.map((widget) => ({
          text: widget.source === "builtin" ? t(widget.titleKey) : widget.id,
          onPress: () => {
            const result = replaceItem(screenId, item.instanceId, widget);
            if (result.status === "added") {
              syncAddonPlacement(widget, screenId, result, {
                item,
                screenId,
              });
            } else if (result.status === "duplicate") {
              Alert.alert(
                t("customization.duplicateTitle"),
                t("customization.duplicateMessage"),
              );
            } else if (result.status === "unsupported_screen") {
              Alert.alert(
                t("customization.unsupportedTitle"),
                t("customization.unsupportedMessage"),
              );
            }
          },
        })),
        { text: t("General.CANCEL"), style: "cancel" as const },
      ],
    );
  };

  const persistDraftEdits = useCallback(async () => {
    const state = useCustomizationStore.getState();
    const originalItems = state.layouts[screenId] ?? [];
    const draftItems = state.draftLayouts?.[screenId] ?? originalItems;
    const orderedDraftItems = [...draftItems].sort(
      (left, right) => left.order - right.order,
    );

    try {
      for (const original of originalItems) {
        if (
          original.source === "addon" &&
          !draftItems.some((item) => item.instanceId === original.instanceId)
        ) {
          await removeStandaloneAddonFromScreen(
            original.widgetId,
            screenId,
            original.instanceId,
          );
        }
      }
      for (const [order, item] of orderedDraftItems.entries()) {
        if (item.source !== "addon") continue;
        const exists = originalItems.some(
          (original) => original.instanceId === item.instanceId,
        );
        if (exists) {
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

  const saveDraftEdits = async () => {
    if (await persistDraftEdits()) setPendingBack(true);
  };

  const discardDraftEdits = () => {
    cancelEditing();
    setPendingBack(true);
  };

  const confirmReset = () =>
    Alert.alert(
      t("customization.resetTitle"),
      t("customization.resetMessage"),
      [
        {
          text: t("customization.reset"),
          style: "destructive",
          onPress: () => {
            if (useCustomizationStore.getState().isEditing) {
              resetDraftScreen(screenId);
              return;
            }
            void Promise.all(
              registry
                .filter((widget) => widget.source === "addon")
                .flatMap((widget) => {
                  const screenPlacements = widget.installedWidget
                    ? getAddonScreenPlacements(widget.installedWidget, screenId)
                    : [];
                  return screenPlacements.map((placement) =>
                    removeStandaloneAddonFromScreen(
                      widget.id,
                      screenId,
                      placement.instanceId,
                    ),
                  );
                }),
            )
              .then(() => resetScreenToDefault(screenId))
              .catch(() =>
                Alert.alert(
                  t("customization.registryError"),
                  t("customization.placementError"),
                ),
              );
          },
        },
        { text: t("General.CANCEL"), style: "cancel" },
      ],
    );

  const renderItem = (item: LayoutItem) => {
    const widget = registry.find((entry) => entry.id === item.widgetId);
    const title =
      widget?.source === "builtin" ? t(widget.titleKey) : item.widgetId;
    const locked = Boolean(item.locked || widget?.locked);
    return (
      <View className="gap-2 rounded-xl bg-white px-4 pb-3 pt-12 shadow-sm dark:bg-zinc-800">
        <View className="flex-row items-center justify-between">
          <View className="min-w-0 flex-1">
            <Text className="font-semibold text-black dark:text-white">
              {title}
            </Text>
            <Text className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {t("customization.size")} {t(`customization.sizes.${item.size}`)}
            </Text>
          </View>
          {locked ? (
            <Text className="text-xs text-amber-700 dark:text-amber-300">
              {t("customization.locked")}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  const renderItemActions = (
    item: LayoutItem,
    index: number,
    hidden = false,
  ) => {
    const widget = registry.find((entry) => entry.id === item.widgetId);
    const canMove = isEditing && canMoveWidget(widget, item);
    return (
      <View className="mt-2 flex-row flex-wrap gap-2">
        {!hidden ? (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={!canMove || index === 0}
              onPress={() => void moveWidget(screenId, item.instanceId, index - 1)}
              className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
            >
              <Text className="dark:text-white">{t("customization.moveUp")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canMove || index === displayedItems.length - 1}
              onPress={() => void moveWidget(screenId, item.instanceId, index + 1)}
              className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
            >
              <Text className="dark:text-white">
                {t("customization.moveDown")}
              </Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!canHideWidget(widget, item)}
            onPress={() => toggleVisibility(screenId, item.instanceId)}
            className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
          >
            <Text className="dark:text-white">{t("customization.show")}</Text>
          </Pressable>
        )}
        {canRemoveWidget(widget, item) ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => chooseReplacement(item)}
              className="rounded-lg border border-emerald-600 px-3 py-2"
            >
              <Text className="text-emerald-700 dark:text-lime-400">
                {t("customization.replace")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const remove = () => removeItem(screenId, item.instanceId);
                if (useCustomizationStore.getState().isEditing) {
                  remove();
                  return;
                }
                if (item.source === "addon") {
                  void removeStandaloneAddonFromScreen(
                    item.widgetId,
                    screenId,
                    item.instanceId,
                  ).then(remove, () =>
                    Alert.alert(
                      t("customization.removeErrorTitle"),
                      t("customization.placementError"),
                    ),
                  );
                } else {
                  remove();
                }
              }}
              className="rounded-lg border border-red-500 px-3 py-2"
            >
              <Text className="text-red-600 dark:text-red-400">
                {t("customization.remove")}
              </Text>
            </Pressable>
          </>
        ) : null}
      </View>
    );
  };

  return (
    <ScreenView scrollable padding>
      <EditorNavigationController
        hasUnsavedChanges={hasUnsavedChanges}
        persistDraftEdits={persistDraftEdits}
        cancelEditing={cancelEditing}
        setPendingNavigationAction={setPendingNavigationAction}
        pendingNavigationAction={pendingNavigationAction}
        pendingBack={pendingBack}
      />
      <Modal
        visible={Boolean(pendingConflict)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPendingConflict(undefined);
        }}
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
              onPress={() => resolveConflict("replace")}
              className="rounded-lg bg-emerald-600 p-3"
            >
              <Text className="text-center font-semibold text-white">
                {t("customization.replace")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => resolveConflict("keep_both")}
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
      <View className="gap-3 pb-8">
        <Text className="text-xl font-bold text-black dark:text-white">
          {t("customization.editorTitle", {
            screen: t(`customization.screenNames.${screenId}`, {
              defaultValue: t("home.HEADER_TITLE"),
            }),
          })}
        </Text>
        {isEditing ? (
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => void saveDraftEdits()}
              className="flex-1 rounded-lg bg-emerald-600 p-3"
            >
              <Text className="text-center font-semibold text-white">
                {t("customization.save")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={discardDraftEdits}
              className="flex-1 rounded-lg border border-gray-300 p-3 dark:border-zinc-600"
            >
              <Text className="text-center font-semibold text-black dark:text-white">
                {t("General.CANCEL")}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {registryError ? (
          <Pressable
            accessibilityRole="button"
            onPress={loadRegistry}
            className="rounded-lg bg-amber-100 p-3 dark:bg-amber-950"
          >
            <Text className="text-amber-900 dark:text-amber-100">
              {t("customization.registryError")}
            </Text>
          </Pressable>
        ) : null}
        <GridLayout
          items={visibleItems}
          editMode={isEditing}
          renderItem={renderItem}
          getSupportedSizes={(item) => {
            const widget = registry.find(
              (entry) => entry.id === item.widgetId,
            );
            return canResizeWidget(widget, item)
              ? (widget?.supportedSizes ?? [])
              : [];
          }}
          canMoveItem={(item) =>
            canMoveWidget(
              registry.find((widget) => widget.id === item.widgetId),
              item,
            )
          }
          canHideItem={(item) =>
            canHideWidget(
              registry.find((widget) => widget.id === item.widgetId),
              item,
            )
          }
          renderActions={(item) =>
            renderItemActions(
              item,
              displayedItems.findIndex(
                (entry) => entry.instanceId === item.instanceId,
              ),
            )
          }
          onMoveItem={(item, row, col) => {
            const widget = registry.find((entry) => entry.id === item.widgetId);
            return moveGridItem(
              screenId,
              item.instanceId,
              row,
              col,
              widget,
            );
          }}
          onHideItem={(item) => toggleVisibility(screenId, item.instanceId)}
          onResizeItem={(item, size) => {
            const widget = registry.find((entry) => entry.id === item.widgetId);
            if (!widget) return false;
            const resized = resizeGridItem(
              screenId,
              item.instanceId,
              size,
              widget,
            );
            if (!resized) {
              Alert.alert(
                t("customization.unsupportedTitle"),
                t("customization.unsupportedMessage"),
              );
            }
            return resized;
          }}
        />
        {hiddenItems.length > 0 ? (
          <View className="gap-3">
            <Text className="mt-3 text-lg font-bold text-black dark:text-white">
              {t("customization.hiddenItems")}
            </Text>
            {hiddenItems.map((item) => (
              <View key={item.instanceId}>
                {renderItem(item)}
                {renderItemActions(
                  item,
                  displayedItems.findIndex(
                    (entry) => entry.instanceId === item.instanceId,
                  ),
                  true,
                )}
              </View>
            ))}
          </View>
        ) : null}

        <Text className="mt-3 text-lg font-bold text-black dark:text-white">
          {t("customization.addWidget")}
        </Text>
        {isEditing
          ? availableWidgets.map((widget) => (
          <Pressable
            key={widget.id}
            accessibilityRole="button"
            onPress={() => addWidget(widget)}
            className="flex-row items-center justify-between rounded-xl border border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Text className="flex-1 font-medium text-black dark:text-white">
              {widget.source === "builtin" ? t(widget.titleKey) : widget.id}
            </Text>
            <Text className="font-semibold text-emerald-700 dark:text-lime-400">
              {t("customization.add")}
            </Text>
          </Pressable>
            ))
          : null}
        {isEditing ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/addonsStore")}
              className="rounded-xl border border-dashed border-emerald-600 p-4"
            >
              <Text className="text-center font-semibold text-emerald-700 dark:text-lime-400">
                {t("customization.openStore")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={confirmReset}
              className="mt-2 rounded-xl bg-gray-200 p-4 dark:bg-zinc-700"
            >
              <Text className="text-center font-semibold text-black dark:text-white">
                {t("customization.reset")}
              </Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </ScreenView>
  );
};

export default ScreenEditor;
