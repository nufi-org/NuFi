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
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

const ScreenEditor = () => {
  const { t } = useTranslation();
  const { screen } = useLocalSearchParams<{ screen?: string }>();
  const screenId = normalizeCustomizationScreen(screen);
  const [registry, setRegistry] = useState<CustomizableWidget[]>([]);
  const [registryError, setRegistryError] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<{
    widget: CustomizableWidget;
    item: LayoutItem;
    screenId: string;
  }>();
  const [choosingOtherScreen, setChoosingOtherScreen] = useState(false);
  const items = useCustomizationStore((state) => state.layouts[screenId] ?? []);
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
  const resizeItem = useCustomizationStore((state) => state.resizeItem);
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

  const displayedItems = useMemo(
    () => [...items].sort((left, right) => left.order - right.order),
    [items],
  );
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

  const resizeWidget = async (
    targetScreen: string,
    item: LayoutItem,
    size: "compact" | "half" | "full",
    widget: CustomizableWidget,
  ) => {
    resizeItem(targetScreen, item.instanceId, size, widget);
    if (item.source !== "addon") return;
    try {
      await updateStandaloneAddonPlacement(
        item.widgetId,
        targetScreen,
        item.instanceId,
        { size },
      );
    } catch (error) {
      console.error("Could not save addon placement size:", error);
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

  const resolveToOtherScreen = (destination: string) => {
    if (!pendingConflict) return;
    const result = resolveConflictAndAdd(
      screenId,
      pendingConflict.widget,
      "another_screen",
      pendingConflict.item.instanceId,
      destination,
    );
    if (result.status === "added") {
      syncAddonPlacement(pendingConflict.widget, destination, result);
      setPendingConflict(undefined);
      setChoosingOtherScreen(false);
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

  const otherSupportedScreens = pendingConflict
    ? (
        pendingConflict.widget.targetScreens ?? [
          pendingConflict.widget.screenId,
        ]
      ).filter((target) => target !== screenId)
    : [];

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

  const confirmReset = () =>
    Alert.alert(
      t("customization.resetTitle"),
      t("customization.resetMessage"),
      [
        {
          text: t("customization.reset"),
          style: "destructive",
          onPress: () => {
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

  const renderItem = (item: LayoutItem, index: number) => {
    const widget = registry.find((entry) => entry.id === item.widgetId);
    const title =
      widget?.source === "builtin" ? t(widget.titleKey) : item.widgetId;
    const locked = Boolean(item.locked || widget?.locked);
    const sizes = widget?.supportedSizes ?? ["compact", "half", "full"];

    return (
      <View
        key={item.instanceId}
        className="gap-3 rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-800"
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-1">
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

        <View className="flex-row flex-wrap gap-2">
          <Pressable
            accessibilityRole="button"
            disabled={index === 0}
            onPress={() =>
              void moveWidget(screenId, item.instanceId, index - 1)
            }
            className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
          >
            <Text className="dark:text-white">{t("customization.moveUp")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={index === displayedItems.length - 1}
            onPress={() =>
              void moveWidget(screenId, item.instanceId, index + 1)
            }
            className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
          >
            <Text className="dark:text-white">
              {t("customization.moveDown")}
            </Text>
          </Pressable>
          {sizes.map((size) => (
            <Pressable
              key={size}
              accessibilityRole="button"
              onPress={() =>
                widget && void resizeWidget(screenId, item, size, widget)
              }
              className={`rounded-lg border px-3 py-2 ${
                item.size === size
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950"
                  : "border-gray-300 dark:border-zinc-600"
              }`}
            >
              <Text className="dark:text-white">
                {t(`customization.sizes.${size}`)}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            disabled={locked}
            onPress={() => toggleVisibility(screenId, item.instanceId)}
            className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
          >
            <Text className="dark:text-white">
              {item.visible ? t("customization.hide") : t("customization.show")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={locked}
            onPress={() => chooseReplacement(item)}
            className="rounded-lg border border-emerald-600 px-3 py-2"
          >
            <Text className="text-emerald-700 dark:text-lime-400">
              {t("customization.replace")}
            </Text>
          </Pressable>
          {!locked ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const remove = () => removeItem(screenId, item.instanceId);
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
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <ScreenView scrollable padding>
      <Modal
        visible={Boolean(pendingConflict)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPendingConflict(undefined);
          setChoosingOtherScreen(false);
        }}
      >
        <View className="flex-1 items-center justify-center bg-black/50 p-5">
          <View className="w-full gap-3 rounded-2xl bg-white p-5 dark:bg-zinc-800">
            <Text className="text-lg font-bold text-black dark:text-white">
              {t("customization.prefixConflict")}
            </Text>
            <Text className="text-sm text-gray-700 dark:text-gray-300">
              {t("customization.conflictAcrossScreens", {
                screen: pendingConflict
                  ? t(`customization.screenNames.${pendingConflict.screenId}`, {
                      defaultValue: pendingConflict.screenId,
                    })
                  : "",
              })}
            </Text>
            {choosingOtherScreen
              ? otherSupportedScreens.map((target) => (
                  <Pressable
                    key={target}
                    accessibilityRole="button"
                    onPress={() => resolveToOtherScreen(target)}
                    className="rounded-lg border border-emerald-600 p-3"
                  >
                    <Text className="text-center font-semibold text-emerald-700 dark:text-lime-400">
                      {t(`customization.screenNames.${target}`, {
                        defaultValue: target,
                      })}
                    </Text>
                  </Pressable>
                ))
              : null}
            {!choosingOtherScreen ? (
              <>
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
                {otherSupportedScreens.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setChoosingOtherScreen(true)}
                    className="rounded-lg border border-gray-300 p-3 dark:border-zinc-600"
                  >
                    <Text className="text-center font-medium text-black dark:text-white">
                      {t("customization.addOtherScreen")}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPendingConflict(undefined);
                setChoosingOtherScreen(false);
              }}
              className="rounded-lg bg-gray-100 p-3 dark:bg-zinc-700"
            >
              <Text className="text-center text-black dark:text-white">
                {t("General.CANCEL")}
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
        {displayedItems.map(renderItem)}

        <Text className="mt-3 text-lg font-bold text-black dark:text-white">
          {t("customization.addWidget")}
        </Text>
        {availableWidgets.map((widget) => (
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
        ))}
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
      </View>
    </ScreenView>
  );
};

export default ScreenEditor;
