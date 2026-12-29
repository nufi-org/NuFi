import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import type {
  DailyTipsCoachSnapshot,
  DailyTipsEngineInput,
} from "../types";

type TipCheckIn = DailyTipsEngineInput["nutritionState"]["checkIns"][number];

const isMissedOrAdjustedScheduleDay = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry | undefined;
}): boolean => {
  if (!dayEntry) return false;
  const log = dayEntry.executionLog;
  if (!log) return false;
  if (log.adherenceStatus === "missed") return true;
  return log.adherenceStatus === "adjusted";
};

const resolveMissedOrAdjustedDaysThisWeek = ({
  nutritionState,
}: {
  nutritionState: DailyTipsEngineInput["nutritionState"];
}): number => {
  const schedule = nutritionState.weeklySchedule ?? {};
  let count = 0;
  for (const dayEntry of Object.values(schedule)) {
    if (isMissedOrAdjustedScheduleDay({ dayEntry })) count += 1;
  }
  return count;
};

const isLowAdherenceCheckIn = ({
  checkIn,
}: {
  checkIn: TipCheckIn;
}): boolean => Number(checkIn.adherencePct ?? 100) < 75;

const resolveLowAdherenceStreak = ({
  checkIns,
}: {
  checkIns: TipCheckIn[];
}): boolean => {
  const lastTwoCheckIns = checkIns.slice(-2);
  if (lastTwoCheckIns.length < 2) return false;
  return lastTwoCheckIns.every((checkIn) =>
    isLowAdherenceCheckIn({ checkIn }),
  );
};

const hasScenarioMatching = ({
  aiRecommendation,
  pattern,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  pattern: RegExp;
}): boolean => {
  if (!aiRecommendation) return false;
  const scenarios = aiRecommendation.activeScenarios;
  if (!scenarios) return false;
  return scenarios.some((scenario) => pattern.test(scenario.id ?? ""));
};

const DIET_BREAK_SCENARIO_REGEX = /diet.?break/i;
const PLATEAU_DRIFT_SCENARIO_REGEX = /plateau|drift/i;

const resolveDietBreakFlagged = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): boolean =>
  hasScenarioMatching({
    aiRecommendation,
    pattern: DIET_BREAK_SCENARIO_REGEX,
  });

const resolveHasBodyComposition = ({
  profile,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): boolean => {
  const direct = profile.directBodyFatPct;
  if (typeof direct === "number" && direct > 0) return true;
  const circumferences = profile.circumferences;
  if (!circumferences) return false;
  const waist = circumferences.waist;
  if (!waist) return false;
  const firstReading = waist[0];
  if (typeof firstReading !== "number") return false;
  return firstReading > 0;
};

const resolveWaterConsistencyDays = ({
  profile,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): number => {
  const raw = profile.waterConsistencyDays ?? 0;
  return Math.max(0, Math.round(Number(raw)));
};

const resolveHasCustomMealPrefs = ({
  mealsPerDay,
  profile,
}: {
  mealsPerDay: number;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): boolean => {
  if (mealsPerDay !== 3) return true;
  const order = profile.mainMealOrder;
  if (!order) return false;
  return order.length > 0;
};

const resolveHasDietaryPatternConfigured = ({
  dietaryPattern,
  profile,
}: {
  dietaryPattern: NonNullable<
    DailyTipsEngineInput["nutritionState"]["profile"]["foodSources"]
  >["dietaryPattern"];
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): boolean => {
  if (dietaryPattern !== "omnivore") return true;
  const sources = profile.foodSources;
  if (!sources) return false;
  if ((sources.proteinSources?.length ?? 0) > 0) return true;
  if ((sources.fatSources?.length ?? 0) > 0) return true;
  return (sources.fiberSources?.length ?? 0) > 0;
};

const resolveEmptyDailyStateTags = ({
  stateTags,
  sleepHours,
  executionLog,
}: {
  stateTags: readonly string[];
  sleepHours: number | null;
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): boolean => {
  if (stateTags.length > 0) return false;
  if (sleepHours !== null) return false;
  if (!executionLog) return true;
  if (executionLog.wakeFeeling) return false;
  return !executionLog.energyLevel;
};

const hasCoreProfileMetrics = ({
  profile,
}: {
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): boolean => {
  if (!(profile.weightKg > 0)) return false;
  if (!(profile.heightCm > 0)) return false;
  return profile.age > 0;
};

const resolveLongDeficitNeedsBreak = ({
  isCutting,
  weeksInDeficit,
  dietBreakFlagged,
}: {
  isCutting: boolean;
  weeksInDeficit: number;
  dietBreakFlagged: boolean;
}): boolean => {
  if (!isCutting) return false;
  if (weeksInDeficit >= 6) return true;
  return dietBreakFlagged;
};

const resolvePlateauOrDriftRisk = ({
  missedOrAdjustedDaysThisWeek,
  lowAdherenceStreak,
  aiRecommendation,
}: {
  missedOrAdjustedDaysThisWeek: number;
  lowAdherenceStreak: boolean;
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): boolean => {
  if (missedOrAdjustedDaysThisWeek >= 2) return true;
  if (lowAdherenceStreak) return true;
  return hasScenarioMatching({
    aiRecommendation,
    pattern: PLATEAU_DRIFT_SCENARIO_REGEX,
  });
};

interface SparseAndDriftParams {
  nutritionState: DailyTipsEngineInput["nutritionState"];
  aiRecommendation: DailyTipsCoachSnapshot | null;
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  isNightShift: boolean;
  targetsExplicitlyUnconfigured: boolean;
  sleepHours: number | null;
  stateTags: readonly string[];
  mealsPerDay: number;
  dietaryPattern: NonNullable<
    DailyTipsEngineInput["nutritionState"]["profile"]["foodSources"]
  >["dietaryPattern"];
  isCutting: boolean;
  hasCustomBedtime: boolean;
}

const resolveSparseInputs = ({
  nutritionState,
  targetsExplicitlyUnconfigured,
  isNightShift,
  sleepHours,
  stateTags,
  mealsPerDay,
  dietaryPattern,
  hasCustomBedtime,
  executionLog,
}: SparseAndDriftParams) => {
  const { profile } = nutritionState;
  const checkIns = Array.isArray(nutritionState.checkIns)
    ? nutritionState.checkIns
    : [];
  const waterConsistencyDays = resolveWaterConsistencyDays({ profile });
  return {
    targetsUnconfigured:
      targetsExplicitlyUnconfigured || !hasCoreProfileMetrics({ profile }),
    isStandardTier: nutritionState.systemTier === "standard",
    healthNotConfirmed: profile.healthStatusConfirmed === false,
    missingBedtime: !hasCustomBedtime && !isNightShift,
    missingBodyComposition: !resolveHasBodyComposition({ profile }),
    waterConsistencyDays,
    lowWaterConsistency: waterConsistencyDays <= 1,
    noCheckInsYet: checkIns.length === 0,
    emptyDailyStateTags: resolveEmptyDailyStateTags({
      stateTags,
      sleepHours,
      executionLog,
    }),
    hasDietaryPatternConfigured: resolveHasDietaryPatternConfigured({
      dietaryPattern,
      profile,
    }),
    hasCustomMealPrefs: resolveHasCustomMealPrefs({ mealsPerDay, profile }),
  };
};

const resolveDriftSignals = ({
  nutritionState,
  aiRecommendation,
  executionLog,
  isCutting,
}: SparseAndDriftParams) => {
  const checkIns = Array.isArray(nutritionState.checkIns)
    ? nutritionState.checkIns
    : [];
  const missedOrAdjustedDaysThisWeek = resolveMissedOrAdjustedDaysThisWeek({
    nutritionState,
  });
  const lowAdherenceStreak = resolveLowAdherenceStreak({ checkIns });
  const weeksInDeficit = Number(nutritionState.calibration?.weeksInDeficit ?? 0);
  const dietBreakFlagged = resolveDietBreakFlagged({ aiRecommendation });
  return {
    weeksInDeficit,
    longDeficitNeedsBreak: resolveLongDeficitNeedsBreak({
      isCutting,
      weeksInDeficit,
      dietBreakFlagged,
    }),
    missedWorkoutToday: executionLog?.adherenceStatus === "missed",
    missedOrAdjustedDaysThisWeek,
    lowAdherenceStreak,
    plateauOrDriftRisk: resolvePlateauOrDriftRisk({
      missedOrAdjustedDaysThisWeek,
      lowAdherenceStreak,
      aiRecommendation,
    }),
  };
};

export const resolveSparseAndDriftSignals = (params: SparseAndDriftParams) => ({
  sparseInputs: resolveSparseInputs(params),
  drift: resolveDriftSignals(params),
});
