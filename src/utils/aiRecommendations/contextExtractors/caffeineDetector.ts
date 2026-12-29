import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import {
  isHourPastPersonalCaffeineCutoff,
  resolveCircadianSchedule,
  type CircadianSchedule,
} from "../circadianProfile";
import {
  getClockPartsInTimezone,
  isValidDateInstance,
  type VerifiedTimeResolution,
} from "./timeContext";

export interface LateCaffeineInput {
  dayEntry?: DayScheduleEntry;
  meals: Record<MealTime, Food[]>;
  now?: Date | null;
  targetDateIso: string;
  timeBindingApplied?: boolean;
  timezone?: string | null;
  circadianSchedule?: CircadianSchedule | null;
  semanticParsingEnabled?: boolean;
  verifiedTime?: VerifiedTimeResolution;
}

interface CaffeineSourceSummary {
  readonly dinnerCaffeinated: boolean;
  readonly hasHighAnytimeCaffeine: boolean;
}

interface CaffeineTimeWindow {
  readonly isToday: boolean;
  readonly isPastCutoff: boolean;
}

const LATE_KEYWORD_RE =
  /\b(evening|night|late|after dinner)\b|مساء|ليل|متاخر|بليل|بالليل/;
const NEGATION_RE = /\b(no|not|never|without)\b|لا|ما|مش|مو/;
const CLOCK_HOUR_RE = /\b(\d{1,2})(?::(\d{2}))?\b/;
const PM_MARKER_RE = /\bpm\b|م|مساء/i;
const AM_MARKER_RE = /\bam\b|ص|صباح/i;

const DINNER_CAFFEINE_THRESHOLD_MG = 25;
const ANYTIME_CAFFEINE_THRESHOLD_MG = 40;

interface ParsedClockCandidate {
  readonly hour: number;
  readonly minute: number;
  readonly isPm: boolean;
  readonly isAm: boolean;
}

const parseClockCandidate = (rawTiming: string): ParsedClockCandidate | null => {
  const hourMatch = rawTiming.match(CLOCK_HOUR_RE);
  if (!hourMatch) return null;
  return {
    hour: Number(hourMatch[1]),
    minute: hourMatch[2] ? Number(hourMatch[2]) : 0,
    isPm: PM_MARKER_RE.test(rawTiming),
    isAm: AM_MARKER_RE.test(rawTiming),
  };
};

const isAfterHourWithoutMeridiem = (
  rawTiming: string,
  candidate: ParsedClockCandidate,
): boolean =>
  !candidate.isAm &&
  !candidate.isPm &&
  candidate.hour >= 1 &&
  candidate.hour <= 11 &&
  rawTiming.includes("after");

const isPmAfternoonHour = (candidate: ParsedClockCandidate): boolean =>
  candidate.isPm && candidate.hour >= 1 && candidate.hour <= 11;

const isMidnightAmHour = (candidate: ParsedClockCandidate): boolean =>
  candidate.isAm && candidate.hour === 12;

const isValidClockHour = (hour: number): boolean =>
  Number.isFinite(hour) && hour >= 0 && hour <= 23;

const resolveClockHour = (
  rawTiming: string,
  candidate: ParsedClockCandidate,
): number => {
  if (isPmAfternoonHour(candidate)) return candidate.hour + 12;
  if (isMidnightAmHour(candidate)) return 0;
  if (isAfterHourWithoutMeridiem(rawTiming, candidate)) {
    return candidate.hour + 12;
  }
  return candidate.hour;
};

const parseExplicitClockHour = (rawTiming: string): number | null => {
  const candidate = parseClockCandidate(rawTiming);
  if (!candidate) return null;
  const hour = resolveClockHour(rawTiming, candidate);
  if (!isValidClockHour(hour)) return null;
  return hour + candidate.minute / 60;
};

const hasLateKeywordFallback = (
  rawTiming: string,
  parsed: ReturnType<typeof parseNutritionText>,
): boolean =>
  parsed.fallbackUsed &&
  LATE_KEYWORD_RE.test(rawTiming) &&
  !NEGATION_RE.test(rawTiming);

const hasLateClockTiming = (
  rawTiming: string,
  schedule: CircadianSchedule,
): boolean => {
  const decimalHour = parseExplicitClockHour(rawTiming);
  return (
    decimalHour !== null &&
    isHourPastPersonalCaffeineCutoff(decimalHour, schedule)
  );
};

const hasLateCaffeineTimingText = (
  rawTiming: string,
  schedule: CircadianSchedule,
  semanticParsingEnabled: boolean,
): boolean => {
  if (!rawTiming) return false;

  const parsed = parseNutritionText(rawTiming, {
    field: "caffeineTiming",
    enabled: semanticParsingEnabled,
  });
  if (parsed.activeCodes.lateCaffeineText) return true;
  if (hasLateKeywordFallback(rawTiming, parsed)) return true;
  if (parsed.negatedCodes.lateCaffeineText) return false;
  return hasLateClockTiming(rawTiming, schedule);
};

const getItemCaffeineMg = (item: Food): number =>
  (Number(item.caffeine) || 0) * (item.multiplier || 1);

const aggregateCaffeineSources = (
  meals: Record<MealTime, Food[]>,
): CaffeineSourceSummary => {
  const dinnerCaffeinated = (meals.dinner ?? []).some(
    (item) => getItemCaffeineMg(item) >= DINNER_CAFFEINE_THRESHOLD_MG,
  );
  const hasHighAnytimeCaffeine = Object.values(meals)
    .flat()
    .some((item) => getItemCaffeineMg(item) >= ANYTIME_CAFFEINE_THRESHOLD_MG);
  return { dinnerCaffeinated, hasHighAnytimeCaffeine };
};

const resolveCaffeineTimeWindow = (
  input: LateCaffeineInput,
  schedule: CircadianSchedule,
): CaffeineTimeWindow => {
  const timeBindingApplied =
    input.verifiedTime?.timeBindingApplied ?? input.timeBindingApplied ?? true;
  if (!timeBindingApplied || !isValidDateInstance(input.now)) {
    return { isToday: false, isPastCutoff: false };
  }

  const effectiveTimezone = input.verifiedTime?.timezone ?? input.timezone;
  const clock = getClockPartsInTimezone(input.now, effectiveTimezone);
  const isToday = input.targetDateIso.slice(0, 10) === clock.dateIso;
  if (!isToday) {
    return { isToday: false, isPastCutoff: false };
  }
  return {
    isToday: true,
    isPastCutoff: isHourPastPersonalCaffeineCutoff(
      clock.hour + clock.minute / 60,
      schedule,
    ),
  };
};

const resolveCaffeineSchedule = (input: LateCaffeineInput): CircadianSchedule =>
  input.circadianSchedule ??
  input.verifiedTime?.circadianSchedule ??
  resolveCircadianSchedule({
    timezone: input.verifiedTime?.timezone ?? input.timezone ?? null,
  });

const resolveRawCaffeineTiming = (input: LateCaffeineInput): string =>
  (input.dayEntry?.executionLog?.caffeineTiming ?? "").trim().toLowerCase();

const isLateHighCaffeineWindow = ({
  input,
  tags,
  schedule,
}: {
  input: LateCaffeineInput;
  tags: readonly string[];
  schedule: CircadianSchedule;
}): boolean => {
  if (!tags.includes("poor_sleep")) return false;
  const sources = aggregateCaffeineSources(input.meals);
  if (!sources.hasHighAnytimeCaffeine) return false;
  const timeWindow = resolveCaffeineTimeWindow(input, schedule);
  return timeWindow.isToday && timeWindow.isPastCutoff;
};

export const detectLateCaffeine = (input: LateCaffeineInput): boolean => {
  const tags = input.dayEntry?.executionLog?.stateTags ?? [];
  if (tags.includes("late_caffeine")) return true;

  const schedule = resolveCaffeineSchedule(input);
  const rawTiming = resolveRawCaffeineTiming(input);
  if (
    hasLateCaffeineTimingText(
      rawTiming,
      schedule,
      input.semanticParsingEnabled ?? true,
    )
  ) {
    return true;
  }

  const sources = aggregateCaffeineSources(input.meals);
  if (sources.dinnerCaffeinated) return true;
  return isLateHighCaffeineWindow({ input, tags, schedule });
};
