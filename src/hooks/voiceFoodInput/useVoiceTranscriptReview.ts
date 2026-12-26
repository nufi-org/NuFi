import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useSpeechRecognitionEvent } from "expo-speech-recognition";
import { Platform } from "react-native";
import {
  VOICE_PREVIEW_DURATION_MS,
  type VoiceParsedItem,
  type VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import { parseTranscriptWithCatalog } from "./voiceSavePipeline";
import type { VoiceErrorKind, VoiceFlowState } from "../useVoiceFoodInput";
import {
  createWebSpeechSession,
  startNativeSpeechSession,
  stopNativeSpeechSession,
  transitionNativeSpeechEvent,
  type NativeSpeechEvent,
  type WebSpeechSession,
} from "./webSpeechSession";

interface UseVoiceTranscriptReviewOptions {
  enabled: boolean;
  language: string;
  flowState: VoiceFlowState;
  setSpokenText: Dispatch<SetStateAction<string>>;
  setParseResult: Dispatch<SetStateAction<VoiceParseResult | null>>;
  setItems: Dispatch<SetStateAction<VoiceParsedItem[]>>;
  setErrorKind: Dispatch<SetStateAction<VoiceErrorKind | null>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
  setPermissionCanAskAgain?: Dispatch<SetStateAction<boolean>>;
  setEditingTranscript: Dispatch<SetStateAction<boolean>>;
  setFlowState: Dispatch<SetStateAction<VoiceFlowState>>;
  isMounted: () => boolean;
  enterErrorFallback: (
    kind: VoiceErrorKind,
    message?: string,
    canAskAgain?: boolean,
  ) => void;
}

type TranscriptParsingOptions = Omit<
  UseVoiceTranscriptReviewOptions,
  "enabled"
>;

const useVoiceTranscriptParsing = ({
  language,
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
}: TranscriptParsingOptions) => {
  const spokenTextRef = useRef("");
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parseRequestIdRef = useRef(0);
  const pendingParsedRef = useRef<VoiceParseResult | null>(null);
  const beginPreviewRef = useRef<(rawText: string) => void>(() => undefined);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const runParse = useCallback(
    (rawText: string) => parseTranscriptWithCatalog(rawText, language),
    [language],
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
    [
      setEditingTranscript,
      setErrorKind,
      setErrorMessage,
      setFlowState,
      setItems,
      setParseResult,
    ],
  );

  const beginTranscriptPreview = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      clearPreviewTimer();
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
          if (isMounted() && parseRequestIdRef.current === reqId) {
            pendingParsedRef.current = result;
          }
          return result;
        })
        .catch(() => null);

      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        void parsePromise.then((result) => {
          if (!isMounted() || parseRequestIdRef.current !== reqId) return;
          if (!result) {
            enterErrorFallback("recording_error");
            return;
          }
          settleIntoReview(result);
        });
      }, VOICE_PREVIEW_DURATION_MS);
    },
    [
      clearPreviewTimer,
      enterErrorFallback,
      isMounted,
      runParse,
      setEditingTranscript,
      setErrorKind,
      setErrorMessage,
      setFlowState,
      setSpokenText,
      settleIntoReview,
    ],
  );

  useEffect(() => {
    beginPreviewRef.current = beginTranscriptPreview;
  }, [beginTranscriptPreview]);

  const executeParseForReview = useCallback(
    (trimmed: string, openEditor: boolean) => {
      const reqId = ++parseRequestIdRef.current;
      return runParse(trimmed)
        .then((result) => {
          if (isMounted() && parseRequestIdRef.current === reqId) {
            settleIntoReview(result, openEditor);
          }
        })
        .catch(() => {
          if (isMounted() && parseRequestIdRef.current === reqId) {
            enterErrorFallback("recording_error");
          }
        });
    },
    [enterErrorFallback, isMounted, runParse, settleIntoReview],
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
    [
      clearPreviewTimer,
      executeParseForReview,
      flowState,
      settleIntoReview,
    ],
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
    [enterErrorFallback, executeParseForReview, setSpokenText],
  );

  const invalidatePendingParse = useCallback(() => {
    clearPreviewTimer();
    parseRequestIdRef.current += 1;
    pendingParsedRef.current = null;
  }, [clearPreviewTimer]);

  return {
    spokenTextRef,
    beginPreviewRef,
    clearPreviewTimer,
    beginTranscriptPreview,
    skipPreview,
    reparseTranscript,
    invalidatePendingParse,
  };
};

interface UseVoiceCaptureSessionOptions
  extends Pick<
    UseVoiceTranscriptReviewOptions,
    | "enabled"
    | "language"
    | "flowState"
    | "setSpokenText"
    | "setErrorKind"
    | "setErrorMessage"
    | "setPermissionCanAskAgain"
    | "setEditingTranscript"
    | "setFlowState"
    | "setItems"
    | "setParseResult"
    | "isMounted"
    | "enterErrorFallback"
  > {
  spokenTextRef: ReturnType<typeof useVoiceTranscriptParsing>["spokenTextRef"];
  beginPreviewRef: ReturnType<typeof useVoiceTranscriptParsing>["beginPreviewRef"];
  clearPreviewTimer: ReturnType<
    typeof useVoiceTranscriptParsing
  >["clearPreviewTimer"];
  beginTranscriptPreview: ReturnType<
    typeof useVoiceTranscriptParsing
  >["beginTranscriptPreview"];
  invalidatePendingParse: ReturnType<
    typeof useVoiceTranscriptParsing
  >["invalidatePendingParse"];
}

const useVoiceCaptureSession = ({
  enabled,
  language,
  flowState,
  setSpokenText,
  setErrorKind,
  setErrorMessage,
  setPermissionCanAskAgain,
  setEditingTranscript,
  setFlowState,
  setItems,
  setParseResult,
  isMounted,
  enterErrorFallback,
  spokenTextRef,
  beginPreviewRef,
  clearPreviewTimer,
  beginTranscriptPreview,
  invalidatePendingParse,
}: UseVoiceCaptureSessionOptions) => {
  const isListeningRef = useRef(false);
  const permissionRequestIdRef = useRef(0);
  const webSessionRef = useRef<WebSpeechSession | null>(null);
  const enterErrorRef = useRef<
    (kind: VoiceErrorKind, message?: string, canAskAgain?: boolean) => void
  >(() => undefined);

  useEffect(() => {
    enterErrorRef.current = enterErrorFallback;
  }, [enterErrorFallback]);

  const dispatchNativeSpeechEvent = useCallback(
    (event: NativeSpeechEvent) => {
      if (!isMounted()) return;
      const transition = transitionNativeSpeechEvent(
        {
          enabled,
          isListening: isListeningRef.current,
          spokenText: spokenTextRef.current,
        },
        event,
      );
      if (transition.type === "ignore") return;
      if (transition.type === "transcript") {
        spokenTextRef.current = transition.transcript;
        setSpokenText(transition.transcript);
        return;
      }
      isListeningRef.current = false;
      if (transition.type === "preview") {
        beginTranscriptPreview(transition.transcript);
      } else if (transition.type === "error") {
        enterErrorFallback(transition.kind);
      }
    },
    [
      beginTranscriptPreview,
      enabled,
      enterErrorFallback,
      isMounted,
      setSpokenText,
      spokenTextRef,
    ],
  );

  const getWebSession = useCallback((): WebSpeechSession => {
    if (!webSessionRef.current) {
      webSessionRef.current = createWebSpeechSession({
        isMounted,
        onStateChange: (nextState) => {
          isListeningRef.current = nextState === "listening";
          if (nextState === "requesting_mic") {
            setFlowState("requesting_permission");
          } else if (nextState === "listening") {
            setFlowState("listening");
          }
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
  }, [
    beginPreviewRef,
    isMounted,
    setFlowState,
    setSpokenText,
    spokenTextRef,
  ]);

  useSpeechRecognitionEvent("result", (event) => {
    dispatchNativeSpeechEvent({
      type: "result",
      transcript: event.results[0]?.transcript,
    });
  });
  useSpeechRecognitionEvent("end", () => {
    dispatchNativeSpeechEvent({ type: "end" });
  });
  useSpeechRecognitionEvent("error", (event) => {
    dispatchNativeSpeechEvent({ type: "error", error: event?.error });
  });

  const startListening = useCallback(() => {
    if (!enabled) return;
    clearPreviewTimer();
    setErrorKind(null);
    setErrorMessage(null);
    setPermissionCanAskAgain?.(true);
    if (Platform.OS === "web") {
      void getWebSession().start(language);
      return;
    }
    const requestId = ++permissionRequestIdRef.current;
    setFlowState("requesting_permission");
    void startNativeSpeechSession(language).then((result) => {
      if (!isMounted() || permissionRequestIdRef.current !== requestId) return;
      if (!result.ok) {
        enterErrorFallback(result.kind, undefined, result.canAskAgain);
        return;
      }
      spokenTextRef.current = "";
      setSpokenText("");
      isListeningRef.current = true;
      setFlowState("listening");
    });
  }, [
    clearPreviewTimer,
    enabled,
    enterErrorFallback,
    getWebSession,
    isMounted,
    language,
    setErrorKind,
    setErrorMessage,
    setPermissionCanAskAgain,
    setFlowState,
    setSpokenText,
    spokenTextRef,
  ]);

  const stopListening = useCallback(() => {
    if (Platform.OS === "web") {
      const captured = webSessionRef.current?.stop() ?? spokenTextRef.current;
      isListeningRef.current = false;
      beginTranscriptPreview(captured);
      return;
    }
    stopNativeSpeechSession();
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  }, [beginTranscriptPreview, spokenTextRef]);

  const onMicPress = useCallback(() => {
    if (!enabled || flowState === "requesting_permission") return;
    if (flowState === "listening") {
      stopListening();
    } else {
      startListening();
    }
  }, [enabled, flowState, startListening, stopListening]);

  const cancelFlow = useCallback(() => {
    permissionRequestIdRef.current += 1;
    invalidatePendingParse();
    if (Platform.OS === "web") {
      webSessionRef.current?.cancel();
    } else if (isListeningRef.current) {
      stopNativeSpeechSession();
    }
    isListeningRef.current = false;
    setEditingTranscript(false);
    setErrorKind(null);
    setErrorMessage(null);
    setPermissionCanAskAgain?.(true);
    setFlowState("idle");
  }, [
    invalidatePendingParse,
    setEditingTranscript,
    setErrorKind,
    setErrorMessage,
    setPermissionCanAskAgain,
    setFlowState,
  ]);

  const openTextInput = useCallback(() => {
    if (!enabled) return;
    permissionRequestIdRef.current += 1;
    invalidatePendingParse();
    if (Platform.OS === "web") {
      webSessionRef.current?.cancel();
    } else if (isListeningRef.current) {
      stopNativeSpeechSession();
    }
    isListeningRef.current = false;
    setErrorKind(null);
    setErrorMessage(null);
    setPermissionCanAskAgain?.(true);
    if (flowState === "idle") {
      spokenTextRef.current = "";
      setSpokenText("");
      setParseResult(null);
      setItems([]);
    }
    setEditingTranscript(true);
    setFlowState("review_cards");
  }, [
    enabled,
    flowState,
    invalidatePendingParse,
    setEditingTranscript,
    setErrorKind,
    setErrorMessage,
    setFlowState,
    setItems,
    setParseResult,
    setPermissionCanAskAgain,
    setSpokenText,
    spokenTextRef,
  ]);

  useEffect(
    () => () => {
      isListeningRef.current = false;
      if (Platform.OS === "web") {
        webSessionRef.current?.cleanup();
      }
    },
    [],
  );

  return {
    startListening,
    stopListening,
    onMicPress,
    cancelFlow,
    openTextInput,
  };
};

export const useVoiceTranscriptReview = (
  options: UseVoiceTranscriptReviewOptions,
) => {
  const transcript = useVoiceTranscriptParsing(options);
  const capture = useVoiceCaptureSession({
    ...options,
    spokenTextRef: transcript.spokenTextRef,
    beginPreviewRef: transcript.beginPreviewRef,
    clearPreviewTimer: transcript.clearPreviewTimer,
    beginTranscriptPreview: transcript.beginTranscriptPreview,
    invalidatePendingParse: transcript.invalidatePendingParse,
    setItems: options.setItems,
    setParseResult: options.setParseResult,
  });

  return { ...transcript, ...capture };
};
