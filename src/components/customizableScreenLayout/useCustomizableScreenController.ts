import React from "react";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type {
  CustomizationScreenId,
  LayoutItem,
} from "@/src/store/customizationStore";
import {
  useCustomizableScreenCommitHandlers,
  useCustomizableScreenItemActions,
  useCustomizableScreenSelectionHandlers,
} from "./useCustomizableScreenControllerHooks";
import {
  buildCustomizableScreenResult,
  useCustomizableScreenRuntime,
} from "./useCustomizableScreenControllerParts";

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
  const { navParams, selection, addPickerModel } = useCustomizableScreenRuntime({
    screenId,
    items,
    widgets,
  });
  useCustomizableScreenItemActions({
    screenId,
    activeEditMode: selection.activeEditMode,
    selectedItem: selection.selectedItem,
    selectedWidget: selection.selectedWidget,
    isRTL: navParams.isRTL,
    setSelectedItemId: selection.setSelectedItemId,
    i18n: navParams.i18n,
    t: navParams.t,
    setActiveItemActions: navParams.setActiveItemActions,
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
  return buildCustomizableScreenResult({
    screenId,
    items,
    renderItem,
    selection,
    addPickerModel,
    handlers,
    commitHandlers,
  });
};
