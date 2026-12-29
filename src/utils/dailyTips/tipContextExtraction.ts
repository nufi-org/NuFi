import type { Food } from "@/src/screens/home/types";
import {
  evaluateRelativeDayPosition,
  formatDecimalHourHHMM,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
} from "@/src/utils/aiRecommendations/circadianProfile";
import {
  detectLateCaffeine,
  extractClinicalFlags,
  resolveSportContext,
  resolveTimeOfDayPhase,
} from "@/src/utils/aiRecommendations/contextExtractors";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import type {
  AdvisorTimeOfDay,
  AIRecommendation,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem/activeTargets";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import type { DailyTipEvalContext } from "./catalogTypes";
import type { CoreTipsContext } from "./coreTipsRules";
import { detectFoodSignals, mergeCoachFoodMetrics } from "./foodSignals";
import { hashDateSeed } from "./primitivesAndSeeds";
import {
  buildCoachEval,
  parseNotesAndConflicts,
  resolveNutritionTargets,
  type ParsedNotesContext,
  type ResolvedNutritionTargets,
} from "./tipConflictsAndTargets";
import type { DailyTipsCoachSnapshot, DailyTipsEngineInput } from "./types";

export interface ExtractedDailyTipContexts {
  readonly cleanDate: string;
  readonly seed: number;
  readonly retiredSet: ReadonlySet<string>;
  readonly coreCtx: CoreTipsContext;
  readonly evalCtx: DailyTipEvalContext;
}

export const resolveCleanDate = (date: string, now: Date): string =>
  /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : formatLocalDayKey(now);

export const isEveningOrNightPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "evening" || phase === "night";

export const isMiddayOrLaterPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "midday" ||
  phase === "afternoon" ||
  phase === "evening" ||
  phase === "night";

const readDailyContext = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.dailyContext;
};

const isUnifiedTimeVerified = ({
  unifiedState,
}: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
}): boolean => {
  if (!unifiedState.isUnifiedContractValid) return true;
  if (!unifiedState.timeBindingApplied) return false;
  return unifiedState.timeBasis !== "time_unverified";
};

const resolvePhaseFromUnified = ({
  unifiedState,
  providedTimeOfDay,
  cleanDate,
  now,
}: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
  providedTimeOfDay?: AdvisorTimeOfDay;
  cleanDate: string;
  now: Date;
}): TimeOfDayPhase => {
  if (unifiedState.isUnifiedContractValid && providedTimeOfDay) {
    if (providedTimeOfDay === "late_night") return "night";
    return providedTimeOfDay;
  }
  return resolveTimeOfDayPhase(cleanDate, now);
};

export const resolvePhaseAndPastDay = (
  cleanDate: string,
  now: Date,
  aiRecommendation: DailyTipsCoachSnapshot | null,
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
): { phase: TimeOfDayPhase; isPastDay: boolean } => {
  const unifiedTimeVerified = isUnifiedTimeVerified({ unifiedState });
  const dailyContext = readDailyContext({ aiRecommendation });
  const rawUnifiedTimeOfDay = dailyContext
    ? dailyContext.timeOfDay
    : undefined;
  const phase = resolvePhaseFromUnified({
    unifiedState,
    providedTimeOfDay: rawUnifiedTimeOfDay,
    cleanDate,
    now,
  });
  const unverifiedPastDay =
    unifiedState.isUnifiedContractValid && !unifiedTimeVerified;
  return { phase, isPastDay: phase === "past_day" || unverifiedPastDay };
};

const resolveDayTrainingMinutes = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry | undefined;
}): number | null => {
  if (!dayEntry) return null;
  if (!dayEntry.hasTraining) return null;
  if (typeof dayEntry.trainingDurationMinutes !== "number") return null;
  if (dayEntry.trainingDurationMinutes <= 0) return null;
  return Math.round(dayEntry.trainingDurationMinutes);
};

export const resolveEstimatedSweatMinutes = (
  dayEntry: DayScheduleEntry | undefined,
  doesExercise: boolean,
): number => {
  const trainingMinutes = resolveDayTrainingMinutes({ dayEntry });
  if (trainingMinutes !== null) return trainingMinutes;
  return doesExercise ? 45 : 0;
};

const resolveSleepAndEnergySignals = (
  executionLog: DayScheduleEntry["executionLog"] | undefined,
  clinicalAnemiaOrLowIron: boolean,
  physiologicalStatus: string | undefined,
) => {
  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours =
    typeof executionLog?.sleepHours === "number" &&
    Number.isFinite(executionLog.sleepHours)
      ? executionLog.sleepHours
      : null;
  const hasPoorSleep =
    (sleepHours !== null && sleepHours < 6.5) ||
    (executionLog?.sleepQuality !== null &&
      executionLog?.sleepQuality !== undefined &&
      executionLog.sleepQuality <= 2) ||
    stateTags.includes("poor_sleep");
  const hasHighStress =
    stateTags.includes("high_stress") || stateTags.includes("low_energy");
  const lowEnergy =
    stateTags.includes("low_energy") ||
    (typeof executionLog?.energyLevel === "number" &&
      executionLog.energyLevel <= 2);
  const poorWakeFeeling = executionLog?.wakeFeeling === "fatigued";
  const menstrualPhase = executionLog?.menstrualCyclePhase === "menstrual";
  const lutealPhase = executionLog?.menstrualCyclePhase === "luteal";
  const isMenstrualOrLowIronRisk =
    menstrualPhase ||
    clinicalAnemiaOrLowIron ||
    physiologicalStatus === "pregnant" ||
    physiologicalStatus === "postpartum";

  return {
    stateTags,
    sleepHours,
    hasPoorSleep,
    hasHighStress,
    lowEnergy,
    poorWakeFeeling,
    menstrualPhase,
    lutealPhase,
    isMenstrualOrLowIronRisk,
  };
};

const hasTrimmedText = (value?: string | null): boolean =>
  Boolean(value && value.trim());

const resolveExecutionBedtime = ({
  executionLog,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): string | undefined => {
  if (!executionLog) return undefined;
  return executionLog.usualBedtime ?? undefined;
};

const resolveHasCustomBedtime = ({
  executionLog,
  profile,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): boolean => {
  const execBedtime = resolveExecutionBedtime({ executionLog });
  if (hasTrimmedText(execBedtime)) return true;
  return hasTrimmedText(profile.usualBedtime);
};

const resolveProvidedCircadianSchedule = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return undefined;
  return dailyContext.circadianSchedule;
};

const resolveScheduleTimezone = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): string | null => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return null;
  return dailyContext.timezone ?? null;
};

const resolveScheduleBedtime = ({
  executionLog,
  profile,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}): string | null => {
  const execBedtime = resolveExecutionBedtime({ executionLog });
  if (execBedtime !== undefined && execBedtime !== null) return execBedtime;
  return profile.usualBedtime ?? null;
};

const resolveCircadianScheduleFor = ({
  aiRecommendation,
  profile,
  executionLog,
  notes,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  notes: ParsedNotesContext;
}) => {
  const provided = resolveProvidedCircadianSchedule({ aiRecommendation });
  if (provided) return provided;
  return resolveCircadianSchedule({
    timezone: resolveScheduleTimezone({ aiRecommendation }),
    usualWakeTime: profile.usualWakeTime ?? null,
    usualBedtime: resolveScheduleBedtime({ executionLog, profile }),
    scheduleNotesText: [
      notes.mealTimingRaw,
      notes.adjustmentNotesRaw,
      notes.profileNotesRaw,
    ].join(" "),
    nightShift: notes.isNightShift,
  });
};

const resolveLocalTimeDecimalHour = ({
  aiRecommendation,
  now,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  now: Date;
}): number => {
  const dailyContext = readDailyContext({ aiRecommendation });
  const localTime = dailyContext ? dailyContext.localTime : undefined;
  const parsed = parseHHMMToDecimalHour(localTime);
  if (parsed !== null) return parsed;
  return now.getHours() + now.getMinutes() / 60;
};

const resolveProvidedHoursUntilBed = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): number | undefined => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return undefined;
  if (typeof dailyContext.hoursUntilBedtime !== "number") return undefined;
  return dailyContext.hoursUntilBedtime;
};

const resolveHoursUntilBed = ({
  aiRecommendation,
  isPastDay,
  relativeHours,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  isPastDay: boolean;
  relativeHours: number;
}): number | null => {
  const provided = resolveProvidedHoursUntilBed({ aiRecommendation });
  if (typeof provided === "number") return provided;
  if (isPastDay) return null;
  return relativeHours;
};

const isNearBedtimeCutoff = ({
  isPastDay,
  hoursUntilBed,
  isDinnerBufferOrLater,
}: {
  isPastDay: boolean;
  hoursUntilBed: number | null;
  isDinnerBufferOrLater: boolean;
}): boolean => {
  if (isPastDay) return false;
  if (isDinnerBufferOrLater) return true;
  if (hoursUntilBed === null) return false;
  return hoursUntilBed <= 3.5;
};

const isTimezoneShiftDetected = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): boolean => {
  const dailyContext = readDailyContext({ aiRecommendation });
  const dailyShift = dailyContext
    ? dailyContext.timezoneShiftDetected
    : undefined;
  const diagnostics = aiRecommendation ? aiRecommendation.diagnostics : undefined;
  const diagnosticShift = diagnostics
    ? diagnostics.timezoneShiftDetected
    : undefined;
  return Boolean(dailyShift || diagnosticShift);
};

const resolveCircadianSignals = (params: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  notes: ParsedNotesContext;
  isPastDay: boolean;
  now: Date;
}) => {
  const { aiRecommendation, profile, executionLog, notes, isPastDay, now } =
    params;
  const hasCustomBedtime = resolveHasCustomBedtime({
    executionLog,
    profile,
  });
  const schedule = resolveCircadianScheduleFor({
    aiRecommendation,
    profile,
    executionLog,
    notes,
  });
  const nowDecimalHour = resolveLocalTimeDecimalHour({
    aiRecommendation,
    now,
  });
  const relPos = evaluateRelativeDayPosition(nowDecimalHour, schedule);
  const hoursUntilBed = resolveHoursUntilBed({
    aiRecommendation,
    isPastDay,
    relativeHours: relPos.hoursUntilBedtime,
  });
  const activeNonPast = !isPastDay;
  return {
    hasCustomBedtime,
    circadian: {
      chronotypeTier: schedule.tier,
      hasCustomBedtime,
      bedtimeLabel: schedule.bedLocalTime,
      lastMealCutoffLabel: schedule.lastMealCutoffLocalTime,
      caffeineCutoffLabel: formatDecimalHourHHMM(schedule.lateCaffeineCutoffHour),
      hoursUntilBed,
      isNearBedtimeCutoff: isNearBedtimeCutoff({
        isPastDay,
        hoursUntilBed,
        isDinnerBufferOrLater: relPos.isDinnerBufferOrLater,
      }),
      isPastCaffeineCutoff: activeNonPast && relPos.isPastCaffeineCutoff,
      isSleepWindow: activeNonPast && relPos.isSleepWindow,
      timezoneShiftDetected: isTimezoneShiftDetected({ aiRecommendation }),
    },
  };
};
const resolveTargetsSnapshot = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.targetsSnapshot;
};

const resolveHistoryInsights = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.historyInsights;
};

const resolveConsumedCalories = ({
  snap,
  foods,
}: {
  snap: ReturnType<typeof resolveTargetsSnapshot>;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): number => {
  if (!snap) return foods.totalCalories;
  if (typeof snap.caloriesConsumed !== "number") return foods.totalCalories;
  if (snap.caloriesConsumed > foods.totalCalories) return snap.caloriesConsumed;
  return foods.totalCalories;
};

const resolveConsumedProtein = ({
  snap,
  foods,
}: {
  snap: ReturnType<typeof resolveTargetsSnapshot>;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): number => {
  if (!snap) return foods.totalProtein;
  if (typeof snap.proteinConsumed !== "number") return foods.totalProtein;
  if (snap.proteinConsumed > foods.totalProtein) return snap.proteinConsumed;
  return foods.totalProtein;
};

const resolveRecentDaysRaw = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): number | undefined => {
  const history = resolveHistoryInsights({ aiRecommendation });
  if (!history) return undefined;
  if (typeof history.recentDaysCount !== "number") return undefined;
  return history.recentDaysCount;
};

const resolveProteinPerKg = ({
  proteinIntake,
  weightKg,
}: {
  proteinIntake: number;
  weightKg: number;
}): number => {
  const divisor = weightKg > 0 ? weightKg : 70;
  return proteinIntake / divisor;
};

const isCalorieSurplusOverLimit = ({
  target,
  caloriesConsumed,
}: {
  target: number;
  caloriesConsumed: number;
}): boolean => {
  if (target <= 0) return false;
  return caloriesConsumed >= target * 1.15;
};

const isExtremeProteinIntake = ({
  proteinIntake,
  proteinPerKg,
}: {
  proteinIntake: number;
  proteinPerKg: number;
}): boolean => {
  if (proteinIntake <= 0) return false;
  return proteinPerKg >= 2.6;
};

const isOverhydration = ({
  foods,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): boolean => {
  if (foods.waterMl >= 4500) return true;
  if (foods.waterTargetMl <= 0) return false;
  const threshold = Math.max(3800, foods.waterTargetMl * 1.65);
  return foods.waterMl >= threshold;
};

const isNoMealsByMiddayOrLater = ({
  foods,
  phase,
  isPastDay,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
}): boolean => {
  if (isPastDay) return false;
  if (foods.totalItems !== 0) return false;
  return isMiddayOrLaterPhase(phase);
};

const isSupplementsOnlyDay = ({
  foods,
  takesSupplements,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  takesSupplements: boolean;
}): boolean => {
  if (foods.totalItems <= 0) return false;
  if (foods.totalCalories >= 60) return false;
  return takesSupplements;
};

const isEveningUnderlogged = ({
  foods,
  targets,
  phase,
  isPastDay,
  caloriesConsumed,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ResolvedNutritionTargets;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  caloriesConsumed: number;
}): boolean => {
  if (isPastDay) return false;
  if (!isEveningOrNightPhase(phase)) return false;
  if (foods.totalItems <= 0) return false;
  if (targets.effectiveCalorieTarget <= 0) return false;
  return caloriesConsumed < targets.effectiveCalorieTarget * 0.35;
};

const isSparseRecentHistory = ({
  rawRecentDays,
  recentLoggedDaysCount,
}: {
  rawRecentDays: number | undefined;
  recentLoggedDaysCount: number;
}): boolean => {
  if (typeof rawRecentDays !== "number") return false;
  if (recentLoggedDaysCount < 1) return false;
  return recentLoggedDaysCount <= 2;
};

const isPastDayUnderlogged = ({
  targets,
  isPastDay,
  caloriesConsumed,
}: {
  targets: ResolvedNutritionTargets;
  isPastDay: boolean;
  caloriesConsumed: number;
}): boolean => {
  if (!isPastDay) return false;
  if (targets.effectiveCalorieTarget <= 0) return false;
  if (caloriesConsumed <= 0) return false;
  return caloriesConsumed < targets.effectiveCalorieTarget * 0.45;
};

const resolveLimitingAndLoggingSignals = (params: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ResolvedNutritionTargets;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  takesSupplements: boolean;
  weightKg: number;
}) => {
  const {
    aiRecommendation,
    foods,
    targets,
    phase,
    isPastDay,
    takesSupplements,
    weightKg,
  } = params;
  const snap = resolveTargetsSnapshot({ aiRecommendation });
  const caloriesConsumed = resolveConsumedCalories({ snap, foods });
  const proteinIntake = resolveConsumedProtein({ snap, foods });
  const proteinPerKg = resolveProteinPerKg({ proteinIntake, weightKg });
  const rawRecentDays = resolveRecentDaysRaw({ aiRecommendation });
  const recentLoggedDaysCount =
    typeof rawRecentDays === "number" ? rawRecentDays : 0;
  return {
    limits: {
      calorieTarget: targets.effectiveCalorieTarget,
      caloriesConsumed,
      isCalorieSurplusOverLimit: isCalorieSurplusOverLimit({
        target: targets.effectiveCalorieTarget,
        caloriesConsumed,
      }),
      proteinPerKg,
      isExtremeProteinIntake: isExtremeProteinIntake({
        proteinIntake,
        proteinPerKg,
      }),
      isOverhydration: isOverhydration({ foods }),
    },
    logging: {
      noMealsLoggedToday: foods.totalItems === 0,
      noMealsByMiddayOrLater: isNoMealsByMiddayOrLater({
        foods,
        phase,
        isPastDay,
      }),
      waterOnlyDay: foods.totalItems === 0 && foods.waterMl > 0,
      supplementsOnlyDay: isSupplementsOnlyDay({ foods, takesSupplements }),
      eveningUnderlogged: isEveningUnderlogged({
        foods,
        targets,
        phase,
        isPastDay,
        caloriesConsumed,
      }),
      recentLoggedDaysCount,
      hasSparseRecentHistory: isSparseRecentHistory({
        rawRecentDays,
        recentLoggedDaysCount,
      }),
      isPastDayUnderlogged: isPastDayUnderlogged({
        targets,
        isPastDay,
        caloriesConsumed,
      }),
    },
  };
};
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

const resolveSparseAndDriftSignals = (params: SparseAndDriftParams) => ({
  sparseInputs: resolveSparseInputs(params),
  drift: resolveDriftSignals(params),
});
const resolveBaseProfileContext = (
  nutritionState: DailyTipsEngineInput["nutritionState"],
  cleanDate: string,
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
) => {
  const dayOfWeek = parseIsoDateToDayOfWeek(cleanDate);
  const isWeekend =
    dayOfWeek === "friday" || dayOfWeek === "saturday" || dayOfWeek === "sunday";
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const { profile } = nutritionState;
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  const age = profile.age ?? 30;
  const dietaryPattern = profile.foodSources?.dietaryPattern ?? "omnivore";
  const isCutting = profile.goal === "cut";

  return {
    dayOfWeek,
    isWeekend,
    dayEntry,
    executionLog: dayEntry?.executionLog,
    clinical: extractClinicalFlags(profile),
    sport: resolveSportContext(
      nutritionState,
      dayEntry,
      resolveEstimatedSweatMinutes(dayEntry, profile.doesExercise),
    ),
    firstMainSlot: configuredMainSlots[0] ?? "breakfast",
    lastMainSlot:
      configuredMainSlots[configuredMainSlots.length - 1] ?? "dinner",
    age,
    isOlderAdult: age >= 60,
    mealsPerDay: Math.max(1, Math.min(6, Math.round(profile.mealsPerDay || 3))),
    takesSupplements: Boolean(profile.takesSupplements),
    dietaryPattern,
    isPlantBased:
      dietaryPattern === "vegan" || dietaryPattern === "vegetarian",
    isCutting,
    isBulking: profile.goal === "bulk",
    fastCutPace: isCutting && profile.goalPace === "aggressive",
    targetsExplicitlyUnconfigured:
      unifiedState.isUnifiedContractValid && !unifiedState.targetsConfigured,
    isDeskWork:
      profile.dailyWorkLevel === "desk" ||
      dayEntry?.workMovement === "sedentary",
    isPhysicalWork:
      profile.dailyWorkLevel === "moderate_active" ||
      profile.dailyWorkLevel === "heavy_physical" ||
      dayEntry?.workMovement === "moderate_active" ||
      dayEntry?.workMovement === "heavy_physical",
    hasOliveOilPref: (profile.foodSources?.fatSources ?? []).some((s) =>
      /olive|زيتون/i.test(s),
    ),
  };
};

type BaseProfileContext = ReturnType<typeof resolveBaseProfileContext>;
type SleepEnergySignals = ReturnType<typeof resolveSleepAndEnergySignals>;
type CircadianSignalBundle = ReturnType<typeof resolveCircadianSignals>;
type LimitAndLoggingSignals = ReturnType<
  typeof resolveLimitingAndLoggingSignals
>;
type SparseAndDriftSignals = ReturnType<typeof resolveSparseAndDriftSignals>;

const resolveLateCaffeine = (params: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
  aiRecommendation: DailyTipsCoachSnapshot | null;
  dayEntry: DayScheduleEntry | undefined;
  meals: DailyTipsEngineInput["meals"];
  now: Date;
  cleanDate: string;
  nutritionState: DailyTipsEngineInput["nutritionState"];
}): boolean => {
  const {
    unifiedState,
    aiRecommendation,
    dayEntry,
    meals,
    now,
    cleanDate,
    nutritionState,
  } = params;
  if (unifiedState.isUnifiedContractValid && unifiedState.stateFlags) {
    return unifiedState.stateFlags.lateCaffeineFlag;
  }

  return detectLateCaffeine({
    dayEntry,
    meals: meals as Record<string, Food[]>,
    now,
    targetDateIso: cleanDate,
    timeBindingApplied: true,
    timezone: aiRecommendation?.dailyContext?.timezone,
    circadianSchedule: undefined,
    semanticParsingEnabled: nutritionState.semanticParsingEnabled !== false,
  });
};

const assembleCoreTipsContext = (params: {
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  base: BaseProfileContext;
  sleepEnergy: SleepEnergySignals;
  notes: ParsedNotesContext;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
}): CoreTipsContext => {
  const { phase, isPastDay, base, sleepEnergy, notes, foods, lateCaffeine } =
    params;
  return {
    phase,
    isPastDay,
    mealsPerDay: base.mealsPerDay,
    takesSupplements: base.takesSupplements,
    isPlantBased: base.isPlantBased,
    isCutting: base.isCutting,
    isBulking: base.isBulking,
    isOlderAdult: base.isOlderAdult,
    hasOliveOilPref: base.hasOliveOilPref,
    hasPoorSleep: sleepEnergy.hasPoorSleep,
    hasHighStress: sleepEnergy.hasHighStress,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    isMenstrualOrLowIronRisk: sleepEnergy.isMenstrualOrLowIronRisk,
    hasCaffeineEveningOrLogged:
      foods.hasTeaOrCoffee || lateCaffeine || sleepEnergy.hasPoorSleep,
    clinical: base.clinical,
    sport: base.sport,
    foods,
    conflictCodes: notes.conflictCodes,
  };
};

const isNoProduceToday = ({
  foods,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): boolean => {
  if (foods.totalItems <= 0) return false;
  if (foods.hasLeafyGreens) return false;
  if (foods.hasBerriesOrFruit) return false;
  if (foods.hasCruciferous) return false;
  if (foods.hasTomato) return false;
  return foods.fiberG < 10;
};

const resolveNeglectedSignals = ({
  base,
  profile,
  foods,
}: {
  base: BaseProfileContext;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}) => ({
  isTeen: base.age > 0 && base.age < 18,
  isLactating: profile.physiologicalStatus === "lactating",
  noProduceToday: isNoProduceToday({ foods }),
  noWaterLoggedToday: foods.waterMl === 0,
});

interface EvalIdentityParams {
  cleanDate: string;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  seed: number;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  base: BaseProfileContext;
}

const resolveEvalIdentityFields = ({
  cleanDate,
  phase,
  isPastDay,
  seed,
  profile,
  base,
}: EvalIdentityParams) => ({
  cleanDate,
  phase,
  isPastDay,
  dayOfWeek: base.dayOfWeek,
  isWeekend: base.isWeekend,
  seed,
  age: base.age,
  isOlderAdult: base.isOlderAdult,
  mealsPerDay: base.mealsPerDay,
  takesSupplements: base.takesSupplements,
  dietaryPattern: base.dietaryPattern,
  isPlantBased: base.isPlantBased,
  isCutting: base.isCutting,
  isBulking: base.isBulking,
  fastCutPace: base.fastCutPace,
  physiologicalStatus: profile.physiologicalStatus ?? "standard",
});

interface AssembleEvalParams extends EvalIdentityParams {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  sleepEnergy: SleepEnergySignals;
  notes: ParsedNotesContext;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
  circadian: CircadianSignalBundle["circadian"];
  limitsAndLogging: LimitAndLoggingSignals;
  sparseAndDrift: SparseAndDriftSignals;
}

const assembleEvalTipsContext = (params: AssembleEvalParams): DailyTipEvalContext => {
  const {
    phase,
    isPastDay,
    seed,
    profile,
    aiRecommendation,
    base,
    sleepEnergy,
    notes,
    foods,
    lateCaffeine,
    circadian,
    limitsAndLogging,
    sparseAndDrift,
  } = params;
  return {
    ...resolveEvalIdentityFields(params),
    hasOliveOilPref: base.hasOliveOilPref,
    clinical: base.clinical,
    sport: base.sport,
    isDeskWork: base.isDeskWork,
    isPhysicalWork: base.isPhysicalWork,
    hasPoorSleep: sleepEnergy.hasPoorSleep,
    sleepHours: sleepEnergy.sleepHours,
    hasHighStress: sleepEnergy.hasHighStress,
    poorWakeFeeling: sleepEnergy.poorWakeFeeling,
    lowEnergy: sleepEnergy.lowEnergy,
    giSymptoms: notes.giSymptoms,
    headache: notes.headache,
    menstrualPhase: sleepEnergy.menstrualPhase,
    lutealPhase: sleepEnergy.lutealPhase,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    lateCaffeine,
    hasEveningWorkout: base.sport.workoutTiming === "evening",
    circadian,
    limits: limitsAndLogging.limits,
    logging: limitsAndLogging.logging,
    sparseInputs: sparseAndDrift.sparseInputs,
    drift: sparseAndDrift.drift,
    neglected: resolveNeglectedSignals({ base, profile, foods }),
    foods,
    ai: buildCoachEval(aiRecommendation),
  };
};
export const extractDailyTipContexts = (
  input: DailyTipsEngineInput,
): ExtractedDailyTipContexts => {
  const {
    date,
    now = new Date(),
    nutritionState,
    meals,
    waterMl = 0,
    aiRecommendation = null,
    retiredTipIds,
  } = input;

  const retiredSet =
    retiredTipIds instanceof Set
      ? retiredTipIds
      : new Set(retiredTipIds ?? []);
  const cleanDate = resolveCleanDate(date, now);
  const unifiedState = selectUnifiedAdvisorState(
    aiRecommendation as Partial<AIRecommendation> | null,
    "daily_tips",
  );
  const { phase, isPastDay } = resolvePhaseAndPastDay(
    cleanDate,
    now,
    aiRecommendation,
    unifiedState,
  );
  const { profile } = nutritionState;
  const base = resolveBaseProfileContext(nutritionState, cleanDate, unifiedState);

  const targets = resolveNutritionTargets({
    profile,
    waterMl,
    aiRecommendation,
    targetsExplicitlyUnconfigured: base.targetsExplicitlyUnconfigured,
    age: base.age,
    isCutting: base.isCutting,
    isBulking: base.isBulking,
  });

  const foods = mergeCoachFoodMetrics(
    detectFoodSignals({
      meals,
      firstMainSlot: base.firstMainSlot,
      lastMainSlot: base.lastMainSlot,
      waterMl: targets.effectiveWaterMl,
      targetWaterMl: targets.effectiveWaterTargetMl,
      targetProteinG: targets.effectiveProteinTargetG,
    }),
    aiRecommendation,
  );

  const sleepEnergy = resolveSleepAndEnergySignals(
    base.executionLog,
    base.clinical.anemiaOrLowIron,
    profile.physiologicalStatus,
  );
  const notes = parseNotesAndConflicts(
    nutritionState,
    base.executionLog,
    sleepEnergy.stateTags,
    unifiedState,
  );

  const lateCaffeine = resolveLateCaffeine({
    unifiedState,
    aiRecommendation,
    dayEntry: base.dayEntry,
    meals,
    now,
    cleanDate,
    nutritionState,
  });

  const { hasCustomBedtime, circadian } = resolveCircadianSignals({
    aiRecommendation,
    profile,
    executionLog: base.executionLog,
    notes,
    isPastDay,
    now,
  });

  const limitsAndLogging = resolveLimitingAndLoggingSignals({
    aiRecommendation,
    foods,
    targets,
    phase,
    isPastDay,
    takesSupplements: base.takesSupplements,
    weightKg: profile.weightKg,
  });

  const sparseAndDrift = resolveSparseAndDriftSignals({
    nutritionState,
    aiRecommendation,
    executionLog: base.executionLog,
    isNightShift: notes.isNightShift,
    targetsExplicitlyUnconfigured: base.targetsExplicitlyUnconfigured,
    sleepHours: sleepEnergy.sleepHours,
    stateTags: sleepEnergy.stateTags,
    mealsPerDay: base.mealsPerDay,
    dietaryPattern: base.dietaryPattern,
    isCutting: base.isCutting,
    hasCustomBedtime,
  });

  const seed = hashDateSeed(cleanDate);

  return {
    cleanDate,
    seed,
    retiredSet,
    coreCtx: assembleCoreTipsContext({
      phase,
      isPastDay,
      base,
      sleepEnergy,
      notes,
      foods,
      lateCaffeine,
    }),
    evalCtx: assembleEvalTipsContext({
      cleanDate,
      phase,
      isPastDay,
      seed,
      profile,
      aiRecommendation,
      base,
      sleepEnergy,
      notes,
      foods,
      lateCaffeine,
      circadian,
      limitsAndLogging,
      sparseAndDrift,
    }),
  };
};
