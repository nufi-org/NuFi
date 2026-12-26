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

export const resolvePhaseAndPastDay = (
  cleanDate: string,
  now: Date,
  aiRecommendation: DailyTipsCoachSnapshot | null,
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
): { phase: TimeOfDayPhase; isPastDay: boolean } => {
  const unifiedTimeVerified =
    !unifiedState.isUnifiedContractValid ||
    (unifiedState.timeBindingApplied &&
      unifiedState.timeBasis !== "time_unverified");
  const rawUnifiedTimeOfDay = aiRecommendation?.dailyContext?.timeOfDay;
  const phase: TimeOfDayPhase =
    unifiedState.isUnifiedContractValid && rawUnifiedTimeOfDay
      ? rawUnifiedTimeOfDay === "late_night"
        ? "night"
        : rawUnifiedTimeOfDay
      : resolveTimeOfDayPhase(cleanDate, now);
  const isPastDay =
    phase === "past_day" ||
    (unifiedState.isUnifiedContractValid && !unifiedTimeVerified);
  return { phase, isPastDay };
};

export const resolveEstimatedSweatMinutes = (
  dayEntry: DayScheduleEntry | undefined,
  doesExercise: boolean,
): number => {
  if (
    dayEntry?.hasTraining &&
    typeof dayEntry.trainingDurationMinutes === "number" &&
    dayEntry.trainingDurationMinutes > 0
  ) {
    return Math.round(dayEntry.trainingDurationMinutes);
  }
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
  const hasCustomBedtime = Boolean(
    (executionLog?.usualBedtime && executionLog.usualBedtime.trim()) ||
      (profile.usualBedtime && profile.usualBedtime.trim()),
  );
  const schedule =
    aiRecommendation?.dailyContext?.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: aiRecommendation?.dailyContext?.timezone ?? null,
      usualWakeTime: profile.usualWakeTime ?? null,
      usualBedtime: executionLog?.usualBedtime ?? profile.usualBedtime ?? null,
      scheduleNotesText: [
        notes.mealTimingRaw,
        notes.adjustmentNotesRaw,
        notes.profileNotesRaw,
      ].join(" "),
      nightShift: notes.isNightShift,
    });

  const localTimeParsed = parseHHMMToDecimalHour(
    aiRecommendation?.dailyContext?.localTime,
  );
  const nowDecimalHour =
    localTimeParsed ?? now.getHours() + now.getMinutes() / 60;
  const relPos = evaluateRelativeDayPosition(nowDecimalHour, schedule);
  const hoursUntilBed =
    typeof aiRecommendation?.dailyContext?.hoursUntilBedtime === "number"
      ? aiRecommendation.dailyContext.hoursUntilBedtime
      : !isPastDay
        ? relPos.hoursUntilBedtime
        : null;

  return {
    hasCustomBedtime,
    circadian: {
      chronotypeTier: schedule.tier,
      hasCustomBedtime,
      bedtimeLabel: schedule.bedLocalTime,
      lastMealCutoffLabel: schedule.lastMealCutoffLocalTime,
      caffeineCutoffLabel: formatDecimalHourHHMM(schedule.lateCaffeineCutoffHour),
      hoursUntilBed,
      isNearBedtimeCutoff:
        !isPastDay &&
        ((hoursUntilBed !== null && hoursUntilBed <= 3.5) ||
          relPos.isDinnerBufferOrLater),
      isPastCaffeineCutoff: !isPastDay && relPos.isPastCaffeineCutoff,
      isSleepWindow: !isPastDay && relPos.isSleepWindow,
      timezoneShiftDetected: Boolean(
        aiRecommendation?.dailyContext?.timezoneShiftDetected ||
          aiRecommendation?.diagnostics?.timezoneShiftDetected,
      ),
    },
  };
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
  const snap = aiRecommendation?.targetsSnapshot;
  const caloriesConsumed =
    typeof snap?.caloriesConsumed === "number" &&
    snap.caloriesConsumed > foods.totalCalories
      ? snap.caloriesConsumed
      : foods.totalCalories;
  const proteinIntake =
    typeof snap?.proteinConsumed === "number" &&
    snap.proteinConsumed > foods.totalProtein
      ? snap.proteinConsumed
      : foods.totalProtein;
  const proteinPerKg = proteinIntake / (weightKg > 0 ? weightKg : 70);
  const recentLoggedDaysCount =
    typeof aiRecommendation?.historyInsights?.recentDaysCount === "number"
      ? aiRecommendation.historyInsights.recentDaysCount
      : 0;

  return {
    limits: {
      calorieTarget: targets.effectiveCalorieTarget,
      caloriesConsumed,
      isCalorieSurplusOverLimit:
        targets.effectiveCalorieTarget > 0 &&
        caloriesConsumed >= targets.effectiveCalorieTarget * 1.15,
      proteinPerKg,
      isExtremeProteinIntake: proteinIntake > 0 && proteinPerKg >= 2.6,
      isOverhydration:
        foods.waterMl >= 4500 ||
        (foods.waterTargetMl > 0 &&
          foods.waterMl >= Math.max(3800, foods.waterTargetMl * 1.65)),
    },
    logging: {
      noMealsLoggedToday: foods.totalItems === 0,
      noMealsByMiddayOrLater:
        !isPastDay && foods.totalItems === 0 && isMiddayOrLaterPhase(phase),
      waterOnlyDay: foods.totalItems === 0 && foods.waterMl > 0,
      supplementsOnlyDay:
        foods.totalItems > 0 && foods.totalCalories < 60 && takesSupplements,
      eveningUnderlogged:
        !isPastDay &&
        isEveningOrNightPhase(phase) &&
        foods.totalItems > 0 &&
        targets.effectiveCalorieTarget > 0 &&
        caloriesConsumed < targets.effectiveCalorieTarget * 0.35,
      recentLoggedDaysCount,
      hasSparseRecentHistory:
        typeof aiRecommendation?.historyInsights?.recentDaysCount === "number" &&
        recentLoggedDaysCount >= 1 &&
        recentLoggedDaysCount <= 2,
      isPastDayUnderlogged:
        isPastDay &&
        targets.effectiveCalorieTarget > 0 &&
        caloriesConsumed > 0 &&
        caloriesConsumed < targets.effectiveCalorieTarget * 0.45,
    },
  };
};

const resolveSparseAndDriftSignals = (params: {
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
}) => {
  const {
    nutritionState,
    aiRecommendation,
    executionLog,
    isNightShift,
    targetsExplicitlyUnconfigured,
    sleepHours,
    stateTags,
    mealsPerDay,
    dietaryPattern,
    isCutting,
    hasCustomBedtime,
  } = params;
  const { profile } = nutritionState;
  const checkIns = Array.isArray(nutritionState.checkIns)
    ? nutritionState.checkIns
    : [];
  const missedOrAdjustedDaysThisWeek = Object.values(
    nutritionState.weeklySchedule ?? {},
  ).filter(
    (d) =>
      d?.executionLog?.adherenceStatus === "missed" ||
      d?.executionLog?.adherenceStatus === "adjusted",
  ).length;
  const lastTwoCheckIns = checkIns.slice(-2);
  const lowAdherenceStreak =
    lastTwoCheckIns.length >= 2 &&
    lastTwoCheckIns.every((c) => Number(c.adherencePct ?? 100) < 75);
  const weeksInDeficit = Number(nutritionState.calibration?.weeksInDeficit ?? 0);
  const dietBreakFlagged = Boolean(
    aiRecommendation?.activeScenarios?.some((s) =>
      /diet.?break/i.test(s.id ?? ""),
    ),
  );
  const hasBodyComposition =
    (typeof profile.directBodyFatPct === "number" &&
      profile.directBodyFatPct > 0) ||
    Boolean(
      profile.circumferences?.waist?.[0] &&
        profile.circumferences.waist[0] > 0,
    );
  const waterConsistencyDays = Math.max(
    0,
    Math.round(Number(profile.waterConsistencyDays ?? 0)),
  );
  const hasCustomMealPrefs =
    mealsPerDay !== 3 ||
    Boolean(profile.mainMealOrder && profile.mainMealOrder.length > 0);

  return {
    sparseInputs: {
      targetsUnconfigured:
        targetsExplicitlyUnconfigured ||
        !(profile.weightKg > 0 && profile.heightCm > 0 && profile.age > 0),
      isStandardTier: nutritionState.systemTier === "standard",
      healthNotConfirmed: profile.healthStatusConfirmed === false,
      missingBedtime: !hasCustomBedtime && !isNightShift,
      missingBodyComposition: !hasBodyComposition,
      waterConsistencyDays,
      lowWaterConsistency: waterConsistencyDays <= 1,
      noCheckInsYet: checkIns.length === 0,
      emptyDailyStateTags:
        stateTags.length === 0 &&
        sleepHours === null &&
        !executionLog?.wakeFeeling &&
        !executionLog?.energyLevel,
      hasDietaryPatternConfigured: Boolean(
        dietaryPattern !== "omnivore" ||
          (profile.foodSources?.proteinSources?.length ?? 0) > 0 ||
          (profile.foodSources?.fatSources?.length ?? 0) > 0 ||
          (profile.foodSources?.fiberSources?.length ?? 0) > 0,
      ),
      hasCustomMealPrefs,
    },
    drift: {
      weeksInDeficit,
      longDeficitNeedsBreak:
        isCutting && (weeksInDeficit >= 6 || dietBreakFlagged),
      missedWorkoutToday: executionLog?.adherenceStatus === "missed",
      missedOrAdjustedDaysThisWeek,
      lowAdherenceStreak,
      plateauOrDriftRisk:
        missedOrAdjustedDaysThisWeek >= 2 ||
        lowAdherenceStreak ||
        Boolean(
          aiRecommendation?.activeScenarios?.some((s) =>
            /plateau|drift/i.test(s.id ?? ""),
          ),
        ),
    },
  };
};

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

const assembleEvalTipsContext = (params: {
  cleanDate: string;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  seed: number;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  aiRecommendation: DailyTipsCoachSnapshot | null;
  base: BaseProfileContext;
  sleepEnergy: SleepEnergySignals;
  notes: ParsedNotesContext;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  lateCaffeine: boolean;
  circadian: CircadianSignalBundle["circadian"];
  limitsAndLogging: LimitAndLoggingSignals;
  sparseAndDrift: SparseAndDriftSignals;
}): DailyTipEvalContext => {
  const {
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
  } = params;

  return {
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
    neglected: {
      isTeen: base.age > 0 && base.age < 18,
      isLactating: profile.physiologicalStatus === "lactating",
      noProduceToday:
        foods.totalItems > 0 &&
        !foods.hasLeafyGreens &&
        !foods.hasBerriesOrFruit &&
        !foods.hasCruciferous &&
        !foods.hasTomato &&
        foods.fiberG < 10,
      noWaterLoggedToday: foods.waterMl === 0,
    },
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
