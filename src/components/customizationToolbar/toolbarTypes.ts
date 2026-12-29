import type { ReactNode } from "react";

export interface EditToolbarConfig {
  screenId: string;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isSaving: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onCancel: () => void;
  onReset: () => void;
  onOpenAdd: () => void;
}

export interface ActiveItemActionsState {
  screenId: string;
  content: ReactNode;
}

export interface CustomizationToolbarContextValue {
  activeToolbar: EditToolbarConfig | null;
  activeItemActions: ActiveItemActionsState | null;
  setActiveToolbar: SetActiveToolbarFn;
  setActiveItemActions: SetActiveItemActionsFn;
}

export type SetActiveToolbarFn = (
  screenId: string,
  config: EditToolbarConfig | null,
) => void;

export type SetActiveItemActionsFn = (
  screenId: string,
  content: ReactNode | null,
) => void;
