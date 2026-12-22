import type {
  CorePhysiologyProfile,
  DayScheduleEntry,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import { classifySportType } from "@/src/utils/nutritionSystem/micronutrientAnalysis";
import {
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "@/src/utils/nutritionSystem/energyExpenditure";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem/activeTargets";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import { TIMING_AND_PACING_THRESHOLDS } from "./contracts";
import {
  evaluateRelativeDayPosition,
  isHourPastPersonalCaffeineCutoff,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
  type CircadianSchedule,
} from "./circadianProfile";
import type {
  AdvisorTimeBasis,
  AdvisorTimeOfDay,
  BudgetState,
  ClinicalConditionFlags,
  LocalizedTextRef,
  MealPacingStatus,
  MealSpacingPattern,
  MealTimelineEntry,
  MealTimelineSummary,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "./types";

/**
 * Extracts normalized ISO-8601 UTC offset (e.g. "+00:00", "+02:00", "-05:00")
 * when explicitly present on a timestamp string; returns null for naive local strings.
 */
export const extractIsoTimezoneOffset = (
  isoString: string | null | undefined,
): string | null => {
  if (typeof isoString !== "string") return null;
  const trimmed = isoString.trim();
  if (!trimmed) return null;
  if (/[zZ]$/.test(trimmed)) return "+00:00";
  const match = trimmed.match(/([+-])(\d{2}):?(\d{2})$/);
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
  const detectedTimezoneOffsets = Array.from(offsets).sort();
  return {
    timezoneShiftDetected: detectedTimezoneOffsets.length > 1,
    detectedTimezoneOffsets,
  };
};

const isValidDateInstance = (d: Date | null | undefined): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime());

export const isValidIanaTimezone = (tz: string | null | undefined): tz is string => {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
};

export const getClockPartsInTimezone = (
  date: Date,
  timezone?: string | null,
): { dateIso: string; hour: number; minute: number; hhmm: string } => {
  if (timezone && isValidIanaTimezone(timezone)) {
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
      const getPart = (type: string) =>
        parts.find((p) => p.type === type)?.value ?? "";
      const y = getPart("year");
      const m = getPart("month");
      const d = getPart("day");
      const rawH = Number(getPart("hour"));
      const hour = Number.isFinite(rawH) ? rawH % 24 : date.getHours();
      const rawMin = Number(getPart("minute"));
      const minute = Number.isFinite(rawMin) ? rawMin : date.getMinutes();
      const hh = String(hour).padStart(2, "0");
      const mm = String(minute).padStart(2, "0");
      return {
        dateIso: y && m && d ? `${y}-${m}-${d}` : formatLocalDateKey(date),
        hour,
        minute,
        hhmm: `${hh}:${mm}`,
      };
    } catch {
      // Fall through to host local clock
    }
  }
  const hour = date.getHours();
  const minute = date.getMinutes();
  return {
    dateIso: formatLocalDateKey(date),
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
};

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

export const resolveVerifiedTimeContext = (params: {
  targetDateIso: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  usualWakeTime?: string | null;
  usualBedtime?: string | null;
  scheduleNotesText?: string | null;
  nightShift?: boolean;
  circadianSchedule?: CircadianSchedule | null;
}): VerifiedTimeResolution => {
  const {
    targetDateIso,
    now,
    timezone,
    timeVerified,
    usualWakeTime,
    usualBedtime,
    scheduleNotesText,
    nightShift,
    circadianSchedule: providedSchedule,
  } = params;

  if (timeVerified === false || !isValidDateInstance(now)) {
    return {
      timeBindingApplied: false,
      timeBasis: "time_unverified",
      timeOfDayPhase: "unverified",
      timeOfDay: "unverified",
      localTime: null,
      timezone: isValidIanaTimezone(timezone) ? timezone.trim() : null,
      localHour: null,
      circadianSchedule: null,
      hoursUntilBedtime: null,
    };
  }

  // If timezone was explicitly passed as null, empty, or an invalid IANA zone -> unverified
  if (timezone !== undefined) {
    if (!isValidIanaTimezone(timezone)) {
      return {
        timeBindingApplied: false,
        timeBasis: "time_unverified",
        timeOfDayPhase: "unverified",
        timeOfDay: "unverified",
        localTime: null,
        timezone: null,
        localHour: null,
        circadianSchedule: null,
        hoursUntilBedtime: null,
      };
    }
  }

  const resolvedTz =
    timezone !== undefined
      ? timezone.trim()
      : (typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
          : null);
  const timeBasis: AdvisorTimeBasis =
    timezone !== undefined ? "explicit_timezone" : "local_clock";

  const resolvedSchedule =
    providedSchedule ??
    resolveCircadianSchedule({
      timezone: resolvedTz,
      usualWakeTime,
      usualBedtime,
      scheduleNotesText,
      nightShift,
    });

  const clock = getClockPartsInTimezone(now, resolvedTz);
  const cleanDate = targetDateIso.slice(0, 10);
  if (cleanDate !== clock.dateIso) {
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

  const decimalHour = clock.hour + clock.minute / 60;
  const relPos = evaluateRelativeDayPosition(decimalHour, resolvedSchedule);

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

export const deriveMealTimingSignals = (params: {
  meals: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  now?: Date | null;
  timezone?: string | null;
  timeBindingApplied: boolean;
}): { firstMealLocalTime: string | null; hoursSinceLastMeal: number | null } => {
  const { meals, mealTimestamps, now, timezone, timeBindingApplied } = params;
  if (!timeBindingApplied || !isValidDateInstance(now)) {
    return { firstMealLocalTime: null, hoursSinceLastMeal: null };
  }

  const timestampsMs: number[] = [];
  for (const [slot, items] of Object.entries(meals) as [MealTime, Food[]][]) {
    if (slot === "supplements" || !Array.isArray(items) || items.length === 0) {
      continue;
    }
    const slotTs = mealTimestamps?.[slot];
    if (slotTs) {
      const parsed = Date.parse(slotTs);
      if (Number.isFinite(parsed)) timestampsMs.push(parsed);
    }
    for (const item of items) {
      const effectiveTs = item.consumedAt ?? item.loggedAt;
      if (effectiveTs) {
        const parsed = Date.parse(effectiveTs);
        if (Number.isFinite(parsed)) timestampsMs.push(parsed);
      }
    }
  }

  if (timestampsMs.length === 0) {
    return { firstMealLocalTime: null, hoursSinceLastMeal: null };
  }

  timestampsMs.sort((a, b) => a - b);
  const earliest = new Date(timestampsMs[0]);
  const latestMs = timestampsMs[timestampsMs.length - 1];
  const diffHours = (now.getTime() - latestMs) / (1000 * 60 * 60);
  const hoursSinceLastMeal =
    diffHours >= -0.05 && diffHours <= TIMING_AND_PACING_THRESHOLDS.maxValidSpacingHours
      ? Math.max(0, Math.round(diffHours * 10) / 10)
      : null;

  const firstClock = getClockPartsInTimezone(earliest, timezone);
  return {
    firstMealLocalTime: firstClock.hhmm,
    hoursSinceLastMeal,
  };
};

export const deriveBudgetState = (
  caloriesTarget: number,
  caloriesConsumed: number,
  goal: "cut" | "bulk" | "maintain",
  targetsConfigured = true,
): { remainingBudgetRatio: number | null; budgetState: BudgetState } => {
  if (
    !targetsConfigured ||
    !Number.isFinite(caloriesTarget) ||
    caloriesTarget <= 0 ||
    !Number.isFinite(caloriesConsumed)
  ) {
    return { remainingBudgetRatio: null, budgetState: "unconfigured" };
  }
  const safeTarget = Math.max(1, caloriesTarget);
  const ratio =
    Math.round(((caloriesTarget - caloriesConsumed) / safeTarget) * 100) / 100;
  const over = caloriesConsumed - caloriesTarget;
  const isOver =
    over >= TIMING_AND_PACING_THRESHOLDS.overBudgetBufferKcal ||
    (goal !== "bulk" && over > 0);
  const budgetState: BudgetState = isOver
    ? "over_budget"
    : ratio <= TIMING_AND_PACING_THRESHOLDS.nearLimitRemainingRatio
      ? "near_limit"
      : "within_budget";
  return { remainingBudgetRatio: ratio, budgetState };
};

export const resolveEvaluationScope = (params: {
  loggedMealsCount: number;
  timeOfDayPhase: TimeOfDayPhase;
  timeBindingApplied: boolean;
  configuredMealsPerDay?: number;
}): "day_plan" | "partial_day" | "full_day" => {
  const {
    loggedMealsCount,
    timeOfDayPhase,
    timeBindingApplied,
    configuredMealsPerDay,
  } = params;

  if (loggedMealsCount <= 0) return "day_plan";
  // A single logged meal must always remain partial_day (never emit final_day verdict).
  if (loggedMealsCount === 1) return "partial_day";

  const fullDayMealThreshold = Math.max(
    3,
    typeof configuredMealsPerDay === "number" && configuredMealsPerDay > 0
      ? Math.round(configuredMealsPerDay)
      : 3,
  );

  if (timeOfDayPhase === "past_day") return "full_day";
  if (loggedMealsCount >= fullDayMealThreshold) return "full_day";
  if (!timeBindingApplied) return "partial_day";
  if (timeOfDayPhase === "evening" || timeOfDayPhase === "night") {
    return "full_day";
  }
  return "partial_day";
};

export const computeRemainingDayFraction = (params: {
  timeBindingApplied: boolean;
  timeOfDayPhase: TimeOfDayPhase;
  localTime: string | null;
  timezone?: string | null;
  circadianSchedule?: CircadianSchedule | null;
}): number | null => {
  const {
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone,
    circadianSchedule,
  } = params;
  if (timeOfDayPhase === "past_day") return 0;
  if (!timeBindingApplied || !localTime) return null;
  const decimalHour = parseHHMMToDecimalHour(localTime);
  if (decimalHour === null) return null;
  const schedule =
    circadianSchedule ?? resolveCircadianSchedule({ timezone: timezone ?? null });
  return evaluateRelativeDayPosition(decimalHour, schedule).remainingDayFraction;
};

export interface RawTimelineSlotInput {
  mealTime: MealTime;
  mealId?: string | null;
  loggedAt?: string | null;
  rawTimestamps?: (string | null | undefined)[];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  timestampIso: string | null;
  timestampMs: number | null;
}

const CANONICAL_SLOT_ORDER: Record<string, number> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
  meal_4: 3,
  meal_5: 4,
  meal_6: 5,
  snack: 6,
  quick_meal: 7,
  pre_workout: 8,
  post_workout: 9,
  drink: 10,
  supplements: 11,
};

export const buildMealTimeline = (params: {
  slots: RawTimelineSlotInput[];
  timeBindingApplied: boolean;
  timeOfDayPhase: TimeOfDayPhase;
  localTime: string | null;
  timezone: string | null;
  caloriesTarget: number;
  targetsConfigured: boolean;
  budgetState: BudgetState;
  remainingBudgetRatio: number | null;
  lateNightCaveatActive: boolean;
  circadianSchedule?: CircadianSchedule | null;
  nightShift?: boolean;
}): MealTimelineSummary => {
  const {
    slots,
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone,
    caloriesTarget,
    targetsConfigured,
    budgetState,
    remainingBudgetRatio,
    lateNightCaveatActive,
    circadianSchedule: providedSchedule,
    nightShift = false,
  } = params;

  const effectiveSchedule =
    providedSchedule ?? resolveCircadianSchedule({ timezone, nightShift });

  const remainingDayFraction = computeRemainingDayFraction({
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone,
    circadianSchedule: effectiveSchedule,
  });

  const localDecimalHour = localTime ? parseHHMMToDecimalHour(localTime) : null;
  const hoursUntilBed =
    timeBindingApplied && localDecimalHour !== null && !nightShift
      ? evaluateRelativeDayPosition(localDecimalHour, effectiveSchedule)
          .hoursUntilBedtime
      : null;

  if (slots.length === 0) {
    const remainingPct =
      remainingDayFraction !== null ? Math.round(remainingDayFraction * 100) : null;
    const sequenceFactRef: LocalizedTextRef =
      timeBindingApplied && localTime && remainingPct !== null
        ? {
            key: "aiRecommendation.sequence.noMealsTime",
            params: { localTime, remainingPct },
          }
        : {
            key: "aiRecommendation.sequence.noMealsUnverified",
          };
    return {
      entries: [],
      mealTimestampsLocal: [],
      mealSpacingHours: [],
      lastMealSpacingHours: null,
      maxGapHours: null,
      minGapHours: null,
      spacingPattern: "none",
      pacingStatus: "unlogged",
      cumulativeCaloriesSoFar: 0,
      cumulativeMacrosSoFar: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      remainingDayFraction,
      consumedBudgetPct: targetsConfigured && caloriesTarget > 0 ? 0 : null,
      hasVerifiedMealTimestamps: false,
      timezoneShiftDetected: false,
      detectedTimezoneOffsets: [],
      dayFitAdjusted: false,
      dayFitDelta: 0,
      sequenceFactRef,
    };
  }

  const allRawTimestamps: (string | null | undefined)[] = [];
  for (const s of slots) {
    if (s.timestampIso) allRawTimestamps.push(s.timestampIso);
    if (s.loggedAt) allRawTimestamps.push(s.loggedAt);
    if (Array.isArray(s.rawTimestamps)) {
      allRawTimestamps.push(...s.rawTimestamps);
    }
  }
  const { timezoneShiftDetected, detectedTimezoneOffsets } =
    detectTimezoneShifts(allRawTimestamps);

  const allSlotsHaveTimestamps = slots.every(
    (s) => s.timestampMs !== null && Number.isFinite(s.timestampMs),
  );
  const hasVerifiedMealTimestamps = timeBindingApplied && allSlotsHaveTimestamps;

  // Deterministic sort: normalized UTC epoch ms -> ISO string -> mealId -> canonical slot order -> calories
  const sorted = [...slots].sort((a, b) => {
    const aHas = a.timestampMs !== null && Number.isFinite(a.timestampMs);
    const bHas = b.timestampMs !== null && Number.isFinite(b.timestampMs);
    if (aHas && bHas && a.timestampMs !== b.timestampMs) {
      return (a.timestampMs as number) - (b.timestampMs as number);
    }
    if (aHas !== bHas) return aHas ? -1 : 1;
    const aIso = a.timestampIso ?? a.loggedAt ?? "";
    const bIso = b.timestampIso ?? b.loggedAt ?? "";
    if (aIso && bIso && aIso !== bIso) return aIso.localeCompare(bIso);
    const aId = a.mealId ?? "";
    const bId = b.mealId ?? "";
    if (aId && bId && aId !== bId) return aId.localeCompare(bId);
    const slotDiff =
      (CANONICAL_SLOT_ORDER[a.mealTime] ?? 99) -
      (CANONICAL_SLOT_ORDER[b.mealTime] ?? 99);
    if (slotDiff !== 0) return slotDiff;
    return Math.round(a.calories) - Math.round(b.calories);
  });

  const entries: MealTimelineEntry[] = [];
  const mealTimestampsLocal: string[] = [];
  const mealSpacingHours: number[] = [];

  let cumCalories = 0;
  let cumProtein = 0;
  let cumCarbs = 0;
  let cumFat = 0;
  let prevMs: number | null = null;

  sorted.forEach((slot, idx) => {
    const hasTs = slot.timestampMs !== null && Number.isFinite(slot.timestampMs);
    const tsVerified = timeBindingApplied && hasTs;
    const timestampLocal = tsVerified
      ? getClockPartsInTimezone(new Date(slot.timestampMs as number), timezone).hhmm
      : null;

    if (timestampLocal) {
      mealTimestampsLocal.push(timestampLocal);
    }

    let gapFromPreviousHours: number | null = null;
    if (tsVerified && prevMs !== null) {
      // Epoch-ms delta stays accurate across DST spring-forward/fall-back & midnight wraps
      const rawGap = ((slot.timestampMs as number) - prevMs) / (1000 * 60 * 60);
      if (rawGap >= 0 && rawGap <= TIMING_AND_PACING_THRESHOLDS.maxValidSpacingHours) {
        gapFromPreviousHours = Math.round(rawGap * 10) / 10;
        mealSpacingHours.push(gapFromPreviousHours);
      }
    }
    prevMs = tsVerified ? (slot.timestampMs as number) : null;

    cumCalories += Math.round(slot.calories);
    cumProtein += Math.round(slot.protein);
    cumCarbs += Math.round(slot.carbs);
    cumFat += Math.round(slot.fat);

    entries.push({
      mealSequenceIndex: idx + 1,
      mealTime: slot.mealTime,
      mealId: slot.mealId ?? null,
      loggedAt: slot.loggedAt ?? slot.timestampIso ?? null,
      timestampIso: slot.timestampIso,
      timestampLocal,
      timestampVerified: tsVerified,
      gapFromPreviousHours,
      calories: Math.round(slot.calories),
      protein: Math.round(slot.protein),
      carbs: Math.round(slot.carbs),
      fat: Math.round(slot.fat),
      cumulativeCaloriesSoFar: cumCalories,
      cumulativeMacrosSoFar: {
        calories: cumCalories,
        protein: cumProtein,
        carbs: cumCarbs,
        fat: cumFat,
      },
    });
  });

  const lastMealSpacingHours =
    mealSpacingHours.length > 0
      ? mealSpacingHours[mealSpacingHours.length - 1]
      : null;
  const maxGapHours =
    mealSpacingHours.length > 0 ? Math.max(...mealSpacingHours) : null;
  const minGapHours =
    mealSpacingHours.length > 0 ? Math.min(...mealSpacingHours) : null;

  let spacingPattern: MealSpacingPattern = "balanced";
  if (entries.length === 1) {
    spacingPattern = hasVerifiedMealTimestamps ? "single_meal" : "unverified";
  } else if (!hasVerifiedMealTimestamps && mealSpacingHours.length === 0) {
    spacingPattern = "unverified";
  } else if (
    minGapHours !== null &&
    minGapHours <= TIMING_AND_PACING_THRESHOLDS.clusteredGapHours
  ) {
    spacingPattern = "clustered";
  } else if (
    maxGapHours !== null &&
    maxGapHours >= TIMING_AND_PACING_THRESHOLDS.longGapHours
  ) {
    spacingPattern = "long_gap";
  } else {
    spacingPattern = "balanced";
  }

  const consumedBudgetPct =
    targetsConfigured && caloriesTarget > 0
      ? Math.round((cumCalories / caloriesTarget) * 100)
      : null;

  const isEveningOrLate =
    timeOfDayPhase === "evening" || timeOfDayPhase === "night";
  const lastEntry = entries[entries.length - 1];
  const lastMealHeavy =
    lastEntry.calories >=
      Math.max(
        TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
        (caloriesTarget || 2000) * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
      ) || lastEntry.fat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams;

  let pacingStatus: MealPacingStatus = "on_pace";
  if (budgetState === "over_budget") {
    pacingStatus = "over_budget";
  } else if (!timeBindingApplied || remainingDayFraction === null) {
    pacingStatus = "unverified";
  } else if (targetsConfigured && consumedBudgetPct !== null) {
    const lowRatio =
      remainingBudgetRatio !== null &&
      remainingBudgetRatio <= TIMING_AND_PACING_THRESHOLDS.lateLowBudgetRemainingRatio;
    if (
      !nightShift &&
      ((isEveningOrLate &&
        consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.lateLowBudgetConsumedPct) ||
        (lateNightCaveatActive && lowRatio) ||
        (isEveningOrLate && lastMealHeavy && lowRatio))
    ) {
      pacingStatus = "late_low_budget";
    } else if (
      !nightShift &&
      remainingDayFraction >=
        TIMING_AND_PACING_THRESHOLDS.frontLoadedRemainingDayFraction &&
      consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.frontLoadedConsumedBudgetPct
    ) {
      pacingStatus = "front_loaded";
    } else if (
      (entries.length === 1 ||
        remainingDayFraction >=
          TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction) &&
      consumedBudgetPct <= TIMING_AND_PACING_THRESHOLDS.earlyLightConsumedBudgetPct
    ) {
      pacingStatus = "early_light";
    } else {
      pacingStatus = "on_pace";
    }
  } else {
    pacingStatus =
      entries.length === 1 &&
      remainingDayFraction >=
        TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction
        ? "early_light"
        : "on_pace";
  }

  // Build deterministic concrete sequence/time citation
  const count = entries.length;
  const remainingPct =
    remainingDayFraction !== null ? Math.round(remainingDayFraction * 100) : null;
  let sequenceFactRef: LocalizedTextRef;
  if (!hasVerifiedMealTimestamps || !timeBindingApplied || !lastEntry.timestampLocal) {
    sequenceFactRef = {
      key: "aiRecommendation.sequence.unverifiedTimestamps",
      params: { count },
    };
  } else if (count === 1) {
    sequenceFactRef =
      targetsConfigured && consumedBudgetPct !== null && remainingPct !== null
        ? {
            key: "aiRecommendation.sequence.singleMealVerified",
            params: {
              timestamp: lastEntry.timestampLocal,
              consumedPct: consumedBudgetPct,
              remainingPct,
            },
          }
        : {
            key: "aiRecommendation.sequence.singleMealQualitative",
            params: {
              timestamp: lastEntry.timestampLocal,
              remainingPct: remainingPct ?? 0,
            },
          };
  } else if (lastEntry.gapFromPreviousHours !== null) {
    if (
      !nightShift &&
      targetsConfigured &&
      consumedBudgetPct !== null &&
      remainingDayFraction !== null &&
      remainingDayFraction >=
        TIMING_AND_PACING_THRESHOLDS.frontLoadedRemainingDayFraction &&
      consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.frontLoadedConsumedBudgetPct
    ) {
      sequenceFactRef = {
        key: "aiRecommendation.sequence.multiMealFrontLoaded",
        params: {
          index: lastEntry.mealSequenceIndex,
          count,
          timestamp: lastEntry.timestampLocal,
          gap: lastEntry.gapFromPreviousHours,
          consumedPct: consumedBudgetPct,
          hoursUntilBed: hoursUntilBed ?? 0,
          bedtime: effectiveSchedule.bedLocalTime,
          eveningStart: effectiveSchedule.eveningStartLocalTime,
        },
      };
    } else if (targetsConfigured && consumedBudgetPct !== null) {
      sequenceFactRef = {
        key: "aiRecommendation.sequence.multiMealVerified",
        params: {
          index: lastEntry.mealSequenceIndex,
          count,
          timestamp: lastEntry.timestampLocal,
          gap: lastEntry.gapFromPreviousHours,
          consumedPct: consumedBudgetPct,
        },
      };
    } else {
      sequenceFactRef = {
        key: "aiRecommendation.sequence.multiMealQualitative",
        params: {
          index: lastEntry.mealSequenceIndex,
          count,
          timestamp: lastEntry.timestampLocal,
          gap: lastEntry.gapFromPreviousHours,
        },
      };
    }
  } else {
    sequenceFactRef = {
      key: "aiRecommendation.sequence.unverifiedTimestamps",
      params: { count },
    };
  }

  return {
    entries,
    mealTimestampsLocal,
    mealSpacingHours,
    lastMealSpacingHours,
    maxGapHours,
    minGapHours,
    spacingPattern,
    pacingStatus,
    cumulativeCaloriesSoFar: cumCalories,
    cumulativeMacrosSoFar: {
      calories: cumCalories,
      protein: cumProtein,
      carbs: cumCarbs,
      fat: cumFat,
    },
    remainingDayFraction,
    consumedBudgetPct,
    hasVerifiedMealTimestamps,
    timezoneShiftDetected,
    detectedTimezoneOffsets,
    dayFitAdjusted: false,
    dayFitDelta: 0,
    sequenceFactRef,
  };
};

/**
 * Extracts clinical and lab context from user's healthConditions, medications, and labResults
 * (supports both English and Arabic free-text terms).
 */
export const extractClinicalFlags = (
  profile: Pick<
    CorePhysiologyProfile,
    "healthConditions" | "medications" | "labResults" | "physiologicalStatus"
  > & { allergies?: string[]; religiousDietaryRules?: string[] },
  semanticParsingEnabled = true,
): ClinicalConditionFlags => {
  const combinedRaw = [
    profile.healthConditions ?? "",
    profile.medications ?? "",
    profile.labResults ?? "",
  ]
    .filter(Boolean)
    .join(" . ");

  const parsed = parseNutritionText(combinedRaw, {
    field: "healthConditions",
    enabled: semanticParsingEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
  });
  const active = parsed.activeCodes;

  // Deterministic raw-keyword fallback ONLY when semantic flag is disabled
  const combinedLower = combinedRaw.toLowerCase();
  const fallbackMatch = (re: RegExp): boolean =>
    !semanticParsingEnabled && re.test(combinedLower);

  const hasFlag = (code: string, fallbackRe: RegExp): boolean =>
    semanticParsingEnabled ? Boolean(active[code]) : fallbackMatch(fallbackRe);

  const diabetesOrInsulinResistance = hasFlag(
    "diabetesOrInsulinResistance",
    /(diabet|prediabet|insulin resistance|hba1c|a1c|glucose|metformin|glucophage|insulin|سكري|مقاومة.?انسولين|تراكمي|جلوكوز)/,
  );
  const hypertension = hasFlag(
    "hypertension",
    /(hypertens|high blood pressure|blood pressure|\bbp\b|amlodipine|lisinopril|losartan|ضغط)/,
  );
  const dyslipidemia = hasFlag(
    "dyslipidemia",
    /(cholesterol|\bldl\b|triglycerid|hyperlipid|dyslipid|statin|كوليسترول|دهون.?ثلاثية)/,
  );
  const anemiaOrLowIron = hasFlag(
    "anemiaOrLowIron",
    /(anemia|anaemia|iron defic|low iron|ferritin|hemoglobin|أنيميا|فقر.?دم|نقص.?حديد)/,
  );
  const kidneyCaution = hasFlag(
    "kidneyCaution",
    /(kidney disease|renal|\bckd\b|creatinine|egfr|nephro|فشل.?كلوي|مرض.?الكلى|قصور.?كلوي)/,
  );
  const kidneyStones = hasFlag(
    "kidneyStones",
    /(kidney stone|renal stone|nephrolith|oxalate|حصوة|حصوات|حصى.?الكلى)/,
  );
  const gout = hasFlag("gout", /(gout|uric acid|hyperuric|نقرس|حمض.?اليوريك)/);
  const thyroid = hasFlag(
    "thyroid",
    /(thyroid|hypothyroid|hyperthyroid|hashimoto|\btsh\b|levothyroxine|غدة.?درقية|ثايروكسين)/,
  );
  const celiac =
    (profile.allergies ?? []).some((a) => /gluten|wheat|celiac/i.test(a)) ||
    hasFlag(
      "celiac",
      /(celiac|coeliac|gluten intolerance|gluten allergy|gluten-?free|سيلياك|جلوتين)/,
    ) ||
    (semanticParsingEnabled && Boolean(active.allergy_gluten));
  const lactoseIntolerance =
    (profile.allergies ?? []).some((a) => /dairy|milk|lactose/i.test(a)) ||
    hasFlag(
      "lactoseIntolerance",
      /(lactose|milk intolerance|dairy intolerance|لاكتوز|حساسية.?الحليب)/,
    ) ||
    (semanticParsingEnabled && Boolean(active.allergy_dairy));
  const giRefluxOrIbs = hasFlag(
    "giRefluxOrIbs",
    /(gerd|reflux|acid reflux|gastritis|ulcer|\bibs\b|bloating|constipation|diarrhea|ارتجاع|حموضة|قولون|انتفاخ)/,
  );
  const fattyLiver = hasFlag(
    "fattyLiver",
    /(fatty liver|nafld|masld|nash|steatosis|دهون.?الكبد|كبد.?دهني)/,
  );
  const osteoporosis = hasFlag(
    "osteoporosis",
    /(osteoporos|osteopen|low bone density|هشاشة.?العظام)/,
  );
  const migraine = hasFlag(
    "migraine",
    /(migraine|chronic headache|شقيقة|صداع.?نصفي)/,
  );
  const heartFailure = hasFlag(
    "heartFailure",
    /(heart failure|\bchf\b|edema|oedema|fluid retention|قصور.?القلب|احتباس.?السوائل)/,
  );
  const gallbladderCare = hasFlag(
    "gallbladderCare",
    /(gallstone|gallbladder|cholecyst|مرارة)/,
  );
  const pcos = hasFlag("pcos", /(pcos|polycystic|تكيس)/);
  const vitaminDLow = hasFlag(
    "vitaminDLow",
    /(vitamin d|vit d|25-oh|فيتامين.?د)/,
  );
  const glp1Medication = hasFlag(
    "glp1Medication",
    /(ozempic|wegovy|mounjaro|zepbound|saxenda|semaglutide|tirzepatide|glp-?1|أوزمبيك|مونجارو)/,
  );
  const warfarinOrAnticoagulant = hasFlag(
    "warfarinOrAnticoagulant",
    /(warfarin|coumadin|marevan|وارفارين|كومادين)/,
  );
  const corticosteroids = hasFlag(
    "corticosteroids",
    /(prednisone|prednisolone|cortisone|dexamethasone|steroid|كورتيزون|ستيرويد)/,
  );
  const ppiOrMetforminB12 = hasFlag(
    "ppiOrMetforminB12",
    /(omeprazole|pantoprazole|esomeprazole|nexium|\bppi\b|metformin|glucophage|أوميبرازول|ميتفورمين)/,
  );
  const grapefruitSensitiveMed = hasFlag(
    "grapefruitSensitiveMed",
    /(atorvastatin|simvastatin|lipitor|nifedipine|amlodipine|أتورفاستاتين|أملوديبين)/,
  );
  const antibiotics = hasFlag(
    "antibiotics",
    /(antibiotic|amoxicillin|azithromycin|ciprofloxacin|doxycycline|مضاد.?حيوي)/,
  );

  const hasAnyClinicalNote =
    profile.physiologicalStatus === "medical_condition" ||
    combinedRaw.trim().length > 0;

  return {
    diabetesOrInsulinResistance,
    hypertension,
    dyslipidemia,
    anemiaOrLowIron,
    kidneyCaution,
    kidneyStones,
    gout,
    thyroid,
    giRefluxOrIbs,
    celiac,
    lactoseIntolerance,
    fattyLiver,
    osteoporosis,
    migraine,
    heartFailure,
    gallbladderCare,
    pcos,
    vitaminDLow,
    glp1Medication,
    warfarinOrAnticoagulant,
    corticosteroids,
    ppiOrMetforminB12,
    grapefruitSensitiveMed,
    antibiotics,
    hasAnyClinicalNote,
  };
};

export const resolveSportContext = (
  state: NutritionSystemState,
  dayEntry: DayScheduleEntry | undefined,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  const { profile, systemTier } = state;

  if (systemTier === "standard") {
    const active =
      profile.standardActivityLevel === "moderate" ||
      profile.standardActivityLevel === "very" ||
      profile.standardActivityLevel === "extra";
    const exertionTier =
      profile.standardActivityLevel === "extra"
        ? "high"
        : profile.standardActivityLevel === "very" ||
            profile.standardActivityLevel === "moderate"
          ? "moderate"
          : profile.standardActivityLevel === "light"
            ? "light"
            : "rest";
    return {
      hasTrainingToday: active,
      discipline: active ? "mixed" : "none",
      sportLabel: null,
      targetMuscles: null,
      exertionTier,
      workoutTiming: active ? "afternoon" : "none",
      durationMinutes: active ? 45 : 0,
      setsCount: 0,
      steps: profile.standardActivityLevel === "sedentary" ? 3500 : 7500,
      walkingMinutes: 20,
      adherenceStatus: "as_planned",
      dailySweatMinutes,
    };
  }

  if (systemTier === "recommended" || !dayEntry) {
    const active = Boolean(profile.doesExercise);
    const discipline = active ? (profile.exerciseType ?? "mixed") : "none";
    const exertionTier = !active
      ? "rest"
      : profile.exerciseIntensity === "heavy" ||
          profile.exerciseIntensity === "very_heavy"
        ? "high"
        : "moderate";
    return {
      hasTrainingToday: active,
      discipline,
      sportLabel: active ? profile.exerciseType : null,
      targetMuscles: null,
      exertionTier,
      workoutTiming: active ? "afternoon" : "none",
      durationMinutes: active
        ? profile.exerciseIntensity === "very_heavy"
          ? 75
          : profile.exerciseIntensity === "heavy"
            ? 60
            : profile.exerciseIntensity === "moderate"
              ? 45
              : 25
        : 0,
      setsCount: 0,
      steps: profile.dailyWorkLevel === "heavy_physical" ? 11000 : 6500,
      walkingMinutes: 25,
      adherenceStatus: "as_planned",
      dailySweatMinutes,
    };
  }

  const plannedTier = resolveEffectiveExertionTier(dayEntry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const adherenceStatus = dayEntry.executionLog?.adherenceStatus ?? "as_planned";
  const tierHasTraining =
    Boolean(dayEntry.hasTraining) ||
    plannedTier === "moderate" ||
    plannedTier === "high";
  const hasTrainingToday = tierHasTraining && adherenceStatus !== "missed";

  const classified = classifySportType(
    dayEntry.sportType,
    state.semanticParsingEnabled !== false,
  );
  const discipline = !hasTrainingToday
    ? "none"
    : classified ?? (profile.doesExercise ? profile.exerciseType : "mixed");

  const durationMinutes = hasTrainingToday
    ? typeof dayEntry.trainingDurationMinutes === "number" &&
      dayEntry.trainingDurationMinutes > 0
      ? dayEntry.trainingDurationMinutes
      : tierDefaults.defaultTrainMin
    : 0;

  const setsCount = hasTrainingToday
    ? typeof dayEntry.setsCount === "number" && dayEntry.setsCount > 0
      ? dayEntry.setsCount
      : tierDefaults.defaultSets
    : 0;

  const steps =
    typeof dayEntry.nonExerciseSteps === "number" &&
    dayEntry.nonExerciseSteps >= 0
      ? dayEntry.nonExerciseSteps
      : tierDefaults.defaultSteps;

  const walkingMinutes =
    typeof dayEntry.mandatoryWalkingMinutes === "number" &&
    dayEntry.mandatoryWalkingMinutes >= 0
      ? dayEntry.mandatoryWalkingMinutes
      : tierDefaults.defaultWalkMin;

  return {
    hasTrainingToday,
    discipline,
    sportLabel: dayEntry.sportType?.trim() || null,
    targetMuscles: dayEntry.targetMuscles?.trim() || null,
    exertionTier:
      adherenceStatus === "missed" && tierHasTraining ? "rest" : plannedTier,
    workoutTiming: dayEntry.workoutTiming ?? "none",
    durationMinutes,
    setsCount,
    steps,
    walkingMinutes,
    adherenceStatus,
    dailySweatMinutes,
  };
};

export const detectLateCaffeineFromInputs = (
  dayEntry: DayScheduleEntry | undefined,
  meals: Record<MealTime, Food[]>,
  now: Date | null | undefined,
  targetDateIso: string,
  timeBindingApplied = true,
  timezone?: string | null,
  circadianSchedule?: CircadianSchedule | null,
  semanticParsingEnabled = true,
): boolean => {
  const tags = dayEntry?.executionLog?.stateTags ?? [];
  if (tags.includes("late_caffeine")) return true;

  const schedule =
    circadianSchedule ?? resolveCircadianSchedule({ timezone: timezone ?? null });

  const rawTiming = (dayEntry?.executionLog?.caffeineTiming ?? "")
    .trim()
    .toLowerCase();
  if (rawTiming) {
    const parsedCaff = parseNutritionText(rawTiming, {
      field: "caffeineTiming",
      enabled: semanticParsingEnabled,
    });
    if (parsedCaff.activeCodes.lateCaffeineText) {
      return true;
    }
    if (
      parsedCaff.fallbackUsed &&
      /\b(evening|night|late|after dinner)\b|مساء|ليل|متاخر|بليل|بالليل/.test(
        rawTiming,
      ) &&
      !/\b(no|not|never|without)\b|لا|ما|مش|مو/.test(rawTiming)
    ) {
      return true;
    }
    const negatedLate = Boolean(parsedCaff.negatedCodes.lateCaffeineText);
    const hourMatch = rawTiming.match(/\b(\d{1,2})(?::(\d{2}))?\b/);
    if (hourMatch && !negatedLate) {
      let hr = Number(hourMatch[1]);
      const min = hourMatch[2] ? Number(hourMatch[2]) : 0;
      const isPm = /\bpm\b|م|مساء/i.test(rawTiming);
      const isAm = /\bam\b|ص|صباح/i.test(rawTiming);
      if (isPm && hr >= 1 && hr <= 11) hr += 12;
      else if (isAm && hr === 12) hr = 0;
      else if (!isAm && !isPm && hr >= 1 && hr <= 11 && rawTiming.includes("after")) {
        hr += 12;
      }
      if (Number.isFinite(hr) && hr >= 0 && hr <= 23) {
        if (isHourPastPersonalCaffeineCutoff(hr + min / 60, schedule)) {
          return true;
        }
      }
    }
  }

  // Also check if a caffeinated item was logged in dinner or after personal caffeine cutoff
  const dinnerCaffeinated = (meals.dinner ?? []).some(
    (item) => (Number(item.caffeine) || 0) * (item.multiplier || 1) >= 25,
  );
  if (dinnerCaffeinated) return true;

  if (timeBindingApplied && isValidDateInstance(now)) {
    const clock = getClockPartsInTimezone(now, timezone);
    const isToday = targetDateIso.slice(0, 10) === clock.dateIso;
    if (
      isToday &&
      isHourPastPersonalCaffeineCutoff(clock.hour + clock.minute / 60, schedule)
    ) {
      const anyRecentCaffeine = Object.values(meals)
        .flat()
        .some((item) => (Number(item.caffeine) || 0) * (item.multiplier || 1) >= 40);
      if (anyRecentCaffeine && tags.includes("poor_sleep")) return true;
    }
  }

  return false;
};
