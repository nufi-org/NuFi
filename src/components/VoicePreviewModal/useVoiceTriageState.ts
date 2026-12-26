import { useCallback, useMemo, useState } from "react";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";
import {
  type VoiceDemotionBoundary,
  type VoiceTriageRow,
  type VoiceTriageSessionState,
  confirmAllVoiceTriageItems,
  confirmVoiceTriageItem,
  createVoiceTriageSession,
  flushPendingDemotions,
  focusVoiceTriageItem,
  reconcileVoiceTriageSession,
  setVoiceTriagePickerActive,
  toggleVoiceTriageExpand,
  unconfirmVoiceTriageItem,
  getOrderedVoiceTriageRows,
} from "./voiceTriageModel";

export interface UseVoiceTriageStateArgs {
  sessionKey: string;
  items: readonly VoiceParsedItem[];
}

export function useVoiceTriageState({
  sessionKey,
  items,
}: UseVoiceTriageStateArgs) {
  const [state, setState] = useState<VoiceTriageSessionState>(() =>
    createVoiceTriageSession(items, sessionKey),
  );

  // Render-time session reset avoids synchronous setState inside useEffect.
  if (state.sessionKey !== sessionKey) {
    setState(createVoiceTriageSession(items, sessionKey));
  }

  const rows = useMemo<VoiceTriageRow[]>(
    () => getOrderedVoiceTriageRows(state, items),
    [items, state],
  );

  const hasPendingDemotions = useMemo(
    () => Object.values(state.pendingDemotionKeys).some(Boolean),
    [state.pendingDemotionKeys],
  );

  const reviewCount = useMemo(
    () => rows.filter((row) => row.needsReview).length,
    [rows],
  );

  const confirmedCount = useMemo(
    () => rows.filter((row) => row.isConfirmed).length,
    [rows],
  );

  const toggleExpand = useCallback(
    (itemKey: string) => {
      setState((prev) =>
        toggleVoiceTriageExpand(reconcileVoiceTriageSession(prev, items), itemKey, items),
      );
    },
    [items],
  );

  const focusItem = useCallback(
    (itemKey: string | null) => {
      setState((prev) =>
        focusVoiceTriageItem(reconcileVoiceTriageSession(prev, items), itemKey, items),
      );
    },
    [items],
  );

  const setPickerOrEditActive = useCallback(
    (itemKey: string | null) => {
      setState((prev) =>
        setVoiceTriagePickerActive(reconcileVoiceTriageSession(prev, items), itemKey),
      );
    },
    [items],
  );

  const confirmItem = useCallback(
    (itemKey: string) => {
      setState((prev) =>
        confirmVoiceTriageItem(reconcileVoiceTriageSession(prev, items), itemKey),
      );
    },
    [items],
  );

  const unconfirmItem = useCallback(
    (itemKey: string) => {
      setState((prev) =>
        unconfirmVoiceTriageItem(reconcileVoiceTriageSession(prev, items), itemKey, items),
      );
    },
    [items],
  );

  const confirmAll = useCallback(() => {
    setState((prev) =>
      confirmAllVoiceTriageItems(reconcileVoiceTriageSession(prev, items), items),
    );
  }, [items]);

  const flushDemotions = useCallback(
    (boundary: VoiceDemotionBoundary) => {
      setState((prev) =>
        flushPendingDemotions(reconcileVoiceTriageSession(prev, items), items, boundary),
      );
    },
    [items],
  );

  return {
    rows,
    reviewCount,
    confirmedCount,
    hasPendingDemotions,
    focusedKey: state.focusedKey,
    activeInteractionKey: state.activeInteractionKey,
    toggleExpand,
    focusItem,
    setPickerOrEditActive,
    confirmItem,
    unconfirmItem,
    confirmAll,
    flushDemotions,
  };
}
