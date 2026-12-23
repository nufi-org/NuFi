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
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import { buildCatalogDailyTips } from "./catalogBuilder";
import type { DailyTipCoachEval, DailyTipEvalContext } from "./catalogTypes";
import {
  buildCoreDailyTips,
  type ConflictPrecedence,
  type CoreTipsContext,
} from "./coreTipsRules";
import { detectFoodSignals, mergeCoachFoodMetrics } from "./foodSignals";
import {
  MAX_DEFAULT_TIPS,
  hashDateSeed,
  rankAndDeduplicateTips,
  selectDiverseTips,
} from "./primitivesAndSeeds";
import type {
  DailyTipsCoachSnapshot,
  DailyTipsEngineInput,
  PersonalizedDailyTip,
} from "./types";

const FALLBACK_NEGATED = /\b(no|not|never|without)\b|لا|ما|مش|مو/;
const GI_FALLBACK_PATTERN =
  /(stomach|nausea|bloat|reflux|diarrhea|constipat|gi\b|معدة|غثيان|انتفاخ|ارتجاع|اسهال|إسهال|امساك|إمساك|قولون)/;
const HEADACHE_FALLBACK_PATTERN = /(headache|migraine|dizzy|صداع|شقيقة|دوخة)/;
const RAMADAN_FALLBACK_PATTERN =
  /(ramadan|suhoor|suhur|iftar|sahoor|رمضان|سحور|إفطار.?صائم|صيام.?رمضان|صائم|صيام.?إسلامي)/;
const NIGHT_SHIFT_FALLBACK_PATTERN =
  /(night shift|shift work|graveyard shift|overnight shift|مناوبة.?ليلية|شفت.?ليلي|عمل.?ليلي|دوام.?ليلي|وردية.?ليلية)/;

interface ParsedNotesContext {
  readonly symptomsRaw: string;
  readonly mealTimingRaw: string;
  readonly adjustmentNotesRaw: string;
  readonly profileNotesRaw: string;
  readonly giSymptoms: boolean;
  readonly headache: boolean;
  readonly isRamadan: boolean;
  readonly isNightShift: boolean;
  readonly conflictCodes: ReadonlyMap<string, ConflictPrecedence>;
}

interface ExtractedDailyTipContexts {
  readonly cleanDate: string;
  readonly seed: number;
  readonly retiredSet: ReadonlySet<string>;
  readonly coreCtx: CoreTipsContext;
  readonly evalCtx: DailyTipEvalContext;
}

const resolveCleanDate = (date: string, now: Date): string =>
  /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : formatLocalDayKey(now);

const resolvePhaseAndPastDay = (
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

const resolveEstimatedSweatMinutes = (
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

const parseNotesAndConflicts = (
  nutritionState: DailyTipsEngineInput["nutritionState"],
  executionLog: DayScheduleEntry["executionLog"] | undefined,
  stateTags: readonly string[],
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
): ParsedNotesContext => {
  const { profile } = nutritionState;
  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const guardCtx = {
    enabled: semanticEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
    dietaryPattern: profile.foodSources?.dietaryPattern,
  };

  const symptomsRaw = executionLog?.headachesOrSymptoms ?? "";
  const mealTimingRaw = executionLog?.mealTimingNotes ?? "";
  const adjustmentNotesRaw = executionLog?.adjustmentNotes ?? "";
  const profileNotesRaw = profile.foodSources?.notes ?? "";

  const parsedSymptoms = parseNutritionText(symptomsRaw, {
    ...guardCtx,
    field: "headachesOrSymptoms",
  });
  const parsedMealTiming = parseNutritionText(mealTimingRaw, {
    ...guardCtx,
    field: "mealTimingNotes",
  });
  const parsedAdjustmentNotes = parseNutritionText(adjustmentNotesRaw, {
    ...guardCtx,
    field: "adjustmentNotes",
  });
  const parsedProfileNotes = parseNutritionText(profileNotesRaw, {
    ...guardCtx,
    field: "foodSourcesNotes",
  });

  const activeCodes: Record<string, boolean> = {
    ...parsedSymptoms.activeCodes,
    ...parsedMealTiming.activeCodes,
    ...parsedAdjustmentNotes.activeCodes,
    ...parsedProfileNotes.activeCodes,
  };

  const conflictCodes = new Map<string, ConflictPrecedence>();
  for (const conflict of [
    ...(nutritionState.auditLog ?? []),
    ...parsedAdjustmentNotes.conflicts,
    ...parsedMealTiming.conflicts,
    ...parsedSymptoms.conflicts,
    ...parsedProfileNotes.conflicts,
  ]) {
    if (
      conflict.status === "needs_confirmation" &&
      !conflictCodes.has(conflict.code)
    ) {
      conflictCodes.set(conflict.code, conflict.precedence);
    }
  }

  const symptomsText = symptomsRaw.toLowerCase();
  const symptomCombined = `${symptomsText} ${adjustmentNotesRaw.toLowerCase()}`;
  const lifestyleText = [
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
    symptomsRaw,
  ]
    .join(" ")
    .toLowerCase();
  const hasHeadacheGiTag = stateTags.includes("headache_gi");
  const symptomNotNegated = !FALLBACK_NEGATED.test(symptomsText);
  const lifestyleNotNegated = !FALLBACK_NEGATED.test(lifestyleText);

  const giSymptoms =
    hasHeadacheGiTag ||
    (semanticEnabled
      ? Boolean(activeCodes.giSymptomsCue || activeCodes.giRefluxOrIbs)
      : GI_FALLBACK_PATTERN.test(symptomCombined) && symptomNotNegated);
  const headache =
    hasHeadacheGiTag ||
    (semanticEnabled
      ? Boolean(activeCodes.headacheCue || activeCodes.dizzinessSymptom)
      : HEADACHE_FALLBACK_PATTERN.test(symptomCombined) && symptomNotNegated);

  const isRamadan =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.ramadanFasting
      : semanticEnabled
        ? Boolean(activeCodes.ramadanFasting)
        : RAMADAN_FALLBACK_PATTERN.test(lifestyleText) && lifestyleNotNegated;

  const isNightShift =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.nightShift
      : semanticEnabled
        ? Boolean(activeCodes.nightShift)
        : NIGHT_SHIFT_FALLBACK_PATTERN.test(lifestyleText) && lifestyleNotNegated;

  return {
    symptomsRaw,
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
    giSymptoms,
    headache,
    isRamadan,
    isNightShift,
    conflictCodes,
  };
};

const resolveNutritionTargets = (
  profile: DailyTipsEngineInput["nutritionState"]["profile"],
  waterMl: number,
  aiRecommendation: DailyTipsCoachSnapshot | null,
  targetsExplicitlyUnconfigured: boolean,
  age: number,
  isCutting: boolean,
  isBulking: boolean,
) => {
  const snap = aiRecommendation?.targetsSnapshot;
  const effectiveWaterMl =
    waterMl > 0
      ? waterMl
      : typeof snap?.waterConsumedMl === "number" && snap.waterConsumedMl > 0
        ? snap.waterConsumedMl
        : 0;
  const effectiveWaterTargetMl = targetsExplicitlyUnconfigured
    ? 0
    : typeof snap?.waterTargetMl === "number" && snap.waterTargetMl > 0
      ? snap.waterTargetMl
      : Math.max(2000, Math.round((profile.weightKg || 70) * 32));
  const effectiveProteinTargetG = targetsExplicitlyUnconfigured
    ? 0
    : typeof snap?.proteinTarget === "number" && snap.proteinTarget > 0
      ? snap.proteinTarget
      : Math.max(60, Math.round((profile.weightKg || 70) * 1.4));
  const isMinorProfile = age < 18;
  const effectiveCalorieTarget = targetsExplicitlyUnconfigured
    ? 0
    : typeof snap?.caloriesTarget === "number" && snap.caloriesTarget > 0
      ? snap.caloriesTarget
      : profile.weightKg > 0
        ? Math.max(
            isMinorProfile ? 0 : 1200,
            Math.round(
              profile.weightKg *
                (isCutting && !isMinorProfile ? 24 : isBulking ? 36 : 30),
            ),
          )
        : 0;

  return {
    effectiveWaterMl,
    effectiveWaterTargetMl,
    effectiveProteinTargetG,
    effectiveCalorieTarget,
  };
};

const buildCoachEval = (
  aiRecommendation: DailyTipsCoachSnapshot | null,
): DailyTipCoachEval => {
  const scoreBreakdown = aiRecommendation?.scoreBreakdown;
  const historyInsights = aiRecommendation?.historyInsights;
  const fq = aiRecommendation?.foodQualitySummary;
  const toNum = (v: number | null | undefined): number | null =>
    typeof v === "number" ? v : null;

  return {
    overall: toNum(scoreBreakdown?.overall),
    macroAlignment: toNum(scoreBreakdown?.macroAlignment),
    foodQuality: toNum(scoreBreakdown?.foodQuality),
    hydration: toNum(scoreBreakdown?.hydration),
    micronutrients: toNum(scoreBreakdown?.micronutrients),
    recoveryAndTiming: toNum(scoreBreakdown?.recoveryAndTiming),
    upfCount:
      typeof fq?.ultraProcessedCount === "number" ? fq.ultraProcessedCount : 0,
    lowProduceHistory:
      typeof historyInsights?.lowProduceDaysCount === "number" &&
      historyInsights.lowProduceDaysCount >= 2,
    lowDiversityHistory:
      typeof historyInsights?.uniqueFoodsCount === "number" &&
      historyInsights.recentDaysCount !== undefined &&
      historyInsights.recentDaysCount >= 3 &&
      historyInsights.uniqueFoodsCount <= 8,
    noFishHistory:
      historyInsights?.hasFishInHistory === false &&
      (historyInsights?.recentDaysCount ?? 0) >= 2,
    inputsActiveCount: aiRecommendation?.inputsActiveCount ?? 0,
  };
};

const isEveningOrNightPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "evening" || phase === "night";

const isMiddayOrLaterPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "midday" ||
  phase === "afternoon" ||
  phase === "evening" ||
  phase === "night";

const extractDailyTipContexts = (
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

  const dayOfWeek = parseIsoDateToDayOfWeek(cleanDate);
  const isWeekend =
    dayOfWeek === "friday" || dayOfWeek === "saturday" || dayOfWeek === "sunday";
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const { profile } = nutritionState;
  const clinical = extractClinicalFlags(profile);
  const sport = resolveSportContext(
    nutritionState,
    dayEntry,
    resolveEstimatedSweatMinutes(dayEntry, profile.doesExercise),
  );

  const configuredMainSlots = resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  const firstMainSlot = configuredMainSlots[0] ?? "breakfast";
  const lastMainSlot =
    configuredMainSlots[configuredMainSlots.length - 1] ?? "dinner";

  const age = profile.age ?? 30;
  const isOlderAdult = age >= 60;
  const mealsPerDay = Math.max(
    1,
    Math.min(6, Math.round(profile.mealsPerDay || 3)),
  );
  const takesSupplements = Boolean(profile.takesSupplements);
  const dietaryPattern = profile.foodSources?.dietaryPattern ?? "omnivore";
  const isPlantBased =
    dietaryPattern === "vegan" || dietaryPattern === "vegetarian";
  const isCutting = profile.goal === "cut";
  const isBulking = profile.goal === "bulk";
  const fastCutPace = isCutting && profile.goalPace === "aggressive";
  const targetsExplicitlyUnconfigured =
    unifiedState.isUnifiedContractValid && !unifiedState.targetsConfigured;

  const targets = resolveNutritionTargets(
    profile,
    waterMl,
    aiRecommendation,
    targetsExplicitlyUnconfigured,
    age,
    isCutting,
    isBulking,
  );

  const foodsRaw = detectFoodSignals({
    meals,
    firstMainSlot,
    lastMainSlot,
    waterMl: targets.effectiveWaterMl,
    targetWaterMl: targets.effectiveWaterTargetMl,
    targetProteinG: targets.effectiveProteinTargetG,
  });
  const foods = mergeCoachFoodMetrics(foodsRaw, aiRecommendation);

  const executionLog = dayEntry?.executionLog;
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

  const notes = parseNotesAndConflicts(
    nutritionState,
    executionLog,
    stateTags,
    unifiedState,
  );
  const menstrualPhase = executionLog?.menstrualCyclePhase === "menstrual";
  const lutealPhase = executionLog?.menstrualCyclePhase === "luteal";
  const isMenstrualOrLowIronRisk =
    menstrualPhase ||
    clinical.anemiaOrLowIron ||
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "postpartum";

  const lateCaffeine =
    unifiedState.isUnifiedContractValid && unifiedState.stateFlags
      ? unifiedState.stateFlags.lateCaffeineFlag
      : detectLateCaffeine({
          dayEntry,
          meals: meals as Record<string, Food[]>,
          now,
          targetDateIso: cleanDate,
          timeBindingApplied: true,
          timezone: aiRecommendation?.dailyContext?.timezone,
          circadianSchedule: undefined,
          semanticParsingEnabled: nutritionState.semanticParsingEnabled !== false,
        });
  const hasCaffeineEveningOrLogged =
    foods.hasTeaOrCoffee || lateCaffeine || hasPoorSleep;

  const isDeskWork =
    profile.dailyWorkLevel === "desk" ||
    dayEntry?.workMovement === "sedentary";
  const isPhysicalWork =
    profile.dailyWorkLevel === "moderate_active" ||
    profile.dailyWorkLevel === "heavy_physical" ||
    dayEntry?.workMovement === "moderate_active" ||
    dayEntry?.workMovement === "heavy_physical";
  const hasOliveOilPref = (profile.foodSources?.fatSources ?? []).some((s) =>
    /olive|زيتون/i.test(s),
  );
  const hasEveningWorkout = sport.workoutTiming === "evening";

  const resolvedCircadianSchedule =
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
  const relPos = evaluateRelativeDayPosition(
    nowDecimalHour,
    resolvedCircadianSchedule,
  );
  const hoursUntilBed =
    typeof aiRecommendation?.dailyContext?.hoursUntilBedtime === "number"
      ? aiRecommendation.dailyContext.hoursUntilBedtime
      : !isPastDay
        ? relPos.hoursUntilBedtime
        : null;

  const snap = aiRecommendation?.targetsSnapshot;
  const effectiveCaloriesConsumed =
    typeof snap?.caloriesConsumed === "number" &&
    snap.caloriesConsumed > foods.totalCalories
      ? snap.caloriesConsumed
      : foods.totalCalories;
  const effectiveProteinIntake =
    typeof snap?.proteinConsumed === "number" &&
    snap.proteinConsumed > foods.totalProtein
      ? snap.proteinConsumed
      : foods.totalProtein;
  const proteinPerKg =
    effectiveProteinIntake / (profile.weightKg > 0 ? profile.weightKg : 70);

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
  const recentLoggedDaysCount =
    typeof aiRecommendation?.historyInsights?.recentDaysCount === "number"
      ? aiRecommendation.historyInsights.recentDaysCount
      : 0;
  const hasCustomBedtime = Boolean(
    (executionLog?.usualBedtime && executionLog.usualBedtime.trim()) ||
      (profile.usualBedtime && profile.usualBedtime.trim()),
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
  const seed = hashDateSeed(cleanDate);

  const coreCtx: CoreTipsContext = {
    phase,
    isPastDay,
    mealsPerDay,
    takesSupplements,
    isPlantBased,
    isCutting,
    isBulking,
    isOlderAdult,
    hasOliveOilPref,
    hasPoorSleep,
    hasHighStress,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    isMenstrualOrLowIronRisk,
    hasCaffeineEveningOrLogged,
    clinical,
    sport,
    foods,
    conflictCodes: notes.conflictCodes,
  };

  const evalCtx: DailyTipEvalContext = {
    cleanDate,
    phase,
    isPastDay,
    dayOfWeek,
    isWeekend,
    seed,
    age,
    isOlderAdult,
    mealsPerDay,
    takesSupplements,
    dietaryPattern,
    isPlantBased,
    isCutting,
    isBulking,
    fastCutPace,
    physiologicalStatus: profile.physiologicalStatus ?? "standard",
    hasOliveOilPref,
    clinical,
    sport,
    isDeskWork,
    isPhysicalWork,
    hasPoorSleep,
    sleepHours,
    hasHighStress,
    poorWakeFeeling,
    lowEnergy,
    giSymptoms: notes.giSymptoms,
    headache: notes.headache,
    menstrualPhase,
    lutealPhase,
    isRamadan: notes.isRamadan,
    isNightShift: notes.isNightShift,
    lateCaffeine,
    hasEveningWorkout,
    circadian: {
      chronotypeTier: resolvedCircadianSchedule.tier,
      hasCustomBedtime,
      bedtimeLabel: resolvedCircadianSchedule.bedLocalTime,
      lastMealCutoffLabel: resolvedCircadianSchedule.lastMealCutoffLocalTime,
      caffeineCutoffLabel: formatDecimalHourHHMM(
        resolvedCircadianSchedule.lateCaffeineCutoffHour,
      ),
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
    limits: {
      calorieTarget: targets.effectiveCalorieTarget,
      caloriesConsumed: effectiveCaloriesConsumed,
      isCalorieSurplusOverLimit:
        targets.effectiveCalorieTarget > 0 &&
        effectiveCaloriesConsumed >= targets.effectiveCalorieTarget * 1.15,
      proteinPerKg,
      isExtremeProteinIntake: effectiveProteinIntake > 0 && proteinPerKg >= 2.6,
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
        effectiveCaloriesConsumed < targets.effectiveCalorieTarget * 0.35,
      recentLoggedDaysCount,
      hasSparseRecentHistory:
        typeof aiRecommendation?.historyInsights?.recentDaysCount === "number" &&
        recentLoggedDaysCount >= 1 &&
        recentLoggedDaysCount <= 2,
      isPastDayUnderlogged:
        isPastDay &&
        targets.effectiveCalorieTarget > 0 &&
        effectiveCaloriesConsumed > 0 &&
        effectiveCaloriesConsumed < targets.effectiveCalorieTarget * 0.45,
    },
    sparseInputs: {
      targetsUnconfigured:
        targetsExplicitlyUnconfigured ||
        !(profile.weightKg > 0 && profile.heightCm > 0 && profile.age > 0),
      isStandardTier: nutritionState.systemTier === "standard",
      healthNotConfirmed: profile.healthStatusConfirmed === false,
      missingBedtime: !hasCustomBedtime && !notes.isNightShift,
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
    neglected: {
      isTeen: age > 0 && age < 18,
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

  return { cleanDate, seed, retiredSet, coreCtx, evalCtx };
};

export const generatePersonalizedDailyTips = (
  input: DailyTipsEngineInput,
): PersonalizedDailyTip[] => {
  const ctx = extractDailyTipContexts(input);
  const candidates = [
    ...buildCoreDailyTips(ctx.coreCtx),
    ...buildCatalogDailyTips(ctx.evalCtx),
  ];
  const uniqueRanked = rankAndDeduplicateTips(
    candidates,
    ctx.cleanDate,
    ctx.seed,
    ctx.retiredSet,
  );
  return selectDiverseTips(uniqueRanked, input.maxTips ?? MAX_DEFAULT_TIPS);
};
