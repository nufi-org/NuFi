import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import type { ResolvedMicronutrientDayContext } from "./dayContext";
import {
  didSupplementNutrientOnDay,
  getFoodNutrientValue,
  getSupplementalNutrientValue,
  hasAnySupplementEntry,
  isValidIsoDate,
  roundTo,
  safeNonNegative,
} from "./primitivesAndWindows";

export interface WindowLogSummary {
  windowDates: readonly string[];
  logsByDate: ReadonlyMap<string, DailyTrackedNutritionTotals>;
  microWindowLogs: readonly DailyTrackedNutritionTotals[];
  supplementOnlyWindowLogs: readonly DailyTrackedNutritionTotals[];
  loggedDaysCount: number;
  microLoggedDaysCount: number;
  supplementOnlyDaysCount: number;
  unloggedDaysCount: number;
  waterOnlyDaysCount: number;
  macroOnlyDaysCount: number;
  todayLog: DailyTrackedNutritionTotals | undefined;
  todayHasFoodLog: boolean;
  todayHasFoodMicroData: boolean;
  todayHasSupplementData: boolean;
  todayHasMicroData: boolean;
}

export interface NutrientWindowAggregates {
  nutrientLoggedDaysCount: number;
  weeklyAverageIntake: number | null;
  weeklyFoodAverageIntake: number | null;
  weeklySupplementalAverage: number;
  weeklyAverageRetinol: number | null;
  loggedZeroDays: number;
  dailyValues: number[];
}

export interface IodineSparsityParams {
  targetId: string;
  hasSelectedDayNutrientData: boolean;
  evaluatedIntake: number | null;
  todaySupplementedThis: boolean;
  evaluationMode: "cadence_default" | "selected_day_only";
  summary: WindowLogSummary;
}

const getFoodMealsCount = (log: DailyTrackedNutritionTotals | undefined): number =>
  log ? (log.foodMealsCount ?? log.mealsCount) : 0;

const hasFoodMicroData = (log: DailyTrackedNutritionTotals | undefined): boolean =>
  Boolean(log && (log.hasFoodMicronutrientData ?? log.hasMicronutrientData));

const buildLogsByDate = (
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
): Map<string, DailyTrackedNutritionTotals> => {
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of dailyLogs ?? []) {
    if (log?.date && isValidIsoDate(log.date)) {
      logsByDate.set(log.date, log);
    }
  }
  return logsByDate;
};

interface WindowDayAccumulator {
  counts: {
    loggedDaysCount: number;
    microLoggedDaysCount: number;
    supplementOnlyDaysCount: number;
    unloggedDaysCount: number;
    waterOnlyDaysCount: number;
    macroOnlyDaysCount: number;
  };
  microWindowLogs: DailyTrackedNutritionTotals[];
  supplementOnlyWindowLogs: DailyTrackedNutritionTotals[];
}

const createWindowDayAccumulator = (): WindowDayAccumulator => ({
  counts: {
    loggedDaysCount: 0,
    microLoggedDaysCount: 0,
    supplementOnlyDaysCount: 0,
    unloggedDaysCount: 0,
    waterOnlyDaysCount: 0,
    macroOnlyDaysCount: 0,
  },
  microWindowLogs: [],
  supplementOnlyWindowLogs: [],
});

const isLoggedFoodDay = (log: DailyTrackedNutritionTotals | undefined): boolean =>
  Boolean(log && getFoodMealsCount(log) > 0);

const isWaterOnlyDay = (log: DailyTrackedNutritionTotals | undefined): boolean =>
  Boolean(log && safeNonNegative(log.waterMl) > 0);

const recordUnloggedWindowDay = (
  acc: WindowDayAccumulator,
  log: DailyTrackedNutritionTotals | undefined,
  hasSupplement: boolean,
): void => {
  if (hasSupplement && log) {
    acc.counts.supplementOnlyDaysCount += 1;
    acc.supplementOnlyWindowLogs.push(log);
    return;
  }
  if (isWaterOnlyDay(log)) acc.counts.waterOnlyDaysCount += 1;
};

const accumulateWindowDay = (
  acc: WindowDayAccumulator,
  log: DailyTrackedNutritionTotals | undefined,
): void => {
  const hasSupplement = hasAnySupplementEntry(log);
  if (!isLoggedFoodDay(log)) {
    acc.counts.unloggedDaysCount += 1;
    recordUnloggedWindowDay(acc, log, hasSupplement);
    return;
  }
  acc.counts.loggedDaysCount += 1;
  if (log && hasFoodMicroData(log)) {
    acc.counts.microLoggedDaysCount += 1;
    acc.microWindowLogs.push(log);
    return;
  }
  acc.counts.macroOnlyDaysCount += 1;
  if (hasSupplement && log) acc.supplementOnlyWindowLogs.push(log);
};

export const buildWindowLogSummary = (
  windowDates: readonly string[],
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
  selectedDate: string,
): WindowLogSummary => {
  const logsByDate = buildLogsByDate(dailyLogs);
  const acc = createWindowDayAccumulator();
  for (const date of windowDates) {
    accumulateWindowDay(acc, logsByDate.get(date));
  }
  const todayLog = logsByDate.get(selectedDate);
  const todayHasFoodLog = getFoodMealsCount(todayLog) > 0;
  const todayHasFoodMicroData = todayHasFoodLog && hasFoodMicroData(todayLog);
  const todayHasSupplementData = hasAnySupplementEntry(todayLog);
  return {
    windowDates,
    logsByDate,
    microWindowLogs: acc.microWindowLogs,
    supplementOnlyWindowLogs: acc.supplementOnlyWindowLogs,
    ...acc.counts,
    todayLog,
    todayHasFoodLog,
    todayHasFoodMicroData,
    todayHasSupplementData,
    todayHasMicroData: todayHasFoodMicroData || todayHasSupplementData,
  };
};
const resolveWindowNutrientLogs = (
  targetId: string,
  summary: WindowLogSummary,
): DailyTrackedNutritionTotals[] => [
  ...summary.microWindowLogs,
  ...summary.supplementOnlyWindowLogs.filter((dayLog) =>
    didSupplementNutrientOnDay(dayLog, targetId),
  ),
];

const computeWeeklyFoodAverageIntake = ({
  targetId,
  decimals,
  summary,
}: {
  targetId: string;
  decimals: number;
  summary: WindowLogSummary;
}): number | null => {
  if (summary.microLoggedDaysCount <= 0) return null;
  const total = summary.microWindowLogs.reduce(
    (sum, dayLog) => sum + getFoodNutrientValue(dayLog, targetId),
    0,
  );
  return roundTo(total / summary.microLoggedDaysCount, decimals);
};

const accumulateNutrientWindowStats = (
  nutrientWindowLogs: readonly DailyTrackedNutritionTotals[],
  targetId: string,
) => {
  let total = 0;
  let supTotal = 0;
  let loggedZeroDays = 0;
  let retinolSum = 0;
  let retinolDays = 0;
  const dailyValues: number[] = [];
  for (const dayLog of nutrientWindowLogs) {
    const val = safeNonNegative(dayLog.micronutrientTotals?.[targetId]);
    if (val === 0) loggedZeroDays += 1;
    total += val;
    supTotal += getSupplementalNutrientValue(dayLog, targetId);
    dailyValues.push(val);
    if (targetId === "vitamin_a" && dayLog.hasRetinolAssayData) {
      retinolSum += safeNonNegative(dayLog.preformedRetinolMcg);
      retinolDays += 1;
    }
  }
  return { total, supTotal, loggedZeroDays, retinolSum, retinolDays, dailyValues };
};

const resolveWeeklyRetinolAverage = (
  targetId: string,
  retinolDays: number,
  retinolSum: number,
  decimals: number,
): number | null => {
  if (targetId !== "vitamin_a" || retinolDays <= 0) return null;
  return roundTo(retinolSum / retinolDays, decimals);
};

export const aggregateNutrientWindow = (
  targetId: string,
  decimals: number,
  summary: WindowLogSummary,
): NutrientWindowAggregates => {
  const nutrientWindowLogs = resolveWindowNutrientLogs(targetId, summary);
  const weeklyFoodAverageIntake = computeWeeklyFoodAverageIntake({
    targetId,
    decimals,
    summary,
  });
  const count = nutrientWindowLogs.length;
  if (count === 0) {
    return {
      nutrientLoggedDaysCount: 0,
      weeklyAverageIntake: null,
      weeklyFoodAverageIntake,
      weeklySupplementalAverage: 0,
      weeklyAverageRetinol: null,
      loggedZeroDays: 0,
      dailyValues: [],
    };
  }
  const stats = accumulateNutrientWindowStats(nutrientWindowLogs, targetId);
  return {
    nutrientLoggedDaysCount: count,
    weeklyAverageIntake: roundTo(stats.total / count, decimals),
    weeklyFoodAverageIntake,
    weeklySupplementalAverage: roundTo(stats.supTotal / count, decimals),
    weeklyAverageRetinol: resolveWeeklyRetinolAverage(
      targetId,
      stats.retinolDays,
      stats.retinolSum,
      decimals,
    ),
    loggedZeroDays: stats.loggedZeroDays,
    dailyValues: stats.dailyValues,
  };
};
const isIodineSparsityCandidate = (params: IodineSparsityParams): boolean => {
  if (!params.hasSelectedDayNutrientData) return false;
  if (params.targetId !== "iodine") return false;
  if (params.evaluatedIntake !== 0) return false;
  return !params.todaySupplementedThis;
};

export const isIodineDataSparse = (params: IodineSparsityParams): boolean => {
  if (!isIodineSparsityCandidate(params)) return false;
  if (params.evaluationMode === "selected_day_only") {
    return (params.summary.todayLog?.foodsWithMicroDataCount ?? 0) > 0;
  }
  const hasAnyIodineSupp = params.summary.supplementOnlyWindowLogs.some((log) =>
    didSupplementNutrientOnDay(log, "iodine"),
  );
  if (params.summary.microLoggedDaysCount <= 0) return false;
  if (hasAnyIodineSupp) return false;
  return params.summary.microWindowLogs.some(
    (log) => (log.foodsWithMicroDataCount ?? 0) > 0,
  );
};
interface CompletenessInput {
  state: NutritionSystemState;
  dayContext: ResolvedMicronutrientDayContext;
  summary: WindowLogSummary;
}

interface CompletenessRule {
  points: (input: CompletenessInput) => number;
  missingKey?: (input: CompletenessInput) => string | null;
}

const hasValidDemographics = (profile: NutritionSystemState["profile"]): boolean =>
  Number.isFinite(profile.age) &&
  profile.age > 0 &&
  Number.isFinite(profile.weightKg) &&
  profile.weightKg > 0 &&
  (profile.sex === "male" || profile.sex === "female");

const MICRO_DAYS_SCORE_TIERS: readonly [number, number][] = [
  [4, 35],
  [2, 25],
  [1, 15],
];

const scoreMicroDays = (count: number): number =>
  MICRO_DAYS_SCORE_TIERS.find(([minDays]) => count >= minDays)?.[1] ?? 0;

const COMPLETENESS_RULES: readonly CompletenessRule[] = [
  {
    points: ({ state }) => (hasValidDemographics(state.profile) ? 25 : 0),
    missingKey: ({ state }) =>
      hasValidDemographics(state.profile) ? null : "demographics",
  },
  {
    points: ({ state }) =>
      state.profile.sunExposure && state.profile.foodSources?.dietaryPattern ? 15 : 0,
    missingKey: ({ state }) =>
      state.profile.sunExposure && state.profile.foodSources?.dietaryPattern
        ? null
        : "diet_or_sun",
  },
  {
    points: ({ state, dayContext }) => {
      if (state.systemTier === "standard") return 10;
      if (state.systemTier === "recommended" || dayContext.hasScheduleSpecifics) {
        return 25;
      }
      return 15;
    },
    missingKey: ({ state, dayContext }) => {
      if (state.systemTier === "standard") return "tier1_activity_precision";
      if (state.systemTier === "recommended" || dayContext.hasScheduleSpecifics) {
        return null;
      }
      return "tier3_day_schedule_details";
    },
  },
  {
    points: ({ summary }) => scoreMicroDays(summary.microLoggedDaysCount),
    missingKey: ({ summary }) =>
      summary.microLoggedDaysCount >= 1 ? null : "food_micro_logs",
  },
];

const MISSING_INPUT_FLAG_FIELDS: readonly [
  keyof ResolvedMicronutrientDayContext["missingInputs"],
  string,
][] = [
  ["missingSportType", "missing_sport_type"],
  ["missingExerciseIntensity", "missing_exercise_intensity"],
  ["missingWorkLevel", "missing_work_level"],
  ["tier1StandardMode", "standard_baseline_mode"],
];

const collectCompletenessRules = (
  input: CompletenessInput,
): { completeness: number; missingInputKeys: string[] } => {
  let completeness = 0;
  const missingInputKeys: string[] = [];
  for (const rule of COMPLETENESS_RULES) {
    completeness += rule.points(input);
    const missing = rule.missingKey?.(input);
    if (missing) missingInputKeys.push(missing);
  }
  return { completeness, missingInputKeys };
};

const appendExtraMissingKeys = ({
  state,
  dayContext,
  summary,
  missingInputKeys,
}: {
  state: NutritionSystemState;
  dayContext: ResolvedMicronutrientDayContext;
  summary: WindowLogSummary;
  missingInputKeys: string[];
}): void => {
  if (summary.macroOnlyDaysCount > 0) missingInputKeys.push("macro_only_days");
  if (state.profile.sex === "female" && state.profile.age < 14) {
    missingInputKeys.push("age_range_clamped");
  }
  for (const [field, key] of MISSING_INPUT_FLAG_FIELDS) {
    if (dayContext.missingInputs[field]) missingInputKeys.push(key);
  }
};

export const computeCompletenessAndMissingKeys = (
  state: NutritionSystemState,
  dayContext: ResolvedMicronutrientDayContext,
  summary: WindowLogSummary,
): { completenessScore: number; missingInputKeys: string[] } => {
  const input: CompletenessInput = { state, dayContext, summary };
  const { completeness, missingInputKeys } = collectCompletenessRules(input);
  appendExtraMissingKeys({ state, dayContext, summary, missingInputKeys });
  return {
    completenessScore: Math.min(100, Math.max(0, completeness)),
    missingInputKeys,
  };
};