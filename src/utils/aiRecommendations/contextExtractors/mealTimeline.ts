import type { Food, MealTime } from "@/src/screens/home/types";
import {
  evaluateRelativeDayPosition,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
  type CircadianSchedule,
} from "../circadianProfile";
import { TIMING_AND_PACING_THRESHOLDS } from "../contracts";
import type {
  BudgetState,
  LocalizedTextRef,
  MealPacingStatus,
  MealSpacingPattern,
  MealTimelineEntry,
  MealTimelineSummary,
  TimeOfDayPhase,
} from "../types";
import {
  computeRemainingDayFraction,
  detectTimezoneShifts,
  getClockPartsInTimezone,
  isValidDateInstance,
  type VerifiedTimeResolution,
} from "./timeContext";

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

const CANONICAL_SLOT_ORDER: Readonly<Record<string, number>> = {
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

const MS_PER_HOUR = 1000 * 60 * 60;

const parseValidMs = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

const collectMealTimestampsMs = (
  meals: Record<MealTime, Food[]>,
  mealTimestamps?: Partial<Record<MealTime, string>>,
): number[] => {
  const result: number[] = [];
  for (const [slot, items] of Object.entries(meals) as [MealTime, Food[]][]) {
    if (slot === "supplements" || !Array.isArray(items) || items.length === 0) {
      continue;
    }
    const slotMs = parseValidMs(mealTimestamps?.[slot]);
    if (slotMs !== null) result.push(slotMs);
    for (const item of items) {
      const itemMs = parseValidMs(item.consumedAt ?? item.loggedAt);
      if (itemMs !== null) result.push(itemMs);
    }
  }
  return result;
};

export const deriveMealTimingSignals = (params: {
  meals: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  now?: Date | null;
  timezone?: string | null;
  timeBindingApplied: boolean;
}): { firstMealLocalTime: string | null; hoursSinceLastMeal: number | null } => {
  if (!params.timeBindingApplied || !isValidDateInstance(params.now)) {
    return { firstMealLocalTime: null, hoursSinceLastMeal: null };
  }

  const timestampsMs = collectMealTimestampsMs(params.meals, params.mealTimestamps);
  if (timestampsMs.length === 0) {
    return { firstMealLocalTime: null, hoursSinceLastMeal: null };
  }

  timestampsMs.sort((a, b) => a - b);
  const latestMs = timestampsMs[timestampsMs.length - 1];
  const diffHours = (params.now.getTime() - latestMs) / MS_PER_HOUR;
  const hoursSinceLastMeal =
    diffHours >= -0.05 && diffHours <= TIMING_AND_PACING_THRESHOLDS.maxValidSpacingHours
      ? Math.max(0, Math.round(diffHours * 10) / 10)
      : null;

  return {
    firstMealLocalTime: getClockPartsInTimezone(
      new Date(timestampsMs[0]),
      params.timezone,
    ).hhmm,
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
  if (isOver) return { remainingBudgetRatio: ratio, budgetState: "over_budget" };
  if (ratio <= TIMING_AND_PACING_THRESHOLDS.nearLimitRemainingRatio) {
    return { remainingBudgetRatio: ratio, budgetState: "near_limit" };
  }
  return { remainingBudgetRatio: ratio, budgetState: "within_budget" };
};

const hasFiniteTimestamp = (slot: RawTimelineSlotInput): boolean =>
  slot.timestampMs !== null && Number.isFinite(slot.timestampMs);

const compareTimelineSlots = (
  a: RawTimelineSlotInput,
  b: RawTimelineSlotInput,
): number => {
  const aHas = hasFiniteTimestamp(a);
  const bHas = hasFiniteTimestamp(b);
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
};

interface BuiltTimelineEntries {
  readonly entries: MealTimelineEntry[];
  readonly mealTimestampsLocal: string[];
  readonly mealSpacingHours: number[];
  readonly cumulativeMacros: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
}

const computeGapHours = (
  tsVerified: boolean,
  slotTimestampMs: number | null,
  prevMs: number | null,
): number | null => {
  if (!tsVerified || prevMs === null || slotTimestampMs === null) return null;
  const rawGap = (slotTimestampMs - prevMs) / MS_PER_HOUR;
  if (rawGap < 0 || rawGap > TIMING_AND_PACING_THRESHOLDS.maxValidSpacingHours) {
    return null;
  }
  return Math.round(rawGap * 10) / 10;
};

interface MacroAccumulator {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const buildTimelineEntry = (params: {
  slot: RawTimelineSlotInput;
  sequenceIndex: number;
  timeBindingApplied: boolean;
  timezone: string | null;
  prevMs: number | null;
  cumulative: MacroAccumulator;
}): {
  entry: MealTimelineEntry;
  timestampLocal: string | null;
  gapFromPreviousHours: number | null;
  nextPrevMs: number | null;
} => {
  const { slot, timeBindingApplied, timezone, prevMs, cumulative } = params;
  const tsVerified = timeBindingApplied && hasFiniteTimestamp(slot);
  const timestampLocal = tsVerified
    ? getClockPartsInTimezone(new Date(slot.timestampMs as number), timezone).hhmm
    : null;
  const gapFromPreviousHours = computeGapHours(
    tsVerified,
    slot.timestampMs,
    prevMs,
  );
  const nextPrevMs = tsVerified ? (slot.timestampMs as number) : null;

  const calories = Math.round(slot.calories);
  const protein = Math.round(slot.protein);
  const carbs = Math.round(slot.carbs);
  const fat = Math.round(slot.fat);
  cumulative.calories += calories;
  cumulative.protein += protein;
  cumulative.carbs += carbs;
  cumulative.fat += fat;

  return {
    entry: {
      mealSequenceIndex: params.sequenceIndex,
      mealTime: slot.mealTime,
      mealId: slot.mealId ?? null,
      loggedAt: slot.loggedAt ?? slot.timestampIso ?? null,
      timestampIso: slot.timestampIso,
      timestampLocal,
      timestampVerified: tsVerified,
      gapFromPreviousHours,
      calories,
      protein,
      carbs,
      fat,
      cumulativeCaloriesSoFar: cumulative.calories,
      cumulativeMacrosSoFar: { ...cumulative },
    },
    timestampLocal,
    gapFromPreviousHours,
    nextPrevMs,
  };
};

const buildTimelineEntries = (
  sortedSlots: readonly RawTimelineSlotInput[],
  timeBindingApplied: boolean,
  timezone: string | null,
): BuiltTimelineEntries => {
  const entries: MealTimelineEntry[] = [];
  const mealTimestampsLocal: string[] = [];
  const mealSpacingHours: number[] = [];
  const cumulative: MacroAccumulator = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  };
  let prevMs: number | null = null;

  for (let idx = 0; idx < sortedSlots.length; idx += 1) {
    const step = buildTimelineEntry({
      slot: sortedSlots[idx],
      sequenceIndex: idx + 1,
      timeBindingApplied,
      timezone,
      prevMs,
      cumulative,
    });
    if (step.timestampLocal) mealTimestampsLocal.push(step.timestampLocal);
    if (step.gapFromPreviousHours !== null) {
      mealSpacingHours.push(step.gapFromPreviousHours);
    }
    prevMs = step.nextPrevMs;
    entries.push(step.entry);
  }

  return {
    entries,
    mealTimestampsLocal,
    mealSpacingHours,
    cumulativeMacros: cumulative,
  };
};

const classifySpacingPattern = (params: {
  entryCount: number;
  hasVerifiedMealTimestamps: boolean;
  minGapHours: number | null;
  maxGapHours: number | null;
  hasAnyGap: boolean;
}): MealSpacingPattern => {
  if (params.entryCount === 1) {
    return params.hasVerifiedMealTimestamps ? "single_meal" : "unverified";
  }
  if (!params.hasVerifiedMealTimestamps && !params.hasAnyGap) return "unverified";
  if (
    params.minGapHours !== null &&
    params.minGapHours <= TIMING_AND_PACING_THRESHOLDS.clusteredGapHours
  ) {
    return "clustered";
  }
  if (
    params.maxGapHours !== null &&
    params.maxGapHours >= TIMING_AND_PACING_THRESHOLDS.longGapHours
  ) {
    return "long_gap";
  }
  return "balanced";
};

const isFrontLoadedWindow = (
  nightShift: boolean,
  remainingDayFraction: number | null,
  consumedBudgetPct: number | null,
): boolean =>
  !nightShift &&
  remainingDayFraction !== null &&
  consumedBudgetPct !== null &&
  remainingDayFraction >= TIMING_AND_PACING_THRESHOLDS.frontLoadedRemainingDayFraction &&
  consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.frontLoadedConsumedBudgetPct;

const isLastMealHeavy = (
  lastEntry: MealTimelineEntry,
  caloriesTarget: number,
): boolean => {
  const kcalFloor = Math.max(
    TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
    (caloriesTarget || 2000) * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
  );
  return (
    lastEntry.calories >= kcalFloor ||
    lastEntry.fat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams
  );
};

interface PacingStatusParams {
  budgetState: BudgetState;
  timeBindingApplied: boolean;
  timeOfDayPhase: TimeOfDayPhase;
  remainingDayFraction: number | null;
  targetsConfigured: boolean;
  consumedBudgetPct: number | null;
  remainingBudgetRatio: number | null;
  lateNightCaveatActive: boolean;
  nightShift: boolean;
  entryCount: number;
  lastEntry: MealTimelineEntry;
  caloriesTarget: number;
}

const isLateLowBudgetWindow = (params: PacingStatusParams): boolean => {
  if (params.nightShift || params.consumedBudgetPct === null) return false;
  const isEveningOrLate =
    params.timeOfDayPhase === "evening" || params.timeOfDayPhase === "night";
  if (
    isEveningOrLate &&
    params.consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.lateLowBudgetConsumedPct
  ) {
    return true;
  }
  const lowRatio =
    params.remainingBudgetRatio !== null &&
    params.remainingBudgetRatio <= TIMING_AND_PACING_THRESHOLDS.lateLowBudgetRemainingRatio;
  if (!lowRatio) return false;
  if (params.lateNightCaveatActive) return true;
  return isEveningOrLate && isLastMealHeavy(params.lastEntry, params.caloriesTarget);
};

const isEarlyLightWindow = (
  entryCount: number,
  remainingDayFraction: number,
  consumedBudgetPct: number,
): boolean => {
  const isEarlyWindow =
    entryCount === 1 ||
    remainingDayFraction >= TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction;
  return (
    isEarlyWindow &&
    consumedBudgetPct <= TIMING_AND_PACING_THRESHOLDS.earlyLightConsumedBudgetPct
  );
};

const classifyPacingStatus = (params: PacingStatusParams): MealPacingStatus => {
  if (params.budgetState === "over_budget") return "over_budget";
  if (!params.timeBindingApplied || params.remainingDayFraction === null) {
    return "unverified";
  }
  if (!params.targetsConfigured || params.consumedBudgetPct === null) {
    const isSingleEarly =
      params.entryCount === 1 &&
      params.remainingDayFraction >= TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction;
    return isSingleEarly ? "early_light" : "on_pace";
  }
  if (isLateLowBudgetWindow(params)) return "late_low_budget";
  if (
    isFrontLoadedWindow(
      params.nightShift,
      params.remainingDayFraction,
      params.consumedBudgetPct,
    )
  ) {
    return "front_loaded";
  }
  if (
    isEarlyLightWindow(
      params.entryCount,
      params.remainingDayFraction,
      params.consumedBudgetPct,
    )
  ) {
    return "early_light";
  }
  return "on_pace";
};

const buildSequenceFactRef = (params: {
  entriesCount: number;
  lastEntry: MealTimelineEntry;
  hasVerifiedMealTimestamps: boolean;
  timeBindingApplied: boolean;
  targetsConfigured: boolean;
  consumedBudgetPct: number | null;
  remainingDayFraction: number | null;
  nightShift: boolean;
  hoursUntilBed: number | null;
  schedule: CircadianSchedule;
}): LocalizedTextRef => {
  const { entriesCount: count, lastEntry, targetsConfigured, consumedBudgetPct } = params;
  const remainingPct =
    params.remainingDayFraction !== null
      ? Math.round(params.remainingDayFraction * 100)
      : null;

  if (!params.hasVerifiedMealTimestamps || !params.timeBindingApplied || !lastEntry.timestampLocal) {
    return { key: "aiRecommendation.sequence.unverifiedTimestamps", params: { count } };
  }
  if (count === 1) {
    return targetsConfigured && consumedBudgetPct !== null && remainingPct !== null
      ? {
          key: "aiRecommendation.sequence.singleMealVerified",
          params: { timestamp: lastEntry.timestampLocal, consumedPct: consumedBudgetPct, remainingPct },
        }
      : {
          key: "aiRecommendation.sequence.singleMealQualitative",
          params: { timestamp: lastEntry.timestampLocal, remainingPct: remainingPct ?? 0 },
        };
  }
  if (lastEntry.gapFromPreviousHours === null) {
    return { key: "aiRecommendation.sequence.unverifiedTimestamps", params: { count } };
  }
  if (
    targetsConfigured &&
    isFrontLoadedWindow(params.nightShift, params.remainingDayFraction, consumedBudgetPct)
  ) {
    return {
      key: "aiRecommendation.sequence.multiMealFrontLoaded",
      params: {
        index: lastEntry.mealSequenceIndex,
        count,
        timestamp: lastEntry.timestampLocal,
        gap: lastEntry.gapFromPreviousHours,
        consumedPct: consumedBudgetPct as number,
        hoursUntilBed: params.hoursUntilBed ?? 0,
        bedtime: params.schedule.bedLocalTime,
        eveningStart: params.schedule.eveningStartLocalTime,
      },
    };
  }
  if (targetsConfigured && consumedBudgetPct !== null) {
    return {
      key: "aiRecommendation.sequence.multiMealVerified",
      params: {
        index: lastEntry.mealSequenceIndex,
        count,
        timestamp: lastEntry.timestampLocal,
        gap: lastEntry.gapFromPreviousHours,
        consumedPct: consumedBudgetPct,
      },
    };
  }
  return {
    key: "aiRecommendation.sequence.multiMealQualitative",
    params: {
      index: lastEntry.mealSequenceIndex,
      count,
      timestamp: lastEntry.timestampLocal,
      gap: lastEntry.gapFromPreviousHours,
    },
  };
};

const collectAllRawTimestamps = (
  slots: readonly RawTimelineSlotInput[],
): (string | null | undefined)[] => {
  const all: (string | null | undefined)[] = [];
  for (const slot of slots) {
    if (slot.timestampIso) all.push(slot.timestampIso);
    if (slot.loggedAt) all.push(slot.loggedAt);
    if (Array.isArray(slot.rawTimestamps)) all.push(...slot.rawTimestamps);
  }
  return all;
};

const buildEmptyTimelineSummary = (params: {
  timeBindingApplied: boolean;
  localTime: string | null;
  remainingDayFraction: number | null;
  targetsConfigured: boolean;
  caloriesTarget: number;
}): MealTimelineSummary => {
  const {
    timeBindingApplied,
    localTime,
    remainingDayFraction,
    targetsConfigured,
    caloriesTarget,
  } = params;
  const remainingPct =
    remainingDayFraction !== null ? Math.round(remainingDayFraction * 100) : null;
  const sequenceFactRef: LocalizedTextRef =
    timeBindingApplied && localTime && remainingPct !== null
      ? { key: "aiRecommendation.sequence.noMealsTime", params: { localTime, remainingPct } }
      : { key: "aiRecommendation.sequence.noMealsUnverified" };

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
};

const computeSpacingBounds = (
  mealSpacingHours: readonly number[],
): {
  lastMealSpacingHours: number | null;
  maxGapHours: number | null;
  minGapHours: number | null;
} => {
  if (mealSpacingHours.length === 0) {
    return { lastMealSpacingHours: null, maxGapHours: null, minGapHours: null };
  }
  return {
    lastMealSpacingHours: mealSpacingHours[mealSpacingHours.length - 1],
    maxGapHours: Math.max(...mealSpacingHours),
    minGapHours: Math.min(...mealSpacingHours),
  };
};

export interface BuildMealTimelineParams {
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
  verifiedTime?: VerifiedTimeResolution;
}

export const buildMealTimeline = (
  params: BuildMealTimelineParams,
): MealTimelineSummary => {
  const {
    slots,
    caloriesTarget,
    targetsConfigured,
    budgetState,
    remainingBudgetRatio,
    lateNightCaveatActive,
    nightShift = false,
  } = params;
  const timeBindingApplied =
    params.verifiedTime?.timeBindingApplied ?? params.timeBindingApplied;
  const timeOfDayPhase =
    params.verifiedTime?.timeOfDayPhase ?? params.timeOfDayPhase;
  const localTime = params.verifiedTime?.localTime ?? params.localTime;
  const timezone = params.verifiedTime?.timezone ?? params.timezone;
  const effectiveSchedule =
    params.circadianSchedule ??
    params.verifiedTime?.circadianSchedule ??
    resolveCircadianSchedule({ timezone, nightShift });

  const remainingDayFraction = computeRemainingDayFraction({
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone,
    circadianSchedule: effectiveSchedule,
  });

  if (slots.length === 0) {
    return buildEmptyTimelineSummary({
      timeBindingApplied,
      localTime,
      remainingDayFraction,
      targetsConfigured,
      caloriesTarget,
    });
  }

  const { timezoneShiftDetected, detectedTimezoneOffsets } = detectTimezoneShifts(
    collectAllRawTimestamps(slots),
  );
  const hasVerifiedMealTimestamps =
    timeBindingApplied && slots.every(hasFiniteTimestamp);
  const sorted = [...slots].sort(compareTimelineSlots);
  const built = buildTimelineEntries(sorted, timeBindingApplied, timezone);
  const { entries, mealSpacingHours, cumulativeMacros } = built;

  const { lastMealSpacingHours, maxGapHours, minGapHours } =
    computeSpacingBounds(mealSpacingHours);
  const spacingPattern = classifySpacingPattern({
    entryCount: entries.length,
    hasVerifiedMealTimestamps,
    minGapHours,
    maxGapHours,
    hasAnyGap: mealSpacingHours.length > 0,
  });
  const consumedBudgetPct =
    targetsConfigured && caloriesTarget > 0
      ? Math.round((cumulativeMacros.calories / caloriesTarget) * 100)
      : null;

  const lastEntry = entries[entries.length - 1];
  const localDecimalHour = localTime ? parseHHMMToDecimalHour(localTime) : null;
  const hoursUntilBed =
    timeBindingApplied && localDecimalHour !== null && !nightShift
      ? evaluateRelativeDayPosition(localDecimalHour, effectiveSchedule)
          .hoursUntilBedtime
      : null;

  const pacingStatus = classifyPacingStatus({
    budgetState,
    timeBindingApplied,
    timeOfDayPhase,
    remainingDayFraction,
    targetsConfigured,
    consumedBudgetPct,
    remainingBudgetRatio,
    lateNightCaveatActive,
    nightShift,
    entryCount: entries.length,
    lastEntry,
    caloriesTarget,
  });
  const sequenceFactRef = buildSequenceFactRef({
    entriesCount: entries.length,
    lastEntry,
    hasVerifiedMealTimestamps,
    timeBindingApplied,
    targetsConfigured,
    consumedBudgetPct,
    remainingDayFraction,
    nightShift,
    hoursUntilBed,
    schedule: effectiveSchedule,
  });

  return {
    entries,
    mealTimestampsLocal: built.mealTimestampsLocal,
    mealSpacingHours,
    lastMealSpacingHours,
    maxGapHours,
    minGapHours,
    spacingPattern,
    pacingStatus,
    cumulativeCaloriesSoFar: cumulativeMacros.calories,
    cumulativeMacrosSoFar: cumulativeMacros,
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
