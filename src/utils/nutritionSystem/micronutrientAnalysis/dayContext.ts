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

const resolveOptionalFiniteNumber = (value: unknown): number | null => {
  if (!isFiniteNonNegativeNumber(value)) return null;
  return value;
};

const computeStepsExtraMinutes = (explicitSteps: number | null): number => {
  if (explicitSteps === null) return 0;
  if (explicitSteps <= 4000) return 0;
  return (explicitSteps - 4000) / 115;
};

const resolveBaseWalkMinutes = ({
  explicitWalkMin,
  explicitSteps,
  stepsExtraMin,
  defaultWalkMin,
}: {
  explicitWalkMin: number | null;
  explicitSteps: number | null;
  stepsExtraMin: number;
  defaultWalkMin: number;
}): number => {
  if (explicitWalkMin !== null) return explicitWalkMin;
  if (explicitSteps !== null) return stepsExtraMin;
  return defaultWalkMin;
};

const isExplicitWalkDriver = (walkMin: number | null): boolean => {
  if (walkMin === null) return false;
  return walkMin >= 30;
};

const isStepsDriver = (steps: number | null): boolean => {
  if (steps === null) return false;
  return steps >= 8000;
};

const computeWalkingLoadMinutes = (
  entry: DayScheduleEntry,
  defaultWalkMin: number,
  adherenceStatus: AdherenceStatus,
): { effectiveWalkMin: number; hasWalkingDriver: boolean } => {
  const explicitWalkMin = resolveOptionalFiniteNumber(
    entry.mandatoryWalkingMinutes,
  );
  const explicitSteps = resolveOptionalFiniteNumber(entry.nonExerciseSteps);
  const stepsExtraMin = computeStepsExtraMinutes(explicitSteps);
  const baseWalkMin = resolveBaseWalkMinutes({
    explicitWalkMin,
    explicitSteps,
    stepsExtraMin,
    defaultWalkMin,
  });
  const paceFactor = WALKING_PACE_FACTOR[entry.walkingPace ?? ""] ?? 0.8;
  const adherenceFactor = WALK_ADHERENCE_FACTOR[adherenceStatus] ?? 1.0;
  return {
    effectiveWalkMin: Math.max(0, baseWalkMin * paceFactor * adherenceFactor),
    hasWalkingDriver:
      isExplicitWalkDriver(explicitWalkMin) || isStepsDriver(explicitSteps),
  };
};

const resolveScheduledWorkoutIntensity = (
  entry: DayScheduleEntry,
  plannedTier: DayExertionTier,
  fallbackIntensity: Tier2ExerciseIntensity | undefined,
): Tier2ExerciseIntensity => {
  if (entry.effortMethod === "explosive") return "very_heavy";
  if (entry.effortMethod === "near_failure") return "heavy";
  if (plannedTier === "high") return "heavy";
  if (plannedTier === "moderate") return "moderate";
  return fallbackIntensity ?? "moderate";
};

const resolveTrainingDuration = ({
  entry,
  defaultTrainMin,
}: {
  entry: DayScheduleEntry;
  defaultTrainMin: number;
}): number => {
  if (typeof entry.trainingDurationMinutes !== "number") {
    return defaultTrainMin;
  }
  if (!Number.isFinite(entry.trainingDurationMinutes)) {
    return defaultTrainMin;
  }
  if (entry.trainingDurationMinutes <= 0) return defaultTrainMin;
  return entry.trainingDurationMinutes;
};

const computeTrainingLoadMinutes = (params: {
  entry: DayScheduleEntry;
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
  defaultTrainMin: number;
  sportCategory: SportMicronutrientProfile;
}): number => {
  if (!params.tierHasTraining) return 0;
  if (params.adherenceStatus === "missed") return 0;
  const rawDuration = resolveTrainingDuration({
    entry: params.entry,
    defaultTrainMin: params.defaultTrainMin,
  });
  const adherenceFactor = params.adherenceStatus === "adjusted" ? 0.78 : 1.0;
  const effortFactor =
    TRAINING_EFFORT_FACTOR[params.entry.effortMethod ?? ""] ?? 1.0;
  const mobilityFactor = params.sportCategory === "mobility" ? 0.5 : 1.0;
  return rawDuration * adherenceFactor * effortFactor * mobilityFactor;
};

const hasDurationOverride = (entry: DayScheduleEntry): boolean => {
  if (typeof entry.trainingDurationMinutes === "number") return true;
  if (typeof entry.mandatoryWalkingMinutes === "number") return true;
  return typeof entry.nonExerciseSteps === "number";
};

const hasScheduledSpecifics = (
  entry: DayScheduleEntry,
  adherenceStatus: AdherenceStatus,
): boolean => {
  if (entry.sportType?.trim()) return true;
  if (hasDurationOverride(entry)) return true;
  if (entry.workMovement !== "sedentary") return true;
  return adherenceStatus !== "as_planned";
};

const appendTrainingDriverKeys = ({
  driverKeys,
  tierHasTraining,
  adherenceStatus,
  sportCategory,
  workoutIntensity,
  plannedTier,
}: {
  driverKeys: string[];
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
  sportCategory: SportMicronutrientProfile;
  workoutIntensity: Tier2ExerciseIntensity;
  plannedTier: DayExertionTier;
}): void => {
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

const resolveTierHasTraining = ({
  entry,
  plannedTier,
}: {
  entry: DayScheduleEntry;
  plannedTier: DayExertionTier;
}): boolean => {
  if (entry.hasTraining) return true;
  if (plannedTier === "moderate") return true;
  return plannedTier === "high";
};

const resolveWorkSweatMinutes = ({
  entry,
  driverKeys,
}: {
  entry: DayScheduleEntry;
  driverKeys: string[];
}): number => {
  const workSweatMin = TIER3_WORK_SWEAT_MINUTES[entry.workMovement] ?? 6;
  if (entry.workMovement !== "sedentary") {
    driverKeys.push(`work_${entry.workMovement}`);
  }
  return workSweatMin;
};

const resolveEffectiveWalkMinutes = ({
  entry,
  defaultWalkMin,
  adherenceStatus,
  driverKeys,
}: {
  entry: DayScheduleEntry;
  defaultWalkMin: number;
  adherenceStatus: AdherenceStatus;
  driverKeys: string[];
}): number => {
  const { effectiveWalkMin, hasWalkingDriver } = computeWalkingLoadMinutes(
    entry,
    defaultWalkMin,
    adherenceStatus,
  );
  if (hasWalkingDriver) driverKeys.push("walking_load");
  return effectiveWalkMin;
};

const resolveScheduledSportCategory = ({
  tierHasTraining,
  adherenceStatus,
  fallbackSportLabel,
}: {
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
  fallbackSportLabel: SportMicronutrientProfile;
}): SportMicronutrientProfile => {
  if (!tierHasTraining) return "none";
  if (adherenceStatus === "missed") return "none";
  return fallbackSportLabel;
};

const resolveScheduledTrainingProfile = ({
  state,
  entry,
  plannedTier,
  tierHasTraining,
  adherenceStatus,
}: {
  state: NutritionSystemState;
  entry: DayScheduleEntry;
  plannedTier: DayExertionTier;
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
}) => {
  const { profile } = state;
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const sportFromText = classifySportType(
    entry.sportType,
    state.semanticParsingEnabled !== false,
  );
  const fallbackSportLabel =
    sportFromText ?? (profile.doesExercise ? profile.exerciseType : "mixed");
  const resolvedSportCategory = resolveScheduledSportCategory({
    tierHasTraining,
    adherenceStatus,
    fallbackSportLabel,
  });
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
  return {
    fallbackSportLabel,
    resolvedSportCategory,
    resolvedWorkoutIntensity,
    trainSweatMin,
  };
};

const resolveMenstrualPhaseActive = ({
  profile,
  menstrualPhase,
  hasMenstrualTag,
}: {
  profile: NutritionSystemState["profile"];
  menstrualPhase: MenstrualCyclePhase;
  hasMenstrualTag: boolean;
}): boolean => {
  if (profile.sex !== "female") return false;
  if (menstrualPhase === "menstrual") return true;
  return hasMenstrualTag;
};

const resolveScheduledMenstrualState = ({
  profile,
  entry,
}: {
  profile: NutritionSystemState["profile"];
  entry: DayScheduleEntry;
}) => {
  const menstrualPhase: MenstrualCyclePhase =
    entry.executionLog?.menstrualCyclePhase ?? "not_applicable";
  const hasMenstrualTag =
    entry.executionLog?.stateTags?.includes("menstrual_shift") ?? false;
  return {
    menstrualPhase,
    menstrualPhaseActive: resolveMenstrualPhaseActive({
      profile,
      menstrualPhase,
      hasMenstrualTag,
    }),
  };
};

const resolveScheduledSportLabel = ({
  entry,
  tierHasTraining,
  fallbackSportLabel,
}: {
  entry: DayScheduleEntry;
  tierHasTraining: boolean;
  fallbackSportLabel: SportMicronutrientProfile;
}): string | null => {
  const sportText = entry.sportType?.trim();
  if (sportText) return sportText;
  if (tierHasTraining) return fallbackSportLabel;
  return null;
};

const hasMissingScheduledSportType = ({
  entry,
  tierHasTraining,
}: {
  entry: DayScheduleEntry;
  tierHasTraining: boolean;
}): boolean => {
  if (!tierHasTraining) return false;
  if (!entry.sportType) return true;
  return !entry.sportType.trim();
};

const isMissingWorkLevel = ({
  entry,
}: {
  entry: DayScheduleEntry;
}): boolean => {
  if (!entry.workMovement) return true;
  return entry.workMovement === "sedentary";
};

const resolveScheduledTrainingDay = ({
  tierHasTraining,
  adherenceStatus,
}: {
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
}): boolean => {
  if (!tierHasTraining) return false;
  return adherenceStatus !== "missed";
};

const resolveScheduledExertionTier = ({
  plannedTier,
  tierHasTraining,
  adherenceStatus,
}: {
  plannedTier: DayExertionTier;
  tierHasTraining: boolean;
  adherenceStatus: AdherenceStatus;
}): DayExertionTier => {
  if (adherenceStatus === "missed" && tierHasTraining) return "rest";
  return plannedTier;
};

const buildScheduledDayContext = ({
  entry,
  dayOfWeek,
  adherenceStatus,
  plannedTier,
  tierHasTraining,
  workSweatMin,
  effectiveWalkMin,
  training,
  menstrualPhase,
  menstrualPhaseActive,
  driverKeys,
}: {
  entry: DayScheduleEntry;
  dayOfWeek: DayOfWeek;
  adherenceStatus: AdherenceStatus;
  plannedTier: DayExertionTier;
  tierHasTraining: boolean;
  workSweatMin: number;
  effectiveWalkMin: number;
  training: {
    fallbackSportLabel: SportMicronutrientProfile;
    resolvedSportCategory: SportMicronutrientProfile;
    resolvedWorkoutIntensity: Tier2ExerciseIntensity;
    trainSweatMin: number;
  };
  menstrualPhase: MenstrualCyclePhase;
  menstrualPhaseActive: boolean;
  driverKeys: string[];
}): ResolvedMicronutrientDayContext => ({
  dayOfWeek,
  hasTrainingDay: resolveScheduledTrainingDay({
    tierHasTraining,
    adherenceStatus,
  }),
  adherenceStatus,
  sportLabel: resolveScheduledSportLabel({
    entry,
    tierHasTraining,
    fallbackSportLabel: training.fallbackSportLabel,
  }),
  sportCategory: training.resolvedSportCategory,
  workoutIntensity: training.resolvedWorkoutIntensity,
  exertionTier: resolveScheduledExertionTier({
    plannedTier,
    tierHasTraining,
    adherenceStatus,
  }),
  workDemandLevel: entry.workMovement,
  dailySweatMinutes: Math.round(
    workSweatMin + effectiveWalkMin + training.trainSweatMin,
  ),
  menstrualPhase,
  menstrualPhaseActive,
  driverKeys,
  hasScheduleSpecifics: hasScheduledSpecifics(entry, adherenceStatus),
  missingInputs: {
    missingSportType: hasMissingScheduledSportType({
      entry,
      tierHasTraining,
    }),
    missingExerciseIntensity: false,
    missingWorkLevel: isMissingWorkLevel({ entry }),
    tier1StandardMode: false,
  },
});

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
  const tierHasTraining = resolveTierHasTraining({ entry, plannedTier });
  const workSweatMin = resolveWorkSweatMinutes({ entry, driverKeys });
  const effectiveWalkMin = resolveEffectiveWalkMinutes({
    entry,
    defaultWalkMin: tierDefaults.defaultWalkMin,
    adherenceStatus,
    driverKeys,
  });
  const training = resolveScheduledTrainingProfile({
    state,
    entry,
    plannedTier,
    tierHasTraining,
    adherenceStatus,
  });
  appendTrainingDriverKeys({
    driverKeys,
    tierHasTraining,
    adherenceStatus,
    sportCategory: training.resolvedSportCategory,
    workoutIntensity: training.resolvedWorkoutIntensity,
    plannedTier,
  });
  const menstrual = resolveScheduledMenstrualState({ profile, entry });
  if (menstrual.menstrualPhaseActive) {
    driverKeys.push("menstrual_phase");
  }
  return buildScheduledDayContext({
    entry,
    dayOfWeek,
    adherenceStatus,
    plannedTier,
    tierHasTraining,
    workSweatMin,
    effectiveWalkMin,
    training,
    menstrualPhase: menstrual.menstrualPhase,
    menstrualPhaseActive: menstrual.menstrualPhaseActive,
    driverKeys,
  });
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
