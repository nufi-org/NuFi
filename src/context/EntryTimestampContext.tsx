import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import Storage from "@/src/storage";
import {
  applyConsumedAtPreset,
  buildInitialConsumedAtForDay,
  clampNotInFuture,
  isSameLocalDay,
  normalizeConsumedAtPayload,
  type ConsumedAtPresetId,
  type NormalizedConsumedAt,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";

const readStoredTimeFormat = (): TimeFormatPreference => {
  try {
    const raw = Storage.getItem("ENTRY_TIME_FORMAT");
    return raw === "12h" ? "12h" : "24h";
  } catch {
    return "24h";
  }
};

const writeStoredTimeFormat = (value: TimeFormatPreference): void => {
  try {
    Storage.setItem("ENTRY_TIME_FORMAT", value);
  } catch {
    // ignore storage write failures in restricted environments
  }
};

interface EntryTimestampContextValue {
  /** Currently selected consumption timestamp (defaults to Now when mode is "now" on today). */
  consumedAt: Date;
  /** Whether the user explicitly chose a non-"now" timestamp override or a past day. */
  isOverride: boolean;
  /** Whether the currently active consumedAt falls on today's local calendar day. */
  isTargetToday: boolean;
  /** Current active preset selection. */
  preset: ConsumedAtPresetId;
  /** Global display/entry clock format preference shared across all entry screens. */
  timeFormat: TimeFormatPreference;
  /** Explicitly set the global 24h / 12h format preference. */
  setTimeFormat: (next: TimeFormatPreference) => void;
  /** Toggle global clock format between 24h and 12h. */
  toggleTimeFormat: () => void;
  /** Set an explicit consumption timestamp Date (clamped to <= now). */
  setConsumedAt: (date: Date, preset?: ConsumedAtPresetId) => void;
  /** Apply a quick preset scoped to the current selected calendar day when non-today. */
  applyPreset: (preset: Exclude<ConsumedAtPresetId, "custom">) => void;
  /** Initialize the active timestamp from a route/screen day (e.g. Home selected date). */
  initializeForDay: (routeDay?: string | null) => void;
  /** Reset selection back to "Now". Call on save or cancel. */
  resetToNow: () => void;
  /**
   * Read the latest normalized consumedAt payload synchronously at submit time
   * via a ref, preventing stale closures inside async mutations or event handlers.
   */
  getSubmitPayload: () => NormalizedConsumedAt;
}

const EntryTimestampContext = createContext<EntryTimestampContextValue | null>(
  null,
);

export const EntryTimestampProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [consumedAtState, setConsumedAtState] = useState<Date>(() => new Date());
  const [preset, setPreset] = useState<ConsumedAtPresetId>("now");
  const [isOverride, setIsOverride] = useState(false);
  const [timeFormat, setTimeFormatState] = useState<TimeFormatPreference>(
    readStoredTimeFormat,
  );

  // Ref mirrors avoid stale closures when submit handlers run across async boundaries
  const consumedAtRef = useRef<Date>(consumedAtState);
  const isOverrideRef = useRef<boolean>(false);

  const setTimeFormat = useCallback((next: TimeFormatPreference) => {
    setTimeFormatState(next);
    writeStoredTimeFormat(next);
  }, []);

  const toggleTimeFormat = useCallback(() => {
    setTimeFormatState((prev) => {
      const next: TimeFormatPreference = prev === "24h" ? "12h" : "24h";
      writeStoredTimeFormat(next);
      return next;
    });
  }, []);

  const setConsumedAt = useCallback(
    (nextDate: Date, nextPreset: ConsumedAtPresetId = "custom") => {
      const now = new Date();
      const clamped = clampNotInFuture(nextDate, now);
      const isToday = isSameLocalDay(clamped, now);
      const effectivePreset: ConsumedAtPresetId =
        !isToday && nextPreset === "now" ? "custom" : nextPreset;
      const overrideFlag = !isToday || effectivePreset !== "now";
      consumedAtRef.current = clamped;
      isOverrideRef.current = overrideFlag;
      setConsumedAtState(clamped);
      setPreset(effectivePreset);
      setIsOverride(overrideFlag);
    },
    [],
  );

  const applyPreset = useCallback(
    (nextPreset: Exclude<ConsumedAtPresetId, "custom">) => {
      const now = new Date();
      const base = consumedAtRef.current;
      const isBaseToday = isSameLocalDay(base, now);
      const computed = applyConsumedAtPreset(nextPreset, base, now, {
        scopeToBaseDay: !isBaseToday,
      });
      const isResultToday = isSameLocalDay(computed, now);
      const effectivePreset: ConsumedAtPresetId =
        !isResultToday && (nextPreset === "now" || nextPreset === "minus_15m" || nextPreset === "minus_30m" || nextPreset === "minus_1h")
          ? "custom"
          : nextPreset;
      const overrideFlag = !isResultToday || effectivePreset !== "now";
      consumedAtRef.current = computed;
      isOverrideRef.current = overrideFlag;
      setConsumedAtState(computed);
      setPreset(effectivePreset);
      setIsOverride(overrideFlag);
    },
    [],
  );

  const initializeForDay = useCallback((routeDay?: string | null) => {
    const now = new Date();
    const initial = buildInitialConsumedAtForDay(routeDay, now);
    const isPastDay = !isSameLocalDay(initial, now);

    consumedAtRef.current = initial;
    isOverrideRef.current = isPastDay;
    setConsumedAtState(initial);
    setPreset(isPastDay ? "custom" : "now");
    setIsOverride(isPastDay);
  }, []);

  const resetToNow = useCallback(() => {
    const freshNow = new Date();
    consumedAtRef.current = freshNow;
    isOverrideRef.current = false;
    setConsumedAtState(freshNow);
    setPreset("now");
    setIsOverride(false);
  }, []);

  const getSubmitPayload = useCallback((): NormalizedConsumedAt => {
    const now = new Date();
    const target = isOverrideRef.current ? consumedAtRef.current : now;
    return normalizeConsumedAtPayload(target, { now });
  }, []);

  const isTargetToday = useMemo(
    () => isSameLocalDay(consumedAtState, new Date()),
    [consumedAtState],
  );

  const value = useMemo<EntryTimestampContextValue>(
    () => ({
      consumedAt: consumedAtState,
      isOverride,
      isTargetToday,
      preset,
      timeFormat,
      setTimeFormat,
      toggleTimeFormat,
      setConsumedAt,
      applyPreset,
      initializeForDay,
      resetToNow,
      getSubmitPayload,
    }),
    [
      applyPreset,
      consumedAtState,
      getSubmitPayload,
      initializeForDay,
      isOverride,
      isTargetToday,
      preset,
      resetToNow,
      setConsumedAt,
      setTimeFormat,
      timeFormat,
      toggleTimeFormat,
    ],
  );

  return (
    <EntryTimestampContext.Provider value={value}>
      {children}
    </EntryTimestampContext.Provider>
  );
};

export const useEntryTimestamp = (): EntryTimestampContextValue => {
  const ctx = useContext(EntryTimestampContext);
  if (!ctx) {
    throw new Error(
      "useEntryTimestamp must be used inside an EntryTimestampProvider",
    );
  }
  return ctx;
};
