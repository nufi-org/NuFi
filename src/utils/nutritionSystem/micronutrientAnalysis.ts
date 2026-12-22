import type {
  ActivityFallbackNotices,
  AdherenceStatus,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  MenstrualCyclePhase,
  MicronutrientAnalyzedItem,
  MicronutrientInteractionAlert,
  MicronutrientsAnalysisResult,
  MicronutrientSeverityStatus,
  MicronutrientTarget,
  MicronutrientTrendDirection,
  NutritionSystemState,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";
import type {
  AppUsageSignals,
  DailyTrackedNutritionTotals,
} from "./capabilities";
import {
  formatLocalDateKey,
  parseIsoDateToDayOfWeek,
  resolveActiveDailyTargets,
} from "./activeTargets";
import {
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "./energyExpenditure";
import { computeStandardTierSummary } from "./standardTier";
import { classifySportTypeSemantic } from "./semanticParser";
import {
  computeMicronutrientsForLoad,
  MICRONUTRIENT_SCIENTIFIC_SPECS,
  type SportMicronutrientProfile,
} from "./micronutrientsModel";

const roundTo = (value: number, decimals = 1): number => {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const safeNonNegative = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;

const STANDARD_SWEAT_MINUTES: Record<StandardActivityLevel, number> = {
  sedentary: 0,
  light: 20,
  moderate: 35,
  very: 55,
  extra: 75,
};

const TIER2_WORK_SWEAT_MINUTES: Record<Tier2DailyWorkLevel, number> = {
  desk: 8,
  standing: 18,
  light_movement: 28,
  moderate_active: 42,
  heavy_physical: 58,
};

const TIER2_EXERCISE_SWEAT_MINUTES: Record<Tier2ExerciseIntensity, number> = {
  light: 20,
  moderate: 35,
  heavy: 50,
  very_heavy: 70,
};

const TIER3_WORK_SWEAT_MINUTES: Record<WorkMovementLevel, number> = {
  sedentary: 6,
  light_standing: 16,
  moderate_active: 32,
  heavy_physical: 50,
};

/**
 * Classifies free-text sportType (EN + AR) into evidence-backed physiological profiles
 * without over-fitting unrelated inputs.
 */
export const classifySportType = (
  rawSport: string | undefined,
  semanticParsingEnabled = true,
): SportMicronutrientProfile | null => {
  const normalized = (rawSport ?? "").trim().toLowerCase();
  if (!normalized) return null;

  if (
    normalized === "endurance" ||
    normalized === "resistance" ||
    normalized === "explosive" ||
    normalized === "mixed" ||
    normalized === "mobility"
  ) {
    return normalized as SportMicronutrientProfile;
  }

  const semanticHit = classifySportTypeSemantic(
    rawSport,
    semanticParsingEnabled,
  );
  if (semanticHit) {
    return semanticHit;
  }

  if (
    /(run|jog|marathon|cycling|cycle|bike|swim|triathlon|endurance|cardio|row|soccer|football|basketball|tennis|padel|squash|volleyball|running|ركض|جري|ماراثون|سباح|دراج|كارديو|تحمل|كرة|سلة|قدم|تنس|بادل|طائرة)/.test(
      normalized,
    )
  ) {
    return "endurance";
  }

  if (
    /(hiit|sprint|box|kickbox|mma|combat|wrestling|crossfit|plyo|explosive|sprint|martial|ملاكم|قتال|مصارع|انفجار|تقطيع|كروس|فنون)/.test(
      normalized,
    )
  ) {
    return "explosive";
  }

  if (
    /(lift|weight|strength|hypertrophy|powerlift|bodybuild|resistance|gym|calisthenic|upper|lower|push|pull|legs|حديد|مقاوم|أوزان|اوزان|كمال|قوة|أثقال|اثقال|كاليستنكس|جيم)/.test(
      normalized,
    )
  ) {
    return "resistance";
  }

  if (
    /(yoga|stretch|pilates|mobility|recovery|يوجا|يوغا|مرون|اطال|إطال|استشفاء)/.test(
      normalized,
    )
  ) {
    return "mobility";
  }

  return "mixed";
};

const buildRollingWindowDates = (selectedIso: string, days = 7): string[] => {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(selectedIso)
    ? selectedIso
    : formatLocalDateKey(new Date());
  const [y, m, d] = clean.split("-").map(Number);
  const dates: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const dt = new Date(y, m - 1, d - offset);
    dates.push(formatLocalDateKey(dt));
  }
  return dates;
};

interface ResolvedMicronutrientDayContext {
  dayOfWeek: DayOfWeek;
  hasTrainingDay: boolean;
  adherenceStatus: AdherenceStatus;
  sportLabel: string | null;
  sportCategory: SportMicronutrientProfile;
  workoutIntensity: Tier2ExerciseIntensity;
  exertionTier: DayExertionTier;
  workDemandLevel: string;
  dailySweatMinutes: number;
  menstrualPhase: MenstrualCyclePhase;
  menstrualPhaseActive: boolean;
  driverKeys: string[];
  hasScheduleSpecifics: boolean;
  missingInputs: {
    missingSportType: boolean;
    missingExerciseIntensity: boolean;
    missingWorkLevel: boolean;
    tier1StandardMode: boolean;
  };
}

const resolveMicronutrientDayContext = (
  state: NutritionSystemState,
  isoDate: string,
): ResolvedMicronutrientDayContext => {
  const { profile, systemTier, weeklySchedule } = state;
  const dayOfWeek = parseIsoDateToDayOfWeek(isoDate);
  const driverKeys: string[] = [];

  if (profile.physiologicalStatus === "pregnant") {
    driverKeys.push("pregnant");
  } else if (profile.physiologicalStatus === "lactating") {
    driverKeys.push("lactating");
  } else {
    driverKeys.push("sex_age");
  }

  const effectiveDiet =
    profile.foodSources?.dietaryPattern ??
    (profile.currentEatingHabit === "vegan_plant" ? "vegan" : "omnivore");
  if (effectiveDiet === "vegan" || effectiveDiet === "vegetarian") {
    driverKeys.push("plant_bioavailability");
  }

  if (profile.sunExposure === "minimal") {
    driverKeys.push("sun_low");
  }

  if (systemTier === "standard") {
    const sweatMin = STANDARD_SWEAT_MINUTES[profile.standardActivityLevel] ?? 20;
    driverKeys.push(`activity_${profile.standardActivityLevel}`);
    return {
      dayOfWeek,
      hasTrainingDay: sweatMin >= 35,
      adherenceStatus: "as_planned",
      sportLabel: null,
      sportCategory: "none",
      workoutIntensity: "moderate",
      exertionTier:
        sweatMin >= 55 ? "high" : sweatMin >= 35 ? "moderate" : sweatMin > 0 ? "light" : "rest",
      workDemandLevel: profile.standardActivityLevel,
      dailySweatMinutes: sweatMin,
      menstrualPhase: "not_applicable",
      menstrualPhaseActive: false,
      driverKeys,
      hasScheduleSpecifics: false,
      missingInputs: {
        missingSportType: true,
        missingExerciseIntensity: true,
        missingWorkLevel: true,
        tier1StandardMode: true,
      },
    };
  }

  if (systemTier === "recommended") {
    const workMin = TIER2_WORK_SWEAT_MINUTES[profile.dailyWorkLevel] ?? 8;
    const sportCategory: SportMicronutrientProfile = profile.doesExercise
      ? profile.exerciseType ?? "mixed"
      : "none";
    const resolvedIntensity: Tier2ExerciseIntensity =
      profile.exerciseIntensity ?? "moderate";

    const rawExerciseMin = profile.doesExercise
      ? (TIER2_EXERCISE_SWEAT_MINUTES[resolvedIntensity] ?? 35) *
        (sportCategory === "mobility" ? 0.5 : 1)
      : 0;

    driverKeys.push(`work_${profile.dailyWorkLevel ?? "desk"}`);
    if (profile.doesExercise) {
      driverKeys.push(`sport_${sportCategory}`);
      driverKeys.push(`intensity_${resolvedIntensity}`);
    } else {
      driverKeys.push("no_exercise");
    }

    const missingSport = Boolean(profile.doesExercise && !profile.exerciseType);
    const missingIntensity = Boolean(profile.doesExercise && !profile.exerciseIntensity);
    const missingWork = !profile.dailyWorkLevel;

    return {
      dayOfWeek,
      hasTrainingDay: profile.doesExercise,
      adherenceStatus: "as_planned",
      sportLabel: profile.doesExercise ? (profile.exerciseType ?? "mixed") : null,
      sportCategory,
      workoutIntensity: resolvedIntensity,
      exertionTier: !profile.doesExercise
        ? workMin >= 40
          ? "moderate"
          : "light"
        : resolvedIntensity === "heavy" || resolvedIntensity === "very_heavy"
          ? "high"
          : "moderate",
      workDemandLevel: profile.dailyWorkLevel ?? "desk",
      dailySweatMinutes: Math.round(workMin + rawExerciseMin),
      menstrualPhase: "not_applicable",
      menstrualPhaseActive: false,
      driverKeys,
      hasScheduleSpecifics: true,
      missingInputs: {
        missingSportType: missingSport,
        missingExerciseIntensity: missingIntensity,
        missingWorkLevel: missingWork,
        tier1StandardMode: false,
      },
    };
  }

  // Tier 3 ("advanced"): day-by-day schedule calibration with safe fallback
  const entry: DayScheduleEntry | undefined = weeklySchedule?.[dayOfWeek];
  if (!entry) {
    const fallbackWorkMin = TIER2_WORK_SWEAT_MINUTES[profile.dailyWorkLevel] ?? 8;
    const fallbackSport: SportMicronutrientProfile = profile.doesExercise
      ? profile.exerciseType
      : "none";
    const fallbackExMin = profile.doesExercise
      ? TIER2_EXERCISE_SWEAT_MINUTES[profile.exerciseIntensity] ?? 35
      : 0;
    driverKeys.push("schedule_fallback");
    return {
      dayOfWeek,
      hasTrainingDay: profile.doesExercise,
      adherenceStatus: "as_planned",
      sportLabel: profile.doesExercise ? profile.exerciseType : null,
      sportCategory: fallbackSport,
      workoutIntensity: profile.exerciseIntensity ?? "moderate",
      exertionTier: "moderate",
      workDemandLevel: profile.dailyWorkLevel ?? "desk",
      dailySweatMinutes: Math.round(fallbackWorkMin + fallbackExMin),
      menstrualPhase: "not_applicable",
      menstrualPhaseActive: false,
      driverKeys,
      hasScheduleSpecifics: false,
      missingInputs: {
        missingSportType: Boolean(profile.doesExercise && !profile.exerciseType),
        missingExerciseIntensity: Boolean(profile.doesExercise && !profile.exerciseIntensity),
        missingWorkLevel: !profile.dailyWorkLevel,
        tier1StandardMode: false,
      },
    };
  }

  const adherenceStatus: AdherenceStatus =
    entry.executionLog?.adherenceStatus ?? "as_planned";
  const plannedTier = resolveEffectiveExertionTier(entry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const tierHasTraining =
    Boolean(entry.hasTraining) ||
    plannedTier === "moderate" ||
    plannedTier === "high";

  const workSweatMin = TIER3_WORK_SWEAT_MINUTES[entry.workMovement] ?? 6;
  if (entry.workMovement !== "sedentary") {
    driverKeys.push(`work_${entry.workMovement}`);
  }

  // Walking & non-exercise steps contribution (avoiding artificial sport factors for non-athletes)
  const explicitWalkMin =
    typeof entry.mandatoryWalkingMinutes === "number" &&
    Number.isFinite(entry.mandatoryWalkingMinutes) &&
    entry.mandatoryWalkingMinutes >= 0
      ? entry.mandatoryWalkingMinutes
      : null;
  const explicitSteps =
    typeof entry.nonExerciseSteps === "number" &&
    Number.isFinite(entry.nonExerciseSteps) &&
    entry.nonExerciseSteps >= 0
      ? entry.nonExerciseSteps
      : null;
  const stepsExtraMin =
    explicitSteps !== null && explicitSteps > 4000
      ? (explicitSteps - 4000) / 115
      : 0;
  const baseWalkMin =
    explicitWalkMin !== null
      ? explicitWalkMin
      : explicitSteps !== null
        ? stepsExtraMin
        : tierDefaults.defaultWalkMin;
  const paceFactor =
    entry.walkingPace === "incline"
      ? 1.25
      : entry.walkingPace === "brisk"
        ? 1.0
        : 0.8;
  const walkAdherenceFactor =
    adherenceStatus === "missed" ? 0.6 : adherenceStatus === "adjusted" ? 0.85 : 1.0;
  const effectiveWalkMin = Math.max(0, baseWalkMin * paceFactor * walkAdherenceFactor);

  if (
    (explicitWalkMin !== null && explicitWalkMin >= 30) ||
    (explicitSteps !== null && explicitSteps >= 8000)
  ) {
    driverKeys.push("walking_load");
  }

  const sportFromText = classifySportType(
    entry.sportType,
    state.semanticParsingEnabled !== false,
  );
  const missingSport = Boolean(tierHasTraining && (!entry.sportType || !entry.sportType.trim()));
  const resolvedSportCategory: SportMicronutrientProfile =
    !tierHasTraining || adherenceStatus === "missed"
      ? "none"
      : sportFromText ?? (profile.doesExercise ? profile.exerciseType : "mixed");

  const resolvedWorkoutIntensity: Tier2ExerciseIntensity =
    entry.effortMethod === "explosive"
      ? "very_heavy"
      : entry.effortMethod === "near_failure" || plannedTier === "high"
        ? "heavy"
        : plannedTier === "moderate"
          ? "moderate"
          : profile.exerciseIntensity ?? "moderate";

  let trainSweatMin = 0;
  if (tierHasTraining && adherenceStatus !== "missed") {
    const rawDuration =
      typeof entry.trainingDurationMinutes === "number" &&
      Number.isFinite(entry.trainingDurationMinutes) &&
      entry.trainingDurationMinutes > 0
        ? entry.trainingDurationMinutes
        : tierDefaults.defaultTrainMin;
    const adherenceFactor = adherenceStatus === "adjusted" ? 0.78 : 1.0;
    const effortFactor =
      entry.effortMethod === "explosive"
        ? 1.15
        : entry.effortMethod === "near_failure"
          ? 1.05
          : 1.0;
    const mobilityFactor = resolvedSportCategory === "mobility" ? 0.5 : 1.0;
    trainSweatMin = rawDuration * adherenceFactor * effortFactor * mobilityFactor;
  }

  if (adherenceStatus === "missed" && tierHasTraining) {
    driverKeys.push("missed_training");
  } else if (tierHasTraining) {
    driverKeys.push("training_day");
    if (resolvedSportCategory !== "none") {
      driverKeys.push(`sport_${resolvedSportCategory}`);
    }
    driverKeys.push(`intensity_${resolvedWorkoutIntensity}`);
    driverKeys.push(`tier_${plannedTier}`);
  } else {
    driverKeys.push("rest_day");
  }

  const menstrualPhase: MenstrualCyclePhase =
    entry.executionLog?.menstrualCyclePhase ?? "not_applicable";
  const hasMenstrualTag =
    entry.executionLog?.stateTags?.includes("menstrual_shift") ?? false;
  const menstrualPhaseActive =
    profile.sex === "female" &&
    (menstrualPhase === "menstrual" || hasMenstrualTag);
  if (menstrualPhaseActive) {
    driverKeys.push("menstrual_phase");
  }

  const effectiveExertionTier: DayExertionTier =
    adherenceStatus === "missed" && tierHasTraining ? "rest" : plannedTier;

  const hasScheduleSpecifics = Boolean(
    entry.sportType?.trim() ||
      typeof entry.trainingDurationMinutes === "number" ||
      typeof entry.mandatoryWalkingMinutes === "number" ||
      typeof entry.nonExerciseSteps === "number" ||
      entry.workMovement !== "sedentary" ||
      adherenceStatus !== "as_planned",
  );

  return {
    dayOfWeek,
    hasTrainingDay: tierHasTraining && adherenceStatus !== "missed",
    adherenceStatus,
    sportLabel:
      entry.sportType?.trim() ||
      (tierHasTraining
        ? (sportFromText ?? (profile.doesExercise ? profile.exerciseType : "mixed"))
        : null),
    sportCategory: resolvedSportCategory,
    workoutIntensity: resolvedWorkoutIntensity,
    exertionTier: effectiveExertionTier,
    workDemandLevel: entry.workMovement,
    dailySweatMinutes: Math.round(workSweatMin + effectiveWalkMin + trainSweatMin),
    menstrualPhase,
    menstrualPhaseActive,
    driverKeys,
    hasScheduleSpecifics,
    missingInputs: {
      missingSportType: missingSport,
      missingExerciseIntensity: false,
      missingWorkLevel: !entry.workMovement || entry.workMovement === "sedentary",
      tier1StandardMode: false,
    },
  };
};

const classifyStatus = (
  target: MicronutrientTarget,
  evaluatedIntake: number | null,
  evaluatedSupplemental: number,
  evaluatedPreformedRetinol: number | null,
  isIodineSparse: boolean,
): { status: MicronutrientSeverityStatus; guidanceKey: string | null } => {
  if (evaluatedIntake === null || !Number.isFinite(evaluatedIntake)) {
    return { status: "no_data", guidanceKey: null };
  }

  const spec = MICRONUTRIENT_SCIENTIFIC_SPECS[target.id];
  const ulScope = target.ulScope ?? spec?.ulScope ?? "total";
  const ul = target.ul;
  const ear = target.ear ?? null;

  // 1. Check Upper Intake Risk (two-sided safety grounded in IOM UL & NASEM 2019 CDRR)
  if (ul !== null && ul > 0) {
    if (ulScope === "cdrr") {
      // Sodium: NASEM 2019 CDRR 2300 mg/day, severe chronic concern >= 3400 mg
      const upperAllow = Math.max(ul, target.adjustedTarget);
      if (evaluatedIntake >= 3400) {
        return {
          status: "critical_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.sodiumCriticalHigh",
        };
      }
      if (evaluatedIntake > upperAllow) {
        return {
          status: "attention_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.sodiumAttentionHigh",
        };
      }
    } else if (ulScope === "supplement_or_fortified") {
      // IOM UL applies ONLY to synthetic/supplemental/fortified sources (Mg 350, B3 35, Folate 1000, Vit E 1000)
      if (evaluatedSupplemental > ul) {
        return {
          status: "critical_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.supplementCriticalHigh",
        };
      }
      if (evaluatedSupplemental >= ul * 0.8) {
        return {
          status: "attention_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.supplementAttentionHigh",
        };
      }
    } else if (ulScope === "preformed_retinol") {
      // IOM 3,000 mcg UL applies strictly to preformed retinol (1105/animal/supplement), NOT plant beta-carotene
      const retinolIntake = evaluatedPreformedRetinol ?? evaluatedIntake;
      if (retinolIntake > ul * 1.25) {
        return {
          status: "critical_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.vitACriticalHigh",
        };
      }
      if (retinolIntake >= ul) {
        return {
          status: "attention_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.vitAAttentionHigh",
        };
      }
    } else if (ulScope === "total") {
      if (evaluatedIntake > ul) {
        return {
          status: "critical_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.totalUlCriticalHigh",
        };
      }
      if (evaluatedIntake >= ul * 0.85) {
        return {
          status: "attention_high",
          guidanceKey: "nutritionSystem.micros.hub.guidance.totalUlAttentionHigh",
        };
      }
    }
  }

  // 2. Check Lower Bound Inadequacy (EAR vs RDA/AI)
  if (isIodineSparse) {
    return {
      status: "attention_low",
      guidanceKey: "nutritionSystem.micros.hub.guidance.iodineSparse",
    };
  }

  const personalized = Math.max(0.01, target.adjustedTarget);

  if (ear !== null && ear > 0) {
    if (evaluatedIntake < ear * 0.7 || evaluatedIntake < personalized * 0.45) {
      return {
        status: "critical_low",
        guidanceKey: "nutritionSystem.micros.hub.guidance.criticalLow",
      };
    }
    if (evaluatedIntake < ear || evaluatedIntake < personalized * 0.85) {
      return {
        status: "attention_low",
        guidanceKey: "nutritionSystem.micros.hub.guidance.attentionLow",
      };
    }
  } else {
    // AI nutrients (Sodium, Potassium, B5, Vitamin K)
    if (target.id === "sodium") {
      if (evaluatedIntake < 500 && personalized >= 1750) {
        return {
          status: "attention_low",
          guidanceKey: "nutritionSystem.micros.hub.guidance.sodiumSweatLow",
        };
      }
    } else if (evaluatedIntake < personalized * 0.35) {
      return {
        status: "critical_low",
        guidanceKey: "nutritionSystem.micros.hub.guidance.criticalLow",
      };
    } else if (evaluatedIntake < personalized * 0.7) {
      return {
        status: "attention_low",
        guidanceKey: "nutritionSystem.micros.hub.guidance.attentionLow",
      };
    }
  }

  return {
    status: "optimal",
    guidanceKey: "nutritionSystem.micros.hub.guidance.optimal",
  };
};

const computeWeeklyTrend = (
  values: number[],
): MicronutrientTrendDirection => {
  if (values.length < 3) return "insufficient_data";
  const split = Math.floor(values.length / 2);
  const earlier = values.slice(0, split);
  const recent = values.slice(values.length - split);
  const avgEarlier =
    earlier.reduce((sum, v) => sum + v, 0) / Math.max(1, earlier.length);
  const avgRecent =
    recent.reduce((sum, v) => sum + v, 0) / Math.max(1, recent.length);

  if (avgEarlier === 0 && avgRecent === 0) return "stable";
  if (avgEarlier === 0 && avgRecent > 0) return "rising";

  const relativeChange = (avgRecent - avgEarlier) / Math.max(0.001, avgEarlier);
  if (relativeChange >= 0.12) return "rising";
  if (relativeChange <= -0.12) return "falling";
  return "stable";
};

export interface AnalyzeMicronutrientsParams {
  state: NutritionSystemState;
  plan?: IntegratedNutritionPlan;
  isoDate?: string;
  referenceTodayIso?: string;
  appSignals?: AppUsageSignals;
  evaluationMode?: "cadence_default" | "selected_day_only";
}

const resolveDailyTargetCalories = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan | undefined,
  isoDate: string,
): number => {
  if (plan) {
    const active = resolveActiveDailyTargets(state, plan, isoDate);
    if (Number.isFinite(active.targetCalories) && active.targetCalories > 0) {
      return Math.round(active.targetCalories);
    }
  }
  const std = computeStandardTierSummary(
    state.profile,
    state.calibration?.manualCalorieAdjustmentKcal ?? 0,
  );
  return Number.isFinite(std.targetCalories) && std.targetCalories > 0
    ? Math.round(std.targetCalories)
    : 0;
};

/**
 * Minimum plausible full-day calorie intake threshold before warning a user that
 * a past day's food log looks implausibly sparse (40% of target, clamped to 500–900 kcal).
 */
export const computeMinPlausibleDayCalories = (
  dailyTargetKcal: number,
): number => {
  if (!Number.isFinite(dailyTargetKcal) || dailyTargetKcal <= 0) {
    return 700;
  }
  return Math.max(500, Math.min(900, Math.round(dailyTargetKcal * 0.4)));
};

/**
 * Returns true strictly for past days (date < referenceTodayIso) where regular food
 * was logged (foodMealsCount > 0) but total calories are implausibly low for an entire day.
 * Completely unlogged, water-only, and supplement-only days return false.
 */
export const isDayUnderlogged = (params: {
  date: string;
  referenceTodayIso?: string;
  dayLog?: DailyTrackedNutritionTotals;
  dailyTargetKcal: number;
}): boolean => {
  const todayIso =
    params.referenceTodayIso &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.referenceTodayIso)
      ? params.referenceTodayIso
      : formatLocalDateKey(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date) || params.date >= todayIso) {
    return false;
  }
  const dayLog = params.dayLog;
  if (!dayLog) return false;
  const foodMealsCount = dayLog.foodMealsCount ?? dayLog.mealsCount;
  if (foodMealsCount <= 0) return false;
  const loggedCalories = safeNonNegative(dayLog.calories);
  return loggedCalories < computeMinPlausibleDayCalories(params.dailyTargetKcal);
};

const didSupplementNutrientOnDay = (
  dayLog: DailyTrackedNutritionTotals | undefined,
  nutrientId: string,
): boolean => {
  if (!dayLog) return false;
  if (dayLog.supplementedNutrientIds?.includes(nutrientId)) return true;
  const suppVal = safeNonNegative(dayLog.supplementMicronutrientTotals?.[nutrientId]);
  if (suppVal > 0) return true;
  const isSupplementOnlyDay =
    (dayLog.foodMealsCount ?? dayLog.mealsCount) === 0 &&
    ((dayLog.supplementEntriesCount ?? 0) > 0 || Boolean(dayLog.hasSupplementData));
  return isSupplementOnlyDay && safeNonNegative(dayLog.micronutrientTotals?.[nutrientId]) > 0;
};

const getFoodNutrientValue = (
  dayLog: DailyTrackedNutritionTotals | undefined,
  nutrientId: string,
): number => {
  if (!dayLog) return 0;
  if (dayLog.foodMicronutrientTotals !== undefined) {
    return safeNonNegative(dayLog.foodMicronutrientTotals[nutrientId]);
  }
  const totalVal = safeNonNegative(dayLog.micronutrientTotals?.[nutrientId]);
  const suppVal = safeNonNegative(dayLog.supplementMicronutrientTotals?.[nutrientId]);
  return Math.max(0, totalVal - suppVal);
};

export const analyzeMicronutrients = ({
  state,
  plan,
  isoDate,
  referenceTodayIso,
  appSignals = {},
  evaluationMode = "cadence_default",
}: AnalyzeMicronutrientsParams): MicronutrientsAnalysisResult => {
  const effectiveTodayIso =
    referenceTodayIso && /^\d{4}-\d{2}-\d{2}$/.test(referenceTodayIso)
      ? referenceTodayIso
      : formatLocalDateKey(new Date());
  const selectedDate =
    isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
      ? isoDate
      : effectiveTodayIso;

  const dayContext = resolveMicronutrientDayContext(state, selectedDate);
  const veganOverride =
    state.profile.currentEatingHabit === "vegan_plant" ||
    state.profile.foodSources?.dietaryPattern === "vegan";

  const personalizedMicros = computeMicronutrientsForLoad(
    state.profile,
    dayContext.dailySweatMinutes,
    {
      veganOverride,
      sportProfile: dayContext.sportCategory,
      sportLabel: dayContext.sportLabel,
      workoutIntensity: dayContext.workoutIntensity,
      workIntensity: dayContext.workDemandLevel as any,
      hasTrainingDay: dayContext.hasTrainingDay,
      isRestDay: !dayContext.hasTrainingDay,
      menstrualPhaseActive: dayContext.menstrualPhaseActive,
      dailySweatMinutes: dayContext.dailySweatMinutes,
      missingInputs: dayContext.missingInputs,
    },
  );

  const windowDates = buildRollingWindowDates(selectedDate, 7);
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of appSignals.dailyLogs ?? []) {
    if (log?.date && /^\d{4}-\d{2}-\d{2}$/.test(log.date)) {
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

  for (const d of windowDates) {
    const log = logsByDate.get(d);
    const foodMealsCount = log ? (log.foodMealsCount ?? log.mealsCount) : 0;
    const hasSupplement = Boolean(
      log &&
        ((log.supplementEntriesCount ?? 0) > 0 ||
          log.hasSupplementData ||
          (log.supplementedNutrientIds?.length ?? 0) > 0),
    );
    const hasFoodMicros = Boolean(
      log && (log.hasFoodMicronutrientData ?? log.hasMicronutrientData),
    );

    if (!log || foodMealsCount <= 0) {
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
    if (hasFoodMicros) {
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
  const todayFoodMealsCount = todayLog
    ? (todayLog.foodMealsCount ?? todayLog.mealsCount)
    : 0;
  const todayHasFoodLog = todayFoodMealsCount > 0;
  const todayHasFoodMicroData = Boolean(
    todayHasFoodLog &&
      (todayLog?.hasFoodMicronutrientData ?? todayLog?.hasMicronutrientData),
  );
  const todayHasSupplementData = Boolean(
    todayLog &&
      ((todayLog.supplementEntriesCount ?? 0) > 0 ||
        todayLog.hasSupplementData ||
        (todayLog.supplementedNutrientIds?.length ?? 0) > 0),
  );
  const todayHasMicroData = todayHasFoodMicroData || todayHasSupplementData;
  const todayWaterMl = Math.round(
    safeNonNegative(todayLog?.waterMl) ||
      (selectedDate === effectiveTodayIso
        ? safeNonNegative(
            appSignals.todayWaterMl ?? state.profile.dailyWaterLoggedMl,
          )
        : 0),
  );

  const allTargets: MicronutrientTarget[] = [
    ...personalizedMicros.primaryExertion,
    ...personalizedMicros.secondaryReference,
  ];

  const countsByStatus: Record<MicronutrientSeverityStatus, number> = {
    optimal: 0,
    attention_low: 0,
    attention_high: 0,
    critical_low: 0,
    critical_high: 0,
    no_data: 0,
  };

  const items: MicronutrientAnalyzedItem[] = allTargets.map((target) => {
    const spec = MICRONUTRIENT_SCIENTIFIC_SPECS[target.id];
    const cadence = target.cadence ?? spec?.cadence ?? "weekly_averaged";
    const ulScope = target.ulScope ?? spec?.ulScope ?? "total";
    const decimals = target.unit === "mg" && target.adjustedTarget < 10 ? 2 : 1;

    const todaySupplementedThis = didSupplementNutrientOnDay(todayLog, target.id);
    const todayHasNutrientData = todayHasFoodMicroData || todaySupplementedThis;

    const rawToday = todayHasNutrientData
      ? safeNonNegative(todayLog?.micronutrientTotals?.[target.id])
      : null;
    const todayIntake = rawToday !== null ? roundTo(rawToday, decimals) : null;
    const todayFoodIntake = todayHasFoodMicroData
      ? roundTo(getFoodNutrientValue(todayLog, target.id), decimals)
      : null;
    const todaySupplementalIntake = todayHasNutrientData
      ? roundTo(
          safeNonNegative(
            todayLog?.addedOrSupplementTotals?.[target.id] ??
              todayLog?.supplementMicronutrientTotals?.[target.id],
          ),
          decimals,
        )
      : 0;

    // Supplement-only day rule: include supplement-only days ONLY for the supplemented nutrient(s),
    // never treating all other unlogged food nutrients as 0 on that day.
    const nutrientWindowLogs = [
      ...microWindowLogs,
      ...supplementOnlyWindowLogs.filter((dayLog) =>
        didSupplementNutrientOnDay(dayLog, target.id),
      ),
    ];
    const nutrientLoggedDaysCount = nutrientWindowLogs.length;

    let weeklyAverageIntake: number | null = null;
    let weeklyFoodAverageIntake: number | null = null;
    let weeklySupplementalAverage = 0;
    let loggedZeroDays = 0;
    const dailyValues: number[] = [];

    if (microLoggedDaysCount > 0) {
      let foodTotal = 0;
      for (const dayLog of microWindowLogs) {
        foodTotal += getFoodNutrientValue(dayLog, target.id);
      }
      weeklyFoodAverageIntake = roundTo(
        foodTotal / microLoggedDaysCount,
        decimals,
      );
    }

    if (nutrientLoggedDaysCount > 0) {
      let total = 0;
      let supTotal = 0;
      for (const dayLog of nutrientWindowLogs) {
        const val = safeNonNegative(dayLog.micronutrientTotals?.[target.id]);
        if (val === 0) {
          loggedZeroDays += 1;
        }
        total += val;
        supTotal += safeNonNegative(
          dayLog.addedOrSupplementTotals?.[target.id] ??
            dayLog.supplementMicronutrientTotals?.[target.id],
        );
        dailyValues.push(val);
      }
      weeklyAverageIntake = roundTo(total / nutrientLoggedDaysCount, decimals);
      weeklySupplementalAverage = roundTo(
        supTotal / nutrientLoggedDaysCount,
        decimals,
      );
    }

    const todayRetinol =
      target.id === "vitamin_a" &&
      todayHasNutrientData &&
      todayLog?.hasRetinolAssayData
        ? roundTo(safeNonNegative(todayLog.preformedRetinolMcg), decimals)
        : null;

    let weeklyAverageRetinol: number | null = null;
    if (target.id === "vitamin_a" && nutrientLoggedDaysCount > 0) {
      let retinolSum = 0;
      let retinolDays = 0;
      for (const dayLog of nutrientWindowLogs) {
        if (dayLog.hasRetinolAssayData) {
          retinolSum += safeNonNegative(dayLog.preformedRetinolMcg);
          retinolDays += 1;
        }
      }
      if (retinolDays > 0) {
        weeklyAverageRetinol = roundTo(retinolSum / retinolDays, decimals);
      }
    }

    // Cadence rule: weekly_averaged uses rolling mean when >=2 relevant days exist
    // unless evaluationMode === "selected_day_only" (used by AI Nutrition Coach).
    // Unlogged-day rule: if the selected day has NO logged data for this nutrient
    // (todayIntake === null), never fall back to prior days' weekly average or emit
    // an evaluation/status/delta. Unlogged days stay excluded from weeklyAverageIntake.
    const hasSelectedDayNutrientData = todayIntake !== null;
    const useWeeklyPrimary =
      evaluationMode !== "selected_day_only" &&
      hasSelectedDayNutrientData &&
      cadence === "weekly_averaged" &&
      nutrientLoggedDaysCount >= 2;
    const evaluatedIntake = !hasSelectedDayNutrientData
      ? null
      : useWeeklyPrimary
        ? weeklyAverageIntake
        : todayIntake;
    const evaluatedFoodIntake = !hasSelectedDayNutrientData
      ? null
      : useWeeklyPrimary
        ? weeklyFoodAverageIntake
        : todayFoodIntake;
    const evaluatedSupplementalIntake = !hasSelectedDayNutrientData
      ? 0
      : useWeeklyPrimary
        ? weeklySupplementalAverage
        : todaySupplementalIntake;
    const evaluatedPreformedRetinol =
      target.id === "vitamin_a" && hasSelectedDayNutrientData
        ? useWeeklyPrimary
          ? weeklyAverageRetinol
          : todayRetinol
        : null;

    // USDA FoodData Central frequently omits iodine laboratory assays from standard whole foods
    const isIodineSparse =
      hasSelectedDayNutrientData &&
      target.id === "iodine" &&
      evaluatedIntake !== null &&
      evaluatedIntake === 0 &&
      !todaySupplementedThis &&
      (evaluationMode === "selected_day_only"
        ? (todayLog?.foodsWithMicroDataCount ?? 0) > 0
        : microLoggedDaysCount > 0 &&
          !supplementOnlyWindowLogs.some((l) =>
            didSupplementNutrientOnDay(l, "iodine"),
          ) &&
          microWindowLogs.some((l) => (l.foodsWithMicroDataCount ?? 0) > 0));

    const { status, guidanceKey } = classifyStatus(
      target,
      evaluatedIntake,
      evaluatedSupplementalIntake,
      evaluatedPreformedRetinol,
      isIodineSparse,
    );
    countsByStatus[status] += 1;

    const delta =
      evaluatedIntake !== null
        ? roundTo(evaluatedIntake - target.adjustedTarget, decimals)
        : null;
    const deltaPct =
      delta !== null && target.adjustedTarget > 0
        ? Math.round((delta / target.adjustedTarget) * 100)
        : null;

    return {
      id: target.id,
      kind: target.kind,
      category: target.category,
      nameKey: target.nameKey,
      unit: target.unit,
      driType: target.driType,
      cadence,
      baseDri: target.baseDri,
      ear: target.ear ?? null,
      personalizedTarget: target.adjustedTarget,
      ul: target.ul,
      ulScope,
      todayIntake,
      todayFoodIntake,
      todaySupplementalIntake,
      weeklyAverageIntake,
      weeklyFoodAverageIntake,
      weeklySupplementalAverage,
      evaluatedIntake,
      evaluatedFoodIntake,
      evaluatedSupplementalIntake,
      delta,
      deltaPct,
      status,
      trendDirection: computeWeeklyTrend(dailyValues),
      loggedDaysCount: nutrientLoggedDaysCount,
      loggedZeroDays,
      unloggedDaysCount,
      foodSourcesKey:
        spec?.foodSourcesKey ?? "nutritionSystem.micros.hub.sources.general",
      guidanceKey,
      exertionUpliftNoteKey: target.exertionUpliftNoteKey,
      bioavailabilityNoteKey: target.bioavailabilityNoteKey,
      nonExertionalNoticeKey: target.nonExertionalNoticeKey,
      isIodineSparse,
      targetShiftReasonKey: target.targetShiftReasonKey,
      targetShiftParams: target.targetShiftParams,
      isShiftedFromBaseline: target.isShiftedFromBaseline,
      shiftDelta: target.shiftDelta,
      shiftPercent: target.shiftPercent,
    };
  });

  const itemMap = new Map(items.map((item) => [item.id, item]));
  const interactions: MicronutrientInteractionAlert[] = [];

  const allActiveWindowLogs =
    evaluationMode === "selected_day_only"
      ? todayLog
        ? [todayLog]
        : []
      : [...microWindowLogs, ...supplementOnlyWindowLogs];
  const hasCoLoggedPair = (idA: string, idB: string): boolean =>
    allActiveWindowLogs.some(
      (dayLog) =>
        Boolean(
          dayLog.coLoggedNutrientPairs?.[`${idA}_${idB}`] ||
            dayLog.coLoggedNutrientPairs?.[`${idB}_${idA}`],
        ) ||
        (safeNonNegative(dayLog.micronutrientTotals?.[idA]) > 0 &&
          safeNonNegative(dayLog.micronutrientTotals?.[idB]) > 0),
    );
  const hasIronWithCaffeine = allActiveWindowLogs.some(
    (dayLog) =>
      safeNonNegative(dayLog.micronutrientTotals?.iron) > 0 &&
      safeNonNegative(dayLog.caffeineMg) >= 150,
  );

  const ironItem = itemMap.get("iron");
  const vitCItem = itemMap.get("vitamin_c");
  const calciumItem = itemMap.get("calcium");
  const zincItem = itemMap.get("zinc");
  const copperItem = itemMap.get("copper");
  const vitDItem = itemMap.get("vitamin_d");
  const b12Item = itemMap.get("vitamin_b12");
  const folateItem = itemMap.get("folate");

  // Only emit nutrient interaction alerts when the selected day actually has logged
  // micronutrient/supplement data for the relevant nutrients.
  if (todayHasMicroData) {
    if (
      ironItem &&
      vitCItem &&
      ironItem.evaluatedIntake !== null &&
      vitCItem.evaluatedIntake !== null &&
      hasCoLoggedPair("iron", "vitamin_c") &&
      (personalizedMicros.plantIronBioavailabilityActive ||
        ironItem.status === "attention_low" ||
        ironItem.status === "critical_low" ||
        (ironItem.evaluatedSupplementalIntake ?? 0) > 0)
    ) {
      interactions.push({
        id: "iron_vit_c_enhancer",
        severity: "info",
        titleKey: "nutritionSystem.micros.hub.interactions.ironVitCTitle",
        bodyKey: "nutritionSystem.micros.hub.interactions.ironVitCBody",
        nutrientIds: ["iron", "vitamin_c"],
      });
    }

    const calciumCoLoggedWithIron =
      hasCoLoggedPair("iron", "calcium") &&
      calciumItem !== undefined &&
      calciumItem.evaluatedIntake !== null &&
      (calciumItem.evaluatedIntake >= 500 ||
        calciumItem.evaluatedSupplementalIntake > 0);

    if (
      ironItem &&
      ironItem.evaluatedIntake !== null &&
      (calciumCoLoggedWithIron || hasIronWithCaffeine) &&
      (ironItem.status === "attention_low" ||
        ironItem.status === "critical_low" ||
        dayContext.menstrualPhaseActive ||
        (ironItem.evaluatedSupplementalIntake ?? 0) > 0 ||
        calciumCoLoggedWithIron)
    ) {
      interactions.push({
        id: "iron_inhibitors_timing",
        severity: "warning",
        titleKey: "nutritionSystem.micros.hub.interactions.ironCalciumCaffeineTitle",
        bodyKey: "nutritionSystem.micros.hub.interactions.ironCalciumCaffeineBody",
        nutrientIds: ["iron", "calcium"],
      });
    }

    if (
      zincItem &&
      copperItem &&
      zincItem.evaluatedIntake !== null &&
      hasCoLoggedPair("zinc", "copper") &&
      zincItem.evaluatedIntake >= 22 &&
      (copperItem.evaluatedIntake === null ||
        copperItem.evaluatedIntake < copperItem.personalizedTarget * 0.9)
    ) {
      interactions.push({
        id: "zinc_copper_antagonism",
        severity: "warning",
        titleKey: "nutritionSystem.micros.hub.interactions.zincCopperTitle",
        bodyKey: "nutritionSystem.micros.hub.interactions.zincCopperBody",
        nutrientIds: ["zinc", "copper"],
      });
    }

    if (
      vitDItem &&
      calciumItem &&
      vitDItem.evaluatedIntake !== null &&
      calciumItem.evaluatedIntake !== null &&
      hasCoLoggedPair("vitamin_d", "calcium") &&
      (state.profile.sunExposure === "minimal" ||
        vitDItem.status === "attention_low" ||
        vitDItem.status === "critical_low" ||
        calciumItem.status === "attention_low" ||
        calciumItem.status === "critical_low")
    ) {
      interactions.push({
        id: "vit_d_sun_calcium",
        severity:
          vitDItem.status === "critical_low" || calciumItem.status === "critical_low"
            ? "warning"
            : "info",
        titleKey: "nutritionSystem.micros.hub.interactions.vitDCalciumTitle",
        bodyKey: "nutritionSystem.micros.hub.interactions.vitDCalciumBody",
        nutrientIds: ["vitamin_d", "calcium"],
      });
    }

    if (
      b12Item &&
      folateItem &&
      b12Item.evaluatedIntake !== null &&
      folateItem.evaluatedIntake !== null &&
      hasCoLoggedPair("vitamin_b12", "folate") &&
      (b12Item.status === "attention_low" ||
        b12Item.status === "critical_low" ||
        veganOverride) &&
      folateItem.evaluatedSupplementalIntake >= folateItem.personalizedTarget * 0.85
    ) {
      interactions.push({
        id: "b12_folate_masking",
        severity: "warning",
        titleKey: "nutritionSystem.micros.hub.interactions.b12FolateTitle",
        bodyKey: "nutritionSystem.micros.hub.interactions.b12FolateBody",
        nutrientIds: ["vitamin_b12", "folate"],
      });
    }
  }

  // Completeness score & actionable missing input alerts
  const missingInputKeys: string[] = [];
  let completeness = 0;

  const hasDemographics =
    Number.isFinite(state.profile.age) &&
    state.profile.age > 0 &&
    Number.isFinite(state.profile.weightKg) &&
    state.profile.weightKg > 0 &&
    (state.profile.sex === "male" || state.profile.sex === "female");
  if (hasDemographics) completeness += 25;
  else missingInputKeys.push("demographics");

  if (state.profile.sunExposure && state.profile.foodSources?.dietaryPattern) {
    completeness += 15;
  } else {
    missingInputKeys.push("diet_or_sun");
  }

  if (state.systemTier === "standard") {
    completeness += 10;
    missingInputKeys.push("tier1_activity_precision");
  } else if (state.systemTier === "recommended") {
    completeness += 25;
  } else if (dayContext.hasScheduleSpecifics) {
    completeness += 25;
  } else {
    completeness += 15;
    missingInputKeys.push("tier3_day_schedule_details");
  }

  if (microLoggedDaysCount >= 4) completeness += 35;
  else if (microLoggedDaysCount >= 2) completeness += 25;
  else if (microLoggedDaysCount >= 1) completeness += 15;
  else missingInputKeys.push("food_micro_logs");

  if (macroOnlyDaysCount > 0) {
    missingInputKeys.push("macro_only_days");
  }

  if (state.profile.sex === "female" && state.profile.age < 14) {
    missingInputKeys.push("age_range_clamped");
  }

  if (dayContext.missingInputs.missingSportType) {
    missingInputKeys.push("missing_sport_type");
  }
  if (dayContext.missingInputs.missingExerciseIntensity) {
    missingInputKeys.push("missing_exercise_intensity");
  }
  if (dayContext.missingInputs.missingWorkLevel) {
    missingInputKeys.push("missing_work_level");
  }
  if (dayContext.missingInputs.tier1StandardMode) {
    missingInputKeys.push("standard_baseline_mode");
  }

  const completenessScore = Math.min(100, Math.max(0, completeness));
  const requiresMedicalReview =
    countsByStatus.critical_low > 0 ||
    countsByStatus.critical_high > 0 ||
    state.profile.physiologicalStatus === "medical_condition";

  const activityFallbackNotices: ActivityFallbackNotices = {
    hasMissingActivityInputs:
      dayContext.missingInputs.missingSportType ||
      dayContext.missingInputs.missingExerciseIntensity ||
      dayContext.missingInputs.missingWorkLevel ||
      dayContext.missingInputs.tier1StandardMode,
    missingSport: dayContext.missingInputs.missingSportType,
    missingIntensity: dayContext.missingInputs.missingExerciseIntensity,
    missingWork: dayContext.missingInputs.missingWorkLevel,
    tier1StandardMode: dayContext.missingInputs.tier1StandardMode,
  };

  const dailyCalorieTarget = resolveDailyTargetCalories(
    state,
    plan,
    selectedDate,
  );
  const minPlausibleDayCalories =
    computeMinPlausibleDayCalories(dailyCalorieTarget);
  const selectedDayCalories = Math.round(safeNonNegative(todayLog?.calories));
  const isSelectedDayUnderlogged = isDayUnderlogged({
    date: selectedDate,
    referenceTodayIso: effectiveTodayIso,
    dayLog: todayLog,
    dailyTargetKcal: dailyCalorieTarget,
  });

  const underloggedWindowDates = windowDates.filter((d) =>
    isDayUnderlogged({
      date: d,
      referenceTodayIso: effectiveTodayIso,
      dayLog: logsByDate.get(d),
      dailyTargetKcal: resolveDailyTargetCalories(state, plan, d),
    }),
  );

  return {
    selectedDate,
    dayOfWeek: dayContext.dayOfWeek,
    tier: state.systemTier,
    evaluationMode,
    dayContext: {
      hasTrainingDay: dayContext.hasTrainingDay,
      adherenceStatus: dayContext.adherenceStatus,
      sportLabel: dayContext.sportLabel,
      sportCategory: dayContext.sportCategory,
      exertionTier: dayContext.exertionTier,
      workDemandLevel: dayContext.workDemandLevel,
      dailySweatMinutes: dayContext.dailySweatMinutes,
      menstrualPhase: dayContext.menstrualPhase,
    },
    targetDriverKeys: dayContext.driverKeys,
    recommendedHydrationMl: personalizedMicros.recommendedHydrationMl,
    todayWaterMl,
    completenessScore,
    missingInputKeys,
    activityFallbackNotices,
    windowDays: 7,
    loggedDaysCount,
    microLoggedDaysCount,
    supplementOnlyDaysCount,
    unloggedDaysCount,
    waterOnlyDaysCount,
    macroOnlyDaysCount,
    todayHasFoodLog,
    todayHasMicroData,
    todayHasSupplementData,
    dailyCalorieTarget,
    minPlausibleDayCalories,
    selectedDayCalories,
    isSelectedDayUnderlogged,
    underloggedWindowDates,
    items,
    countsByStatus,
    interactions,
    requiresMedicalReview,
    clinicalNoticeKey: personalizedMicros.clinicalLabReferenceNoticeKey,
  };
};
