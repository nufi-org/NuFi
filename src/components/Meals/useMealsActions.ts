import type { MealTime } from "@/src/screens/home/types";
import type { FoodToInsert } from "@/src/utils/services";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import { useMealsEditActions } from "./useMealsEditActions";
import { useMealsEditorState } from "./useMealsEditorState";
import { useMealsSlotActions } from "./useMealsSlotActions";

type UseMealsActionsParams = {
  effectiveDate: string;
  startDate: string;
  endDate: string;
  liveSnapshot: LiveMealSnapshot;
};

export type MealsActions = {
  openEditorSlotId: string | null;
  selectedItem: ReturnType<typeof useMealsEditorState>["selectedItem"];
  setSelectedItem: ReturnType<typeof useMealsEditorState>["setSelectedItem"];
  isPending: boolean;
  handleOpenQuickSlot: (mealTime: MealTime) => void;
  handleToggleEditor: (slotId: string) => void;
  handleApplySlotTarget: (slotId: string, nextTarget: number) => void;
  handleAbsorbSlotDelta: (slotId: string, deltaKcal: number) => void;
  handleSaveEdit: (input: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => Promise<void>;
  handleReplaceItem: (input: {
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => Promise<void>;
  handleDeleteItem: () => Promise<void>;
};

export const useMealsActions = ({
  effectiveDate,
  startDate,
  endDate,
  liveSnapshot,
}: UseMealsActionsParams): MealsActions => {
  const editor = useMealsEditorState(effectiveDate);
  const editActions = useMealsEditActions({
    effectiveDate,
    getActiveSelectedItem: editor.getActiveSelectedItem,
    setSelectedItem: editor.setSelectedItem,
    isMutatingRef: editor.isMutatingRef,
  });
  const slotActions = useMealsSlotActions({
    effectiveDate,
    startDate,
    endDate,
    liveSnapshot,
    setEditorState: editor.setEditorState,
  });

  return {
    openEditorSlotId: editor.openEditorSlotId,
    selectedItem: editor.selectedItem,
    setSelectedItem: editor.setSelectedItem,
    isPending: editActions.isPending,
    handleOpenQuickSlot: slotActions.handleOpenQuickSlot,
    handleToggleEditor: slotActions.handleToggleEditor,
    handleApplySlotTarget: slotActions.handleApplySlotTarget,
    handleAbsorbSlotDelta: slotActions.handleAbsorbSlotDelta,
    handleSaveEdit: editActions.handleSaveEdit,
    handleReplaceItem: editActions.handleReplaceItem,
    handleDeleteItem: editActions.handleDeleteItem,
  };
};
