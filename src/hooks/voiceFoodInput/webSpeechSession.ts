import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

export type VoiceSessionState =
  | "idle"
  | "requesting_mic"
  | "listening"
  | "transcribing"
  | "saving"
  | "error";

export type SpeechErrorKind =
  | "permission_denied"
  | "https_required"
  | "no_mic_found"
  | "network"
  | "no_speech"
  | "recording_error";

export type NativeSpeechEvent =
  | { type: "result"; transcript?: string }
  | { type: "end" }
  | { type: "error"; error?: string };

export type NativeSpeechTransition =
  | { type: "ignore" }
  | { type: "transcript"; transcript: string }
  | { type: "preview"; transcript: string }
  | { type: "aborted" }
  | { type: "error"; kind: SpeechErrorKind };

export interface NativeSpeechState {
  enabled: boolean;
  isListening: boolean;
  spokenText: string;
}

export type WebSpeechRecognitionResultEvent = {
  results: ArrayLike<
    ArrayLike<{ transcript?: string } | undefined> | undefined
  >;
};

export type WebSpeechRecognitionErrorEvent = {
  error?: string;
};

export type WebSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: WebSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: WebSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type WebSpeechRecognitionCtor = new () => WebSpeechRecognition;

type LegacyNavigator = Navigator & {
  getUserMedia?: (
    constraints: MediaStreamConstraints,
    successCallback: (stream: MediaStream) => void,
    errorCallback: (error: unknown) => void,
  ) => void;
  webkitGetUserMedia?: LegacyNavigator["getUserMedia"];
  mozGetUserMedia?: LegacyNavigator["getUserMedia"];
  msGetUserMedia?: LegacyNavigator["getUserMedia"];
};

type SpeechWindow = Window & {
  SpeechRecognition?: WebSpeechRecognitionCtor;
  webkitSpeechRecognition?: WebSpeechRecognitionCtor;
};

export const WEB_SILENCE_MS = 2500;

const SPEECH_ERROR_CODE_MAP: Record<string, SpeechErrorKind> = {
  "not-allowed": "permission_denied",
  "service-not-allowed": "permission_denied",
  "audio-capture": "no_mic_found",
  network: "network",
  "no-speech": "no_speech",
};

export const classifySpeechErrorCode = (
  code?: string,
): "aborted" | SpeechErrorKind => {
  if (code === "aborted") return "aborted";
  return (code && SPEECH_ERROR_CODE_MAP[code]) || "recording_error";
};

export const transitionNativeSpeechEvent = (
  state: NativeSpeechState,
  event: NativeSpeechEvent,
): NativeSpeechTransition => {
  if (!state.enabled || !state.isListening) return { type: "ignore" };
  if (event.type === "result") {
    return event.transcript
      ? { type: "transcript", transcript: event.transcript }
      : { type: "ignore" };
  }
  if (event.type === "end") {
    return { type: "preview", transcript: state.spokenText };
  }
  const error = classifySpeechErrorCode(event.error);
  return error === "aborted"
    ? { type: "aborted" }
    : { type: "error", kind: error };
};

const readErrorProperty = (error: unknown, key: "name" | "message"): string => {
  if (error && typeof error === "object" && key in error) {
    return String((error as Record<string, unknown>)[key] ?? "");
  }
  return "";
};

export const classifyMediaError = (
  mediaErr: unknown,
): SpeechErrorKind | "unsupported" => {
  const errName = readErrorProperty(mediaErr, "name");
  const errMessage = readErrorProperty(mediaErr, "message");
  if (
    errName === "NotAllowedError" ||
    errName === "PermissionDeniedError" ||
    errName === "SecurityError"
  ) {
    return "permission_denied";
  }
  if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
    return "no_mic_found";
  }
  if (errMessage === "MEDIA_DEVICES_NOT_SUPPORTED") {
    return "unsupported";
  }
  return "recording_error";
};

export const getWebAudioStream = async (): Promise<MediaStream> => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    throw new Error("WINDOW_UNAVAILABLE");
  }
  if (
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function"
  ) {
    return navigator.mediaDevices.getUserMedia({ audio: true });
  }
  const legacyNav = navigator as LegacyNavigator;
  const legacyGetUserMedia =
    legacyNav.getUserMedia ||
    legacyNav.webkitGetUserMedia ||
    legacyNav.mozGetUserMedia ||
    legacyNav.msGetUserMedia;
  if (typeof legacyGetUserMedia === "function") {
    return new Promise<MediaStream>((resolve, reject) => {
      legacyGetUserMedia.call(navigator, { audio: true }, resolve, reject);
    });
  }
  throw new Error("MEDIA_DEVICES_NOT_SUPPORTED");
};

export const extractWebTranscript = (
  event: WebSpeechRecognitionResultEvent,
): string => {
  let fullTranscript = "";
  for (let i = 0; i < event.results.length; i++) {
    const item = event.results[i];
    if (item?.[0]?.transcript) {
      fullTranscript += `${item[0].transcript} `;
    }
  }
  return fullTranscript.trim();
};

const isInsecureWebOrigin = (): boolean => {
  if (typeof window === "undefined") return false;
  return (
    window.isSecureContext === false &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  );
};

const createOptionalMediaRecorder = (
  stream: MediaStream,
): MediaRecorder | null => {
  if (typeof MediaRecorder === "undefined") return null;
  try {
    const audioChunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunks.push(event.data);
      }
    };
    recorder.start(250);
    return recorder;
  } catch {
    return null;
  }
};

export interface WebSpeechSessionCallbacks {
  onStateChange: (state: VoiceSessionState) => void;
  onTranscript: (text: string) => void;
  onSilenceStop: (transcript: string) => void;
  onError: (kind: SpeechErrorKind) => void;
  isMounted: () => boolean;
}

export interface WebSpeechSession {
  readonly state: VoiceSessionState;
  readonly isActive: boolean;
  start: (language: string) => Promise<boolean>;
  stop: () => string;
  cancel: () => void;
  cleanup: () => void;
}

export const createWebSpeechSession = (
  callbacks: WebSpeechSessionCallbacks,
): WebSpeechSession => {
  let state: VoiceSessionState = "idle";
  let sessionId = 0;
  let lastTranscript = "";
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let recognition: WebSpeechRecognition | null = null;
  let mediaRecorder: MediaRecorder | null = null;
  let mediaStream: MediaStream | null = null;

  const setState = (next: VoiceSessionState) => {
    state = next;
    callbacks.onStateChange(next);
  };

  const clearSilenceTimer = () => {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const cleanup = () => {
    clearSilenceTimer();
    if (recognition) {
      const target = recognition;
      recognition = null;
      try {
        target.stop();
      } catch {}
    }
    if (mediaRecorder) {
      const target = mediaRecorder;
      mediaRecorder = null;
      try {
        if (target.state !== "inactive") {
          target.stop();
        }
      } catch {}
    }
    if (mediaStream) {
      const target = mediaStream;
      mediaStream = null;
      try {
        target.getTracks().forEach((track) => track.stop());
      } catch {}
    }
  };

  const scheduleSilenceStop = (activeSessionId: number) => {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      if (
        sessionId !== activeSessionId ||
        state !== "listening" ||
        lastTranscript.trim().length === 0
      ) {
        return;
      }
      const captured = stop();
      callbacks.onSilenceStop(captured);
    }, WEB_SILENCE_MS);
  };

  const attachRecognition = (language: string, activeSessionId: number) => {
    const SpeechRecognition =
      typeof window !== "undefined"
        ? (window as SpeechWindow).SpeechRecognition ||
          (window as SpeechWindow).webkitSpeechRecognition
        : undefined;
    if (!SpeechRecognition) return null;
    try {
      const instance = new SpeechRecognition();
      instance.lang = language === "ar" ? "ar-SA" : language;
      instance.interimResults = true;
      instance.continuous = true;
      instance.maxAlternatives = 1;

      instance.onresult = (event) => {
        if (
          sessionId !== activeSessionId ||
          state !== "listening" ||
          !callbacks.isMounted()
        ) {
          return;
        }
        const text = extractWebTranscript(event);
        if (text) {
          lastTranscript = text;
          callbacks.onTranscript(text);
          scheduleSilenceStop(activeSessionId);
        }
      };

      instance.onerror = (event) => {
        if (
          sessionId !== activeSessionId ||
          state !== "listening" ||
          !callbacks.isMounted()
        ) {
          return;
        }
        const classified = classifySpeechErrorCode(event?.error);
        cleanup();
        sessionId += 1;
        if (classified === "aborted") {
          setState("idle");
          return;
        }
        setState("error");
        callbacks.onError(classified);
      };

      instance.onend = () => undefined;
      instance.start();
      return instance;
    } catch {
      return null;
    }
  };

  const acquireOptionalStream = async (): Promise<
    | { ok: true; stream: MediaStream | null }
    | { ok: false; kind: SpeechErrorKind }
  > => {
    try {
      const stream = await getWebAudioStream();
      return { ok: true, stream };
    } catch (mediaErr: unknown) {
      const classified = classifyMediaError(mediaErr);
      if (classified === "unsupported") {
        return { ok: true, stream: null };
      }
      return { ok: false, kind: classified };
    }
  };

  const start = async (language: string): Promise<boolean> => {
    cleanup();
    const activeSessionId = ++sessionId;
    lastTranscript = "";
    callbacks.onTranscript("");

    if (typeof window === "undefined") {
      setState("error");
      callbacks.onError("recording_error");
      return false;
    }
    if (isInsecureWebOrigin()) {
      setState("error");
      callbacks.onError("https_required");
      return false;
    }

    setState("requesting_mic");
    const streamResult = await acquireOptionalStream();
    if (sessionId !== activeSessionId || !callbacks.isMounted()) {
      if (streamResult.ok && streamResult.stream) {
        streamResult.stream.getTracks().forEach((track) => track.stop());
      }
      return false;
    }
    if (!streamResult.ok) {
      setState("error");
      callbacks.onError(streamResult.kind);
      return false;
    }

    mediaStream = streamResult.stream;
    if (mediaStream) {
      mediaRecorder = createOptionalMediaRecorder(mediaStream);
    }
    recognition = attachRecognition(language, activeSessionId);

    if (mediaStream || recognition) {
      setState("listening");
      return true;
    }

    setState("error");
    callbacks.onError(
      streamResult.stream === null ? "no_mic_found" : "recording_error",
    );
    return false;
  };

  const stop = (): string => {
    const captured = lastTranscript;
    sessionId += 1;
    cleanup();
    setState("transcribing");
    return captured;
  };

  const cancel = () => {
    sessionId += 1;
    cleanup();
    setState("idle");
  };

  return {
    get state() {
      return state;
    },
    get isActive() {
      return state === "listening" || state === "requesting_mic";
    },
    start,
    stop,
    cancel,
    cleanup: () => {
      sessionId += 1;
      cleanup();
    },
  };
};

export type NativeStartResult =
  | { ok: true }
  | { ok: false; kind: SpeechErrorKind; canAskAgain?: boolean };

export const startNativeSpeechSession = async (
  language: string,
): Promise<NativeStartResult> => {
  try {
    const result = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!result.granted) {
      return {
        ok: false,
        kind: "permission_denied",
        canAskAgain:
          "canAskAgain" in result && typeof result.canAskAgain === "boolean"
            ? result.canAskAgain
            : true,
      };
    }
    ExpoSpeechRecognitionModule.start({
      lang: language === "ar" ? "ar-SA" : language,
      interimResults: true,
      maxAlternatives: 1,
    });
    return { ok: true };
  } catch {
    return { ok: false, kind: "recording_error" };
  }
};

export const stopNativeSpeechSession = (): void => {
  try {
    ExpoSpeechRecognitionModule.stop();
  } catch {}
};
