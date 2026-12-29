import React from "react";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type {
  CustomizationScreenId,
  LayoutItem,
} from "@/src/store/customizationStore";
import {
  useCustomizableScreenAddPicker,
  useCustomizableScreenCommitHandlers,
  useCustomizableScreenExit,
  useCustomizableScreenItemActions,
  useCustomizableScreenParams,
  useCustomizableScreenSave,
  useCustomizableScreenSelection,
  useCustomizableScreenSelectionHandlers,
  useCustomizableScreenStoreState,
  useCustomizableScreenToolbarConfig,
  useCustomizableScreenToolbarEffects,
} from "./useCustomizableScreenControllerHooks";

export interface UseCustomizableScreenControllerProps {
  screenId: CustomizationScreenId;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => React.ReactNode;
}

export const useCustomizableScreenController = ({
  screenId,
  items,
  widgets,
  renderItem,
}: UseCustomizableScreenControllerProps) => {
  const params = useCustomizableScreenParams();
  const storeState = useCustomizableScreenStoreState(screenId);
  const selection = useCustomizableScreenSelection({
    screenId,
    items,
    widgets,
    customize: params.customize,
    isEditing: storeState.isEditing,
    layouts: storeState.layouts,
    draftLayouts: storeState.draftLayouts,
    screenDraftHistory: storeState.screenDraftHistory,
    gridResolution: storeState.gridResolution,
  });
  const exitEditMode = useCustomizableScreenExit({
    screenId,
    navigation: params.navigation,
    setSelectedItemId: selection.setSelectedItemId,
    setActiveToolbar: params.setActiveToolbar,
    setActiveItemActions: params.setActiveItemActions,
  });
  const { isSaving, saveEditMode } = useCustomizableScreenSave({
    screenId,
    exitEditMode,
    t: params.t,
  });
  const { openAddPicker, addPickerModel } = useCustomizableScreenAddPicker({
    screenId,
    widgets,
    t: params.t,
    i18n: params.i18n,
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
    t: params.t,
  });
  useCustomizableScreenToolbarEffects({
    screenId,
    activeEditMode: selection.activeEditMode,
    setActiveToolbar: params.setActiveToolbar,
    setActiveItemActions: params.setActiveItemActions,
    toolbarConfig,
  });
  useCustomizableScreenItemActions({
    screenId,
    activeEditMode: selection.activeEditMode,
    selectedItem: selection.selectedItem,
    selectedWidget: selection.selectedWidget,
    isRTL: params.isRTL,
    setSelectedItemId: selection.setSelectedItemId,
    i18n: params.i18n,
    t: params.t,
    setActiveItemActions: params.setActiveItemActions,
  });
  const handlers = useCustomizableScreenSelectionHandlers({
    screenId,
    widgets,
    setSelectedItemId: selection.setSelectedItemId,
  });
  const commitHandlers = useCustomizableScreenCommitHandlers({
    screenId,
    widgets,
  });
  return {
    activeEditMode: selection.activeEditMode,
    addPickerModel,
    gridProps: {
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
};
