import { useMemo, useState } from "react";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";
import {
  type VoiceTriageRow,
  type VoiceTriageSessionState,
  createVoiceTriageSession,
  getOrderedVoiceTriageRows,
} from "./voiceTriageModel";
import { useVoiceTriageActions } from "./useVoiceTriageActions";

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
  const actions = useVoiceTriageActions({ items, setState });

  return {
    rows,
    reviewCount,
    confirmedCount,
    hasPendingDemotions,
    focusedKey: state.focusedKey,
    activeInteractionKey: state.activeInteractionKey,
    ...actions,
  };
}
