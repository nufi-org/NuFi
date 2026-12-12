import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  removeStandaloneAddonFromScreen,
  addStandaloneAddonToScreen,
  updateStandaloneAddonPlacement,
} from "@/src/utils/addonManager";
import { router, useLocalSearchParams } from "expo-router";
import {
  NavigationContext,
  usePreventRemove,
} from "@react-navigation/native";
import type { NavigationAction } from "@react-navigation/routers";
import { useTranslation } from "react-i18next";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, Modal, Pressable, Text, View } from "react-native";
import type { ReactNode } from "react";
import {
  useCustomizationStore,
  canHideWidget,
  canMoveWidget,
  canRemoveWidget,
  canResizeWidget,
  type LayoutItem,
  type WidgetSize,
} from "@/src/store/customizationStore";
import GridLayout from "@/src/components/GridLayout";

interface CustomizableScreenLayoutProps {
  screenId: string;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => ReactNode;
}

const GuardedPreventRemove = ({
  hasUnsavedChanges,
  persistDraft,
  cancelEditing,
  setPendingNavigationAction,
}: {
  hasUnsavedChanges: boolean;
  persistDraft: () => Promise<boolean>;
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
  return null;
};

const ConditionalPreventRemove = (props: {
  hasUnsavedChanges: boolean;
  persistDraft: () => Promise<boolean>;
  cancelEditing: () => void;
  setPendingNavigationAction: (action: NavigationAction | null) => void;
}) => {
  const navigation = useContext(NavigationContext);
  if (!navigation) return null;
  return <GuardedPreventRemove {...props} />;
};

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
  const { t } = useTranslation();
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const isEditing = customize === "1";
  const [pendingConflict, setPendingConflict] = useState<{
    widget: CustomizableWidget;
    item: LayoutItem;
  }>();
  const [pendingNavigationAction, setPendingNavigationAction] =
    useState<NavigationAction | null>(null);
  const [, setRegistryError] = useState(false);
  const [loadedWidgets, setLoadedWidgets] = useState<
    CustomizableWidget[] | null
  >(null);

  const activeEditMode =
    isEditing || useCustomizationStore.getState().isEditing;

  const resolvedWidgets = widgets ?? loadedWidgets ?? [];

  const beginEditing = useCustomizationStore((state) => state.beginEditing);
  const cancelEditing = useCustomizationStore((state) => state.cancelEditing);
  const saveEditing = useCustomizationStore((state) => state.saveEditing);
  const draftItems =
    useCustomizationStore((state) => state.draftLayouts?.[screenId]) ?? items;
  const persistedItems =
    useCustomizationStore((state) => state.layouts[screenId]) ?? items;

  const hasUnsavedChanges =
    activeEditMode &&
    JSON.stringify(draftItems) !== JSON.stringify(persistedItems);

  const moveGridItem = useCustomizationStore(
    (state) => state.moveGridItem,
  );
  const resizeGridItem = useCustomizationStore(
    (state) => state.resizeGridItem,
  );
  const resolveConflictAndAdd = useCustomizationStore(
    (state) => state.resolveConflictAndAdd,
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const moveItem = useCustomizationStore((state) => state.moveItem);
  const toggleVisibility = useCustomizationStore(
    (state) => state.toggleVisibility,
  );

  useEffect(() => {
    if (activeEditMode) {
      beginEditing();
    }
  }, [activeEditMode, beginEditing, screenId]);

  useEffect(() => {
    if (!widgets || widgets.length === 0) {
      let active = true;
      void getUnifiedWidgetRegistry(screenId).then(
        (reg) => {
          if (active) setLoadedWidgets(reg);
        },
        () => {
          if (active) setRegistryError(true);
        },
      );
      return () => {
        active = false;
      };
    }
  }, [screenId, widgets]);

  const displayedItems = useMemo(
    () => [...draftItems].sort((left, right) => left.order - right.order),
    [draftItems],
  );

  const persistDraft = useCallback(async () => {
    const state = useCustomizationStore.getState();
    const originalItems = state.layouts[screenId] ?? items;
    const currentDraft = state.draftLayouts?.[screenId] ?? originalItems;
    const orderedDraft = [...currentDraft].sort(
      (left, right) => left.order - right.order,
    );

    try {
      for (const original of originalItems) {
        if (
          original.source === "addon" &&
          !currentDraft.some((item) => item.instanceId === original.instanceId)
        ) {
          await removeStandaloneAddonFromScreen(
            original.widgetId,
            screenId,
            original.instanceId,
          );
        }
      }
      for (const [order, item] of orderedDraft.entries()) {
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
  }, [items, saveEditing, screenId, t]);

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

  if (!activeEditMode) {
    return (
      <>
        <ConditionalPreventRemove
          hasUnsavedChanges={hasUnsavedChanges}
          persistDraft={persistDraft}
          cancelEditing={cancelEditing}
          setPendingNavigationAction={setPendingNavigationAction}
        />
        <PendingNavigationDispatcher
          hasUnsavedChanges={hasUnsavedChanges}
          pendingNavigationAction={pendingNavigationAction}
        />
        <GridLayout items={items} renderItem={renderItem} />
      </>
    );
  }

  const visibleItems = displayedItems.filter((item: LayoutItem) => item.visible);

  return (
    <View className="gap-3">
      <ConditionalPreventRemove
        hasUnsavedChanges={hasUnsavedChanges}
        persistDraft={persistDraft}
        cancelEditing={cancelEditing}
        setPendingNavigationAction={setPendingNavigationAction}
      />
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

      <GridLayout
        items={visibleItems}
        editMode={true}
        getSupportedSizes={(item) => {
          const widget = resolvedWidgets.find(
            (entry) => entry.id === item.widgetId,
          );
          return widget && canResizeWidget(widget, item)
            ? widget.supportedSizes
            : [];
        }}
        canMoveItem={(item) => {
          const widget = resolvedWidgets.find(
            (w) => w.id === item.widgetId,
          );
          return canMoveWidget(widget, item);
        }}
        canHideItem={(item) => {
          const widget = resolvedWidgets.find(
            (w) => w.id === item.widgetId,
          );
          return canHideWidget(widget, item);
        }}
        renderActions={(item) => {
          const index = displayedItems.findIndex(
            (entry: LayoutItem) => entry.instanceId === item.instanceId,
          );
          const widget = resolvedWidgets.find(
            (w) => w.id === item.widgetId,
          );
          return (
            <View className="mt-2 flex-row flex-wrap gap-2">
              <Pressable
                accessibilityRole="button"
                disabled={index <= 0}
                onPress={() => moveItem(screenId, item.instanceId, index - 1)}
                className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
              >
                <Text className="dark:text-white">
                  {t("customization.moveUp")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={index >= displayedItems.length - 1}
                onPress={() => moveItem(screenId, item.instanceId, index + 1)}
                className="rounded-lg border border-gray-300 px-3 py-2 dark:border-zinc-600"
              >
                <Text className="dark:text-white">
                  {t("customization.moveDown")}
                </Text>
              </Pressable>
              {canRemoveWidget(widget, item) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => removeItem(screenId, item.instanceId)}
                  className="rounded-lg border border-red-500 px-3 py-2"
                >
                  <Text className="text-red-600 dark:text-red-400">
                    {t("customization.remove")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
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
