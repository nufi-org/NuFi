import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import { useSpeechRecognitionEvent } from "expo-speech-recognition";
import { useTranslation } from "react-i18next";

import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { MealTime } from "@/src/screens/home/types";
import {
  VOICE_PREVIEW_DURATION_MS,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import {
  confirmAndSaveVoiceMeal,
  parseTranscriptWithCatalog,
  resolveAlternativeFoodItem,
  resolveVoiceErrorMessageKey,
  undoSavedVoiceMeal,
} from "./voiceFoodInput/voiceSavePipeline";
import {
  classifySpeechErrorCode,
  createWebSpeechSession,
  startNativeSpeechSession,
  stopNativeSpeechSession,
  type WebSpeechSession,
} from "./voiceFoodInput/webSpeechSession";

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

const UNDO_TOAST_MS = 6000;
const UNDONE_TOAST_MS = 2500;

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
  const [isSaving, setIsSaving] = useState(false);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [undoState, setUndoState] = useState<VoiceUndoState | null>(null);

  const isListeningRef = useRef(false);
  const spokenTextRef = useRef("");
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parseRequestIdRef = useRef(0);
  const pendingParsedRef = useRef<VoiceParseResult | null>(null);
  const isMountedRef = useRef(true);
  const webSessionRef = useRef<WebSpeechSession | null>(null);
  const beginPreviewRef = useRef<(rawText: string) => void>(() => undefined);
  const enterErrorRef = useRef<
    (kind: VoiceErrorKind, customMessage?: string) => void
  >(() => undefined);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const scheduleUndoDismiss = useCallback(
    (delayMs: number) => {
      clearUndoTimer();
      undoTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) setUndoState(null);
      }, delayMs);
    },
    [clearUndoTimer],
  );

  const runParse = useCallback(
    (rawText: string) => parseTranscriptWithCatalog(rawText, i18n.language),
    [i18n.language],
  );

  const enterErrorFallback = useCallback(
    (kind: VoiceErrorKind, customMessage?: string) => {
      clearPreviewTimer();
      isListeningRef.current = false;
      setErrorKind(kind);
      setErrorMessage(customMessage ?? null);
      setFlowState("error_fallback");
    },
    [clearPreviewTimer],
  );

  const settleIntoReview = useCallback(
    (result: VoiceParseResult, openEditor = false) => {
      setParseResult(result);
      setItems(result.items);
      setEditingTranscript(openEditor);
      if (result.status === "ready_for_review" || openEditor) {
        setErrorKind(null);
        setErrorMessage(null);
        setFlowState("review_cards");
        return;
      }
      setErrorKind(
        result.status === "empty_transcript" ? "no_speech" : "no_matches",
      );
      setErrorMessage(null);
      setFlowState("error_fallback");
    },
    [],
  );

  const beginTranscriptPreview = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      clearPreviewTimer();
      isListeningRef.current = false;

      if (!trimmed) {
        spokenTextRef.current = "";
        setSpokenText("");
        enterErrorFallback("no_speech");
        return;
      }

      spokenTextRef.current = trimmed;
      setSpokenText(trimmed);
      setErrorKind(null);
      setErrorMessage(null);
      setEditingTranscript(false);
      pendingParsedRef.current = null;
      setFlowState("transcript_preview");

      const reqId = ++parseRequestIdRef.current;
      const parsePromise = runParse(trimmed)
        .then((result) => {
          if (isMountedRef.current && parseRequestIdRef.current === reqId) {
            pendingParsedRef.current = result;
          }
          return result;
        })
        .catch(() => null);

      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        void parsePromise.then((result) => {
          if (!isMountedRef.current || parseRequestIdRef.current !== reqId) {
            return;
          }
          if (!result) {
            enterErrorFallback("recording_error");
            return;
          }
          settleIntoReview(result, false);
        });
      }, VOICE_PREVIEW_DURATION_MS);
    },
    [clearPreviewTimer, enterErrorFallback, runParse, settleIntoReview],
  );

  useEffect(() => {
    beginPreviewRef.current = beginTranscriptPreview;
    enterErrorRef.current = enterErrorFallback;
  }, [beginTranscriptPreview, enterErrorFallback]);

  const getWebSession = useCallback((): WebSpeechSession => {
    if (!webSessionRef.current) {
      webSessionRef.current = createWebSpeechSession({
        isMounted: () => isMountedRef.current,
        onStateChange: (nextState) => {
          isListeningRef.current = nextState === "listening";
          if (nextState === "listening") setFlowState("listening");
        },
        onTranscript: (text) => {
          spokenTextRef.current = text;
          setSpokenText(text);
        },
        onSilenceStop: (transcript) => beginPreviewRef.current(transcript),
        onError: (kind) => enterErrorRef.current(kind),
      });
    }
    return webSessionRef.current;
  }, []);

  useSpeechRecognitionEvent("result", (event) => {
    if (!enabled || !isListeningRef.current) return;
    const transcript = event.results[0]?.transcript;
    if (transcript) {
      spokenTextRef.current = transcript;
      setSpokenText(transcript);
    }
  });

  useSpeechRecognitionEvent("end", () => {
    if (!enabled || !isListeningRef.current) return;
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (!enabled || !isListeningRef.current) return;
    const classified = classifySpeechErrorCode(event?.error);
    if (classified === "aborted") {
      isListeningRef.current = false;
      return;
    }
    enterErrorFallback(classified);
  });

  const executeParseForReview = useCallback(
    (trimmed: string, openEditor: boolean) => {
      const reqId = ++parseRequestIdRef.current;
      return runParse(trimmed)
        .then((result) => {
          if (isMountedRef.current && parseRequestIdRef.current === reqId) {
            settleIntoReview(result, openEditor);
          }
        })
        .catch(() => {
          if (isMountedRef.current && parseRequestIdRef.current === reqId) {
            enterErrorFallback("recording_error");
          }
        });
    },
    [enterErrorFallback, runParse, settleIntoReview],
  );

  const skipPreview = useCallback(
    (openEditor = false) => {
      if (flowState !== "transcript_preview") return;
      clearPreviewTimer();
      const cached = pendingParsedRef.current;
      if (cached) {
        settleIntoReview(cached, openEditor);
        return;
      }
      void executeParseForReview(spokenTextRef.current.trim(), openEditor);
    },
    [clearPreviewTimer, executeParseForReview, flowState, settleIntoReview],
  );

  const reparseTranscript = useCallback(
    async (nextTranscript: string) => {
      const trimmed = nextTranscript.trim();
      spokenTextRef.current = trimmed;
      setSpokenText(trimmed);
      if (!trimmed) {
        enterErrorFallback("no_speech");
        return;
      }
      await executeParseForReview(trimmed, false);
    },
    [enterErrorFallback, executeParseForReview],
  );

  const startListening = () => {
    if (!enabled) return;
    clearPreviewTimer();
    setErrorKind(null);
    setErrorMessage(null);
    if (Platform.OS === "web") {
      void getWebSession().start(i18n.language);
      return;
    }
    void startNativeSpeechSession(i18n.language).then((result) => {
      if (!isMountedRef.current) return;
      if (!result.ok) {
        enterErrorFallback(result.kind);
        return;
      }
      spokenTextRef.current = "";
      setSpokenText("");
      isListeningRef.current = true;
      setFlowState("listening");
    });
  };

  const stopListening = () => {
    if (Platform.OS === "web") {
      const captured = webSessionRef.current?.stop() ?? spokenTextRef.current;
      isListeningRef.current = false;
      beginTranscriptPreview(captured);
      return;
    }
    stopNativeSpeechSession();
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  };

  const onMicPress = () => {
    if (!enabled) return;
    if (flowState === "listening") {
      stopListening();
    } else {
      startListening();
    }
  };

  const cancelFlow = useCallback(() => {
    clearPreviewTimer();
    parseRequestIdRef.current += 1;
    pendingParsedRef.current = null;
    if (Platform.OS === "web") {
      webSessionRef.current?.cancel();
    } else if (isListeningRef.current) {
      stopNativeSpeechSession();
    }
    isListeningRef.current = false;
    setEditingTranscript(false);
    setErrorKind(null);
    setErrorMessage(null);
    setFlowState("idle");
  }, [clearPreviewTimer]);

  const openManualSearch = useCallback(() => {
    cancelFlow();
    if (onManualSearch) {
      onManualSearch();
    } else {
      router.push("/(auth)/(tabs)/(foods)");
    }
  }, [cancelFlow, onManualSearch]);

  const updateItemQuantity = useCallback((index: number, quantity: number) => {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              quantity,
              is_default_quantity: false,
              needs_verification: false,
            }
          : item,
      ),
    );
  }, []);

  const selectAlternative = useCallback(
    (index: number, alternative: VoiceParsedAlternative) => {
      const resolvedFood = resolveAlternativeFoodItem(
        alternative,
        i18n.language,
      );
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                matched_meal_id: resolvedFood.id,
                matched_food: resolvedFood,
                confidence: Math.max(item.confidence, 0.85),
                needs_verification: item.is_default_quantity,
              }
            : item,
        ),
      );
      setErrorKind(null);
      setErrorMessage(null);
      setFlowState("review_cards");
    },
    [i18n.language],
  );

  const removeItem = useCallback((index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleConfirmSave = async () => {
    if (isSaving) return;
    const hasMatches = items.some(
      (item) => Boolean(item.matched_meal_id && item.matched_food),
    );
    if (!hasMatches) {
      enterErrorFallback("no_matches");
      return;
    }

    setIsSaving(true);
    const result = await confirmAndSaveVoiceMeal({
      items,
      targetMealTime,
      payload: getSubmitPayload(),
      fallbackErrorMessage: t("voice.saveError"),
    });
    if (!isMountedRef.current) return;
    setIsSaving(false);

    if (!result.ok) {
      enterErrorFallback(result.kind, result.message);
      return;
    }
    if (!preserveTimestampOnExit) resetToNow();
    onSaved?.();

    if (result.insertedId) {
      setUndoState({
        mealId: result.insertedId,
        itemCount: result.itemCount,
        status: "saved",
      });
      scheduleUndoDismiss(UNDO_TOAST_MS);
    }
    setFlowState("idle");
    setParseResult(null);
    setItems([]);
    setEditingTranscript(false);
  };

  const handleUndoSave = useCallback(async () => {
    if (!undoState || undoState.status !== "saved") return;
    clearUndoTimer();
    const ok = await undoSavedVoiceMeal(undoState.mealId);
    if (!isMountedRef.current) return;
    if (!ok) {
      setUndoState(null);
      return;
    }
    setUndoState({
      mealId: undoState.mealId,
      itemCount: undoState.itemCount,
      status: "undone",
    });
    scheduleUndoDismiss(UNDONE_TOAST_MS);
  }, [clearUndoTimer, scheduleUndoDismiss, undoState]);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setUndoState(null);
  }, [clearUndoTimer]);

  const resolvedErrorMessage = useMemo(
    () => errorMessage || t(resolveVoiceErrorMessageKey(errorKind)),
    [errorKind, errorMessage, t],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isListeningRef.current = false;
      clearPreviewTimer();
      clearUndoTimer();
      if (Platform.OS === "web") {
        webSessionRef.current?.cleanup();
      }
    };
  }, [clearPreviewTimer, clearUndoTimer]);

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
