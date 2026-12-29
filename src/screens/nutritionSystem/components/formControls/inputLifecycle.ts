import { useCallback, useEffect, useRef, useState } from "react";
import { createRevisionGuard } from "../../shared/revisionGuard";

const ARABIC_INDIC_DIGIT_OFFSET = 0x0660;
const EXTENDED_ARABIC_DIGIT_OFFSET = 0x06f0;

/**
 * Normalizes pasted or typed numeric text for Latin and Arabic locales:
 * converts Arabic-Indic digits, Arabic decimal separator, and commas to ASCII.
 */
export function normalizeNumericInput(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - ARABIC_INDIC_DIGIT_OFFSET))
    .replace(/[\u06f0-\u06f9]/g, (ch) => String(ch.charCodeAt(0) - EXTENDED_ARABIC_DIGIT_OFFSET))
    .replace(/[,\u066B]/g, ".");
}
export function formatFiniteNumber(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";
}

export type NumericParseResult =
  | { kind: "empty"; value: null }
  | { kind: "valid"; value: number }
  | { kind: "invalid" };

export function parseClampedNumber(
  rawNormalized: string,
  options: { decimal: boolean; min?: number; max?: number },
): NumericParseResult {
  const trimmed = rawNormalized.trim();
  if (trimmed === "") {
    return { kind: "empty", value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { kind: "invalid" };
  }
  let clamped = parsed;
  if (typeof options.min === "number" && clamped < options.min) {
    clamped = options.min;
  }
  if (typeof options.max === "number" && clamped > options.max) {
    clamped = options.max;
  }
  return {
    kind: "valid",
    value: options.decimal ? clamped : Math.round(clamped),
  };
}

interface PendingCommit<T> {
  token: number;
  value: T;
}

interface UseBufferedFieldOptions<T> {
  externalText: string;
  onCommit: (value: T) => void;
  debounceMs: number;
  commitOnBlurOrSubmit?: boolean;
}

function commitPendingValue<T>(params: {
  pendingRef: { current: PendingCommit<T> | null };
  revisionRef: { current: ReturnType<typeof createRevisionGuard> };
  onCommitRef: { current: (value: T) => void };
}): void {
  const { pendingRef, revisionRef, onCommitRef } = params;
  const pending = pendingRef.current;
  pendingRef.current = null;
  if (pending && revisionRef.current.isLatest(pending.token)) {
    onCommitRef.current(pending.value);
  }
}

function startDebounceTimer<T>(params: {
  timerRef: { current: ReturnType<typeof setTimeout> | null };
  pendingRef: { current: PendingCommit<T> | null };
  revisionRef: { current: ReturnType<typeof createRevisionGuard> };
  onCommitRef: { current: (value: T) => void };
  debounceMs: number;
}): void {
  const { timerRef, pendingRef, revisionRef, onCommitRef, debounceMs } = params;
  timerRef.current = setTimeout(() => {
    timerRef.current = null;
    commitPendingValue({ pendingRef, revisionRef, onCommitRef });
  }, debounceMs);
}

/**
 * Shared focus/blur/change/submit/unmount draft lifecycle with monotonic
 * revision protection so stale timers or closures cannot overwrite newer edits.
 */
function useLatestCommit<T>(onCommit: (value: T) => void) {
  const ref = useRef(onCommit);
  useEffect(() => {
    ref.current = onCommit;
  }, [onCommit]);
  return ref;
}

export function useBufferedField<T>({
  externalText, onCommit, debounceMs, commitOnBlurOrSubmit = false,
}: UseBufferedFieldOptions<T>) {
  const [isFocused, setIsFocused] = useState(false);
  const [draftText, setDraftText] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<PendingCommit<T> | null>(null);
  const revisionRef = useRef(createRevisionGuard());
  const onCommitRef = useLatestCommit(onCommit);
  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  const flushPending = useCallback(() => {
    clearTimer();
    commitPendingValue({ pendingRef, revisionRef, onCommitRef });
  }, [clearTimer, onCommitRef]);
  useEffect(() => () => flushPending(), [flushPending]);
  const scheduleCommit = useCallback(
    (nextValue: T) => {
      const token = revisionRef.current.next();
      if (commitOnBlurOrSubmit) {
        clearTimer();
        pendingRef.current = { token, value: nextValue };
        return;
      }
      if (debounceMs <= 0) {
        clearTimer();
        pendingRef.current = null;
        onCommitRef.current(nextValue);
        return;
      }
      pendingRef.current = { token, value: nextValue };
      clearTimer();
      startDebounceTimer({ timerRef, pendingRef, revisionRef, onCommitRef, debounceMs });
    },
    [clearTimer, commitOnBlurOrSubmit, debounceMs, onCommitRef],
  );
  const cancelPending = useCallback(() => {
    clearTimer();
    pendingRef.current = null;
    revisionRef.current.invalidate();
  }, [clearTimer]);
  const handleFocus = useCallback(() => {
    setDraftText(externalText);
    setIsFocused(true);
  }, [externalText]);
  const handleBlur = useCallback(() => {
    flushPending();
    setIsFocused(false);
  }, [flushPending]);
  const handleSubmit = useCallback(() => {
    flushPending();
  }, [flushPending]);
  return {
    displayedValue: isFocused ? draftText : externalText,
    isFocused,
    setDraftText,
    scheduleCommit,
    flushPending,
    cancelPending,
    handleFocus,
    handleBlur,
    handleSubmit,
  };
}
