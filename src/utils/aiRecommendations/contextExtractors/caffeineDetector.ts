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

const parseExplicitClockHour = (rawTiming: string): number | null => {
  const hourMatch = rawTiming.match(CLOCK_HOUR_RE);
  if (!hourMatch) return null;

  let hour = Number(hourMatch[1]);
  const minute = hourMatch[2] ? Number(hourMatch[2]) : 0;
  const isPm = PM_MARKER_RE.test(rawTiming);
  const isAm = AM_MARKER_RE.test(rawTiming);

  if (isPm && hour >= 1 && hour <= 11) {
    hour += 12;
  } else if (isAm && hour === 12) {
    hour = 0;
  } else if (!isAm && !isPm && hour >= 1 && hour <= 11 && rawTiming.includes("after")) {
    hour += 12;
  }

  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  return hour + minute / 60;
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
  if (
    parsed.fallbackUsed &&
    LATE_KEYWORD_RE.test(rawTiming) &&
    !NEGATION_RE.test(rawTiming)
  ) {
    return true;
  }
  if (parsed.negatedCodes.lateCaffeineText) return false;

  const decimalHour = parseExplicitClockHour(rawTiming);
  return decimalHour !== null && isHourPastPersonalCaffeineCutoff(decimalHour, schedule);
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

export const detectLateCaffeine = (input: LateCaffeineInput): boolean => {
  const tags = input.dayEntry?.executionLog?.stateTags ?? [];
  if (tags.includes("late_caffeine")) return true;

  const schedule =
    input.circadianSchedule ??
    input.verifiedTime?.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: input.verifiedTime?.timezone ?? input.timezone ?? null,
    });

  const rawTiming = (input.dayEntry?.executionLog?.caffeineTiming ?? "")
    .trim()
    .toLowerCase();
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

  const timeWindow = resolveCaffeineTimeWindow(input, schedule);
  return (
    timeWindow.isToday &&
    timeWindow.isPastCutoff &&
    sources.hasHighAnytimeCaffeine &&
    tags.includes("poor_sleep")
  );
};
