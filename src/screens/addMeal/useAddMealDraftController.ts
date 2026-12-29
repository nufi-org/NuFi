import {
  buildMealDraftLabels,
  useAddMealDraftState,
  type UseAddMealDraftControllerOptions,
} from "./useAddMealDraftState";
import { useAddMealDraftHandlers } from "./useAddMealDraftHandlers";
import { useAddMealSubmission } from "./useAddMealSubmission";

export const useAddMealDraftController = (
  options: UseAddMealDraftControllerOptions,
) => {
  const { draft, slotOverride, ...draftState } = useAddMealDraftState(options);
  const handlers = useAddMealDraftHandlers({
    draft: {
      validExplicitOverride: draft.validExplicitOverride,
      liveSnapshot: draft.liveSnapshot,
    },
    liveSlotListVersion: draftState.liveSlotListVersion,
    orderedMainSlots: draftState.orderedMainSlots,
    routingStore: draftState.routingStore,
    targetDateKey: draftState.targetDateKey,
    setSlotOverride: draftState.setSlotOverride,
    t: draftState.t,
  });
  const labels = buildMealDraftLabels({
    effectiveMealTime: draft.effectiveMealTime,
    orderedMainSlots: draftState.orderedMainSlots,
    entryConsumedAt: draftState.entryConsumedAt,
    language: draftState.language,
    t: draftState.t,
  });
  const submission = useAddMealSubmission({
    selectedItems: options.selectedItems,
    isSupplementCategory: options.isSupplementCategory,
    effectiveMealTime: draft.effectiveMealTime,
    liveSnapshot: draft.liveSnapshot,
    entryConsumedAt: draftState.entryConsumedAt,
    getSubmitPayload: draftState.getSubmitPayload,
    resetToNow: draftState.resetToNow,
    todayDateKey: draftState.todayDateKey,
    t: options.t,
  });
  return {
    effectiveMealTime: draft.effectiveMealTime,
    ...labels,
    liveSnapshot: draft.liveSnapshot,
    routingDecision: draft.routingDecision,
    primarySelectedKey: draft.primarySelectedKey,
    hasLearnedPrefForSelected: draft.hasLearnedPrefForSelected,
    routingStore: draftState.routingStore,
    targetDateKey: draftState.targetDateKey,
    todayDateKey: draftState.todayDateKey,
    entryConsumedAt: draftState.entryConsumedAt,
    getSubmitPayload: draftState.getSubmitPayload,
    resetToNow: draftState.resetToNow,
    undoOverrideStack: slotOverride.undoOverrideStack,
    ...handlers,
    ...submission,
  };
};
