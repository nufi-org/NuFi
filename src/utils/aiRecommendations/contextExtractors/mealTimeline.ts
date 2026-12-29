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

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const parseValidMs = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

const isCollectibleMealSlot = ({
  slot,
  items,
}: {
  slot: MealTime;
  items: Food[];
}): boolean => {
  if (slot === "supplements") return false;
  if (!Array.isArray(items)) return false;
  return items.length > 0;
};

const appendSlotTimestamps = ({
  slot,
  items,
  mealTimestamps,
  timestamps,
}: {
  slot: MealTime;
  items: Food[];
  mealTimestamps?: Partial<Record<MealTime, string>>;
  timestamps: number[];
}): void => {
  const slotMs = parseValidMs(mealTimestamps?.[slot]);
  if (slotMs !== null) timestamps.push(slotMs);
  for (const item of items) {
    const itemMs = parseValidMs(item.consumedAt ?? item.loggedAt);
    if (itemMs !== null) timestamps.push(itemMs);
  }
};

const collectMealTimestampsMs = (
  meals: Record<MealTime, Food[]>,
  mealTimestamps?: Partial<Record<MealTime, string>>,
): number[] => {
  const result: number[] = [];
  for (const [slot, items] of Object.entries(meals) as [MealTime, Food[]][]) {
    if (!isCollectibleMealSlot({ slot, items })) continue;
    appendSlotTimestamps({ slot, items, mealTimestamps, timestamps: result });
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

const hasFiniteTimestamp = (slot: RawTimelineSlotInput): boolean => {
  if (slot.timestampMs === null) return false;
  return Number.isFinite(slot.timestampMs);
};

const compareFiniteTimestampOrder = ({
  a,
  b,
}: {
  a: RawTimelineSlotInput;
  b: RawTimelineSlotInput;
}): number | null => {
  const aHas = hasFiniteTimestamp(a);
  const bHas = hasFiniteTimestamp(b);
  if (aHas !== bHas) return aHas ? -1 : 1;
  if (!aHas) return null;
  const diff = (a.timestampMs as number) - (b.timestampMs as number);
  if (diff !== 0) return diff;
  return null;
};

const compareOptionalStrings = (a: string, b: string): number | null => {
  if (!a || !b) return null;
  if (a === b) return null;
  return a.localeCompare(b);
};

const resolveSlotIsoKey = (slot: RawTimelineSlotInput): string =>
  orDefault(slot.timestampIso, orDefault(slot.loggedAt, ""));

const resolveSlotOrder = (mealTime: MealTime): number =>
  orDefault(CANONICAL_SLOT_ORDER[mealTime], 99);

const compareTimelineSlots = (
  a: RawTimelineSlotInput,
  b: RawTimelineSlotInput,
): number => {
  const timestampCompare = compareFiniteTimestampOrder({ a, b });
  if (timestampCompare !== null) return timestampCompare;
  const isoCompare = compareOptionalStrings(
    resolveSlotIsoKey(a),
    resolveSlotIsoKey(b),
  );
  if (isoCompare !== null) return isoCompare;
  const idCompare = compareOptionalStrings(
    orDefault(a.mealId, ""),
    orDefault(b.mealId, ""),
  );
  if (idCompare !== null) return idCompare;
  const slotDiff = resolveSlotOrder(a.mealTime) - resolveSlotOrder(b.mealTime);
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

const isValidGapHours = (rawGap: number): boolean => {
  if (rawGap < 0) return false;
  return rawGap <= TIMING_AND_PACING_THRESHOLDS.maxValidSpacingHours;
};

const computeGapHours = ({
  tsVerified,
  slotTimestampMs,
  prevMs,
}: {
  tsVerified: boolean;
  slotTimestampMs: number | null;
  prevMs: number | null;
}): number | null => {
  if (!tsVerified) return null;
  if (prevMs === null) return null;
  if (slotTimestampMs === null) return null;
  const rawGap = (slotTimestampMs - prevMs) / MS_PER_HOUR;
  if (!isValidGapHours(rawGap)) return null;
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
  const gapFromPreviousHours = computeGapHours({
    tsVerified,
    slotTimestampMs: slot.timestampMs,
    prevMs,
  });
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

const isAtMostThreshold = (
  value: number | null,
  threshold: number,
): boolean => {
  if (value === null) return false;
  return value <= threshold;
};

const isAtLeastThreshold = (
  value: number | null,
  threshold: number,
): boolean => {
  if (value === null) return false;
  return value >= threshold;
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
    isAtMostThreshold(
      params.minGapHours,
      TIMING_AND_PACING_THRESHOLDS.clusteredGapHours,
    )
  ) {
    return "clustered";
  }
  if (
    isAtLeastThreshold(
      params.maxGapHours,
      TIMING_AND_PACING_THRESHOLDS.longGapHours,
    )
  ) {
    return "long_gap";
  }
  return "balanced";
};

const isFrontLoadedWindow = ({
  nightShift,
  remainingDayFraction,
  consumedBudgetPct,
}: {
  nightShift: boolean;
  remainingDayFraction: number | null;
  consumedBudgetPct: number | null;
}): boolean => {
  if (nightShift) return false;
  if (remainingDayFraction === null) return false;
  if (consumedBudgetPct === null) return false;
  if (
    remainingDayFraction <
    TIMING_AND_PACING_THRESHOLDS.frontLoadedRemainingDayFraction
  ) {
    return false;
  }
  return (
    consumedBudgetPct >=
    TIMING_AND_PACING_THRESHOLDS.frontLoadedConsumedBudgetPct
  );
};

const isLastMealHeavy = ({
  lastEntry,
  caloriesTarget,
}: {
  lastEntry: MealTimelineEntry;
  caloriesTarget: number;
}): boolean => {
  const kcalFloor = Math.max(
    TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
    (caloriesTarget || 2000) * TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
  );
  if (lastEntry.calories >= kcalFloor) return true;
  return lastEntry.fat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams;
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

const isEveningOrLatePhase = (phase: TimeOfDayPhase): boolean => {
  if (phase === "evening") return true;
  return phase === "night";
};

const isEveningOrLateConsumption = ({
  phase,
  consumedBudgetPct,
}: {
  phase: TimeOfDayPhase;
  consumedBudgetPct: number | null;
}): boolean => {
  if (!isEveningOrLatePhase(phase)) return false;
  if (consumedBudgetPct === null) return false;
  return consumedBudgetPct >= TIMING_AND_PACING_THRESHOLDS.lateLowBudgetConsumedPct;
};

const isLowRemainingRatio = (remainingBudgetRatio: number | null): boolean => {
  if (remainingBudgetRatio === null) return false;
  return (
    remainingBudgetRatio <=
    TIMING_AND_PACING_THRESHOLDS.lateLowBudgetRemainingRatio
  );
};

const isLateEveningHeavyMeal = (params: PacingStatusParams): boolean => {
  if (!isEveningOrLatePhase(params.timeOfDayPhase)) return false;
  return isLastMealHeavy({
    lastEntry: params.lastEntry,
    caloriesTarget: params.caloriesTarget,
  });
};

const isLateLowBudgetWindow = (params: PacingStatusParams): boolean => {
  if (params.nightShift) return false;
  if (
    isEveningOrLateConsumption({
      phase: params.timeOfDayPhase,
      consumedBudgetPct: params.consumedBudgetPct,
    })
  ) {
    return true;
  }
  if (!isLowRemainingRatio(params.remainingBudgetRatio)) return false;
  if (params.lateNightCaveatActive) return true;
  return isLateEveningHeavyMeal(params);
};

const isEarlyLightWindow = ({
  entryCount,
  remainingDayFraction,
  consumedBudgetPct,
}: {
  entryCount: number;
  remainingDayFraction: number;
  consumedBudgetPct: number;
}): boolean => {
  const isEarlyWindow =
    entryCount === 1 ||
    remainingDayFraction >=
      TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction;
  if (!isEarlyWindow) return false;
  return consumedBudgetPct <= TIMING_AND_PACING_THRESHOLDS.earlyLightConsumedBudgetPct;
};

const hasVerifiedTimeWindow = ({
  timeBindingApplied,
  remainingDayFraction,
}: {
  timeBindingApplied: boolean;
  remainingDayFraction: number | null;
}): boolean => {
  if (!timeBindingApplied) return false;
  return remainingDayFraction !== null;
};

const hasConfiguredBudget = ({
  targetsConfigured,
  consumedBudgetPct,
}: {
  targetsConfigured: boolean;
  consumedBudgetPct: number | null;
}): boolean => {
  if (!targetsConfigured) return false;
  return consumedBudgetPct !== null;
};

const resolveUnconfiguredBudgetPacing = ({
  entryCount,
  remainingDayFraction,
}: {
  entryCount: number;
  remainingDayFraction: number;
}): MealPacingStatus => {
  const isSingleEarly =
    entryCount === 1 &&
    remainingDayFraction >=
      TIMING_AND_PACING_THRESHOLDS.earlyLightRemainingDayFraction;
  return isSingleEarly ? "early_light" : "on_pace";
};

const classifyPacingStatus = (params: PacingStatusParams): MealPacingStatus => {
  if (params.budgetState === "over_budget") return "over_budget";
  if (
    !hasVerifiedTimeWindow({
      timeBindingApplied: params.timeBindingApplied,
      remainingDayFraction: params.remainingDayFraction,
    })
  ) {
    return "unverified";
  }
  const remainingDayFraction = params.remainingDayFraction as number;
  if (
    !hasConfiguredBudget({
      targetsConfigured: params.targetsConfigured,
      consumedBudgetPct: params.consumedBudgetPct,
    })
  ) {
    return resolveUnconfiguredBudgetPacing({
      entryCount: params.entryCount,
      remainingDayFraction,
    });
  }
  const consumedBudgetPct = params.consumedBudgetPct as number;
  if (isLateLowBudgetWindow(params)) return "late_low_budget";
  if (
    isFrontLoadedWindow({
      nightShift: params.nightShift,
      remainingDayFraction,
      consumedBudgetPct,
    })
  ) {
    return "front_loaded";
  }
  if (
    isEarlyLightWindow({
      entryCount: params.entryCount,
      remainingDayFraction,
      consumedBudgetPct,
    })
  ) {
    return "early_light";
  }
  return "on_pace";
};

const buildUnverifiedSequenceRef = (count: number): LocalizedTextRef => ({
  key: "aiRecommendation.sequence.unverifiedTimestamps",
  params: { count },
});

const resolveRemainingPct = (
  remainingDayFraction: number | null,
): number | null => {
  if (remainingDayFraction === null) return null;
  return Math.round(remainingDayFraction * 100);
};

const hasVerifiedSequenceTimestamp = (params: {
  hasVerifiedMealTimestamps: boolean;
  timeBindingApplied: boolean;
  lastEntry: MealTimelineEntry;
}): boolean => {
  if (!params.hasVerifiedMealTimestamps) return false;
  if (!params.timeBindingApplied) return false;
  return Boolean(params.lastEntry.timestampLocal);
};

const buildSingleMealSequenceRef = ({
  timestamp,
  targetsConfigured,
  consumedBudgetPct,
  remainingPct,
}: {
  timestamp: string;
  targetsConfigured: boolean;
  consumedBudgetPct: number | null;
  remainingPct: number | null;
}): LocalizedTextRef => {
  const hasBudgetPct =
    targetsConfigured &&
    consumedBudgetPct !== null &&
    remainingPct !== null;
  if (hasBudgetPct) {
    return {
      key: "aiRecommendation.sequence.singleMealVerified",
      params: {
        timestamp,
        consumedPct: consumedBudgetPct as number,
        remainingPct: remainingPct as number,
      },
    };
  }
  return {
    key: "aiRecommendation.sequence.singleMealQualitative",
    params: { timestamp, remainingPct: remainingPct ?? 0 },
  };
};

const buildFrontLoadedSequenceRef = ({
  lastEntry,
  count,
  consumedBudgetPct,
  hoursUntilBed,
  schedule,
}: {
  lastEntry: MealTimelineEntry;
  count: number;
  consumedBudgetPct: number;
  hoursUntilBed: number | null;
  schedule: CircadianSchedule;
}): LocalizedTextRef => ({
  key: "aiRecommendation.sequence.multiMealFrontLoaded",
  params: {
    index: lastEntry.mealSequenceIndex,
    count,
    timestamp: lastEntry.timestampLocal as string,
    gap: lastEntry.gapFromPreviousHours as number,
    consumedPct: consumedBudgetPct,
    hoursUntilBed: hoursUntilBed ?? 0,
    bedtime: schedule.bedLocalTime,
    eveningStart: schedule.eveningStartLocalTime,
  },
});

const buildMultiMealVerifiedRef = ({
  lastEntry,
  count,
  consumedBudgetPct,
}: {
  lastEntry: MealTimelineEntry;
  count: number;
  consumedBudgetPct: number;
}): LocalizedTextRef => ({
  key: "aiRecommendation.sequence.multiMealVerified",
  params: {
    index: lastEntry.mealSequenceIndex,
    count,
    timestamp: lastEntry.timestampLocal as string,
    gap: lastEntry.gapFromPreviousHours as number,
    consumedPct: consumedBudgetPct,
  },
});

const buildMultiMealQualitativeRef = ({
  lastEntry,
  count,
}: {
  lastEntry: MealTimelineEntry;
  count: number;
}): LocalizedTextRef => ({
  key: "aiRecommendation.sequence.multiMealQualitative",
  params: {
    index: lastEntry.mealSequenceIndex,
    count,
    timestamp: lastEntry.timestampLocal as string,
    gap: lastEntry.gapFromPreviousHours as number,
  },
});

const isFrontLoadedMultiMealSequence = (params: {
  targetsConfigured: boolean;
  nightShift: boolean;
  remainingDayFraction: number | null;
  consumedBudgetPct: number | null;
}): boolean => {
  if (!params.targetsConfigured) return false;
  return isFrontLoadedWindow({
    nightShift: params.nightShift,
    remainingDayFraction: params.remainingDayFraction,
    consumedBudgetPct: params.consumedBudgetPct,
  });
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
  const { entriesCount: count, lastEntry, consumedBudgetPct } = params;
  const remainingPct = resolveRemainingPct(params.remainingDayFraction);
  if (!hasVerifiedSequenceTimestamp(params)) {
    return buildUnverifiedSequenceRef(count);
  }
  const timestampLocal = lastEntry.timestampLocal as string;
  if (count === 1) {
    return buildSingleMealSequenceRef({
      timestamp: timestampLocal,
      targetsConfigured: params.targetsConfigured,
      consumedBudgetPct,
      remainingPct,
    });
  }
  if (lastEntry.gapFromPreviousHours === null) {
    return buildUnverifiedSequenceRef(count);
  }
  if (
    isFrontLoadedMultiMealSequence({
      targetsConfigured: params.targetsConfigured,
      nightShift: params.nightShift,
      remainingDayFraction: params.remainingDayFraction,
      consumedBudgetPct,
    })
  ) {
    return buildFrontLoadedSequenceRef({
      lastEntry,
      count,
      consumedBudgetPct: consumedBudgetPct as number,
      hoursUntilBed: params.hoursUntilBed,
      schedule: params.schedule,
    });
  }
  if (params.targetsConfigured && consumedBudgetPct !== null) {
    return buildMultiMealVerifiedRef({
      lastEntry,
      count,
      consumedBudgetPct,
    });
  }
  return buildMultiMealQualitativeRef({ lastEntry, count });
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

const buildEmptySequenceFactRef = ({
  timeBindingApplied,
  localTime,
  remainingPct,
}: {
  timeBindingApplied: boolean;
  localTime: string | null;
  remainingPct: number | null;
}): LocalizedTextRef => {
  if (!timeBindingApplied) {
    return { key: "aiRecommendation.sequence.noMealsUnverified" };
  }
  if (!localTime) {
    return { key: "aiRecommendation.sequence.noMealsUnverified" };
  }
  if (remainingPct === null) {
    return { key: "aiRecommendation.sequence.noMealsUnverified" };
  }
  return {
    key: "aiRecommendation.sequence.noMealsTime",
    params: { localTime, remainingPct },
  };
};

const resolveEmptyConsumedBudgetPct = ({
  targetsConfigured,
  caloriesTarget,
}: {
  targetsConfigured: boolean;
  caloriesTarget: number;
}): number | null => {
  if (!targetsConfigured) return null;
  if (caloriesTarget <= 0) return null;
  return 0;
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
  const remainingPct = resolveRemainingPct(remainingDayFraction);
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
    consumedBudgetPct: resolveEmptyConsumedBudgetPct({
      targetsConfigured,
      caloriesTarget,
    }),
    hasVerifiedMealTimestamps: false,
    timezoneShiftDetected: false,
    detectedTimezoneOffsets: [],
    dayFitAdjusted: false,
    dayFitDelta: 0,
    sequenceFactRef: buildEmptySequenceFactRef({
      timeBindingApplied,
      localTime,
      remainingPct,
    }),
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

const resolveTimelineContext = (params: BuildMealTimelineParams) => {
  const nightShift = params.nightShift ?? false;
  const timeBindingApplied = orDefault(
    params.verifiedTime?.timeBindingApplied,
    params.timeBindingApplied,
  );
  const timeOfDayPhase = orDefault(
    params.verifiedTime?.timeOfDayPhase,
    params.timeOfDayPhase,
  );
  const localTime = orDefault(params.verifiedTime?.localTime, params.localTime);
  const timezone = orDefault(params.verifiedTime?.timezone, params.timezone);
  const effectiveSchedule = orDefault(
    orDefault(
      params.circadianSchedule,
      params.verifiedTime?.circadianSchedule,
    ),
    resolveCircadianSchedule({ timezone, nightShift }),
  );
  return {
    nightShift,
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone,
    effectiveSchedule,
  };
};

const resolveConsumedBudgetPct = ({
  targetsConfigured,
  caloriesTarget,
  cumulativeCalories,
}: {
  targetsConfigured: boolean;
  caloriesTarget: number;
  cumulativeCalories: number;
}): number | null => {
  if (!targetsConfigured) return null;
  if (caloriesTarget <= 0) return null;
  return Math.round((cumulativeCalories / caloriesTarget) * 100);
};

const resolveHoursUntilBed = ({
  timeBindingApplied,
  localTime,
  nightShift,
  schedule,
}: {
  timeBindingApplied: boolean;
  localTime: string | null;
  nightShift: boolean;
  schedule: CircadianSchedule;
}): number | null => {
  if (!timeBindingApplied) return null;
  if (!localTime) return null;
  if (nightShift) return null;
  const localDecimalHour = parseHHMMToDecimalHour(localTime);
  if (localDecimalHour === null) return null;
  return evaluateRelativeDayPosition(localDecimalHour, schedule).hoursUntilBedtime;
};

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
  } = params;
  const context = resolveTimelineContext(params);
  const { nightShift, timeBindingApplied, timeOfDayPhase, localTime, timezone, effectiveSchedule } = context;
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
  const consumedBudgetPct = resolveConsumedBudgetPct({
    targetsConfigured,
    caloriesTarget,
    cumulativeCalories: cumulativeMacros.calories,
  });
  const lastEntry = entries[entries.length - 1];
  const hoursUntilBed = resolveHoursUntilBed({
    timeBindingApplied,
    localTime,
    nightShift,
    schedule: effectiveSchedule,
  });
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
