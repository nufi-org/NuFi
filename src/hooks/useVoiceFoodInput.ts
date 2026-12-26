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
  | "requesting_permission"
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
  const [permissionCanAskAgain, setPermissionCanAskAgain] = useState(true);
  const [editingTranscript, setEditingTranscript] = useState(false);

  const isMountedRef = useRef(true);

  const enterErrorFallback = useCallback(
    (kind: VoiceErrorKind, customMessage?: string, canAskAgain = true) => {
      setErrorKind(kind);
      setErrorMessage(customMessage ?? null);
      setPermissionCanAskAgain(kind === "permission_denied" ? canAskAgain : true);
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
    openTextInput,
  } = useVoiceTranscriptReview({
    enabled,
    language: i18n.language,
    flowState,
    setSpokenText,
    setParseResult,
    setItems,
    setErrorKind,
    setErrorMessage,
    setPermissionCanAskAgain,
    setEditingTranscript,
    setFlowState,
    isMounted,
    enterErrorFallback,
  });

  const {
    isSaving,
    undoState,
    selectedMealTime,
    setSelectedMealTime,
    updateItemQuantity,
    switchItemPortion,
    selectAlternative,
    updateItemMealSlot,
    addCompanionSuggestion,
    removeItem,
    applyFollowUpCommand,
    detectedTimeLabel,
    setManualTimeOverride,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
  } = useVoiceReviewActions({
    items,
    setItems,
    parseResult,
    spokenText,
    flowState,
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
    permissionCanAskAgain,
    isSaving,
    editingTranscript,
    setEditingTranscript,
    undoState,
    selectedMealTime,
    setSelectedMealTime,
    detectedTimeLabel,
    setManualTimeOverride,
    onMicPress,
    startListening,
    stopListening,
    skipPreview,
    cancelFlow,
    openTextInput,
    reparseTranscript,
    updateItemQuantity,
    switchItemPortion,
    selectAlternative,
    updateItemMealSlot,
    addCompanionSuggestion,
    removeItem,
    applyFollowUpCommand,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
    openManualSearch,
  };
};
