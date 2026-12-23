import type {
  AdherenceStatus,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  MenstrualCyclePhase,
  NutritionSystemState,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";
import { parseIsoDateToDayOfWeek } from "../activeTargets";
import {
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "../energyExpenditure";
import type { SportMicronutrientProfile } from "../micronutrientsModel";
import {
  classifySportType,
  STANDARD_SWEAT_MINUTES,
  TIER2_EXERCISE_SWEAT_MINUTES,
  TIER2_WORK_SWEAT_MINUTES,
  TIER3_WORK_SWEAT_MINUTES,
} from "./sportAndTargets";

export type WorkDemandLevel =
  | StandardActivityLevel
  | Tier2DailyWorkLevel
  | WorkMovementLevel;

export interface ResolvedMicronutrientDayContext {
  dayOfWeek: DayOfWeek;
  hasTrainingDay: boolean;
  adherenceStatus: AdherenceStatus;
  sportLabel: string | null;
  sportCategory: SportMicronutrientProfile;
  workoutIntensity: Tier2ExerciseIntensity;
  exertionTier: DayExertionTier;
  workDemandLevel: WorkDemandLevel;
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

const WALKING_PACE_FACTOR: Readonly<Record<string, number>> = {
  incline: 1.25,
  brisk: 1.0,
};

const WALK_ADHERENCE_FACTOR: Readonly<Record<AdherenceStatus, number>> = {
  missed: 0.6,
  adjusted: 0.85,
  as_planned: 1.0,
};

const TRAINING_EFFORT_FACTOR: Readonly<Record<string, number>> = {
  explosive: 1.15,
  near_failure: 1.05,
};

const isFiniteNonNegativeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const buildSharedDriverKeys = (
  profile: NutritionSystemState["profile"],
): string[] => {
  const keys: string[] = [];
  if (profile.physiologicalStatus === "pregnant") {
    keys.push("pregnant");
  } else if (profile.physiologicalStatus === "lactating") {
    keys.push("lactating");
  } else {
    keys.push("sex_age");
  }

  const effectiveDiet =
    profile.foodSources?.dietaryPattern ??
    (profile.currentEatingHabit === "vegan_plant" ? "vegan" : "omnivore");
  if (effectiveDiet === "vegan" || effectiveDiet === "vegetarian") {
    keys.push("plant_bioavailability");
  }
  if (profile.sunExposure === "minimal") {
    keys.push("sun_low");
  }
  return keys;
};

const resolveStandardExertionTier = (sweatMin: number): DayExertionTier => {
  if (sweatMin >= 55) return "high";
  if (sweatMin >= 35) return "moderate";
  if (sweatMin > 0) return "light";
  return "rest";
};

const resolveStandardDayContext = (
  profile: NutritionSystemState["profile"],
  dayOfWeek: DayOfWeek,
  driverKeys: string[],
): ResolvedMicronutrientDayContext => {
  const sweatMin = STANDARD_SWEAT_MINUTES[profile.standardActivityLevel] ?? 20;
  return {
    dayOfWeek,
    hasTrainingDay: sweatMin >= 35,
    adherenceStatus: "as_planned",
    sportLabel: null,
    sportCategory: "none",
    workoutIntensity: "moderate",
    exertionTier: resolveStandardExertionTier(sweatMin),
    workDemandLevel: profile.standardActivityLevel,
    dailySweatMinutes: sweatMin,
    menstrualPhase: "not_applicable",
    menstrualPhaseActive: false,
    driverKeys: [...driverKeys, `activity_${profile.standardActivityLevel}`],
    hasScheduleSpecifics: false,
    missingInputs: {
      missingSportType: true,
      missingExerciseIntensity: true,
      missingWorkLevel: true,
      tier1StandardMode: true,
    },
  };
};

const resolveRecommendedExertionTier = (
  doesExercise: boolean,
  workMin: number,
  intensity: Tier2ExerciseIntensity,
): DayExertionTier => {
  if (!doesExercise) {
    return workMin >= 40 ? "moderate" : "light";
  }
  return intensity === "heavy" || intensity === "very_heavy" ? "high" : "moderate";
};

const resolveRecommendedDayContext = (
  profile: NutritionSystemState["profile"],
  dayOfWeek: DayOfWeek,
  driverKeys: string[],
): ResolvedMicronutrientDayContext => {
  const workMin = TIER2_WORK_SWEAT_MINUTES[profile.dailyWorkLevel] ?? 8;
  const sportCategory: SportMicronutrientProfile = profile.doesExercise
    ? (profile.exerciseType ?? "mixed")
    : "none";
  const resolvedIntensity: Tier2ExerciseIntensity =
    profile.exerciseIntensity ?? "moderate";
  const rawExerciseMin = profile.doesExercise
    ? (TIER2_EXERCISE_SWEAT_MINUTES[resolvedIntensity] ?? 35) *
      (sportCategory === "mobility" ? 0.5 : 1)
    : 0;

  const tierDrivers = [...driverKeys, `work_${profile.dailyWorkLevel ?? "desk"}`];
  if (profile.doesExercise) {
    tierDrivers.push(`sport_${sportCategory}`, `intensity_${resolvedIntensity}`);
  } else {
    tierDrivers.push("no_exercise");
  }

  return {
    dayOfWeek,
    hasTrainingDay: profile.doesExercise,
    adherenceStatus: "as_planned",
    sportLabel: profile.doesExercise ? (profile.exerciseType ?? "mixed") : null,
    sportCategory,
    workoutIntensity: resolvedIntensity,
    exertionTier: resolveRecommendedExertionTier(
      profile.doesExercise,
      workMin,
      resolvedIntensity,
    ),
    workDemandLevel: profile.dailyWorkLevel ?? "desk",
    dailySweatMinutes: Math.round(workMin + rawExerciseMin),
    menstrualPhase: "not_applicable",
    menstrualPhaseActive: false,
    driverKeys: tierDrivers,
    hasScheduleSpecifics: true,
    missingInputs: {
      missingSportType: Boolean(profile.doesExercise && !profile.exerciseType),
      missingExerciseIntensity: Boolean(
        profile.doesExercise && !profile.exerciseIntensity,
      ),
      missingWorkLevel: !profile.dailyWorkLevel,
      tier1StandardMode: false,
    },
  };
};

const resolveAdvancedFallbackContext = (
  profile: NutritionSystemState["profile"],
  dayOfWeek: DayOfWeek,
  driverKeys: string[],
): ResolvedMicronutrientDayContext => {
  const fallbackWorkMin = TIER2_WORK_SWEAT_MINUTES[profile.dailyWorkLevel] ?? 8;
  const fallbackSport: SportMicronutrientProfile = profile.doesExercise
    ? profile.exerciseType
    : "none";
  const fallbackExMin = profile.doesExercise
    ? (TIER2_EXERCISE_SWEAT_MINUTES[profile.exerciseIntensity] ?? 35)
    : 0;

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
    driverKeys: [...driverKeys, "schedule_fallback"],
    hasScheduleSpecifics: false,
    missingInputs: {
      missingSportType: Boolean(profile.doesExercise && !profile.exerciseType),
      missingExerciseIntensity: Boolean(
        profile.doesExercise && !profile.exerciseIntensity,
      ),
      missingWorkLevel: !profile.dailyWorkLevel,
      tier1StandardMode: false,
    },
  };
};

const computeWalkingLoadMinutes = (
  entry: DayScheduleEntry,
  defaultWalkMin: number,
  adherenceStatus: AdherenceStatus,
): { effectiveWalkMin: number; hasWalkingDriver: boolean } => {
  const explicitWalkMin = isFiniteNonNegativeNumber(entry.mandatoryWalkingMinutes)
    ? entry.mandatoryWalkingMinutes
    : null;
  const explicitSteps = isFiniteNonNegativeNumber(entry.nonExerciseSteps)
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
        : defaultWalkMin;
  const paceFactor = WALKING_PACE_FACTOR[entry.walkingPace ?? ""] ?? 0.8;
  const adherenceFactor = WALK_ADHERENCE_FACTOR[adherenceStatus] ?? 1.0;

  return {
    effectiveWalkMin: Math.max(0, baseWalkMin * paceFactor * adherenceFactor),
    hasWalkingDriver:
      (explicitWalkMin !== null && explicitWalkMin >= 30) ||
      (explicitSteps !== null && explicitSteps >= 8000),
  };
};

const resolveScheduledWorkoutIntensity = (
  entry: DayScheduleEntry,
  plannedTier: DayExertionTier,
  fallbackIntensity: Tier2ExerciseIntensity | undefined,
): Tier2ExerciseIntensity => {
  if (entry.effortMethod === "explosive") return "very_heavy";
  if (entry.effortMethod === "near_failure" || plannedTier === "high") {
    return "heavy";
  }
  if (plannedTier === "moderate") return "moderate";
  return fallbackIntensity ?? "moderate";
};

const computeTrainingLoadMinutes = (params: {
  entry: DayScheduleEntry;
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
  defaultTrainMin: number;
  sportCategory: SportMicronutrientProfile;
}): number => {
  if (!params.tierHasTraining || params.adherenceStatus === "missed") {
    return 0;
  }
  const rawDuration =
    typeof params.entry.trainingDurationMinutes === "number" &&
    Number.isFinite(params.entry.trainingDurationMinutes) &&
    params.entry.trainingDurationMinutes > 0
      ? params.entry.trainingDurationMinutes
      : params.defaultTrainMin;
  const adherenceFactor = params.adherenceStatus === "adjusted" ? 0.78 : 1.0;
  const effortFactor =
    TRAINING_EFFORT_FACTOR[params.entry.effortMethod ?? ""] ?? 1.0;
  const mobilityFactor = params.sportCategory === "mobility" ? 0.5 : 1.0;
  return rawDuration * adherenceFactor * effortFactor * mobilityFactor;
};

const hasScheduledSpecifics = (
  entry: DayScheduleEntry,
  adherenceStatus: AdherenceStatus,
): boolean =>
  Boolean(
    entry.sportType?.trim() ||
      typeof entry.trainingDurationMinutes === "number" ||
      typeof entry.mandatoryWalkingMinutes === "number" ||
      typeof entry.nonExerciseSteps === "number" ||
      entry.workMovement !== "sedentary" ||
      adherenceStatus !== "as_planned",
  );

const appendTrainingDriverKeys = (
  driverKeys: string[],
  tierHasTraining: boolean,
  adherenceStatus: AdherenceStatus,
  sportCategory: SportMicronutrientProfile,
  workoutIntensity: Tier2ExerciseIntensity,
  plannedTier: DayExertionTier,
): void => {
  if (adherenceStatus === "missed" && tierHasTraining) {
    driverKeys.push("missed_training");
    return;
  }
  if (!tierHasTraining) {
    driverKeys.push("rest_day");
    return;
  }
  driverKeys.push("training_day");
  if (sportCategory !== "none") {
    driverKeys.push(`sport_${sportCategory}`);
  }
  driverKeys.push(`intensity_${workoutIntensity}`, `tier_${plannedTier}`);
};

const resolveAdvancedScheduledContext = (
  state: NutritionSystemState,
  entry: DayScheduleEntry,
  dayOfWeek: DayOfWeek,
  sharedDriverKeys: string[],
): ResolvedMicronutrientDayContext => {
  const { profile } = state;
  const driverKeys = [...sharedDriverKeys];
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

  const { effectiveWalkMin, hasWalkingDriver } = computeWalkingLoadMinutes(
    entry,
    tierDefaults.defaultWalkMin,
    adherenceStatus,
  );
  if (hasWalkingDriver) {
    driverKeys.push("walking_load");
  }

  const sportFromText = classifySportType(
    entry.sportType,
    state.semanticParsingEnabled !== false,
  );
  const fallbackSportLabel =
    sportFromText ?? (profile.doesExercise ? profile.exerciseType : "mixed");
  const resolvedSportCategory: SportMicronutrientProfile =
    !tierHasTraining || adherenceStatus === "missed" ? "none" : fallbackSportLabel;
  const resolvedWorkoutIntensity = resolveScheduledWorkoutIntensity(
    entry,
    plannedTier,
    profile.exerciseIntensity,
  );

  const trainSweatMin = computeTrainingLoadMinutes({
    entry,
    tierHasTraining,
    adherenceStatus,
    defaultTrainMin: tierDefaults.defaultTrainMin,
    sportCategory: resolvedSportCategory,
  });

  appendTrainingDriverKeys(
    driverKeys,
    tierHasTraining,
    adherenceStatus,
    resolvedSportCategory,
    resolvedWorkoutIntensity,
    plannedTier,
  );

  const menstrualPhase: MenstrualCyclePhase =
    entry.executionLog?.menstrualCyclePhase ?? "not_applicable";
  const hasMenstrualTag =
    entry.executionLog?.stateTags?.includes("menstrual_shift") ?? false;
  const menstrualPhaseActive =
    profile.sex === "female" && (menstrualPhase === "menstrual" || hasMenstrualTag);
  if (menstrualPhaseActive) {
    driverKeys.push("menstrual_phase");
  }

  return {
    dayOfWeek,
    hasTrainingDay: tierHasTraining && adherenceStatus !== "missed",
    adherenceStatus,
    sportLabel: entry.sportType?.trim() || (tierHasTraining ? fallbackSportLabel : null),
    sportCategory: resolvedSportCategory,
    workoutIntensity: resolvedWorkoutIntensity,
    exertionTier:
      adherenceStatus === "missed" && tierHasTraining ? "rest" : plannedTier,
    workDemandLevel: entry.workMovement,
    dailySweatMinutes: Math.round(workSweatMin + effectiveWalkMin + trainSweatMin),
    menstrualPhase,
    menstrualPhaseActive,
    driverKeys,
    hasScheduleSpecifics: hasScheduledSpecifics(entry, adherenceStatus),
    missingInputs: {
      missingSportType: Boolean(
        tierHasTraining && (!entry.sportType || !entry.sportType.trim()),
      ),
      missingExerciseIntensity: false,
      missingWorkLevel: !entry.workMovement || entry.workMovement === "sedentary",
      tier1StandardMode: false,
    },
  };
};

export const resolveMicronutrientDayContext = (
  state: NutritionSystemState,
  isoDate: string,
): ResolvedMicronutrientDayContext => {
  const dayOfWeek = parseIsoDateToDayOfWeek(isoDate);
  const driverKeys = buildSharedDriverKeys(state.profile);

  if (state.systemTier === "standard") {
    return resolveStandardDayContext(state.profile, dayOfWeek, driverKeys);
  }
  if (state.systemTier === "recommended") {
    return resolveRecommendedDayContext(state.profile, dayOfWeek, driverKeys);
  }
  const entry = state.weeklySchedule?.[dayOfWeek];
  if (!entry) {
    return resolveAdvancedFallbackContext(state.profile, dayOfWeek, driverKeys);
  }
  return resolveAdvancedScheduledContext(state, entry, dayOfWeek, driverKeys);
};
