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
import type { VoiceErrorKind, VoiceFlowState } from "./types";
import {
  createPreviewParsePromise,
  schedulePreviewSettlement,
} from "./voiceTranscriptModel";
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

const useTranscriptParseRefs = () => {
  const spokenTextRef = useRef("");
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parseRequestIdRef = useRef(0);
  const pendingParsedRef = useRef<VoiceParseResult | null>(null);
  const beginPreviewRef = useRef<(rawText: string) => void>(() => undefined);

  const clearPreviewTimer = useCallback(() => {
    if (!previewTimerRef.current) return;
    clearTimeout(previewTimerRef.current);
    previewTimerRef.current = null;
  }, []);

  const invalidatePendingParse = useCallback(() => {
    clearPreviewTimer();
    parseRequestIdRef.current += 1;
    pendingParsedRef.current = null;
  }, [clearPreviewTimer]);

  return {
    spokenTextRef,
    previewTimerRef,
    parseRequestIdRef,
    pendingParsedRef,
    beginPreviewRef,
    clearPreviewTimer,
    invalidatePendingParse,
  };
};

const useVoiceParseSettlement = ({
  language,
  setParseResult,
  setItems,
  setEditingTranscript,
  setErrorKind,
  setErrorMessage,
  setFlowState,
}: Pick<
  TranscriptParsingOptions,
  | "language"
  | "setParseResult"
  | "setItems"
  | "setEditingTranscript"
  | "setErrorKind"
  | "setErrorMessage"
  | "setFlowState"
>) => {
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
      setEditingTranscript, setErrorKind, setErrorMessage, setFlowState,
      setItems, setParseResult,
    ],
  );

  return { runParse, settleIntoReview };
};

interface PreviewRunnerArgs {
  refs: ReturnType<typeof useTranscriptParseRefs>;
  runParse: (rawText: string) => Promise<VoiceParseResult>;
  settleIntoReview: (result: VoiceParseResult) => void;
  isMounted: () => boolean;
  enterErrorFallback: TranscriptParsingOptions["enterErrorFallback"];
  setSpokenText: TranscriptParsingOptions["setSpokenText"];
  setErrorKind: TranscriptParsingOptions["setErrorKind"];
  setErrorMessage: TranscriptParsingOptions["setErrorMessage"];
  setEditingTranscript: TranscriptParsingOptions["setEditingTranscript"];
  setFlowState: TranscriptParsingOptions["setFlowState"];
}

const useTranscriptPreviewRunner = (args: PreviewRunnerArgs) => {
  const {
    runParse, settleIntoReview, isMounted, enterErrorFallback,
    setSpokenText, setErrorKind, setErrorMessage, setEditingTranscript, setFlowState,
  } = args;
  const {
    clearPreviewTimer,
    spokenTextRef,
    pendingParsedRef,
    parseRequestIdRef,
    previewTimerRef,
    beginPreviewRef,
  } = args.refs;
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
      const parsePromise = createPreviewParsePromise({
        trimmed, reqId, runParse, isMounted,
        getRequestId: () => parseRequestIdRef.current,
        pendingParsedRef,
      });
      schedulePreviewSettlement({
        delayMs: VOICE_PREVIEW_DURATION_MS,
        parsePromise,
        reqId,
        isMounted,
        getRequestId: () => parseRequestIdRef.current,
        enterErrorFallback,
        settleIntoReview,
        setPreviewTimer: (timer) => {
          previewTimerRef.current = timer;
        },
      });
    },
    [
      clearPreviewTimer, enterErrorFallback, isMounted, parseRequestIdRef, pendingParsedRef,
      previewTimerRef, runParse, setEditingTranscript, setErrorKind, setErrorMessage,
      setFlowState, setSpokenText, settleIntoReview, spokenTextRef,
    ],
  );

  useEffect(() => {
    beginPreviewRef.current = beginTranscriptPreview;
  }, [beginPreviewRef, beginTranscriptPreview]);

  return beginTranscriptPreview;
};

interface ParseActionsArgs extends Omit<PreviewRunnerArgs, "settleIntoReview"> {
  settleIntoReview: (result: VoiceParseResult, openEditor?: boolean) => void;
  flowState: VoiceFlowState;
  beginTranscriptPreview: (rawText: string) => void;
}

const useExecuteParseForReview = ({
  refs,
  runParse,
  settleIntoReview,
  isMounted,
  enterErrorFallback,
}: Pick<ParseActionsArgs, "refs" | "runParse" | "settleIntoReview" | "isMounted" | "enterErrorFallback">) => {
  const { parseRequestIdRef } = refs;
  return useCallback(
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
    [enterErrorFallback, isMounted, parseRequestIdRef, runParse, settleIntoReview],
  );
};

const useSkipPreview = ({
  flowState,
  refs,
  settleIntoReview,
  executeParseForReview,
}: Pick<ParseActionsArgs, "flowState" | "refs" | "settleIntoReview"> & {
  executeParseForReview: ReturnType<typeof useExecuteParseForReview>;
}) => {
  const { clearPreviewTimer, pendingParsedRef, spokenTextRef } = refs;
  return useCallback(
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
    [clearPreviewTimer, executeParseForReview, flowState, pendingParsedRef, settleIntoReview, spokenTextRef],
  );
};

const useReparseTranscript = ({
  refs,
  setSpokenText,
  enterErrorFallback,
  executeParseForReview,
}: Pick<ParseActionsArgs, "refs" | "setSpokenText" | "enterErrorFallback"> & {
  executeParseForReview: ReturnType<typeof useExecuteParseForReview>;
}) => {
  const { spokenTextRef } = refs;
  return useCallback(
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
    [enterErrorFallback, executeParseForReview, setSpokenText, spokenTextRef],
  );
};

const useTranscriptParseActions = (args: ParseActionsArgs) => {
  const executeParseForReview = useExecuteParseForReview(args);
  const skipPreview = useSkipPreview({ ...args, executeParseForReview });
  const reparseTranscript = useReparseTranscript({
    ...args,
    executeParseForReview,
  });
  return { skipPreview, reparseTranscript };
};
const useVoiceTranscriptParsing = (options: TranscriptParsingOptions) => {
  const refs = useTranscriptParseRefs();
  const settlement = useVoiceParseSettlement(options);
  const previewArgs: PreviewRunnerArgs = {
    refs,
    runParse: settlement.runParse,
    settleIntoReview: settlement.settleIntoReview,
    isMounted: options.isMounted,
    enterErrorFallback: options.enterErrorFallback,
    setSpokenText: options.setSpokenText,
    setErrorKind: options.setErrorKind,
    setErrorMessage: options.setErrorMessage,
    setEditingTranscript: options.setEditingTranscript,
    setFlowState: options.setFlowState,
  };
  const beginTranscriptPreview = useTranscriptPreviewRunner(previewArgs);
  const actions = useTranscriptParseActions({
    ...previewArgs,
    flowState: options.flowState,
    beginTranscriptPreview,
  });
  return {
    spokenTextRef: refs.spokenTextRef,
    beginPreviewRef: refs.beginPreviewRef,
    clearPreviewTimer: refs.clearPreviewTimer,
    beginTranscriptPreview,
    skipPreview: actions.skipPreview,
    reparseTranscript: actions.reparseTranscript,
    invalidatePendingParse: refs.invalidatePendingParse,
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
  spokenTextRef: { current: string };
  beginPreviewRef: { current: (rawText: string) => void };
  clearPreviewTimer: () => void;
  beginTranscriptPreview: (rawText: string) => void;
  invalidatePendingParse: () => void;
}

const useWebSpeechSessionRef = ({
  isListeningRef,
  isMounted,
  setFlowState,
  setSpokenText,
  spokenTextRef,
  beginPreviewRef,
  enterErrorFallback,
}: Pick<
  UseVoiceCaptureSessionOptions,
  "isMounted" | "setFlowState" | "setSpokenText" | "enterErrorFallback"
> & {
  isListeningRef: { current: boolean };
  spokenTextRef: { current: string };
  beginPreviewRef: { current: (rawText: string) => void };
}) => {
  const webSessionRef = useRef<WebSpeechSession | null>(null);
  const enterErrorRef = useRef<
    (kind: VoiceErrorKind, message?: string, canAskAgain?: boolean) => void
  >(() => undefined);
  useEffect(() => {
    enterErrorRef.current = enterErrorFallback;
  }, [enterErrorFallback]);
  const getWebSession = useCallback((): WebSpeechSession => {
    if (!webSessionRef.current) {
      webSessionRef.current = createWebSpeechSession({
        isMounted,
        onStateChange: (nextState) => {
          isListeningRef.current = nextState === "listening";
          if (nextState === "requesting_mic") setFlowState("requesting_permission");
          else if (nextState === "listening") setFlowState("listening");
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
  }, [beginPreviewRef, isListeningRef, isMounted, setFlowState, setSpokenText, spokenTextRef]);
  return { webSessionRef, getWebSession };
};

const useNativeSpeechDispatcher = ({
  enabled,
  isMounted,
  setSpokenText,
  spokenTextRef,
  beginTranscriptPreview,
  enterErrorFallback,
  isListeningRef,
}: Pick<
  UseVoiceCaptureSessionOptions,
  "enabled" | "isMounted" | "setSpokenText" | "beginTranscriptPreview" | "enterErrorFallback"
> & {
  spokenTextRef: { current: string };
  isListeningRef: { current: boolean };
}) => {
  const dispatchNativeSpeechEvent = useCallback(
    (event: NativeSpeechEvent) => {
      if (!isMounted()) return;
      const transition = transitionNativeSpeechEvent(
        { enabled, isListening: isListeningRef.current, spokenText: spokenTextRef.current },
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
    [beginTranscriptPreview, enabled, enterErrorFallback, isListeningRef, isMounted, setSpokenText, spokenTextRef],
  );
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
};

interface CaptureControlsArgs
  extends Pick<
    UseVoiceCaptureSessionOptions,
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
    | "spokenTextRef"
    | "beginPreviewRef"
    | "clearPreviewTimer"
    | "beginTranscriptPreview"
    | "invalidatePendingParse"
  > {
  isListeningRef: { current: boolean };
  permissionRequestIdRef: { current: number };
  webSessionRef: { current: WebSpeechSession | null };
  getWebSession: () => WebSpeechSession;
}

const useVoiceStartListening = (args: CaptureControlsArgs) => {
  const {
    enabled, language, clearPreviewTimer, enterErrorFallback, getWebSession,
    isListeningRef, isMounted, permissionRequestIdRef, setErrorKind,
    setErrorMessage, setPermissionCanAskAgain, setFlowState, setSpokenText,
    spokenTextRef,
  } = args;
  return useCallback(() => {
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
    clearPreviewTimer, enabled, enterErrorFallback, getWebSession, isListeningRef,
    isMounted, language, permissionRequestIdRef, setErrorKind, setErrorMessage,
    setFlowState, setPermissionCanAskAgain, setSpokenText, spokenTextRef,
  ]);
};

const useVoiceStopListening = ({
  beginTranscriptPreview,
  isListeningRef,
  spokenTextRef,
  webSessionRef,
}: Pick<CaptureControlsArgs, "beginTranscriptPreview"> & {
  isListeningRef: { current: boolean };
  spokenTextRef: { current: string };
  webSessionRef: { current: WebSpeechSession | null };
}) =>
  useCallback(() => {
    if (Platform.OS === "web") {
      const captured = webSessionRef.current?.stop() ?? spokenTextRef.current;
      isListeningRef.current = false;
      beginTranscriptPreview(captured);
      return;
    }
    stopNativeSpeechSession();
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  }, [beginTranscriptPreview, isListeningRef, spokenTextRef, webSessionRef]);

const useVoiceMicPress = ({
  enabled,
  flowState,
  startListening,
  stopListening,
}: Pick<CaptureControlsArgs, "enabled" | "flowState"> & {
  startListening: () => void;
  stopListening: () => void;
}) =>
  useCallback(() => {
    if (!enabled || flowState === "requesting_permission") return;
    if (flowState === "listening") stopListening();
    else startListening();
  }, [enabled, flowState, startListening, stopListening]);

const useVoiceCancelCapture = (args: CaptureControlsArgs) => {
  const {
    invalidatePendingParse, isListeningRef, permissionRequestIdRef,
    setEditingTranscript, setErrorKind, setErrorMessage, setPermissionCanAskAgain,
    setFlowState, webSessionRef,
  } = args;
  return useCallback(() => {
    permissionRequestIdRef.current += 1;
    invalidatePendingParse();
    if (Platform.OS === "web") webSessionRef.current?.cancel();
    else if (isListeningRef.current) stopNativeSpeechSession();
    isListeningRef.current = false;
    setEditingTranscript(false);
    setErrorKind(null);
    setErrorMessage(null);
    setPermissionCanAskAgain?.(true);
    setFlowState("idle");
  }, [
    invalidatePendingParse, isListeningRef, permissionRequestIdRef,
    setEditingTranscript, setErrorKind, setErrorMessage, setPermissionCanAskAgain,
    setFlowState, webSessionRef,
  ]);
};

const useVoiceOpenTextInput = (args: CaptureControlsArgs) => {
  const {
    enabled, flowState, invalidatePendingParse, isListeningRef,
    permissionRequestIdRef, setEditingTranscript, setErrorKind, setErrorMessage,
    setFlowState, setItems, setParseResult, setPermissionCanAskAgain, setSpokenText,
    spokenTextRef, webSessionRef,
  } = args;
  return useCallback(() => {
    if (!enabled) return;
    permissionRequestIdRef.current += 1;
    invalidatePendingParse();
    if (Platform.OS === "web") webSessionRef.current?.cancel();
    else if (isListeningRef.current) stopNativeSpeechSession();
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
    enabled, flowState, invalidatePendingParse, isListeningRef,
    permissionRequestIdRef, setEditingTranscript, setErrorKind, setErrorMessage,
    setFlowState, setItems, setParseResult, setPermissionCanAskAgain, setSpokenText,
    spokenTextRef, webSessionRef,
  ]);
};

const useCaptureCleanup = ({
  isListeningRef,
  webSessionRef,
}: {
  isListeningRef: { current: boolean };
  webSessionRef: { current: WebSpeechSession | null };
}) => {
  useEffect(
    () => () => {
      isListeningRef.current = false;
      if (Platform.OS === "web") webSessionRef.current?.cleanup();
    },
    [isListeningRef, webSessionRef],
  );
};

const useVoiceCaptureSession = (options: UseVoiceCaptureSessionOptions) => {
  const isListeningRef = useRef(false);
  const permissionRequestIdRef = useRef(0);
  const web = useWebSpeechSessionRef({
    isListeningRef,
    isMounted: options.isMounted,
    setFlowState: options.setFlowState,
    setSpokenText: options.setSpokenText,
    spokenTextRef: options.spokenTextRef,
    beginPreviewRef: options.beginPreviewRef,
    enterErrorFallback: options.enterErrorFallback,
  });
  useNativeSpeechDispatcher({
    enabled: options.enabled,
    isMounted: options.isMounted,
    setSpokenText: options.setSpokenText,
    spokenTextRef: options.spokenTextRef,
    beginTranscriptPreview: options.beginTranscriptPreview,
    enterErrorFallback: options.enterErrorFallback,
    isListeningRef,
  });
  const controls: CaptureControlsArgs = {
    ...options,
    isListeningRef,
    permissionRequestIdRef,
    webSessionRef: web.webSessionRef,
    getWebSession: web.getWebSession,
  };
  const startListening = useVoiceStartListening(controls);
  const stopListening = useVoiceStopListening({
    beginTranscriptPreview: options.beginTranscriptPreview,
    isListeningRef,
    spokenTextRef: options.spokenTextRef,
    webSessionRef: web.webSessionRef,
  });
  const onMicPress = useVoiceMicPress({
    enabled: options.enabled,
    flowState: options.flowState,
    startListening,
    stopListening,
  });
  const cancelFlow = useVoiceCancelCapture(controls);
  const openTextInput = useVoiceOpenTextInput(controls);
  useCaptureCleanup({ isListeningRef, webSessionRef: web.webSessionRef });
  return { startListening, stopListening, onMicPress, cancelFlow, openTextInput };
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
  });
  return { ...transcript, ...capture };
};
