import { Platform } from "react-native";
import {
  buildIdempotencyKey,
  type IdempotencyLedger,
  type RequestLifecycleGuard,
} from "@/src/components/shared/asyncGuards";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";

export interface DraftHistoryState {
  syncKey: string;
  past: string[];
  current: string;
  future: string[];
}

export const MAX_HISTORY_DEPTH = 25;

export const createDraftHistoryState = (
  syncKey: string,
  spokenText: string,
): DraftHistoryState => ({
  syncKey,
  past: [],
  current: spokenText,
  future: [],
});

export const appendDraftHistory = (
  prev: DraftHistoryState,
  nextValue: string,
): DraftHistoryState => {
  if (prev.current === nextValue) return prev;
  const past = [...prev.past, prev.current].slice(-MAX_HISTORY_DEPTH);
  return { syncKey: prev.syncKey, past, current: nextValue, future: [] };
};

export const undoDraftHistory = (
  prev: DraftHistoryState,
): DraftHistoryState => {
  if (prev.past.length === 0) return prev;
  const previous = prev.past[prev.past.length - 1];
  return {
    syncKey: prev.syncKey,
    past: prev.past.slice(0, -1),
    current: previous,
    future: [prev.current, ...prev.future].slice(0, MAX_HISTORY_DEPTH),
  };
};

export const redoDraftHistory = (
  prev: DraftHistoryState,
): DraftHistoryState => {
  if (prev.future.length === 0) return prev;
  const next = prev.future[0];
  return {
    syncKey: prev.syncKey,
    past: [...prev.past, prev.current].slice(-MAX_HISTORY_DEPTH),
    current: next,
    future: prev.future.slice(1),
  };
};

export const buildVoiceSyncKey = ({
  visible,
  spokenText,
  editingTranscript,
}: {
  visible: boolean;
  spokenText: string;
  editingTranscript: boolean;
}): string => {
  const visibleFlag = visible ? "1" : "0";
  const editingFlag = editingTranscript ? "1" : "0";
  return `${visibleFlag}::${spokenText}::${editingFlag}`;
};

export const resolveIsDirty = ({
  editingTranscript,
  draftTranscript,
  spokenText,
}: {
  editingTranscript: boolean;
  draftTranscript: string;
  spokenText: string;
}): boolean => {
  if (!editingTranscript) return false;
  return draftTranscript.trim() !== spokenText.trim();
};

export const resolveCancelPlan = ({
  isSaving,
  advancedEnabled,
  isDirty,
  confirmDiscardOpen,
}: {
  isSaving: boolean;
  advancedEnabled: boolean;
  isDirty: boolean;
  confirmDiscardOpen: boolean;
}): "ignore" | "prompt" | "close" => {
  if (isSaving) return "ignore";
  if (!advancedEnabled) return "close";
  if (!isDirty) return "close";
  if (confirmDiscardOpen) return "close";
  return "prompt";
};

export const buildVoiceSaveIdempotencyKey = (
  spokenText: string,
  items: VoiceParsedItem[],
): string => {
  const signature = items
    .map((item) => `${item.matched_meal_id ?? "u"}:${item.quantity}`)
    .join(",");
  return buildIdempotencyKey("voiceSave", spokenText, signature);
};

const attachEscapeKeyHandler = (
  handleCancelRequest: () => void,
): (() => void) | null => {
  if (Platform.OS !== "web") return null;
  if (typeof document === "undefined") return null;
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    handleCancelRequest();
  };
  document.addEventListener("keydown", handleKeyDown);
  return () => document.removeEventListener("keydown", handleKeyDown);
};

export const bindVoicePreviewSession = ({
  visible,
  guard,
  ledger,
  handleCancelRequest,
}: {
  visible: boolean;
  guard: RequestLifecycleGuard;
  ledger: IdempotencyLedger;
  handleCancelRequest: () => void;
}): (() => void) | undefined => {
  if (!visible) {
    guard.abortActive();
    ledger.clear();
    return undefined;
  }
  const detach = attachEscapeKeyHandler(handleCancelRequest);
  return () => {
    detach?.();
    guard.abortActive();
  };
};
