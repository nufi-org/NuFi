import { normalizeNutritionText } from "@/src/utils/nutritionSystem/semanticParser";

export type ChronotypeTier =
  | "very_early"
  | "early"
  | "standard"
  | "late"
  | "very_late";

export interface ParsedScheduleNotes {
  wakeHour: number | null;
  bedHour: number | null;
  tierHint: ChronotypeTier | null;
}

export interface ClockMatchOptions {
  amPattern: RegExp;
  inferBareNightToPm: boolean;
}

export const CLOCK_BOUNDS = {
  HOURS_PER_DAY: 24,
  MINUTES_PER_HOUR: 60,
  MINUTES_PER_DAY: 24 * 60,
  MAX_ROLLOVER_HOURS: 48,
  QUARTER_HOUR_STEPS: 4,
  MIN_WAKING_SPAN_HOURS: 10,
  MAX_WAKING_SPAN_HOURS: 20,
  DEFAULT_WAKING_SPAN_HOURS: 16,
  PRE_WAKE_BUFFER_HOURS: 2.5,
  EVENING_PROGRESS_RATIO: 0.75,
  DINNER_BUFFER_HOURS: 4.0,
  LAST_MEAL_CUTOFF_HOURS: 2.5,
  CAFFEINE_CUTOFF_HOURS: 7.0,
  LATE_FIRST_MEAL_HOURS: 4.5,
} as const;

const HHMM_REGEX = /^(\d{1,2}):(\d{2})$/;
const PM_MERIDIEM_REGEX = /^(pm|م|مساء)/;

const BEDTIME_NOTE_RE =
  /(?:bedtime|sleep\s{0,32}(?:at|around|time)?|go\s{1,32}to\s{1,32}bed\s{0,32}(?:at|around)?|(?:انام|نومي|النوم|موعد\s{0,32}النوم)(?:\s{0,32}(?:الساعه|حوالي|عند|ب))?)\s{0,32}(\d{1,2})(?::(\d{2}))?\s{0,32}(am|pm|ص|م|صباحا|مساء|ليلا)?/i;

const WAKE_NOTE_RE =
  /(?:wake\s{0,32}(?:up)?\s{0,32}(?:at|around|time)?|(?:اصحي|استيقظ|صحياني|الاستيقاظ)(?:\s{0,32}(?:الساعه|حوالي|عند))?)\s{0,32}(\d{1,2})(?::(\d{2}))?\s{0,32}(am|pm|ص|م|صباحا|مساء)?/i;

const NEGATED_EARLY_RE =
  /(?:don'?t|do not|never|not|no|ما|مش|مو|لا)\s+(?:really\s+|actually\s+|even\s+|quite\s+)?(?:an?\s+)?(?:very\s+)?(?:early sleeper|early bird|انام مبكرا|نوم مبكر|بنام بدري)/i;

const NEGATED_LATE_RE =
  /(?:don'?t|do not|never|not|no|ما|مش|مو|لا)\s+(?:really\s+|actually\s+|even\s+|quite\s+)?(?:an?\s+)?(?:very\s+)?(?:late sleeper|night owl|سهران|اسهر|انام متاخر|نوم متاخر)/i;

const CHRONOTYPE_HINT_RULES: readonly {
  tier: ChronotypeTier;
  negatedBy: RegExp;
  pattern: RegExp;
}[] = [
  {
    tier: "very_early",
    negatedBy: NEGATED_EARLY_RE,
    pattern: /(very early sleeper|very early bird|انام مبكرا جدا|نوم مبكر جدا)/,
  },
  {
    tier: "early",
    negatedBy: NEGATED_EARLY_RE,
    pattern: /(early sleeper|early bird|انام مبكرا|نوم مبكر)/,
  },
  {
    tier: "very_late",
    negatedBy: NEGATED_LATE_RE,
    pattern:
      /(very late sleeper|insomni|انام متاخرا جدا|نوم متاخر جدا|سهران جدا|اسهر كثيرا)/,
  },
  {
    tier: "late",
    negatedBy: NEGATED_LATE_RE,
    pattern: /(late sleeper|night owl|انام متاخرا|نوم متاخر|اسهر)/,
  },
];

const WAKE_PARSE_OPTIONS: ClockMatchOptions = {
  amPattern: /^(am|ص|صباح)/,
  inferBareNightToPm: false,
};

const BED_PARSE_OPTIONS: ClockMatchOptions = {
  amPattern: /^(am|ص|صباح|ليل)/,
  inferBareNightToPm: true,
};

const EMPTY_PARSED_NOTES: ParsedScheduleNotes = {
  wakeHour: null,
  bedHour: null,
  tierHint: null,
};

const isValidClockPair = (hour: number, minute: number): boolean =>
  Number.isFinite(hour) &&
  Number.isFinite(minute) &&
  hour >= 0 &&
  hour < CLOCK_BOUNDS.HOURS_PER_DAY &&
  minute >= 0 &&
  minute < CLOCK_BOUNDS.MINUTES_PER_HOUR;

export const normalizeHour24 = (hour: number): number => {
  if (!Number.isFinite(hour)) return 0;
  return ((hour % CLOCK_BOUNDS.HOURS_PER_DAY) + CLOCK_BOUNDS.HOURS_PER_DAY) % CLOCK_BOUNDS.HOURS_PER_DAY;
};

export const roundToQuarterHour = (hour: number): number =>
  normalizeHour24(
    Math.round(hour * CLOCK_BOUNDS.QUARTER_HOUR_STEPS) /
      CLOCK_BOUNDS.QUARTER_HOUR_STEPS,
  );

export const formatDecimalHourHHMM = (decimalHour: number): string => {
  const normalized = normalizeHour24(decimalHour);
  const roundedMinutes = Math.round(normalized * CLOCK_BOUNDS.MINUTES_PER_HOUR);
  const totalMinutes = roundedMinutes % CLOCK_BOUNDS.MINUTES_PER_DAY;
  const hh = Math.floor(totalMinutes / CLOCK_BOUNDS.MINUTES_PER_HOUR);
  const mm = totalMinutes % CLOCK_BOUNDS.MINUTES_PER_HOUR;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

export const parseHHMMToDecimalHour = (
  raw: string | null | undefined,
): number | null => {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(HHMM_REGEX);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!isValidClockPair(hh, mm)) return null;
  return hh + mm / CLOCK_BOUNDS.MINUTES_PER_HOUR;
};

const isHourInRange = ({
  hour,
  min,
  max,
}: {
  hour: number;
  min: number;
  max: number;
}): boolean => {
  if (hour < min) return false;
  return hour <= max;
};

const isAfternoonMeridiemHour = ({
  hour,
  meridiem,
}: {
  hour: number;
  meridiem: string;
}): boolean => {
  if (!PM_MERIDIEM_REGEX.test(meridiem)) return false;
  return isHourInRange({ hour, min: 1, max: 11 });
};

const isTwelveHourAm = ({
  hour,
  meridiem,
  options,
}: {
  hour: number;
  meridiem: string;
  options: ClockMatchOptions;
}): boolean => {
  if (!options.amPattern.test(meridiem)) return false;
  return hour === 12;
};

const shouldInferBareNightPm = ({
  hour,
  meridiem,
  options,
}: {
  hour: number;
  meridiem: string;
  options: ClockMatchOptions;
}): boolean => {
  if (!options.inferBareNightToPm) return false;
  if (meridiem) return false;
  return isHourInRange({ hour, min: 7, max: 11 });
};

const applyMeridiemAdjustment = ({
  hour,
  meridiem,
  options,
}: {
  hour: number;
  meridiem: string;
  options: ClockMatchOptions;
}): number => {
  if (isAfternoonMeridiemHour({ hour, meridiem })) return hour + 12;
  if (isTwelveHourAm({ hour, meridiem, options })) return 0;
  if (shouldInferBareNightPm({ hour, meridiem, options })) return hour + 12;
  return hour;
};

export const resolveMatchedClockHour = (
  match: RegExpMatchArray | null,
  options: ClockMatchOptions,
): number | null => {
  if (!match) return null;
  const rawHour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  if (!isValidClockPair(rawHour, minute)) return null;
  const meridiem = (match[3] ?? "").toLowerCase();
  const adjustedHour = applyMeridiemAdjustment({ hour: rawHour, meridiem, options });
  return normalizeHour24(adjustedHour + minute / CLOCK_BOUNDS.MINUTES_PER_HOUR);
};

export const matchChronotypeTierHint = (lower: string): ChronotypeTier | null => {
  const matched = CHRONOTYPE_HINT_RULES.find(
    (rule) => !rule.negatedBy.test(lower) && rule.pattern.test(lower),
  );
  return matched ? matched.tier : null;
};

export const parseScheduleFromText = (
  text: string | null | undefined,
): ParsedScheduleNotes => {
  if (typeof text !== "string" || !text.trim()) return EMPTY_PARSED_NOTES;
  const lower = normalizeNutritionText(text);
  if (!lower) return EMPTY_PARSED_NOTES;

  return {
    wakeHour: resolveMatchedClockHour(lower.match(WAKE_NOTE_RE), WAKE_PARSE_OPTIONS),
    bedHour: resolveMatchedClockHour(lower.match(BEDTIME_NOTE_RE), BED_PARSE_OPTIONS),
    tierHint: matchChronotypeTierHint(lower),
  };
};
