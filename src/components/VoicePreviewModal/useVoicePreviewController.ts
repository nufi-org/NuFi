import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
  IdempotencyLedger,
  RequestLifecycleGuard,
  buildIdempotencyKey,
} from "@/src/components/shared/asyncGuards";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import type {
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import {
  adaptVoiceParseResult,
  collectUniqueAlternatives,
  computeVoiceMatchedCount,
  computeVoiceTotals,
  validateVoiceTranscript,
} from "./voicePreviewModel";

interface DraftHistoryState {
  syncKey: string;
  past: string[];
  current: string;
  future: string[];
}

export interface UseVoicePreviewControllerArgs {
  visible: boolean;
  spokenText: string;
  editingTranscript: boolean;
  isSaving: boolean;
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
  onCancel: () => void;
  onReparseTranscript: (text: string) => void;
  onConfirmSave: () => void;
}

const MAX_HISTORY_DEPTH = 25;

export function useVoicePreviewController({
  visible,
  spokenText,
  editingTranscript,
  isSaving,
  parseResult,
  items,
  onCancel,
  onReparseTranscript,
  onConfirmSave,
}: UseVoicePreviewControllerArgs) {
  const advancedEnabled = getFeatureFlag("voicePreviewAdvancedEnabled");
  const syncKey = `${visible ? "1" : "0"}::${spokenText}::${editingTranscript ? "1" : "0"}`;

  const [history, setHistory] = useState<DraftHistoryState>(() => ({
    syncKey,
    past: [],
    current: spokenText,
    future: [],
  }));
  const [validationError, setValidationError] = useState<"empty" | "too_long" | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [lastVisible, setLastVisible] = useState(visible);
  const [openEpoch, setOpenEpoch] = useState(0);

  if (lastVisible !== visible) {
    setLastVisible(visible);
    if (visible) {
      setOpenEpoch((prev) => prev + 1);
    }
  }

  const [guard] = useState(() => new RequestLifecycleGuard("voice"));
  const [ledger] = useState(() => new IdempotencyLedger(1_500));

  // Render-time reset keeps draft in sync without setState-in-effect warnings.
  if (history.syncKey !== syncKey) {
    setHistory({ syncKey, past: [], current: spokenText, future: [] });
    if (validationError !== null) setValidationError(null);
    if (confirmDiscardOpen) setConfirmDiscardOpen(false);
  }

  const draftTranscript = history.current;
  const isDirty = editingTranscript && draftTranscript.trim() !== spokenText.trim();

  const handleCancelRequest = useCallback(() => {
    if (isSaving) return;
    if (advancedEnabled && isDirty && !confirmDiscardOpen) {
      setConfirmDiscardOpen(true);
      return;
    }
    setConfirmDiscardOpen(false);
    guard.abortActive();
    onCancel();
  }, [advancedEnabled, confirmDiscardOpen, guard, isDirty, isSaving, onCancel]);

  useEffect(() => {
    if (!visible) {
      guard.abortActive();
      ledger.clear();
      return;
    }
    if (Platform.OS !== "web" || typeof document === "undefined") {
      return () => {
        guard.abortActive();
      };
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleCancelRequest();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      guard.abortActive();
    };
  }, [guard, handleCancelRequest, ledger, visible]);

  const setDraftTranscript = useCallback((nextValue: string) => {
    setValidationError(null);
    setConfirmDiscardOpen(false);
    setHistory((prev) => {
      if (prev.current === nextValue) return prev;
      const past = [...prev.past, prev.current].slice(-MAX_HISTORY_DEPTH);
      return { syncKey: prev.syncKey, past, current: nextValue, future: [] };
    });
  }, []);

  const undoDraft = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        syncKey: prev.syncKey,
        past: prev.past.slice(0, -1),
        current: previous,
        future: [prev.current, ...prev.future].slice(0, MAX_HISTORY_DEPTH),
      };
    });
    setValidationError(null);
  }, []);

  const redoDraft = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        syncKey: prev.syncKey,
        past: [...prev.past, prev.current].slice(-MAX_HISTORY_DEPTH),
        current: next,
        future: prev.future.slice(1),
      };
    });
    setValidationError(null);
  }, []);

  const handleReparse = useCallback(() => {
    const check = validateVoiceTranscript(draftTranscript);
    if (!check.ok) {
      setValidationError(check.reason ?? "empty");
      return;
    }
    const token = guard.begin();
    setValidationError(null);
    setConfirmDiscardOpen(false);
    onReparseTranscript(check.trimmed);
    void token;
  }, [draftTranscript, guard, onReparseTranscript]);

  const handleConfirmSave = useCallback(() => {
    if (isSaving) return;
    const key = buildIdempotencyKey(
      "voiceSave",
      spokenText,
      items.map((item) => `${item.matched_meal_id ?? "u"}:${item.quantity}`).join(","),
    );
    if (!ledger.claim(key)) return;
    try {
      onConfirmSave();
    } finally {
      ledger.complete(key);
    }
  }, [isSaving, items, ledger, onConfirmSave, spokenText]);

  const dismissDiscardPrompt = useCallback(() => setConfirmDiscardOpen(false), []);
  const confirmDiscardAndClose = useCallback(() => {
    setConfirmDiscardOpen(false);
    guard.abortActive();
    onCancel();
  }, [guard, onCancel]);

  const adaptedResult = useMemo(
    () => adaptVoiceParseResult(parseResult),
    [parseResult],
  );
  const matchedCount = useMemo(() => computeVoiceMatchedCount(items), [items]);
  const totals = useMemo(() => computeVoiceTotals(items), [items]);
  const allAlternatives = useMemo(() => collectUniqueAlternatives(items), [items]);

  return {
    advancedEnabled,
    openEpoch,
    draftTranscript,
    setDraftTranscript,
    canUndo: advancedEnabled && history.past.length > 0,
    canRedo: advancedEnabled && history.future.length > 0,
    undoDraft,
    redoDraft,
    validationError,
    confirmDiscardOpen,
    dismissDiscardPrompt,
    confirmDiscardAndClose,
    handleCancelRequest,
    handleReparse,
    handleConfirmSave,
    matchedCount,
    totals,
    unmatchedSegments: adaptedResult?.unmatched_segments ?? [],
    allAlternatives,
  };
}
