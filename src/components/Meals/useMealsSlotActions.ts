import { router } from "expo-router";
import { setSlotTargetOverride } from "@/src/screens/addMeal/mealRoutingStore";
import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { MealTime } from "@/src/screens/home/types";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import {
  absorbSlotDeltaAction,
  resolveToggledSlotId,
} from "./mealsActionsHelpers";
import type { ScopedEditorState } from "./useMealsEditorState";

export const useMealsSlotActions = ({
  effectiveDate,
  startDate,
  endDate,
  liveSnapshot,
  setEditorState,
}: {
  effectiveDate: string;
  startDate: string;
  endDate: string;
  liveSnapshot: LiveMealSnapshot;
  setEditorState: Dispatch<SetStateAction<ScopedEditorState>>;
}) => {
  const handleOpenQuickSlot = useCallback(
    (mealTime: MealTime) => {
      router.push({
        pathname: `/addMeal`,
        params: { mealTime, startDate, endDate },
      });
    },
    [endDate, startDate],
  );

  const handleToggleEditor = useCallback(
    (slotId: string) => {
      setEditorState((prev) => ({
        date: effectiveDate,
        slotId: resolveToggledSlotId({
          prevDate: prev.date,
          prevSlotId: prev.slotId,
          effectiveDate,
          slotId,
        }),
      }));
    },
    [effectiveDate, setEditorState],
  );

  const handleApplySlotTarget = useCallback(
    (slotId: string, nextTarget: number) => {
      setSlotTargetOverride(slotId, nextTarget);
      setEditorState({ date: effectiveDate, slotId: null });
    },
    [effectiveDate, setEditorState],
  );

  const handleAbsorbSlotDelta = useCallback(
    (slotId: string, deltaKcal: number) => {
      absorbSlotDeltaAction({ slotId, deltaKcal, liveSnapshot });
      setEditorState({ date: effectiveDate, slotId: null });
    },
    [effectiveDate, liveSnapshot, setEditorState],
  );

  return {
    handleOpenQuickSlot,
    handleToggleEditor,
    handleApplySlotTarget,
    handleAbsorbSlotDelta,
  };
};
