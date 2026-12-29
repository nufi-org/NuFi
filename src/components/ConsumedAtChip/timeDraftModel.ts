import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  applyConsumedAtPreset,
  clampNotInFuture,
  combineLocalDateAndTime,
  detectConsumedAtPreset,
  formatLocalDayKey,
  isSameLocalDay,
  isValidLocalDateInput,
  normalizeDigits,
  parseFlexibleTimeInput,
  to12HourParts,
  to24Hour,
  type ConsumedAtPresetId,
  type MeridiemPeriod,
  type TimeFormatPreference,
} from "@/src/utils/consumedAt";
import { format, subDays } from "date-fns";
import type { TFunction } from "i18next";

export type TranslationFn = TFunction;
export type NonCustomPresetId = Exclude<ConsumedAtPresetId, "custom">;

export const RELATIVE_PRESETS: readonly NonCustomPresetId[] = [
  "now",
  "minus_15m",
  "minus_30m",
  "minus_1h",
];

export const CLOCK_PRESETS: readonly NonCustomPresetId[] = [
  "morning",
  "midday",
  "evening",
];

export const PRESET_LABEL_KEYS: Record<NonCustomPresetId, string> = {
  now: "consumedAt.now",
  minus_15m: "consumedAt.minus15m",
  minus_30m: "consumedAt.minus30m",
  minus_1h: "consumedAt.minus1h",
  morning: "consumedAt.morning",
  midday: "consumedAt.midday",
  evening: "consumedAt.evening",
};

export const NON_TODAY_PRESET_LABEL_KEYS: Record<NonCustomPresetId, string> = {
  now: "consumedAt.atThisTime",
  minus_15m: "consumedAt.minus15mFromTime",
  minus_30m: "consumedAt.minus30mFromTime",
  minus_1h: "consumedAt.minus1hFromTime",
  morning: "consumedAt.morning",
  midday: "consumedAt.midday",
  evening: "consumedAt.evening",
};

export const toTwoDigit = (n: number): string =>
  String(Math.max(0, Math.trunc(n))).padStart(2, "0");

export const formatShortDate = (
  dateObj: Date,
  fallbackDayKey: string,
  language: string,
): string => {
  try {
    return format(dateObj, "MMM d", {
      locale: getDateLocale(language),
    });
  } catch {
    return fallbackDayKey;
  }
};

export const formatDraftTimeFromParts = (
  hour24: number,
  minute: number,
  timeFormat: TimeFormatPreference,
): string => {
  const hourDisplay =
    timeFormat === "12h" ? to12HourParts(hour24).hour12 : hour24;
  return `${toTwoDigit(hourDisplay)}:${toTwoDigit(minute)}`;
};

export const formatHourInputFromParts = (
  hour24: number,
  timeFormat: TimeFormatPreference,
): string =>
  timeFormat === "12h"
    ? toTwoDigit(to12HourParts(hour24).hour12)
    : toTwoDigit(hour24);

export interface TimeDraftState {
  readonly draftDay: string;
  readonly draftHour24: number;
  readonly draftMinute: number;
  readonly draftTime: string;
  readonly draftHourInput: string;
  readonly draftMinuteInput: string;
  readonly draftDateObj: Date;
  readonly customFocused: boolean;
  readonly errorText: string | null;
}

export type TimeDraftAction =
  | {
      type: "RESET_FROM_DATE";
      date: Date;
      timeFormat: TimeFormatPreference;
      customFocused: boolean;
    }
  | { type: "REFORMAT_FORMAT"; nextFormat: TimeFormatPreference }
  | { type: "SET_CUSTOM_FOCUSED"; focused: boolean }
  | { type: "SET_ERROR"; errorText: string | null }
  | { type: "SET_DAY"; day: string }
  | { type: "SET_YESTERDAY"; now: Date }
  | { type: "STEP_HOUR"; delta: number; timeFormat: TimeFormatPreference; now: Date }
  | { type: "STEP_MINUTE"; delta: number; timeFormat: TimeFormatPreference; now: Date }
  | {
      type: "SELECT_PERIOD";
      period: MeridiemPeriod;
      timeFormat: TimeFormatPreference;
      now: Date;
    }
  | { type: "CHANGE_HOUR_INPUT"; text: string; timeFormat: TimeFormatPreference }
  | { type: "BLUR_HOUR_INPUT"; timeFormat: TimeFormatPreference; now: Date }
  | { type: "CHANGE_MINUTE_INPUT"; text: string; timeFormat: TimeFormatPreference }
  | { type: "BLUR_MINUTE_INPUT"; timeFormat: TimeFormatPreference; now: Date }
  | { type: "CHANGE_TIME_TEXT"; text: string; timeFormat: TimeFormatPreference }
  | {
      type: "APPLY_NATIVE_SELECTION";
      selected: Date;
      pickerMode: "date" | "time";
      timeFormat: TimeFormatPreference;
      now: Date;
    };

export interface SyncDraftPartsInput {
  readonly state: TimeDraftState;
  readonly nextHour24: number;
  readonly nextMinute: number;
  readonly timeFormat: TimeFormatPreference;
  readonly nextDayStr?: string;
  readonly now?: Date;
}

const syncDraftPartsState = ({
  state,
  nextHour24,
  nextMinute,
  timeFormat,
  nextDayStr = state.draftDay,
  now = new Date(),
}: SyncDraftPartsInput): TimeDraftState => {
  const safeH = ((Math.trunc(nextHour24) % 24) + 24) % 24;
  const safeM = ((Math.trunc(nextMinute) % 60) + 60) % 60;
  const combined = combineLocalDateAndTime(
    nextDayStr,
    `${toTwoDigit(safeH)}:${toTwoDigit(safeM)}`,
    now,
  );
  return {
    ...state,
    draftDay: nextDayStr,
    draftHour24: safeH,
    draftMinute: safeM,
    draftTime: formatDraftTimeFromParts(safeH, safeM, timeFormat),
    draftHourInput: formatHourInputFromParts(safeH, timeFormat),
    draftMinuteInput: toTwoDigit(safeM),
    draftDateObj: combined ?? state.draftDateObj,
    errorText: null,
  };
};

export const createInitialDraftState = (
  currentDate: Date,
  timeFormat: TimeFormatPreference,
  customFocused = false,
): TimeDraftState => {
  const h = currentDate.getHours();
  const m = currentDate.getMinutes();
  return {
    draftDay: formatLocalDayKey(currentDate),
    draftHour24: h,
    draftMinute: m,
    draftTime: formatDraftTimeFromParts(h, m, timeFormat),
    draftHourInput: formatHourInputFromParts(h, timeFormat),
    draftMinuteInput: toTwoDigit(m),
    draftDateObj: new Date(currentDate.getTime()),
    customFocused,
    errorText: null,
  };
};

const isValid12Hour = (num: number): boolean =>
  Number.isInteger(num) && num >= 1 && num <= 12;

const isValid24Hour = (num: number): boolean =>
  Number.isInteger(num) && num >= 0 && num <= 23;

const isValidMinute = (num: number): boolean =>
  Number.isInteger(num) && num >= 0 && num <= 59;

const resolveTypedHour24 = (
  num: number,
  timeFormat: TimeFormatPreference,
  period: MeridiemPeriod,
): number | null => {
  if (timeFormat === "12h") {
    return isValid12Hour(num) ? to24Hour(num, period) : null;
  }
  return isValid24Hour(num) ? num : null;
};

const resolveBlurredHour24 = (
  num: number,
  timeFormat: TimeFormatPreference,
  period: MeridiemPeriod,
  fallbackHour: number,
): number => {
  if (timeFormat === "12h" && isValid12Hour(num)) {
    return to24Hour(num, period);
  }
  if (timeFormat === "24h" && isValid24Hour(num)) {
    return num;
  }
  return fallbackHour;
};

const reduceChangeHourInput = (
  state: TimeDraftState,
  text: string,
  timeFormat: TimeFormatPreference,
): TimeDraftState => {
  const digitsOnly = normalizeDigits(text).replace(/[^0-9]/g, "").slice(0, 2);
  const nextBase: TimeDraftState = {
    ...state,
    draftHourInput: digitsOnly,
    errorText: null,
  };
  if (!digitsOnly) return nextBase;

  const num = Number(digitsOnly);
  if (!Number.isInteger(num)) return nextBase;

  const period = to12HourParts(state.draftHour24).period;
  const nextHour24 = resolveTypedHour24(num, timeFormat, period);
  if (nextHour24 === null) return nextBase;
  return {
    ...nextBase,
    draftHour24: nextHour24,
    draftTime: formatDraftTimeFromParts(nextHour24, state.draftMinute, timeFormat),
  };
};

const reduceBlurHourInput = (
  state: TimeDraftState,
  timeFormat: TimeFormatPreference,
  now: Date,
): TimeDraftState => {
  const num = Number(normalizeDigits(state.draftHourInput));
  const period = to12HourParts(state.draftHour24).period;
  const resolvedHour = resolveBlurredHour24(
    num,
    timeFormat,
    period,
    state.draftHour24,
  );
  return syncDraftPartsState({
    state,
    nextHour24: resolvedHour,
    nextMinute: state.draftMinute,
    timeFormat,
    now,
  });
};

const reduceChangeMinuteInput = (
  state: TimeDraftState,
  text: string,
  timeFormat: TimeFormatPreference,
): TimeDraftState => {
  const digitsOnly = normalizeDigits(text).replace(/[^0-9]/g, "").slice(0, 2);
  const nextBase: TimeDraftState = {
    ...state,
    draftMinuteInput: digitsOnly,
    errorText: null,
  };
  if (!digitsOnly) return nextBase;
  const num = Number(digitsOnly);
  if (!isValidMinute(num)) return nextBase;
  return {
    ...nextBase,
    draftMinute: num,
    draftTime: formatDraftTimeFromParts(state.draftHour24, num, timeFormat),
  };
};

const reduceBlurMinuteInput = (
  state: TimeDraftState,
  timeFormat: TimeFormatPreference,
  now: Date,
): TimeDraftState => {
  const num = Number(normalizeDigits(state.draftMinuteInput));
  const resolvedMinute =
    Number.isInteger(num) && num >= 0 && num <= 59 ? num : state.draftMinute;
  return syncDraftPartsState({
    state,
    nextHour24: state.draftHour24,
    nextMinute: resolvedMinute,
    timeFormat,
    now,
  });
};

const reduceChangeTimeText = (
  state: TimeDraftState,
  text: string,
  timeFormat: TimeFormatPreference,
): TimeDraftState => {
  const period = to12HourParts(state.draftHour24).period;
  const parsed = parseFlexibleTimeInput(text, { timeFormat, period });
  if (!parsed) {
    return { ...state, draftTime: text, errorText: null };
  }
  return {
    ...state,
    draftTime: text,
    draftHour24: parsed.hour,
    draftMinute: parsed.minute,
    draftHourInput: formatHourInputFromParts(parsed.hour, timeFormat),
    draftMinuteInput: toTwoDigit(parsed.minute),
    errorText: null,
  };
};

const reduceSetYesterday = (state: TimeDraftState, now: Date): TimeDraftState => {
  const nextDay = formatLocalDayKey(subDays(now, 1));
  const combined = combineLocalDateAndTime(
    nextDay,
    `${toTwoDigit(state.draftHour24)}:${toTwoDigit(state.draftMinute)}`,
    now,
  );
  return {
    ...state,
    draftDay: nextDay,
    draftDateObj: combined ?? state.draftDateObj,
    errorText: combined ? null : state.errorText,
  };
};

const reduceApplyNativeSelection = ({
  state,
  selected,
  pickerMode,
  timeFormat,
  now,
}: {
  state: TimeDraftState;
  selected: Date;
  pickerMode: "date" | "time";
  timeFormat: TimeFormatPreference;
  now: Date;
}): TimeDraftState => {
  const next =
    pickerMode === "date"
      ? new Date(
          selected.getFullYear(),
          selected.getMonth(),
          selected.getDate(),
          state.draftHour24,
          state.draftMinute,
          0,
          0,
        )
      : new Date(
          state.draftDateObj.getFullYear(),
          state.draftDateObj.getMonth(),
          state.draftDateObj.getDate(),
          selected.getHours(),
          selected.getMinutes(),
          0,
          0,
        );
  const clamped = clampNotInFuture(next, now);
  const nextDay = formatLocalDayKey(clamped);
  return syncDraftPartsState({
    state: { ...state, draftDateObj: clamped },
    nextHour24: clamped.getHours(),
    nextMinute: clamped.getMinutes(),
    timeFormat,
    nextDayStr: nextDay,
    now,
  });
};

const applyDraftMetaAction = (
  state: TimeDraftState,
  action: TimeDraftAction,
): TimeDraftState | null => {
  switch (action.type) {
    case "RESET_FROM_DATE":
      return createInitialDraftState(
        action.date,
        action.timeFormat,
        action.customFocused,
      );
    case "REFORMAT_FORMAT":
      return {
        ...state,
        draftTime: formatDraftTimeFromParts(
          state.draftHour24,
          state.draftMinute,
          action.nextFormat,
        ),
        draftHourInput: formatHourInputFromParts(
          state.draftHour24,
          action.nextFormat,
        ),
        errorText: null,
      };
    case "SET_CUSTOM_FOCUSED":
      return { ...state, customFocused: action.focused, errorText: null };
    case "SET_ERROR":
      return { ...state, errorText: action.errorText };
    case "SET_DAY":
      return { ...state, draftDay: action.day, errorText: null };
    case "SET_YESTERDAY":
      return reduceSetYesterday(state, action.now);
    default:
      return null;
  }
};

const applyDraftTimedAction = (
  state: TimeDraftState,
  action: TimeDraftAction,
): TimeDraftState | null => {
  switch (action.type) {
    case "STEP_HOUR":
      return syncDraftPartsState({
        state,
        nextHour24: state.draftHour24 + action.delta,
        nextMinute: state.draftMinute,
        timeFormat: action.timeFormat,
        now: action.now,
      });
    case "STEP_MINUTE":
      return syncDraftPartsState({
        state,
        nextHour24: state.draftHour24,
        nextMinute: state.draftMinute + action.delta,
        timeFormat: action.timeFormat,
        now: action.now,
      });
    case "SELECT_PERIOD":
      return syncDraftPartsState({
        state,
        nextHour24: to24Hour(
          to12HourParts(state.draftHour24).hour12,
          action.period,
        ),
        nextMinute: state.draftMinute,
        timeFormat: action.timeFormat,
        now: action.now,
      });
    case "CHANGE_HOUR_INPUT":
      return reduceChangeHourInput(state, action.text, action.timeFormat);
    case "BLUR_HOUR_INPUT":
      return reduceBlurHourInput(state, action.timeFormat, action.now);
    default:
      return null;
  }
};

const applyDraftMinuteAction = (
  state: TimeDraftState,
  action: TimeDraftAction,
): TimeDraftState | null => {
  switch (action.type) {
    case "CHANGE_MINUTE_INPUT":
      return reduceChangeMinuteInput(state, action.text, action.timeFormat);
    case "BLUR_MINUTE_INPUT":
      return reduceBlurMinuteInput(state, action.timeFormat, action.now);
    case "CHANGE_TIME_TEXT":
      return reduceChangeTimeText(state, action.text, action.timeFormat);
    case "APPLY_NATIVE_SELECTION":
      return reduceApplyNativeSelection({
        state,
        selected: action.selected,
        pickerMode: action.pickerMode,
        timeFormat: action.timeFormat,
        now: action.now,
      });
    default:
      return null;
  }
};

export const applyDraftAction = (
  state: TimeDraftState,
  action: TimeDraftAction,
): TimeDraftState => {
  return (
    applyDraftMetaAction(state, action) ??
    applyDraftTimedAction(state, action) ??
    applyDraftMinuteAction(state, action) ??
    state
  );
};

export const normalizeCommittedValue = (
  nextDate: Date,
  nextPreset: ConsumedAtPresetId,
  now: Date = new Date(),
): { date: Date; preset: ConsumedAtPresetId } => {
  const clamped = clampNotInFuture(nextDate, now);
  const effectivePreset: ConsumedAtPresetId =
    !isSameLocalDay(clamped, now) && nextPreset === "now"
      ? "custom"
      : nextPreset;
  return { date: clamped, preset: effectivePreset };
};

export const resolvePresetCommit = (
  presetId: NonCustomPresetId,
  draft: TimeDraftState,
  now: Date = new Date(),
): { date: Date; preset: ConsumedAtPresetId } => {
  const anchorWithTime =
    combineLocalDateAndTime(
      draft.draftDay,
      `${toTwoDigit(draft.draftHour24)}:${toTwoDigit(draft.draftMinute)}`,
      now,
    ) ?? draft.draftDateObj;
  const isAnchorToday = isSameLocalDay(anchorWithTime, now);
  const computed = applyConsumedAtPreset(presetId, anchorWithTime, now, {
    scopeToBaseDay: !isAnchorToday,
  });
  const isComputedToday = isSameLocalDay(computed, now);
  const isRelativePreset =
    presetId === "now" ||
    presetId === "minus_15m" ||
    presetId === "minus_30m" ||
    presetId === "minus_1h";
  const effectivePreset: ConsumedAtPresetId =
    !isComputedToday && isRelativePreset ? "custom" : presetId;
  return { date: computed, preset: effectivePreset };
};

export const resolveCustomCommit = ({
  draft,
  timeFormat,
  platformOs,
  invalidErrorText,
  now = new Date(),
}: {
  draft: TimeDraftState;
  timeFormat: TimeFormatPreference;
  platformOs: string;
  invalidErrorText: string;
  now?: Date;
}):
  | { ok: true; date: Date; preset: ConsumedAtPresetId }
  | { ok: false; errorText: string } => {
  if (!isValidLocalDateInput(draft.draftDay, now)) {
    return { ok: false, errorText: invalidErrorText };
  }
  const period = to12HourParts(draft.draftHour24).period;
  const parsedFromText =
    platformOs === "web"
      ? parseFlexibleTimeInput(draft.draftTime, { timeFormat, period })
      : { hour: draft.draftHour24, minute: draft.draftMinute };

  if (!parsedFromText) {
    return { ok: false, errorText: invalidErrorText };
  }

  const hhmm24 = `${toTwoDigit(parsedFromText.hour)}:${toTwoDigit(parsedFromText.minute)}`;
  const combined = combineLocalDateAndTime(draft.draftDay, hhmm24, now);
  if (!combined) {
    return { ok: false, errorText: invalidErrorText };
  }
  return {
    ok: true,
    ...normalizeCommittedValue(
      combined,
      detectConsumedAtPreset(combined, now),
      now,
    ),
  };
};

export const formatDraftDateLabel = ({
  draftDay,
  draftDateObj,
  language,
  t,
  now = new Date(),
}: {
  draftDay: string;
  draftDateObj: Date;
  language: string;
  t: TranslationFn;
  now?: Date;
}): string => {
  const yesterdayKey = formatLocalDayKey(subDays(now, 1));
  if (draftDay.trim() === yesterdayKey) {
    return t("consumedAt.yesterday");
  }
  const parsed = combineLocalDateAndTime(draftDay, "12:00", now) ?? draftDateObj;
  return formatShortDate(parsed, draftDay, language);
};

const CLOCK_PRESET_IDS = new Set<ConsumedAtPresetId>([
  "morning",
  "midday",
  "evening",
]);

const RELATIVE_PRESET_IDS = new Set<ConsumedAtPresetId>([
  "minus_15m",
  "minus_30m",
  "minus_1h",
]);

const isClockPreset = (preset: ConsumedAtPresetId): preset is NonCustomPresetId =>
  CLOCK_PRESET_IDS.has(preset);

const isRelativePreset = (preset: ConsumedAtPresetId): preset is NonCustomPresetId =>
  RELATIVE_PRESET_IDS.has(preset);

const formatTodayChipLabel = (
  activePreset: ConsumedAtPresetId,
  displayTime: string,
  t: TranslationFn,
): string => {
  if (activePreset === "now") return t("consumedAt.now");
  if (isRelativePreset(activePreset)) return t(PRESET_LABEL_KEYS[activePreset]);
  if (isClockPreset(activePreset)) {
    return t("consumedAt.presetAt", {
      preset: t(PRESET_LABEL_KEYS[activePreset]),
      time: displayTime,
    });
  }
  return t("consumedAt.todayAt", { time: displayTime });
};

const resolveChipDateLabel = ({
  currentDate,
  dayKey,
  yesterdayKey,
  language,
  t,
}: {
  currentDate: Date;
  dayKey: string;
  yesterdayKey: string;
  language: string;
  t: TranslationFn;
}): string => {
  if (dayKey === yesterdayKey) return t("consumedAt.yesterday");
  return formatShortDate(currentDate, dayKey, language);
};

const formatOtherDayChipLabel = ({
  currentDate,
  activePreset,
  displayTime,
  language,
  t,
  now,
}: {
  currentDate: Date;
  activePreset: ConsumedAtPresetId;
  displayTime: string;
  language: string;
  t: TranslationFn;
  now: Date;
}): string => {
  const dayKey = formatLocalDayKey(currentDate);
  const yesterdayKey = formatLocalDayKey(subDays(now, 1));
  const dateLabel = resolveChipDateLabel({ currentDate, dayKey, yesterdayKey, language, t });
  if (isClockPreset(activePreset)) {
    return t("consumedAt.datePresetAt", {
      date: dateLabel,
      preset: t(PRESET_LABEL_KEYS[activePreset]),
      time: displayTime,
    });
  }
  if (dayKey === yesterdayKey) return t("consumedAt.yesterdayAt", { time: displayTime });
  return `${dateLabel} · ${displayTime}`;
};

export const buildChipLabel = ({
  currentDate,
  activePreset,
  displayTime,
  language,
  t,
  now = new Date(),
}: {
  currentDate: Date;
  activePreset: ConsumedAtPresetId;
  displayTime: string;
  language: string;
  t: TranslationFn;
  now?: Date;
}): string => {
  if (isSameLocalDay(currentDate, now)) {
    return formatTodayChipLabel(activePreset, displayTime, t);
  }
  return formatOtherDayChipLabel({
    currentDate,
    activePreset,
    displayTime,
    language,
    t,
    now,
  });
};
