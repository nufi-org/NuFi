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

export const buildWindowLogSummary = (
  windowDates: readonly string[],
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
  selectedDate: string,
): WindowLogSummary => {
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of dailyLogs ?? []) {
    if (log?.date && isValidIsoDate(log.date)) {
      logsByDate.set(log.date, log);
    }
  }

  let loggedDaysCount = 0;
  let microLoggedDaysCount = 0;
  let supplementOnlyDaysCount = 0;
  let unloggedDaysCount = 0;
  let waterOnlyDaysCount = 0;
  let macroOnlyDaysCount = 0;
  const microWindowLogs: DailyTrackedNutritionTotals[] = [];
  const supplementOnlyWindowLogs: DailyTrackedNutritionTotals[] = [];

  for (const date of windowDates) {
    const log = logsByDate.get(date);
    const hasSupplement = hasAnySupplementEntry(log);

    if (!log || getFoodMealsCount(log) <= 0) {
      unloggedDaysCount += 1;
      if (hasSupplement && log) {
        supplementOnlyDaysCount += 1;
        supplementOnlyWindowLogs.push(log);
      } else if (log && safeNonNegative(log.waterMl) > 0) {
        waterOnlyDaysCount += 1;
      }
      continue;
    }

    loggedDaysCount += 1;
    if (hasFoodMicroData(log)) {
      microLoggedDaysCount += 1;
      microWindowLogs.push(log);
    } else {
      macroOnlyDaysCount += 1;
      if (hasSupplement) {
        supplementOnlyWindowLogs.push(log);
      }
    }
  }

  const todayLog = logsByDate.get(selectedDate);
  const todayHasFoodLog = getFoodMealsCount(todayLog) > 0;
  const todayHasFoodMicroData = todayHasFoodLog && hasFoodMicroData(todayLog);
  const todayHasSupplementData = hasAnySupplementEntry(todayLog);

  return {
    windowDates,
    logsByDate,
    microWindowLogs,
    supplementOnlyWindowLogs,
    loggedDaysCount,
    microLoggedDaysCount,
    supplementOnlyDaysCount,
    unloggedDaysCount,
    waterOnlyDaysCount,
    macroOnlyDaysCount,
    todayLog,
    todayHasFoodLog,
    todayHasFoodMicroData,
    todayHasSupplementData,
    todayHasMicroData: todayHasFoodMicroData || todayHasSupplementData,
  };
};

export const aggregateNutrientWindow = (
  targetId: string,
  decimals: number,
  summary: WindowLogSummary,
): NutrientWindowAggregates => {
  const nutrientWindowLogs = [
    ...summary.microWindowLogs,
    ...summary.supplementOnlyWindowLogs.filter((dayLog) =>
      didSupplementNutrientOnDay(dayLog, targetId),
    ),
  ];

  const weeklyFoodAverageIntake =
    summary.microLoggedDaysCount > 0
      ? roundTo(
          summary.microWindowLogs.reduce(
            (sum, dayLog) => sum + getFoodNutrientValue(dayLog, targetId),
            0,
          ) / summary.microLoggedDaysCount,
          decimals,
        )
      : null;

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

  return {
    nutrientLoggedDaysCount: count,
    weeklyAverageIntake: roundTo(total / count, decimals),
    weeklyFoodAverageIntake,
    weeklySupplementalAverage: roundTo(supTotal / count, decimals),
    weeklyAverageRetinol:
      targetId === "vitamin_a" && retinolDays > 0
        ? roundTo(retinolSum / retinolDays, decimals)
        : null,
    loggedZeroDays,
    dailyValues,
  };
};

export const isIodineDataSparse = (params: IodineSparsityParams): boolean => {
  if (
    !params.hasSelectedDayNutrientData ||
    params.targetId !== "iodine" ||
    params.evaluatedIntake !== 0 ||
    params.todaySupplementedThis
  ) {
    return false;
  }
  if (params.evaluationMode === "selected_day_only") {
    return (params.summary.todayLog?.foodsWithMicroDataCount ?? 0) > 0;
  }
  const hasAnyIodineSupp = params.summary.supplementOnlyWindowLogs.some((log) =>
    didSupplementNutrientOnDay(log, "iodine"),
  );
  const hasMicroFoods = params.summary.microWindowLogs.some(
    (log) => (log.foodsWithMicroDataCount ?? 0) > 0,
  );
  return params.summary.microLoggedDaysCount > 0 && !hasAnyIodineSupp && hasMicroFoods;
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

export const computeCompletenessAndMissingKeys = (
  state: NutritionSystemState,
  dayContext: ResolvedMicronutrientDayContext,
  summary: WindowLogSummary,
): { completenessScore: number; missingInputKeys: string[] } => {
  const input: CompletenessInput = { state, dayContext, summary };
  let completeness = 0;
  const missingInputKeys: string[] = [];

  for (const rule of COMPLETENESS_RULES) {
    completeness += rule.points(input);
    const missing = rule.missingKey?.(input);
    if (missing) missingInputKeys.push(missing);
  }

  if (summary.macroOnlyDaysCount > 0) missingInputKeys.push("macro_only_days");
  if (state.profile.sex === "female" && state.profile.age < 14) {
    missingInputKeys.push("age_range_clamped");
  }
  for (const [field, key] of MISSING_INPUT_FLAG_FIELDS) {
    if (dayContext.missingInputs[field]) missingInputKeys.push(key);
  }

  return {
    completenessScore: Math.min(100, Math.max(0, completeness)),
    missingInputKeys,
  };
};
