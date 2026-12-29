import { useCallback } from "react";
import type { TFunction } from "i18next";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem";
import {
  absorbDeltaFromSlot,
  setStrictNoOverflow,
  toggleOffDayMode,
} from "./mealRoutingStore";
import {
  popSlotOverride,
  pushSlotOverride,
  type DerivedLiveSlots,
  type DerivedMealDraftState,
  type DraftSlotOverrideState,
} from "./addMealDraftMachine";

interface DraftHandlerOptions {
  draft: Pick<DerivedMealDraftState, "validExplicitOverride" | "liveSnapshot">;
  liveSlotListVersion: string;
  orderedMainSlots: DerivedLiveSlots["orderedMainSlots"];
  routingStore: { prefs: { strictNoOverflow: boolean } };
  targetDateKey: string;
  setSlotOverride: React.Dispatch<React.SetStateAction<DraftSlotOverrideState>>;
  t: TFunction;
}

export const useAddMealDraftHandlers = (options: DraftHandlerOptions) => {
  const { draft, liveSlotListVersion, orderedMainSlots, routingStore, targetDateKey, setSlotOverride, t } = options;
  const handleSelectDestinationSlot = useCallback(
    (slotId: string) => {
      setSlotOverride((prev) =>
        pushSlotOverride(prev, slotId, draft.validExplicitOverride, liveSlotListVersion),
      );
    },
    [draft.validExplicitOverride, liveSlotListVersion, setSlotOverride],
  );
  const handleUndoDraft = useCallback(() => {
    setSlotOverride((prev) => popSlotOverride(prev) ?? prev);
  }, [setSlotOverride]);
  const handleToggleOffDay = useCallback(() => {
    toggleOffDayMode(targetDateKey);
  }, [targetDateKey]);
  const handleToggleStrictNoOverflow = useCallback(() => {
    setStrictNoOverflow(!routingStore.prefs.strictNoOverflow);
  }, [routingStore.prefs.strictNoOverflow]);
  const handleAbsorbDelta = useCallback(
    (slotId: string, deltaKcal: number) => {
      const currentTargets: Record<string, number> = {};
      for (const budget of draft.liveSnapshot.slotBudgets) {
        currentTargets[budget.slotId] = budget.target;
      }
      absorbDeltaFromSlot({
        sourceSlotId: slotId,
        deltaKcal,
        dailyGoalKcal: draft.liveSnapshot.referenceGoalKcal,
        slots: draft.liveSnapshot.orderedSlots,
        currentTargets,
      });
    },
    [
      draft.liveSnapshot.orderedSlots,
      draft.liveSnapshot.referenceGoalKcal,
      draft.liveSnapshot.slotBudgets,
    ],
  );
  const resolveSlotShortLabel = useCallback(
    (slotId: string) =>
      resolveMealSlotLabel({
        mealTime: slotId as HomeMealTime,
        orderedMainSlots,
        t,
        variant: "short",
      }),
    [orderedMainSlots, t],
  );
  return {
    handleSelectDestinationSlot,
    handleUndoDraft,
    handleToggleOffDay,
    handleToggleStrictNoOverflow,
    handleAbsorbDelta,
    resolveSlotShortLabel,
  };
};
