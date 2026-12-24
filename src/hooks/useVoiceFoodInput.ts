import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import type { MealTime } from "@/src/screens/home/types";
import type {
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import { resolveVoiceErrorMessageKey } from "./voiceFoodInput/voiceSavePipeline";
import { useVoiceTranscriptReview } from "./voiceFoodInput/useVoiceTranscriptReview";
import { useVoiceReviewActions } from "./voiceFoodInput/useVoiceReviewActions";

export type VoiceFlowState =
  | "idle"
  | "listening"
  | "transcript_preview"
  | "review_cards"
  | "error_fallback";

export type VoiceErrorKind =
  | "permission_denied"
  | "https_required"
  | "no_mic_found"
  | "network"
  | "no_speech"
  | "recording_error"
  | "no_matches"
  | "save_error";

export interface VoiceUndoState {
  mealId: string;
  itemCount: number;
  status: "saved" | "undone";
}

export interface UseVoiceFoodInputOptions {
  enabled?: boolean;
  targetMealTime?: MealTime;
  preserveTimestampOnExit?: boolean;
  onSaved?: () => void;
  onManualSearch?: () => void;
}

export const useVoiceFoodInput = ({
  enabled = true,
  targetMealTime,
  preserveTimestampOnExit = false,
  onSaved,
  onManualSearch,
}: UseVoiceFoodInputOptions = {}) => {
  const { t, i18n } = useTranslation();
  const { getSubmitPayload, resetToNow } = useEntryTimestamp();

  const [flowState, setFlowState] = useState<VoiceFlowState>("idle");
  const [spokenText, setSpokenText] = useState("");
  const [parseResult, setParseResult] = useState<VoiceParseResult | null>(null);
  const [items, setItems] = useState<VoiceParsedItem[]>([]);
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [editingTranscript, setEditingTranscript] = useState(false);

  const isMountedRef = useRef(true);

  const enterErrorFallback = useCallback(
    (kind: VoiceErrorKind, customMessage?: string) => {
      setErrorKind(kind);
      setErrorMessage(customMessage ?? null);
      setFlowState("error_fallback");
    },
    [],
  );

  const isMounted = useCallback(() => isMountedRef.current, []);
  const {
    skipPreview,
    reparseTranscript,
    startListening,
    stopListening,
    onMicPress,
    cancelFlow,
  } = useVoiceTranscriptReview({
    enabled,
    language: i18n.language,
    flowState,
    setSpokenText,
    setParseResult,
    setItems,
    setErrorKind,
    setErrorMessage,
    setEditingTranscript,
    setFlowState,
    isMounted,
    enterErrorFallback,
  });

  const {
    isSaving,
    undoState,
    updateItemQuantity,
    selectAlternative,
    removeItem,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
  } = useVoiceReviewActions({
    items,
    setItems,
    language: i18n.language,
    targetMealTime,
    preserveTimestampOnExit,
    onSaved,
    isMounted,
    getSubmitPayload,
    resetToNow,
    t,
    setFlowState,
    setErrorKind,
    setErrorMessage,
    setParseResult,
    setEditingTranscript,
    enterErrorFallback,
  });

  const openManualSearch = useCallback(() => {
    cancelFlow();
    if (onManualSearch) {
      onManualSearch();
    } else {
      router.push("/(auth)/(tabs)/(foods)");
    }
  }, [cancelFlow, onManualSearch]);

  const resolvedErrorMessage = useMemo(
    () => errorMessage || t(resolveVoiceErrorMessageKey(errorKind)),
    [errorKind, errorMessage, t],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return {
    flowState,
    modalVisible: flowState !== "idle",
    isListening: flowState === "listening",
    spokenText,
    parseResult,
    items,
    errorKind,
    errorMessage: resolvedErrorMessage,
    isSaving,
    editingTranscript,
    setEditingTranscript,
    undoState,
    onMicPress,
    startListening,
    stopListening,
    skipPreview,
    cancelFlow,
    reparseTranscript,
    updateItemQuantity,
    selectAlternative,
    removeItem,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
    openManualSearch,
  };
};
