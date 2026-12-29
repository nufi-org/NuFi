import { NavigationContext } from "@react-navigation/native";
import type { TFunction, i18n as I18n } from "i18next";
import { router, useLocalSearchParams, type Href } from "expo-router";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import {
  useSetCustomizationItemActions,
  useSetCustomizationToolbar,
  type EditToolbarConfig,
} from "@/src/components/CustomizationToolbarHost";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import { CUSTOMIZATION_SCREEN_ROUTES } from "@/src/screens/customization/screenRoutes";
import {
  canMoveWidget,
  useCustomizationStore,
  type CustomizationScreenId,
  type LayoutItem,
} from "@/src/store/customizationStore";
import { getGridDimensions } from "@/src/utils/layoutGrid";
import {
  CustomizationItemActionBar,
  type CustomizationAddPickerModel,
  type CustomizationItemActionModel,
} from "./CustomizableScreenSections";
import {
  buildCustomizationItemActionModel,
  clearCustomizeParamAlongAncestors,
  resolveWidgetTitle,
  syncAddonPlacementsForScreen,
} from "./customizableScreenActions";

type SetToolbarFn =
  | ((screenId: string, config: EditToolbarConfig | null) => void)
  | null
  | undefined;

type SetItemActionsFn =
  | ((screenId: string, content: React.ReactNode | null) => void)
  | null
  | undefined;

export const useCustomizableScreenParams = () => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const navigation = useContext(NavigationContext);
  const setActiveToolbar = useSetCustomizationToolbar();
  const setActiveItemActions = useSetCustomizationItemActions();
  return {
    customize,
    t,
    i18n,
    isRTL,
    navigation,
    setActiveToolbar,
    setActiveItemActions,
  };
};

export const useCustomizableScreenStoreState = (
  screenId: CustomizationScreenId,
) => {
  const isEditing = useCustomizationStore((state) => state.isEditing);
  const draftLayouts = useCustomizationStore((state) => state.draftLayouts);
  const layouts = useCustomizationStore((state) => state.layouts);
  const screenDraftHistory = useCustomizationStore(
    (state) => state.draftHistory[screenId],
  );
  const gridResolution = useCustomizationStore((state) => state.gridResolution);
  return {
    isEditing,
    draftLayouts,
    layouts,
    screenDraftHistory,
    gridResolution,
  };
};

export const useCustomizableScreenSelection = ({
  screenId,
  items,
  widgets,
  customize,
  isEditing,
  layouts,
  draftLayouts,
  screenDraftHistory,
  gridResolution,
}: {
  screenId: CustomizationScreenId;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  customize?: string;
  isEditing: boolean;
  layouts: Record<string, LayoutItem[]>;
  draftLayouts: Record<string, LayoutItem[]> | null;
  screenDraftHistory?: { past: unknown[]; future: unknown[] };
  gridResolution: Parameters<typeof getGridDimensions>[0];
}) => {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isAddPickerOpen, setAddPickerOpen] = useState(false);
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
  const grid = useMemo(() => getGridDimensions(gridResolution), [gridResolution]);
  useEffect(() => {
    if (customize === "1" && !isEditing) {
      useCustomizationStore.getState().beginEditing();
    }
  }, [customize, isEditing]);
  return {
    selectedItemId,
    setSelectedItemId,
    isAddPickerOpen,
    setAddPickerOpen,
    activeEditMode,
    canUndo,
    canRedo,
    visibleItems,
    selectedItem,
    selectedWidget,
    hasUnsavedChanges,
    grid,
  };
};

export const useCustomizableScreenExit = ({
  screenId,
  navigation,
  setSelectedItemId,
  setActiveToolbar,
  setActiveItemActions,
}: {
  screenId: CustomizationScreenId;
  navigation: React.ContextType<typeof NavigationContext>;
  setSelectedItemId: (id: string | null) => void;
  setActiveToolbar?: SetToolbarFn;
  setActiveItemActions?: SetItemActionsFn;
}) => {
  return useCallback(() => {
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
  }, [navigation, screenId, setActiveItemActions, setActiveToolbar, setSelectedItemId]);
};

export const useCustomizableScreenSave = ({
  screenId,
  exitEditMode,
  t,
}: {
  screenId: CustomizationScreenId;
  exitEditMode: () => void;
  t: TFunction;
}) => {
  const [isSaving, setSaving] = useState(false);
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
  return { isSaving, saveEditMode };
};

const showUnsavedChangesAlert = ({
  t,
  exitEditMode,
  saveEditMode,
}: {
  t: TFunction;
  exitEditMode: () => void;
  saveEditMode: () => void;
}) => {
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
};

export const useCustomizableScreenToolbarConfig = ({
  screenId,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  isSaving,
  exitEditMode,
  saveEditMode,
  openAddPicker,
  t,
}: {
  screenId: CustomizationScreenId;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isSaving: boolean;
  exitEditMode: () => void;
  saveEditMode: () => void;
  openAddPicker: () => void;
  t: TFunction;
}): EditToolbarConfig => {
  return useMemo(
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
        showUnsavedChangesAlert({ t, exitEditMode, saveEditMode });
      },
      onUndo: () => useCustomizationStore.getState().undoDraft(screenId),
      onRedo: () => useCustomizationStore.getState().redoDraft(screenId),
      onSave: () => void saveEditMode(),
      onCancel: exitEditMode,
      onReset: () => useCustomizationStore.getState().resetDraftScreen(screenId),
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
};

export const useCustomizableScreenToolbarEffects = ({
  screenId,
  activeEditMode,
  setActiveToolbar,
  setActiveItemActions,
  toolbarConfig,
}: {
  screenId: CustomizationScreenId;
  activeEditMode: boolean;
  setActiveToolbar?: SetToolbarFn;
  setActiveItemActions?: SetItemActionsFn;
  toolbarConfig: EditToolbarConfig;
}) => {
  useEffect(() => {
    if (!activeEditMode) {
      setActiveToolbar?.(screenId, null);
      setActiveItemActions?.(screenId, null);
    }
  }, [activeEditMode, screenId, setActiveItemActions, setActiveToolbar]);
  useEffect(() => {
    setActiveToolbar?.(screenId, activeEditMode ? toolbarConfig : null);
    return () => setActiveToolbar?.(screenId, null);
  }, [activeEditMode, screenId, setActiveToolbar, toolbarConfig]);
};

const performAddWidget = ({
  screenId,
  widget,
  setSelectedItemId,
  setAddPickerOpen,
  t,
}: {
  screenId: CustomizationScreenId;
  widget: CustomizableWidget;
  setSelectedItemId: (id: string | null) => void;
  setAddPickerOpen: (open: boolean) => void;
  t: TFunction;
}) => {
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
        { text: t("customization.keepBoth"), onPress: () => resolve("keep_both") },
        { text: t("customization.replace"), style: "destructive", onPress: () => resolve("replace") },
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
};

export const useCustomizableScreenAddPicker = ({
  screenId,
  widgets,
  t,
  i18n,
  isAddPickerOpen,
  setAddPickerOpen,
  setSelectedItemId,
}: {
  screenId: CustomizationScreenId;
  widgets: CustomizableWidget[];
  t: TFunction;
  i18n: I18n;
  isAddPickerOpen: boolean;
  setAddPickerOpen: (open: boolean) => void;
  setSelectedItemId: (id: string | null) => void;
}) => {
  const openAddPicker = useCallback(() => setAddPickerOpen(true), [setAddPickerOpen]);
  const closeAddPicker = useCallback(() => setAddPickerOpen(false), [setAddPickerOpen]);
  const performAdd = useCallback(
    (widget: CustomizableWidget) =>
      performAddWidget({
        screenId,
        widget,
        setSelectedItemId,
        setAddPickerOpen,
        t,
      }),
    [screenId, setAddPickerOpen, setSelectedItemId, t],
  );
  const getWidgetTitle = useCallback(
    (widget: CustomizableWidget) => resolveWidgetTitle({ widget, i18n, t }),
    [i18n, t],
  );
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
        title: getWidgetTitle(widget),
        onAdd: () => performAdd(widget),
      })),
    }),
    [
      availableWidgets,
      closeAddPicker,
      getWidgetTitle,
      isAddPickerOpen,
      performAdd,
      t,
    ],
  );
  return { openAddPicker, closeAddPicker, performAdd, addPickerModel };
};

export const useCustomizableScreenItemActions = ({
  screenId,
  activeEditMode,
  selectedItem,
  selectedWidget,
  isRTL,
  setSelectedItemId,
  i18n,
  t,
  setActiveItemActions,
}: {
  screenId: CustomizationScreenId;
  activeEditMode: boolean;
  selectedItem: LayoutItem | null;
  selectedWidget: CustomizableWidget | undefined;
  isRTL: boolean;
  setSelectedItemId: (id: string | null) => void;
  i18n: I18n;
  t: TFunction;
  setActiveItemActions?: SetItemActionsFn;
}) => {
  const itemActionModel = useMemo<CustomizationItemActionModel | null>(
    () =>
      buildCustomizationItemActionModel({
        activeEditMode,
        selectedItem,
        selectedWidget,
        isRTL,
        screenId,
        setSelectedItemId,
        i18n,
        t,
      }),
    [
      activeEditMode,
      i18n,
      isRTL,
      screenId,
      selectedItem,
      selectedWidget,
      setSelectedItemId,
      t,
    ],
  );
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
};

export const useCustomizableScreenSelectionHandlers = ({
  screenId,
  widgets,
  setSelectedItemId,
}: {
  screenId: CustomizationScreenId;
  widgets: CustomizableWidget[];
  setSelectedItemId: React.Dispatch<React.SetStateAction<string | null>>;
}) => {
  const handleSelectItem = useCallback(
    (item: LayoutItem | null) =>
      setSelectedItemId((current) =>
        item?.instanceId === current ? null : (item?.instanceId ?? null),
      ),
    [setSelectedItemId],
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
      useCustomizationStore
        .getState()
        .moveGridItem(
          screenId,
          item.instanceId,
          row,
          col,
          widgets.find((widget) => widget.id === item.widgetId),
        ),
    [screenId, widgets],
  );
  return { handleSelectItem, handleCanMoveItem, handleMoveItem };
};

export const useCustomizableScreenCommitHandlers = ({
  screenId,
  widgets,
}: {
  screenId: CustomizationScreenId;
  widgets: CustomizableWidget[];
}) => {
  const handleCommitGridMove = useCallback(
    (
      item: LayoutItem,
      row: number,
      col: number,
      pushedItems: { instanceId: string; row: number; col: number }[],
      span: { colSpan: number; rowSpan: number },
    ) =>
      useCustomizationStore
        .getState()
        .applyGridMove(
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
  return { handleCommitGridMove, handleMeasuredSpanChange };
};
