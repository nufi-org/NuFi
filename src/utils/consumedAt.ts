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

const isNonEmptyString = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  return value.trim().length > 0;
};

const isFiniteNumberValue = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  return Number.isFinite(value);
};

const tryFormatDayKeyWithTimezone = ({
  date,
  timezone,
}: {
  date: Date;
  timezone: string;
}): string | undefined => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone.trim(),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const partValues = new Map(parts.map((part) => [part.type, part.value]));
    const year = partValues.get("year");
    const month = partValues.get("month");
    const day = partValues.get("day");
    if (!year) return undefined;
    if (!month) return undefined;
    if (!day) return undefined;
    return `${year}-${month}-${day}`;
  } catch {
    return undefined;
  }
};

const formatDayKeyWithOffset = ({
  date,
  offsetMinutes,
}: {
  date: Date;
  offsetMinutes: number;
}): string => {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const formatDayKeyInTimezone = (
  date: Date,
  timezone?: string | null,
  utcOffsetMinutes?: number | null,
): string => {
  if (isNonEmptyString(timezone)) {
    const formatted = tryFormatDayKeyWithTimezone({ date, timezone });
    if (formatted) return formatted;
  }
  if (isFiniteNumberValue(utcOffsetMinutes)) {
    return formatDayKeyWithOffset({ date, offsetMinutes: utcOffsetMinutes });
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

const matchesIsoDayParts = ({
  check,
  year,
  month,
  day,
}: {
  check: Date;
  year: number;
  month: number;
  day: number;
}): boolean => {
  if (check.getFullYear() !== year) return false;
  if (check.getMonth() !== month - 1) return false;
  return check.getDate() === day;
};

export const parseIsoDayString = (value?: string | null): { year: number; month: number; day: number } | null => {
  if (typeof value !== "string") return null;
  const match = value.trim().match(ISO_DATE_START_REGEX);
  if (!match) return null;
  const [year, month, day] = match[1].split("-").map(Number);
  const check = new Date(year, month - 1, day);
  if (!matchesIsoDayParts({ check, year, month, day })) return null;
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

interface FlexibleTimeOptions {
  timeFormat?: TimeFormatPreference;
  period?: MeridiemPeriod;
}

const isTwelveHourWithPeriod = (
  options?: FlexibleTimeOptions,
): options is FlexibleTimeOptions & { period: MeridiemPeriod } => {
  if (!options) return false;
  if (options.timeFormat !== "12h") return false;
  return Boolean(options.period);
};

const isValidClockParts = ({
  rawHour,
  minute,
}: {
  rawHour: number;
  minute: number;
}): boolean => {
  if (!Number.isInteger(rawHour)) return false;
  if (!Number.isInteger(minute)) return false;
  if (minute < 0) return false;
  return minute <= 59;
};

const isPmSuffix = (suffixToken: string): boolean => {
  if (suffixToken === "pm") return true;
  if (suffixToken === "p.m.") return true;
  return suffixToken === "م";
};

const parseSuffixTime = ({
  rawHour,
  minute,
  suffixToken,
}: {
  rawHour: number;
  minute: number;
  suffixToken: string;
}): { hour: number; minute: number } | null => {
  if (rawHour < 1) return null;
  if (rawHour > 12) return null;
  const period: MeridiemPeriod = isPmSuffix(suffixToken) ? "PM" : "AM";
  return { hour: to24Hour(rawHour, period), minute };
};

const resolveTwelveHourTime = ({
  rawHour,
  minute,
  period,
}: {
  rawHour: number;
  minute: number;
  period: MeridiemPeriod;
}): { hour: number; minute: number } | null => {
  if (rawHour >= 1 && rawHour <= 12) {
    return { hour: to24Hour(rawHour, period), minute };
  }
  if (rawHour === 0) return { hour: rawHour, minute };
  if (rawHour >= 13 && rawHour <= 23) return { hour: rawHour, minute };
  return null;
};

export const parseFlexibleTimeInput = (
  raw: string,
  options?: FlexibleTimeOptions,
): { hour: number; minute: number } | null => {
  const cleaned = normalizeDigits(raw).trim();
  if (!cleaned) return null;

  const match = cleaned.match(
    /^(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.|ص|م))?$/i,
  );
  if (!match) return null;

  const rawHour = Number(match[1]);
  const minute = Number(match[2]);
  if (!isValidClockParts({ rawHour, minute })) return null;

  const rawSuffix = match[3];
  if (rawSuffix) {
    return parseSuffixTime({
      rawHour,
      minute,
      suffixToken: rawSuffix.toLowerCase(),
    });
  }

  if (isTwelveHourWithPeriod(options)) {
    return resolveTwelveHourTime({ rawHour, minute, period: options.period });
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
interface NormalizeConsumedAtOptions {
  timezone?: string | null;
  utcOffsetMinutes?: number | null;
  now?: Date;
  allowFuture?: boolean;
}

const resolveNormalizeNow = (options?: NormalizeConsumedAtOptions): Date => {
  if (!options) return new Date();
  if (options.now) return options.now;
  return new Date();
};

const resolveEffectiveConsumedAt = ({
  input,
  options,
  now,
}: {
  input: Date | string;
  options?: NormalizeConsumedAtOptions;
  now: Date;
}): Date => {
  const parsed = parseValidDate(input) ?? new Date(now.getTime());
  if (options?.allowFuture) return parsed;
  return clampNotInFuture(parsed, now);
};

const resolvePayloadTimezone = (
  timezone?: string | null,
): string | undefined => {
  if (isNonEmptyString(timezone)) return timezone.trim();
  return getDeviceTimezone();
};

const resolvePayloadUtcOffset = ({
  options,
  date,
}: {
  options?: NormalizeConsumedAtOptions;
  date: Date;
}): number => {
  const offset = options?.utcOffsetMinutes;
  if (isFiniteNumberValue(offset)) return offset;
  return getUtcOffsetMinutes(date);
};

export const normalizeConsumedAtPayload = (
  input: Date | string,
  options?: NormalizeConsumedAtOptions,
): NormalizedConsumedAt => {
  const now = resolveNormalizeNow(options);
  const effectiveDate = resolveEffectiveConsumedAt({ input, options, now });
  const timezone = resolvePayloadTimezone(options?.timezone);
  const utcOffsetMinutes = resolvePayloadUtcOffset({
    options,
    date: effectiveDate,
  });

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
const isInNumericRange = ({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): boolean => {
  if (value < min) return false;
  return value <= max;
};

const detectTodayRelativePreset = ({
  value,
  now,
}: {
  value: Date;
  now: Date;
}): ConsumedAtPresetId | null => {
  if (!isSameLocalDay(value, now)) return null;
  const diffMs = now.getTime() - value.getTime();
  if (isInNumericRange({ value: diffMs, min: -60_000, max: 2 * 60_000 })) {
    return "now";
  }
  if (Math.abs(diffMs - 15 * 60_000) <= 2 * 60_000) return "minus_15m";
  if (Math.abs(diffMs - 30 * 60_000) <= 2 * 60_000) return "minus_30m";
  if (Math.abs(diffMs - 60 * 60_000) <= 3 * 60_000) return "minus_1h";
  return null;
};

const detectPresetHour = ({ value }: { value: Date }): ConsumedAtPresetId => {
  const minutes = value.getMinutes();
  if (minutes !== 0) return "custom";
  const hours = value.getHours();
  if (hours === PRESET_HOURS.morning.hour) return "morning";
  if (hours === PRESET_HOURS.midday.hour) return "midday";
  if (hours === PRESET_HOURS.evening.hour) return "evening";
  return "custom";
};

export const detectConsumedAtPreset = (
  value: Date,
  now: Date = new Date(),
): ConsumedAtPresetId => {
  const relativePreset = detectTodayRelativePreset({ value, now });
  if (relativePreset) return relativePreset;
  return detectPresetHour({ value });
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
