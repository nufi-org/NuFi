import { formatLocalDateKey } from "@/src/utils/nutritionSystem/activeTargets";
import {
  evaluateRelativeDayPosition,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
  type CircadianSchedule,
} from "../circadianProfile";
import type { AdvisorTimeBasis, AdvisorTimeOfDay, TimeOfDayPhase } from "../types";

export interface ClockParts {
  readonly dateIso: string;
  readonly hour: number;
  readonly minute: number;
  readonly hhmm: string;
}

export interface VerifiedTimeResolution {
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  timeOfDayPhase: TimeOfDayPhase;
  timeOfDay: AdvisorTimeOfDay;
  localTime: string | null;
  timezone: string | null;
  localHour: number | null;
  circadianSchedule: CircadianSchedule | null;
  hoursUntilBedtime: number | null;
}

export interface VerifiedTimeInput {
  targetDateIso: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  usualWakeTime?: string | null;
  usualBedtime?: string | null;
  scheduleNotesText?: string | null;
  nightShift?: boolean;
  circadianSchedule?: CircadianSchedule | null;
}

const ISO_OFFSET_PATTERN = /([+-])(\d{2}):?(\d{2})$/;

export const isValidDateInstance = (d: Date | null | undefined): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime());

export const extractIsoTimezoneOffset = (
  isoString: string | null | undefined,
): string | null => {
  if (typeof isoString !== "string") return null;
  const trimmed = isoString.trim();
  if (!trimmed) return null;
  if (/[zZ]$/.test(trimmed)) return "+00:00";

  const match = trimmed.match(ISO_OFFSET_PATTERN);
  if (!match) return null;
  const [, sign, hh, mm] = match;
  if (hh === "00" && mm === "00") return "+00:00";
  return `${sign}${hh}:${mm}`;
};

export const detectTimezoneShifts = (
  timestamps: (string | null | undefined)[],
): { timezoneShiftDetected: boolean; detectedTimezoneOffsets: string[] } => {
  const offsets = new Set<string>();
  for (const ts of timestamps) {
    const off = extractIsoTimezoneOffset(ts);
    if (off) offsets.add(off);
  }
  const detectedTimezoneOffsets = Array.from(offsets).sort((left, right) => left.localeCompare(right));
  return {
    timezoneShiftDetected: detectedTimezoneOffsets.length > 1,
    detectedTimezoneOffsets,
  };
};

export const isValidIanaTimezone = (
  tz: string | null | undefined,
): tz is string => {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
};

const padTwo = (value: number): string => String(value).padStart(2, "0");

const buildFallbackClockParts = (date: Date): ClockParts => {
  const hour = date.getHours();
  const minute = date.getMinutes();
  return {
    dateIso: formatLocalDateKey(date),
    hour,
    minute,
    hhmm: `${padTwo(hour)}:${padTwo(minute)}`,
  };
};

const extractIntlClockParts = (
  date: Date,
  timezone: string,
): ClockParts | null => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);

    const partMap = new Map(parts.map((part) => [part.type, part.value]));
    const year = partMap.get("year") ?? "";
    const month = partMap.get("month") ?? "";
    const day = partMap.get("day") ?? "";
    const rawHour = Number(partMap.get("hour") ?? "");
    const rawMinute = Number(partMap.get("minute") ?? "");

    const hour = Number.isFinite(rawHour) ? rawHour % 24 : date.getHours();
    const minute = Number.isFinite(rawMinute) ? rawMinute : date.getMinutes();
    return {
      dateIso: year && month && day ? `${year}-${month}-${day}` : formatLocalDateKey(date),
      hour,
      minute,
      hhmm: `${padTwo(hour)}:${padTwo(minute)}`,
    };
  } catch {
    return null;
  }
};

export const getClockPartsInTimezone = (
  date: Date,
  timezone?: string | null,
): ClockParts => {
  if (timezone && isValidIanaTimezone(timezone)) {
    const resolved = extractIntlClockParts(date, timezone);
    if (resolved) return resolved;
  }
  return buildFallbackClockParts(date);
};

const buildUnverifiedTimeResolution = (
  timezone: string | null,
): VerifiedTimeResolution => ({
  timeBindingApplied: false,
  timeBasis: "time_unverified",
  timeOfDayPhase: "unverified",
  timeOfDay: "unverified",
  localTime: null,
  timezone,
  localHour: null,
  circadianSchedule: null,
  hoursUntilBedtime: null,
});

const resolveSystemTimezone = (): string | null =>
  typeof Intl !== "undefined"
    ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
    : null;

function resolveSafeTimezone(timezone: string | null | undefined): string | null {
  if (!timezone) return null;
  return isValidIanaTimezone(timezone) ? timezone.trim() : null;
}

function resolveTzOrSystem(
  timezone: string | null | undefined,
): string | null {
  return timezone != null ? timezone.trim() : resolveSystemTimezone();
}

function resolveAdvisorTimeBasis(
  timezone: string | null | undefined,
): AdvisorTimeBasis {
  return timezone !== undefined ? "explicit_timezone" : "local_clock";
}

function resolveVerifiedSchedule(
  params: VerifiedTimeInput,
  resolvedTz: string | null,
): CircadianSchedule {
  if (params.circadianSchedule) return params.circadianSchedule;
  return resolveCircadianSchedule({
    timezone: resolvedTz,
    usualWakeTime: params.usualWakeTime,
    usualBedtime: params.usualBedtime,
    scheduleNotesText: params.scheduleNotesText,
    nightShift: params.nightShift,
  });
}

function isInvalidTimezoneOverride(
  timezone: string | null | undefined,
): boolean {
  return timezone !== undefined && !isValidIanaTimezone(timezone);
}

export const resolveVerifiedTimeContext = (
  params: VerifiedTimeInput,
): VerifiedTimeResolution => {
  const { targetDateIso, now, timezone, timeVerified } = params;
  if (timeVerified === false || !isValidDateInstance(now)) {
    return buildUnverifiedTimeResolution(resolveSafeTimezone(timezone));
  }
  if (isInvalidTimezoneOverride(timezone)) {
    return buildUnverifiedTimeResolution(null);
  }
  const resolvedTz = resolveTzOrSystem(timezone);
  const timeBasis = resolveAdvisorTimeBasis(timezone);
  const resolvedSchedule = resolveVerifiedSchedule(params, resolvedTz);
  const clock = getClockPartsInTimezone(now, resolvedTz);
  if (targetDateIso.slice(0, 10) !== clock.dateIso) {
    return {
      timeBindingApplied: false,
      timeBasis: "past_day",
      timeOfDayPhase: "past_day",
      timeOfDay: "unverified",
      localTime: clock.hhmm,
      timezone: resolvedTz,
      localHour: clock.hour,
      circadianSchedule: resolvedSchedule,
      hoursUntilBedtime: null,
    };
  }
  const relPos = evaluateRelativeDayPosition(clock.hour + clock.minute / 60, resolvedSchedule);
  return {
    timeBindingApplied: true,
    timeBasis,
    timeOfDayPhase: relPos.timeOfDayPhase,
    timeOfDay: relPos.timeOfDay,
    localTime: clock.hhmm,
    timezone: resolvedTz,
    localHour: clock.hour,
    circadianSchedule: resolvedSchedule,
    hoursUntilBedtime: relPos.hoursUntilBedtime,
  };
};

export const resolveTimeOfDayPhase = (
  targetDateIso: string,
  now: Date = new Date(),
): TimeOfDayPhase =>
  resolveVerifiedTimeContext({ targetDateIso, now }).timeOfDayPhase;

export const resolveAdvisorTimeOfDay = (
  now: Date = new Date(),
  timezone?: string | null,
  circadianSchedule?: CircadianSchedule | null,
): AdvisorTimeOfDay => {
  if (!isValidDateInstance(now)) return "unverified";
  const clock = getClockPartsInTimezone(now, timezone);
  const schedule =
    circadianSchedule ?? resolveCircadianSchedule({ timezone: timezone ?? null });
  return evaluateRelativeDayPosition(clock.hour + clock.minute / 60, schedule)
    .timeOfDay;
};

export const formatLocalTimeHHMM = (
  now: Date = new Date(),
  timezone?: string | null,
): string => {
  if (!isValidDateInstance(now)) return "00:00";
  return getClockPartsInTimezone(now, timezone).hhmm;
};

export const computeRemainingDayFraction = (params: {
  timeBindingApplied: boolean;
  timeOfDayPhase: TimeOfDayPhase;
  localTime: string | null;
  timezone?: string | null;
  circadianSchedule?: CircadianSchedule | null;
}): number | null => {
  if (params.timeOfDayPhase === "past_day") return 0;
  if (!params.timeBindingApplied || !params.localTime) return null;
  const decimalHour = parseHHMMToDecimalHour(params.localTime);
  if (decimalHour === null) return null;
  const schedule =
    params.circadianSchedule ??
    resolveCircadianSchedule({ timezone: params.timezone ?? null });
  return evaluateRelativeDayPosition(decimalHour, schedule).remainingDayFraction;
};
