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

const resolveSpeechLanguage = ({ language }: { language: string }): string =>
  language === "ar" ? "ar-SA" : language;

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

const readErrorProperty = ({
  error,
  key,
}: {
  error: unknown;
  key: "name" | "message";
}): string => {
  if (!error || typeof error !== "object") return "";
  if (!(key in error)) return "";
  const value = (error as Record<string, unknown>)[key];
  return value == null ? "" : String(value);
};

const PERMISSION_MEDIA_ERROR_NAMES = new Set([
  "NotAllowedError",
  "PermissionDeniedError",
  "SecurityError",
]);

const NO_MIC_MEDIA_ERROR_NAMES = new Set([
  "NotFoundError",
  "DevicesNotFoundError",
]);

export const classifyMediaError = (
  mediaErr: unknown,
): SpeechErrorKind | "unsupported" => {
  const errName = readErrorProperty({ error: mediaErr, key: "name" });
  const errMessage = readErrorProperty({ error: mediaErr, key: "message" });
  if (PERMISSION_MEDIA_ERROR_NAMES.has(errName)) {
    return "permission_denied";
  }
  if (NO_MIC_MEDIA_ERROR_NAMES.has(errName)) {
    return "no_mic_found";
  }
  if (errMessage === "MEDIA_DEVICES_NOT_SUPPORTED") {
    return "unsupported";
  }
  return "recording_error";
};

const resolveLegacyGetUserMedia = (legacyNav: LegacyNavigator) => {
  if (legacyNav.getUserMedia) return legacyNav.getUserMedia;
  if (legacyNav.webkitGetUserMedia) return legacyNav.webkitGetUserMedia;
  if (legacyNav.mozGetUserMedia) return legacyNav.mozGetUserMedia;
  return legacyNav.msGetUserMedia ?? null;
};

const requestLegacyAudioStream = (
  legacyGetUserMedia: NonNullable<LegacyNavigator["getUserMedia"]>,
): Promise<MediaStream> =>
  new Promise<MediaStream>((resolve, reject) => {
    legacyGetUserMedia.call(navigator, { audio: true }, resolve, reject);
  });

const resolveBrowserNavigator = (): Navigator | null => {
  if (typeof window === "undefined") return null;
  if (typeof navigator === "undefined") return null;
  return navigator;
};

const hasModernMediaDevices = (nav: Navigator): boolean => {
  if (!nav.mediaDevices) return false;
  return typeof nav.mediaDevices.getUserMedia === "function";
};

export const getWebAudioStream = async (): Promise<MediaStream> => {
  const nav = resolveBrowserNavigator();
  if (!nav) throw new Error("WINDOW_UNAVAILABLE");
  if (hasModernMediaDevices(nav)) {
    return nav.mediaDevices.getUserMedia({ audio: true });
  }
  const legacyGetUserMedia = resolveLegacyGetUserMedia(
    nav as LegacyNavigator,
  );
  if (legacyGetUserMedia) {
    return requestLegacyAudioStream(legacyGetUserMedia);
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
  if (window.isSecureContext !== false) return false;
  const hostname = window.location.hostname;
  return hostname !== "localhost" && hostname !== "127.0.0.1";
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

  const setState = ({ next }: { next: VoiceSessionState }) => {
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

  const isActiveRecognitionSession = ({
    activeSessionId,
  }: {
    activeSessionId: number;
  }): boolean => {
    if (sessionId !== activeSessionId) return false;
    if (state !== "listening") return false;
    return callbacks.isMounted();
  };

  const scheduleSilenceStop = ({
    activeSessionId,
  }: {
    activeSessionId: number;
  }) => {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      if (sessionId !== activeSessionId) return;
      if (state !== "listening") return;
      if (lastTranscript.trim().length === 0) return;
      const captured = stop();
      callbacks.onSilenceStop(captured);
    }, WEB_SILENCE_MS);
  };

  const handleRecognitionResult = ({
    activeSessionId,
    event,
  }: {
    activeSessionId: number;
    event: WebSpeechRecognitionResultEvent;
  }) => {
    if (!isActiveRecognitionSession({ activeSessionId })) return;
    const text = extractWebTranscript(event);
    if (!text) return;
    lastTranscript = text;
    callbacks.onTranscript(text);
    scheduleSilenceStop({ activeSessionId });
  };

  const handleRecognitionError = ({
    activeSessionId,
    event,
  }: {
    activeSessionId: number;
    event: WebSpeechRecognitionErrorEvent;
  }) => {
    if (!isActiveRecognitionSession({ activeSessionId })) return;
    const classified = classifySpeechErrorCode(event?.error);
    cleanup();
    sessionId += 1;
    if (classified === "aborted") {
      setState({ next: "idle" });
      return;
    }
    setState({ next: "error" });
    callbacks.onError(classified);
  };

  const resolveSpeechRecognitionCtor = ():
    | WebSpeechRecognitionCtor
    | undefined => {
    if (typeof window === "undefined") return undefined;
    const speechWindow = window as SpeechWindow;
    if (speechWindow.SpeechRecognition) return speechWindow.SpeechRecognition;
    return speechWindow.webkitSpeechRecognition;
  };

  const attachRecognition = ({
    language,
    activeSessionId,
  }: {
    language: string;
    activeSessionId: number;
  }) => {
    const SpeechRecognition = resolveSpeechRecognitionCtor();
    if (!SpeechRecognition) return null;
    try {
      const instance = new SpeechRecognition();
      instance.lang = resolveSpeechLanguage({ language });
      instance.interimResults = true;
      instance.continuous = true;
      instance.maxAlternatives = 1;
      instance.onresult = (event) =>
        handleRecognitionResult({ activeSessionId, event });
      instance.onerror = (event) =>
        handleRecognitionError({ activeSessionId, event });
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

  const resolveStartEnvironmentError = (): SpeechErrorKind | null => {
    if (typeof window === "undefined") return "recording_error";
    if (isInsecureWebOrigin()) return "https_required";
    return null;
  };

  const isStaleStartSession = ({
    activeSessionId,
  }: {
    activeSessionId: number;
  }): boolean => {
    if (sessionId !== activeSessionId) return true;
    return !callbacks.isMounted();
  };

  const releaseStreamOnStaleStart = (
    streamResult: Awaited<ReturnType<typeof acquireOptionalStream>>,
  ) => {
    if (!streamResult.ok) return;
    if (!streamResult.stream) return;
    streamResult.stream.getTracks().forEach((track) => track.stop());
  };

  const attachSessionMedia = ({
    stream,
    language,
    activeSessionId,
  }: {
    stream: MediaStream | null;
    language: string;
    activeSessionId: number;
  }) => {
    mediaStream = stream;
    if (mediaStream) {
      mediaRecorder = createOptionalMediaRecorder(mediaStream);
    }
    recognition = attachRecognition({ language, activeSessionId });
  };

  const start = async (language: string): Promise<boolean> => {
    cleanup();
    const activeSessionId = ++sessionId;
    lastTranscript = "";
    callbacks.onTranscript("");

    const envError = resolveStartEnvironmentError();
    if (envError) {
      setState({ next: "error" });
      callbacks.onError(envError);
      return false;
    }

    setState({ next: "requesting_mic" });
    const streamResult = await acquireOptionalStream();
    if (isStaleStartSession({ activeSessionId })) {
      releaseStreamOnStaleStart(streamResult);
      return false;
    }
    if (!streamResult.ok) {
      setState({ next: "error" });
      callbacks.onError(streamResult.kind);
      return false;
    }

    attachSessionMedia({
      stream: streamResult.stream,
      language,
      activeSessionId,
    });
    if (mediaStream || recognition) {
      setState({ next: "listening" });
      return true;
    }

    setState({ next: "error" });
    callbacks.onError(
      streamResult.stream === null ? "no_mic_found" : "recording_error",
    );
    return false;
  };

  const stop = (): string => {
    const captured = lastTranscript;
    sessionId += 1;
    cleanup();
    setState({ next: "transcribing" });
    return captured;
  };

  const cancel = () => {
    sessionId += 1;
    cleanup();
    setState({ next: "idle" });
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
      lang: resolveSpeechLanguage({ language }),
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
