import { useCallback, useMemo, useState } from "react";
import type { VoiceParseResult, VoiceParsedItem } from "@/src/utils/voiceMealParser";
import {
  adaptVoiceParseResult,
  collectUniqueAlternatives,
  computeVoiceMatchedCount,
  computeVoiceTotals,
} from "./voicePreviewModel";
import {
  appendDraftHistory,
  createDraftHistoryState,
  redoDraftHistory,
  undoDraftHistory,
  type DraftHistoryState,
} from "./voicePreviewControllerHelpers";

export const useVoicePreviewVisibility = (visible: boolean): number => {
  const [lastVisible, setLastVisible] = useState(visible);
  const [openEpoch, setOpenEpoch] = useState(0);
  if (lastVisible !== visible) {
    setLastVisible(visible);
    if (visible) setOpenEpoch((prev) => prev + 1);
  }
  return openEpoch;
};

export const useVoiceDraftHistory = ({
  syncKey,
  spokenText,
}: {
  syncKey: string;
  spokenText: string;
}) => {
  const [history, setHistory] = useState<DraftHistoryState>(() =>
    createDraftHistoryState(syncKey, spokenText),
  );
  const [validationError, setValidationError] = useState<
    "empty" | "too_long" | null
  >(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // Render-time reset keeps draft in sync without setState-in-effect warnings.
  if (history.syncKey !== syncKey) {
    setHistory(createDraftHistoryState(syncKey, spokenText));
    if (validationError !== null) setValidationError(null);
    if (confirmDiscardOpen) setConfirmDiscardOpen(false);
  }

  const setDraftTranscript = useCallback((nextValue: string) => {
    setValidationError(null);
    setConfirmDiscardOpen(false);
    setHistory((prev) => appendDraftHistory(prev, nextValue));
  }, []);
  const undoDraft = useCallback(() => {
    setHistory((prev) => undoDraftHistory(prev));
    setValidationError(null);
  }, []);
  const redoDraft = useCallback(() => {
    setHistory((prev) => redoDraftHistory(prev));
    setValidationError(null);
  }, []);

  return {
    draftTranscript: history.current,
    pastLength: history.past.length,
    futureLength: history.future.length,
    validationError,
    setValidationError,
    confirmDiscardOpen,
    setConfirmDiscardOpen,
    setDraftTranscript,
    undoDraft,
    redoDraft,
  };
};

export const useVoicePreviewDerived = ({
  parseResult,
  items,
}: {
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
}) => {
  const adaptedResult = useMemo(
    () => adaptVoiceParseResult(parseResult),
    [parseResult],
  );
  const matchedCount = useMemo(() => computeVoiceMatchedCount(items), [items]);
  const totals = useMemo(() => computeVoiceTotals(items), [items]);
  const allAlternatives = useMemo(() => collectUniqueAlternatives(items), [items]);
  return {
    matchedCount,
    totals,
    allAlternatives,
    unmatchedSegments: adaptedResult?.unmatched_segments ?? [],
  };
};
