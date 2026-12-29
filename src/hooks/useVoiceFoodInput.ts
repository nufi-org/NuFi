import { useCallback, useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { resolveVoiceErrorMessageKey } from "./voiceFoodInput/voiceSavePipeline";
import { useVoiceTranscriptReview } from "./voiceFoodInput/useVoiceTranscriptReview";
import { useVoiceReviewActions } from "./voiceFoodInput/useVoiceReviewActions";
import { useVoiceFlowState } from "./voiceFoodInput/useVoiceFlowState";
import type { UseVoiceFoodInputOptions } from "./voiceFoodInput/types";

export type {
  UseVoiceFoodInputOptions,
  VoiceErrorKind,
  VoiceFlowState,
  VoiceUndoState,
} from "./voiceFoodInput/types";

const buildVoiceFoodInputResult = (params: {
  voice: ReturnType<typeof useVoiceFlowState>;
  review: ReturnType<typeof useVoiceTranscriptReview>;
  actions: ReturnType<typeof useVoiceReviewActions>;
  resolvedErrorMessage: string;
  openManualSearch: () => void;
}) => {
  const { voice, review, actions } = params;
  return {
    flowState: voice.flowState,
    modalVisible: voice.flowState !== "idle",
    isListening: voice.flowState === "listening",
    spokenText: voice.spokenText,
    parseResult: voice.parseResult,
    items: voice.items,
    errorKind: voice.errorKind,
    errorMessage: params.resolvedErrorMessage,
    permissionCanAskAgain: voice.permissionCanAskAgain,
    editingTranscript: voice.editingTranscript,
    setEditingTranscript: voice.setEditingTranscript,
    ...review,
    ...actions,
    openManualSearch: params.openManualSearch,
  };
};

export const useVoiceFoodInput = ({
  enabled = true,
  targetMealTime,
  preserveTimestampOnExit = false,
  onSaved,
  onManualSearch,
}: UseVoiceFoodInputOptions = {}) => {
  const { t, i18n } = useTranslation();
  const { getSubmitPayload, resetToNow } = useEntryTimestamp();
  const voice = useVoiceFlowState();
  const review = useVoiceTranscriptReview({
    enabled,
    language: i18n.language,
    ...voice,
  });
  const actions = useVoiceReviewActions({
    ...voice,
    language: i18n.language,
    targetMealTime,
    preserveTimestampOnExit,
    onSaved,
    getSubmitPayload,
    resetToNow,
    t,
  });
  const openManualSearch = useCallback(() => {
    review.cancelFlow();
    if (onManualSearch) {
      onManualSearch();
    } else {
      router.push("/(auth)/(tabs)/(foods)");
    }
  }, [onManualSearch, review]);
  const resolvedErrorMessage = useMemo(
    () => voice.errorMessage || t(resolveVoiceErrorMessageKey(voice.errorKind)),
    [t, voice.errorKind, voice.errorMessage],
  );
  return buildVoiceFoodInputResult({
    voice,
    review,
    actions,
    resolvedErrorMessage,
    openManualSearch,
  });
};
