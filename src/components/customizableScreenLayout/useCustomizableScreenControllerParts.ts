import type React from "react";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type {
  CustomizationScreenId,
  LayoutItem,
} from "@/src/store/customizationStore";
import {
  useCustomizableScreenAddPicker,
  useCustomizableScreenCommitHandlers,
  useCustomizableScreenExit,
  useCustomizableScreenParams,
  useCustomizableScreenSave,
  useCustomizableScreenSelection,
  useCustomizableScreenSelectionHandlers,
  useCustomizableScreenStoreState,
  useCustomizableScreenToolbarConfig,
  useCustomizableScreenToolbarEffects,
} from "./useCustomizableScreenControllerHooks";

export function useCustomizableScreenRuntime(params: {
  screenId: CustomizationScreenId;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
}) {
  const { screenId, items, widgets } = params;
  const navParams = useCustomizableScreenParams();
  const storeState = useCustomizableScreenStoreState(screenId);
  const selection = useCustomizableScreenSelection({
    screenId,
    items,
    widgets,
    customize: navParams.customize,
    isEditing: storeState.isEditing,
    layouts: storeState.layouts,
    draftLayouts: storeState.draftLayouts,
    screenDraftHistory: storeState.screenDraftHistory,
    gridResolution: storeState.gridResolution,
  });
  const exitEditMode = useCustomizableScreenExit({
    screenId,
    navigation: navParams.navigation,
    setSelectedItemId: selection.setSelectedItemId,
    setActiveToolbar: navParams.setActiveToolbar,
    setActiveItemActions: navParams.setActiveItemActions,
  });
  const { isSaving, saveEditMode } = useCustomizableScreenSave({
    screenId,
    exitEditMode,
    t: navParams.t,
  });
  const { openAddPicker, addPickerModel } = useCustomizableScreenAddPicker({
    screenId,
    widgets,
    t: navParams.t,
    i18n: navParams.i18n,
    isAddPickerOpen: selection.isAddPickerOpen,
    setAddPickerOpen: selection.setAddPickerOpen,
    setSelectedItemId: selection.setSelectedItemId,
  });
  const toolbarConfig = useCustomizableScreenToolbarConfig({
    screenId,
    hasUnsavedChanges: selection.hasUnsavedChanges,
    canUndo: selection.canUndo,
    canRedo: selection.canRedo,
    isSaving,
    exitEditMode,
    saveEditMode,
    openAddPicker,
    t: navParams.t,
  });
  useCustomizableScreenToolbarEffects({
    screenId,
    activeEditMode: selection.activeEditMode,
    setActiveToolbar: navParams.setActiveToolbar,
    setActiveItemActions: navParams.setActiveItemActions,
    toolbarConfig,
  });
  return { navParams, selection, addPickerModel };
}

export function buildCustomizableScreenResult(params: {
  screenId: string;
  initialHorizontalInset?: number;
  items: LayoutItem[];
  renderItem: (item: LayoutItem) => React.ReactNode;
  selection: ReturnType<typeof useCustomizableScreenRuntime>["selection"];
  addPickerModel: ReturnType<
    typeof useCustomizableScreenRuntime
  >["addPickerModel"];
  handlers: ReturnType<typeof useCustomizableScreenSelectionHandlers>;
  commitHandlers: ReturnType<typeof useCustomizableScreenCommitHandlers>;
}) {
  const { screenId, initialHorizontalInset, items, renderItem, selection, addPickerModel, handlers, commitHandlers } = params;
  return {
    activeEditMode: selection.activeEditMode,
    addPickerModel,
    gridProps: {
      screenId,
      initialHorizontalInset,
      items,
      grid: selection.grid,
      editMode: selection.activeEditMode,
      selectedItemId: selection.selectedItemId,
      onSelectItem: handlers.handleSelectItem,
      renderItem,
      canMoveItem: handlers.handleCanMoveItem,
      onMoveItem: handlers.handleMoveItem,
      onCommitGridMove: commitHandlers.handleCommitGridMove,
      onMeasuredSpanChange: commitHandlers.handleMeasuredSpanChange,
    },
  };
}
