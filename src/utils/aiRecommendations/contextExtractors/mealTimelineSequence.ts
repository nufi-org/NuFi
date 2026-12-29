import type { CircadianSchedule } from "../circadianProfile";
import { TIMING_AND_PACING_THRESHOLDS } from "../contracts";
import type { LocalizedTextRef, MealTimelineEntry } from "../types";

export const isFrontLoadedWindow = ({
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

const buildUnverifiedSequenceRef = (count: number): LocalizedTextRef => ({
  key: "aiRecommendation.sequence.unverifiedTimestamps",
  params: { count },
});

export const resolveRemainingPct = (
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

const buildMultiMealSequenceRef = ({
  lastEntry,
  count,
  consumedBudgetPct,
}: {
  lastEntry: MealTimelineEntry;
  count: number;
  consumedBudgetPct?: number;
}): LocalizedTextRef => {
  const baseParams = {
    index: lastEntry.mealSequenceIndex,
    count,
    timestamp: lastEntry.timestampLocal as string,
    gap: lastEntry.gapFromPreviousHours as number,
  };
  if (consumedBudgetPct === undefined) {
    return {
      key: "aiRecommendation.sequence.multiMealQualitative",
      params: baseParams,
    };
  }
  return {
    key: "aiRecommendation.sequence.multiMealVerified",
    params: { ...baseParams, consumedPct: consumedBudgetPct },
  };
};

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

export const buildSequenceFactRef = (params: {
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
    return buildMultiMealSequenceRef({
      lastEntry,
      count,
      consumedBudgetPct,
    });
  }
  return buildMultiMealSequenceRef({ lastEntry, count });
};

