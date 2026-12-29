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
import { useCallback, useMemo, useRef, useState } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";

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

const nextTimeFormat = (current: TimeFormatPreference): TimeFormatPreference =>
  current === "24h" ? "12h" : "24h";

const RELATIVE_PRESETS = new Set<ConsumedAtPresetId>([
  "now",
  "minus_15m",
  "minus_30m",
  "minus_1h",
]);

function resolveConsumedAtUpdate(params: {
  nextDate: Date;
  nextPreset: ConsumedAtPresetId;
  now: Date;
}) {
  const { nextDate, nextPreset, now } = params;
  const clamped = clampNotInFuture(nextDate, now);
  const isToday = isSameLocalDay(clamped, now);
  const effectivePreset: ConsumedAtPresetId =
    !isToday && nextPreset === "now" ? "custom" : nextPreset;
  return {
    value: clamped,
    effectivePreset,
    overrideFlag: !isToday || effectivePreset !== "now",
  };
}

function resolvePresetUpdate(params: {
  preset: Exclude<ConsumedAtPresetId, "custom">;
  base: Date;
  now: Date;
}) {
  const { preset, base, now } = params;
  const isBaseToday = isSameLocalDay(base, now);
  const computed = applyConsumedAtPreset(preset, base, now, {
    scopeToBaseDay: !isBaseToday,
  });
  const isResultToday = isSameLocalDay(computed, now);
  const effectivePreset: ConsumedAtPresetId =
    !isResultToday && RELATIVE_PRESETS.has(preset) ? "custom" : preset;
  return {
    value: computed,
    effectivePreset,
    overrideFlag: !isResultToday || effectivePreset !== "now",
  };
}

function resolveDayInitialization(routeDay: string | null | undefined, now: Date) {
  const initial = buildInitialConsumedAtForDay(routeDay, now);
  const isPastDay = !isSameLocalDay(initial, now);
  return { initial, isPastDay };
}

interface TimestampCore {
  consumedAtState: Date;
  consumedAtRef: MutableRefObject<Date>;
  isOverrideRef: MutableRefObject<boolean>;
  setConsumedAtState: Dispatch<SetStateAction<Date>>;
  preset: ConsumedAtPresetId;
  setPreset: Dispatch<SetStateAction<ConsumedAtPresetId>>;
  isOverride: boolean;
  setIsOverride: Dispatch<SetStateAction<boolean>>;
  timeFormat: TimeFormatPreference;
  setTimeFormatState: Dispatch<SetStateAction<TimeFormatPreference>>;
}

function useTimestampCore(): TimestampCore & {
  setTimeFormat: (next: TimeFormatPreference) => void;
  toggleTimeFormat: () => void;
} {
  const [consumedAtState, setConsumedAtState] = useState<Date>(() => new Date());
  const [preset, setPreset] = useState<ConsumedAtPresetId>("now");
  const [isOverride, setIsOverride] = useState(false);
  const [timeFormat, setTimeFormatState] = useState<TimeFormatPreference>(
    readStoredTimeFormat,
  );
  const consumedAtRef = useRef<Date>(consumedAtState);
  const isOverrideRef = useRef<boolean>(false);
  const setTimeFormat = useCallback((next: TimeFormatPreference) => {
    setTimeFormatState(next);
    writeStoredTimeFormat(next);
  }, []);
  const toggleTimeFormat = useCallback(() => {
    setTimeFormatState((prev) => {
      const next = nextTimeFormat(prev);
      writeStoredTimeFormat(next);
      return next;
    });
  }, []);
  return {
    consumedAtState,
    consumedAtRef,
    isOverrideRef,
    setConsumedAtState,
    preset,
    setPreset,
    isOverride,
    setIsOverride,
    timeFormat,
    setTimeFormatState,
    setTimeFormat,
    toggleTimeFormat,
  };
}

interface TimestampCommit {
  value: Date;
  effectivePreset: ConsumedAtPresetId;
  overrideFlag: boolean;
}

function useTimestampCommitter(core: TimestampCore) {
  const { consumedAtRef, isOverrideRef, setConsumedAtState, setPreset, setIsOverride } = core;
  return useCallback(
    (next: TimestampCommit) => {
      consumedAtRef.current = next.value;
      isOverrideRef.current = next.overrideFlag;
      setConsumedAtState(next.value);
      setPreset(next.effectivePreset);
      setIsOverride(next.overrideFlag);
    },
    [consumedAtRef, isOverrideRef, setConsumedAtState, setIsOverride, setPreset],
  );
}

function useSetConsumedAtAction(commit: (next: TimestampCommit) => void) {
  return useCallback(
    (nextDate: Date, nextPreset: ConsumedAtPresetId = "custom") => {
      commit(resolveConsumedAtUpdate({ nextDate, nextPreset, now: new Date() }));
    },
    [commit],
  );
}

function useApplyPresetAction(
  commit: (next: TimestampCommit) => void,
  consumedAtRef: MutableRefObject<Date>,
) {
  return useCallback(
    (preset: Exclude<ConsumedAtPresetId, "custom">) => {
      commit(resolvePresetUpdate({ preset, base: consumedAtRef.current, now: new Date() }));
    },
    [commit, consumedAtRef],
  );
}

function useDayLifecycleActions(commit: (next: TimestampCommit) => void) {
  const initializeForDay = useCallback(
    (routeDay?: string | null) => {
      const { initial, isPastDay } = resolveDayInitialization(routeDay, new Date());
      commit({
        value: initial,
        effectivePreset: isPastDay ? "custom" : "now",
        overrideFlag: isPastDay,
      });
    },
    [commit],
  );
  const resetToNow = useCallback(() => {
    commit({ value: new Date(), effectivePreset: "now", overrideFlag: false });
  }, [commit]);
  return { initializeForDay, resetToNow };
}

function useSubmitPayloadAction(core: TimestampCore) {
  const { consumedAtRef, isOverrideRef } = core;
  return useCallback((): NormalizedConsumedAt => {
    const now = new Date();
    const target = isOverrideRef.current ? consumedAtRef.current : now;
    return normalizeConsumedAtPayload(target, { now });
  }, [consumedAtRef, isOverrideRef]);
}

function useTimestampActions(core: TimestampCore) {
  const commit = useTimestampCommitter(core);
  const setConsumedAt = useSetConsumedAtAction(commit);
  const applyPreset = useApplyPresetAction(commit, core.consumedAtRef);
  const { initializeForDay, resetToNow } = useDayLifecycleActions(commit);
  const getSubmitPayload = useSubmitPayloadAction(core);
  return { setConsumedAt, applyPreset, initializeForDay, resetToNow, getSubmitPayload };
}

export function useEntryTimestampStateValue() {
  const core = useTimestampCore();
  const actions = useTimestampActions(core);
  const isTargetToday = useMemo(
    () => isSameLocalDay(core.consumedAtState, new Date()),
    [core.consumedAtState],
  );
  return useMemo(
    () => ({
      consumedAt: core.consumedAtState,
      isOverride: core.isOverride,
      isTargetToday,
      preset: core.preset,
      timeFormat: core.timeFormat,
      setTimeFormat: core.setTimeFormat,
      toggleTimeFormat: core.toggleTimeFormat,
      setConsumedAt: actions.setConsumedAt,
      applyPreset: actions.applyPreset,
      initializeForDay: actions.initializeForDay,
      resetToNow: actions.resetToNow,
      getSubmitPayload: actions.getSubmitPayload,
    }),
    [
      actions.applyPreset,
      actions.getSubmitPayload,
      actions.initializeForDay,
      actions.resetToNow,
      actions.setConsumedAt,
      core.consumedAtState,
      core.isOverride,
      core.preset,
      core.setTimeFormat,
      core.timeFormat,
      core.toggleTimeFormat,
      isTargetToday,
    ],
  );
}
