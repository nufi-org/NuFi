import { useCallback, useEffect, useRef, useState } from "react";

export interface RevisionGuard {
  /** Issues a new monotonically increasing token and marks it latest. */
  next: () => number;
  /** Returns true only when the given token is still the latest issued token. */
  isLatest: (token: number) => boolean;
  /** Invalidates any currently in-flight token without issuing a consumer token. */
  invalidate: () => number;
  /** Current revision value for inspection/tests. */
  current: () => number;
}

/**
 * Monotonic token guard preventing stale debounced or async callbacks
 * from overwriting newer user intent or post-unmount state.
 */
export function createRevisionGuard(initial = 0): RevisionGuard {
  let latest = Number.isFinite(initial) ? Math.floor(initial) : 0;
  return {
    next: () => {
      latest += 1;
      return latest;
    },
    isLatest: (token: number) => token === latest,
    invalidate: () => {
      latest += 1;
      return latest;
    },
    current: () => latest,
  };
}

export interface DraftHistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export interface DraftHistoryController<T> {
  value: T;
  canUndo: boolean;
  canRedo: boolean;
  commit: (next: T) => void;
  undo: () => T;
  redo: () => T;
  reset: (next: T) => void;
}

/**
 * Lightweight bounded undo/redo history for committed numeric/profile drafts.
 */
export function useDraftHistory<T>(
  initialValue: T,
  maxDepth = 20,
): DraftHistoryController<T> {
  const [history, setHistory] = useState<DraftHistoryState<T>>({
    past: [],
    present: initialValue,
    future: [],
  });
  const historyRef = useRef(history);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  const commit = useCallback(
    (next: T) => {
      setHistory((prev) => {
        if (Object.is(prev.present, next)) return prev;
        const past = [...prev.past, prev.present];
        const trimmedPast =
          past.length > maxDepth ? past.slice(past.length - maxDepth) : past;
        const updated = { past: trimmedPast, present: next, future: [] };
        historyRef.current = updated;
        return updated;
      });
    },
    [maxDepth],
  );

  const undo = useCallback((): T => {
    const prev = historyRef.current;
    if (prev.past.length === 0) return prev.present;
    const previous = prev.past[prev.past.length - 1];
    const updated = {
      past: prev.past.slice(0, -1),
      present: previous,
      future: [prev.present, ...prev.future],
    };
    historyRef.current = updated;
    setHistory(updated);
    return previous;
  }, []);

  const redo = useCallback((): T => {
    const prev = historyRef.current;
    if (prev.future.length === 0) return prev.present;
    const next = prev.future[0];
    const updated = {
      past: [...prev.past, prev.present],
      present: next,
      future: prev.future.slice(1),
    };
    historyRef.current = updated;
    setHistory(updated);
    return next;
  }, []);

  const reset = useCallback((next: T) => {
    const updated = { past: [], present: next, future: [] };
    historyRef.current = updated;
    setHistory(updated);
  }, []);

  return {
    value: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit,
    undo,
    redo,
    reset,
  };
}
