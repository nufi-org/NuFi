import type { Dispatch, SetStateAction } from "react";
import type { VoiceParseResult } from "@/src/utils/voiceMealParser";

export interface TranscriptPreviewParseArgs {
  trimmed: string;
  reqId: number;
  runParse: (rawText: string) => Promise<VoiceParseResult>;
  isMounted: () => boolean;
  getRequestId: () => number;
  pendingParsedRef: { current: VoiceParseResult | null };
}

export const createPreviewParsePromise = ({
  trimmed,
  reqId,
  runParse,
  isMounted,
  getRequestId,
  pendingParsedRef,
}: TranscriptPreviewParseArgs) =>
  runParse(trimmed)
    .then((result) => {
      if (isMounted() && getRequestId() === reqId) {
        pendingParsedRef.current = result;
      }
      return result;
    })
    .catch(() => null);

export interface PreviewSettlementArgs {
  delayMs: number;
  parsePromise: Promise<VoiceParseResult | null>;
  reqId: number;
  isMounted: () => boolean;
  getRequestId: () => number;
  enterErrorFallback: (kind: "recording_error") => void;
  settleIntoReview: (result: VoiceParseResult) => void;
  setPreviewTimer: (timer: ReturnType<typeof setTimeout> | null) => void;
}

export const schedulePreviewSettlement = ({
  delayMs,
  parsePromise,
  reqId,
  isMounted,
  getRequestId,
  enterErrorFallback,
  settleIntoReview,
  setPreviewTimer,
}: PreviewSettlementArgs) => {
  const timer = setTimeout(() => {
    setPreviewTimer(null);
    void parsePromise.then((result) => {
      if (!isMounted() || getRequestId() !== reqId) return;
      if (!result) {
        enterErrorFallback("recording_error");
        return;
      }
      settleIntoReview(result);
    });
  }, delayMs);
  setPreviewTimer(timer);
};

export interface TranscriptPreviewSetters {
  setSpokenText: Dispatch<SetStateAction<string>>;
  setErrorKind: Dispatch<SetStateAction<string | null>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
  setEditingTranscript: Dispatch<SetStateAction<boolean>>;
  setFlowState: Dispatch<SetStateAction<string>>;
}
