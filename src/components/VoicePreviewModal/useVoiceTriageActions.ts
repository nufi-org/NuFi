import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";
import {
  type VoiceDemotionBoundary,
  type VoiceTriageSessionState,
  confirmAllVoiceTriageItems,
  confirmVoiceTriageItem,
  flushPendingDemotions,
  focusVoiceTriageItem,
  reconcileVoiceTriageSession,
  setVoiceTriagePickerActive,
  toggleVoiceTriageExpand,
  unconfirmVoiceTriageItem,
} from "./voiceTriageModel";

interface UseVoiceTriageActionsArgs {
  items: readonly VoiceParsedItem[];
  setState: Dispatch<SetStateAction<VoiceTriageSessionState>>;
}

export function useVoiceTriageActions({
  items,
  setState,
}: UseVoiceTriageActionsArgs) {
  const applyReconciled = useCallback(
    (update: (state: VoiceTriageSessionState) => VoiceTriageSessionState) => {
      setState((prev) =>
        update(reconcileVoiceTriageSession(prev, items)),
      );
    },
    [items, setState],
  );

  const toggleExpand = useCallback(
    (itemKey: string) => {
      applyReconciled((prev) =>
        toggleVoiceTriageExpand(prev, itemKey, items),
      );
    },
    [applyReconciled, items],
  );

  const focusItem = useCallback(
    (itemKey: string | null) => {
      applyReconciled((prev) => focusVoiceTriageItem(prev, itemKey, items));
    },
    [applyReconciled, items],
  );

  const setPickerOrEditActive = useCallback(
    (itemKey: string | null) => {
      applyReconciled((prev) => setVoiceTriagePickerActive(prev, itemKey));
    },
    [applyReconciled],
  );

  const confirmItem = useCallback(
    (itemKey: string) => {
      applyReconciled((prev) => confirmVoiceTriageItem(prev, itemKey));
    },
    [applyReconciled],
  );

  const unconfirmItem = useCallback(
    (itemKey: string) => {
      applyReconciled((prev) =>
        unconfirmVoiceTriageItem(prev, itemKey, items),
      );
    },
    [applyReconciled, items],
  );

  const confirmAll = useCallback(() => {
    applyReconciled((prev) => confirmAllVoiceTriageItems(prev, items));
  }, [applyReconciled, items]);

  const flushDemotions = useCallback(
    (boundary: VoiceDemotionBoundary) => {
      applyReconciled((prev) =>
        flushPendingDemotions(prev, items, boundary),
      );
    },
    [applyReconciled, items],
  );

  return {
    toggleExpand,
    focusItem,
    setPickerOrEditActive,
    confirmItem,
    unconfirmItem,
    confirmAll,
    flushDemotions,
  };
}
