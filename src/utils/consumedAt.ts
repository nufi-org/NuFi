export type ConsumedAtPresetId =
  | "now"
  | "minus_15m"
  | "minus_30m"
  | "minus_1h"
  | "morning"
  | "midday"
  | "evening"
  | "custom";

export interface ConsumedAtMetadata {
  /** Actual consumption instant in normalized UTC ISO-8601 format (Z suffix). */
  consumedAt: string;
  /** IANA timezone identifier captured at entry time, when available. */
  timezone?: string;
  /** Offset from UTC in minutes (e.g. +180 for UTC+3, -480 for UTC-8). */
  utcOffsetMinutes?: number;
}

export interface NormalizedConsumedAt extends ConsumedAtMetadata {
  /** Local YYYY-MM-DD calendar day derived in the recorded/device timezone. */
  day: string;
  /** Parsed valid Date instance corresponding to consumedAt. */
  date: Date;
}

export interface LegacyTimestampFields {
  consumedAt?: string | Date | null;
  timezone?: string | null;
  utcOffsetMinutes?: number | null;
  loggedAt?: string | Date | null;
  createdAt?: string | Date | null;
  day?: string | null;
}

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_START_REGEX = /^(\d{4}-\d{2}-\d{2})/;

export const PRESET_HOURS: Record<"morning" | "midday" | "evening", { hour: number; minute: number }> = {
  morning: { hour: 8, minute: 0 },
  midday: { hour: 13, minute: 0 },
  evening: { hour: 19, minute: 0 },
};

export const PRESET_OFFSET_MINUTES: Record<"minus_15m" | "minus_30m" | "minus_1h", number> = {
  minus_15m: 15,
  minus_30m: 30,
  minus_1h: 60,
};

export const getDeviceTimezone = (): string | undefined => {
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (typeof tz === "string" && tz.trim().length > 0) {
        return tz.trim();
      }
    }
  } catch {
    // ignore environments without Intl timezone support
  }
  return undefined;
};

/**
 * Positive east of UTC (e.g. UTC+3 -> +180, UTC-8 -> -480), matching ISO offset convention.
 */
export const getUtcOffsetMinutes = (date: Date): number => {
  const negated = -date.getTimezoneOffset();
  return Object.is(negated, -0) ? 0 : negated;
};

export const formatLocalDayKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const isSameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export const formatDayKeyInTimezone = (
  date: Date,
  timezone?: string | null,
  utcOffsetMinutes?: number | null,
): string => {
  if (typeof timezone === "string" && timezone.trim().length > 0) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone.trim(),
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(date);
      const year = parts.find((p) => p.type === "year")?.value;
      const month = parts.find((p) => p.type === "month")?.value;
      const day = parts.find((p) => p.type === "day")?.value;
      if (year && month && day) {
        return `${year}-${month}-${day}`;
      }
    } catch {
      // fall through to offset / local fallback
    }
  }

  if (typeof utcOffsetMinutes === "number" && Number.isFinite(utcOffsetMinutes)) {
    const shifted = new Date(date.getTime() + utcOffsetMinutes * 60_000);
    const year = shifted.getUTCFullYear();
    const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const day = String(shifted.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  return formatLocalDayKey(date);
};

export const parseValidDate = (value: string | Date | null | undefined): Date | null => {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? new Date(value.getTime()) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Date-only YYYY-MM-DD parsed as local date (avoid UTC midnight shift)
    if (ISO_DATE_PREFIX_REGEX.test(trimmed)) {
      const [y, m, d] = trimmed.split("-").map(Number);
      const local = new Date(y, m - 1, d, 0, 0, 0, 0);
      return Number.isFinite(local.getTime()) ? local : null;
    }
    const parsed = new Date(trimmed);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
};

export const parseIsoDayString = (value?: string | null): { year: number; month: number; day: number } | null => {
  if (typeof value !== "string") return null;
  const match = value.trim().match(ISO_DATE_START_REGEX);
  if (!match) return null;
  const [year, month, day] = match[1].split("-").map(Number);
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
};

export const isValidLocalDateInput = (value: string, now: Date = new Date()): boolean => {
  const parsed = parseIsoDayString(value);
  if (!parsed || !ISO_DATE_PREFIX_REGEX.test(value.trim())) return false;
  const candidateDay = formatLocalDayKey(new Date(parsed.year, parsed.month - 1, parsed.day));
  const todayDay = formatLocalDayKey(now);
  return candidateDay <= todayDay;
};

export type TimeFormatPreference = "24h" | "12h";
export type MeridiemPeriod = "AM" | "PM";

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const EASTERN_ARABIC_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export const normalizeDigits = (value: string): string =>
  value
    .replace(/[٠-٩]/g, (ch) => String(ARABIC_INDIC_DIGITS.indexOf(ch)))
    .replace(/[۰-۹]/g, (ch) => String(EASTERN_ARABIC_DIGITS.indexOf(ch)));

export const to12HourParts = (
  hour24: number,
): { hour12: number; period: MeridiemPeriod } => {
  const normalized = ((Math.trunc(hour24) % 24) + 24) % 24;
  const period: MeridiemPeriod = normalized >= 12 ? "PM" : "AM";
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return { hour12, period };
};

export const to24Hour = (hour12: number, period: MeridiemPeriod): number => {
  const clamped = Math.max(1, Math.min(12, Math.trunc(hour12)));
  if (period === "AM") {
    return clamped === 12 ? 0 : clamped;
  }
  return clamped === 12 ? 12 : clamped + 12;
};

export const isValidTimeInput = (value: string): boolean => {
  const match = normalizeDigits(value).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
};

export const formatTimeHHMM = (date: Date): string => {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
};

export const formatTimeForDisplay = (
  date: Date,
  timeFormat: TimeFormatPreference = "24h",
  labels?: { am?: string; pm?: string },
): string => {
  const minutes = String(date.getMinutes()).padStart(2, "0");
  if (timeFormat === "12h") {
    const { hour12, period } = to12HourParts(date.getHours());
    const periodLabel =
      period === "AM" ? (labels?.am ?? "AM") : (labels?.pm ?? "PM");
    return `${hour12}:${minutes} ${periodLabel}`;
  }
  return formatTimeHHMM(date);
};

export const formatTimeInputForFormat = (
  date: Date,
  timeFormat: TimeFormatPreference = "24h",
): string => {
  const minutes = String(date.getMinutes()).padStart(2, "0");
  if (timeFormat === "12h") {
    const { hour12 } = to12HourParts(date.getHours());
    return `${String(hour12).padStart(2, "0")}:${minutes}`;
  }
  return formatTimeHHMM(date);
};

export const parseFlexibleTimeInput = (
  raw: string,
  options?: {
    timeFormat?: TimeFormatPreference;
    period?: MeridiemPeriod;
  },
): { hour: number; minute: number } | null => {
  const cleaned = normalizeDigits(raw).trim();
  if (!cleaned) return null;

  const match = cleaned.match(
    /^(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.|ص|م))?$/i,
  );
  if (!match) return null;

  const rawHour = Number(match[1]);
  const minute = Number(match[2]);
  if (
    !Number.isInteger(rawHour) ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const suffixToken = match[3]?.toLowerCase();
  if (suffixToken) {
    if (rawHour < 1 || rawHour > 12) return null;
    const isPm =
      suffixToken === "pm" || suffixToken === "p.m." || suffixToken === "م";
    return {
      hour: to24Hour(rawHour, isPm ? "PM" : "AM"),
      minute,
    };
  }

  if (options?.timeFormat === "12h" && options.period) {
    if (rawHour >= 1 && rawHour <= 12) {
      return { hour: to24Hour(rawHour, options.period), minute };
    }
    // Still allow explicit 24h typing (e.g. 00:30 or 14:30) while in 12h mode
    if (rawHour === 0 || (rawHour >= 13 && rawHour <= 23)) {
      return { hour: rawHour, minute };
    }
    return null;
  }

  if (rawHour < 0 || rawHour > 23) return null;
  return { hour: rawHour, minute };
};

export const combineLocalDateAndTime = (
  dayStr: string,
  timeStr: string,
  fallbackDate: Date = new Date(),
): Date | null => {
  const parsedDay = parseIsoDayString(dayStr);
  if (!parsedDay || !isValidTimeInput(timeStr)) return null;
  const [hour, minute] = timeStr.trim().split(":").map(Number);
  const combined = new Date(
    parsedDay.year,
    parsedDay.month - 1,
    parsedDay.day,
    hour,
    minute,
    0,
    0,
  );
  if (!Number.isFinite(combined.getTime())) return null;
  if (combined.getTime() > fallbackDate.getTime() + 60_000) {
    return null;
  }
  return combined;
};

export const clampNotInFuture = (date: Date, now: Date = new Date()): Date => {
  if (!Number.isFinite(date.getTime())) return new Date(now.getTime());
  return date.getTime() > now.getTime() ? new Date(now.getTime()) : new Date(date.getTime());
};

/**
 * Single normalized contract used when persisting consumedAt across meals, drinks, water, and supplements.
 */
export const normalizeConsumedAtPayload = (
  input: Date | string,
  options?: {
    timezone?: string | null;
    utcOffsetMinutes?: number | null;
    now?: Date;
    allowFuture?: boolean;
  },
): NormalizedConsumedAt => {
  const now = options?.now ?? new Date();
  const parsed = parseValidDate(input) ?? new Date(now.getTime());
  const effectiveDate = options?.allowFuture ? parsed : clampNotInFuture(parsed, now);
  const timezone =
    (typeof options?.timezone === "string" && options.timezone.trim().length > 0
      ? options.timezone.trim()
      : undefined) ?? getDeviceTimezone();
  const utcOffsetMinutes =
    typeof options?.utcOffsetMinutes === "number" && Number.isFinite(options.utcOffsetMinutes)
      ? options.utcOffsetMinutes
      : getUtcOffsetMinutes(effectiveDate);

  return {
    consumedAt: effectiveDate.toISOString(),
    timezone,
    utcOffsetMinutes,
    day: formatDayKeyInTimezone(effectiveDate, timezone, utcOffsetMinutes),
    date: effectiveDate,
  };
};

/**
 * Resolves the initial consumedAt Date from an optional route date string (e.g. Home selected date).
 * - If routeDate is today (or missing/invalid), returns `now`.
 * - If routeDate is a past day, preserves that local calendar day with current wall-clock time-of-day.
 */
export const buildInitialConsumedAtForDay = (
  routeDay?: string | null,
  now: Date = new Date(),
): Date => {
  const parsedDay = parseIsoDayString(routeDay);
  if (!parsedDay) return new Date(now.getTime());

  const todayKey = formatLocalDayKey(now);
  const routeKey = `${parsedDay.year}-${String(parsedDay.month).padStart(2, "0")}-${String(parsedDay.day).padStart(2, "0")}`;
  if (routeKey >= todayKey) {
    return new Date(now.getTime());
  }

  return new Date(
    parsedDay.year,
    parsedDay.month - 1,
    parsedDay.day,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    0,
  );
};

/**
 * Computes a preset timestamp relative to `now` (when on today) or scoped strictly
 * to `baseDate`'s calendar day (when editing/logging a non-today date):
 * - On non-today dates, `"now"` maps to "At this time" (base day + current clock HH:mm).
 * - On non-today dates, `-15m` / `-30m` / `-1h` subtract from `baseDate`'s selected clock time
 *   instead of jumping back to today.
 * - `"morning"` / `"midday"` / `"evening"` always anchor to `baseDate`'s calendar day.
 */
export const applyConsumedAtPreset = (
  preset: Exclude<ConsumedAtPresetId, "custom">,
  baseDate: Date,
  now: Date = new Date(),
  options?: { scopeToBaseDay?: boolean },
): Date => {
  const isBasePastDay = formatLocalDayKey(baseDate) < formatLocalDayKey(now);
  const scopeToBase = options?.scopeToBaseDay ?? isBasePastDay;

  if (preset === "now") {
    if (scopeToBase && !isSameLocalDay(baseDate, now)) {
      const sameClockOnBaseDay = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate(),
        now.getHours(),
        now.getMinutes(),
        now.getSeconds(),
        0,
      );
      return clampNotInFuture(sameClockOnBaseDay, now);
    }
    return new Date(now.getTime());
  }

  if (preset in PRESET_OFFSET_MINUTES) {
    const minutes = PRESET_OFFSET_MINUTES[preset as keyof typeof PRESET_OFFSET_MINUTES];
    const anchor = scopeToBase && !isSameLocalDay(baseDate, now) ? baseDate : now;
    return clampNotInFuture(new Date(anchor.getTime() - minutes * 60_000), now);
  }

  const slot = PRESET_HOURS[preset as keyof typeof PRESET_HOURS];
  const candidate = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    slot.hour,
    slot.minute,
    0,
    0,
  );
  return clampNotInFuture(candidate, now);
};

/**
 * Detects which quick preset best describes a given consumedAt date for chip label display.
 * Never returns `"now"` or today-relative offsets (`-15m`/`-30m`/`-1h`) when `value` is not today.
 */
export const detectConsumedAtPreset = (
  value: Date,
  now: Date = new Date(),
): ConsumedAtPresetId => {
  const isToday = isSameLocalDay(value, now);

  if (isToday) {
    const diffMs = now.getTime() - value.getTime();
    if (diffMs >= -60_000 && diffMs <= 2 * 60_000) {
      return "now";
    }
    if (Math.abs(diffMs - 15 * 60_000) <= 2 * 60_000) return "minus_15m";
    if (Math.abs(diffMs - 30 * 60_000) <= 2 * 60_000) return "minus_30m";
    if (Math.abs(diffMs - 60 * 60_000) <= 3 * 60_000) return "minus_1h";
  }

  if (value.getMinutes() === 0) {
    if (value.getHours() === PRESET_HOURS.morning.hour) return "morning";
    if (value.getHours() === PRESET_HOURS.midday.hour) return "midday";
    if (value.getHours() === PRESET_HOURS.evening.hour) return "evening";
  }

  return "custom";
};

/**
 * Backward-compatible reader for both new records (with consumedAt) and legacy records
 * lacking consumedAt (falls back strictly to loggedAt -> createdAt without mutating stored audit fields).
 */
export const resolveRecordConsumedAtIso = (
  record: LegacyTimestampFields,
): string | undefined => {
  const candidate =
    parseValidDate(record.consumedAt) ??
    parseValidDate(record.loggedAt) ??
    parseValidDate(record.createdAt);
  return candidate ? candidate.toISOString() : undefined;
};

/**
 * Resolves the canonical local YYYY-MM-DD day for a meal or water record using consumedAt first,
 * honoring recorded timezone/offset when present, and falling back safely for legacy records.
 */
export const resolveRecordConsumedDay = (
  record: LegacyTimestampFields,
): string => {
  const consumedDate = parseValidDate(record.consumedAt);
  if (consumedDate) {
    return formatDayKeyInTimezone(
      consumedDate,
      record.timezone,
      record.utcOffsetMinutes,
    );
  }
  const loggedDate = parseValidDate(record.loggedAt);
  if (loggedDate) {
    return formatDayKeyInTimezone(
      loggedDate,
      record.timezone,
      record.utcOffsetMinutes,
    );
  }
  if (typeof record.day === "string") {
    const match = record.day.trim().match(ISO_DATE_START_REGEX);
    if (match) return match[1];
  }
  const createdDate = parseValidDate(record.createdAt);
  if (createdDate) {
    return formatDayKeyInTimezone(
      createdDate,
      record.timezone,
      record.utcOffsetMinutes,
    );
  }
  return "";
};

/**
 * Returns a deduplicated list of affected calendar days when a record is created or moved.
 */
export const collectAffectedDays = (
  ...days: (string | undefined | null)[]
): string[] => {
  const unique = new Set<string>();
  for (const d of days) {
    if (typeof d === "string") {
      const match = d.trim().match(ISO_DATE_START_REGEX);
      if (match) unique.add(match[1]);
    }
  }
  return [...unique];
};

/**
 * Safely migrates a legacy record object in memory without losing its original audit createdAt.
 */
export const hydrateLegacyConsumedAt = <T extends LegacyTimestampFields>(
  record: T,
): T & { consumedAt?: string; day?: string } => {
  const resolvedIso = resolveRecordConsumedAtIso(record);
  const resolvedDay = resolveRecordConsumedDay(record);
  return {
    ...record,
    ...(record.consumedAt ? {} : resolvedIso ? { consumedAt: resolvedIso } : {}),
    ...(resolvedDay ? { day: resolvedDay } : {}),
  };
};
