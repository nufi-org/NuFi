import type { WidgetGridSize } from "@/src/utils/scaling";

export interface NudgeActionModel {
  direction: "up" | "down" | "left" | "right";
  icon: "arrow-up" | "arrow-down" | "arrow-back" | "arrow-forward";
  label: string;
  disabled: boolean;
  onPress: () => void;
}

export interface ResizeActionModel {
  size: WidgetGridSize;
  label: string;
  selected: boolean;
  onPress: () => void;
}

export interface CustomActionModel {
  key: string;
  label: string;
  onPress: () => void;
}

export interface CustomizationItemActionModel {
  isRTL: boolean;
  title: string;
  deselectLabel: string;
  onDeselect: () => void;
  allowMove: boolean;
  dragSelectedLabel: string;
  moveStatusMessage: string;
  nudgeActions: NudgeActionModel[];
  resizeActions: ResizeActionModel[];
  allowHide: boolean;
  hideLabel: string;
  onHide: () => void;
  allowRemove: boolean;
  removeLabel: string;
  onRemove: () => void;
  customActions: CustomActionModel[];
}

export interface AddPickerWidgetModel {
  id: string;
  title: string;
  onAdd: () => void;
}

export interface CustomizationAddPickerModel {
  visible: boolean;
  title: string;
  closeLabel: string;
  emptyLabel: string;
  addLabel: string;
  widgets: AddPickerWidgetModel[];
  onClose: () => void;
}
