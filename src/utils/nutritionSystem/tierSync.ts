import type {
  CalibrationSettings,
  CorePhysiologyProfile,
  DailyExecutionStateLog,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2EatingHabit,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";
import { DAYS_OF_WEEK } from "./energyExpenditure";

const WORK_LEVEL_SCORE: Record<Tier2DailyWorkLevel, number> = {
  desk: 0,
  standing: 1,
  light_movement: 2,
  moderate_active: 3,
  heavy_physical: 4,
};

const EXERCISE_INTENSITY_SCORE: Record<Tier2ExerciseIntensity, number> = {
  light: 1,
  moderate: 2,
  heavy: 3,
  very_heavy: 4,
};

const TIER2_FROM_STANDARD_ACTIVITY: Record<
  StandardActivityLevel,
  Pick<
    CorePhysiologyProfile,
    "doesExercise" | "dailyWorkLevel" | "exerciseIntensity"
  >
> = {
  sedentary: {
    doesExercise: false,
    dailyWorkLevel: "desk",
    exerciseIntensity: "light",
  },
  light: {
    doesExercise: true,
    dailyWorkLevel: "standing",
    exerciseIntensity: "light",
  },
  moderate: {
    doesExercise: true,
    dailyWorkLevel: "light_movement",
    exerciseIntensity: "moderate",
  },
  very: {
    doesExercise: true,
    dailyWorkLevel: "moderate_active",
    exerciseIntensity: "heavy",
  },
  extra: {
    doesExercise: true,
    dailyWorkLevel: "heavy_physical",
    exerciseIntensity: "very_heavy",
  },
};

const STANDARD_WEEKLY_TIERS: Record<
  StandardActivityLevel,
  Record<DayOfWeek, DayExertionTier>
> = {
  sedentary: {
    saturday: "rest",
    sunday: "rest",
    monday: "rest",
    tuesday: "rest",
    wednesday: "rest",
    thursday: "rest",
    friday: "rest",
  },
  light: {
    saturday: "light",
    sunday: "rest",
    monday: "moderate",
    tuesday: "rest",
    wednesday: "light",
    thursday: "rest",
    friday: "rest",
  },
  moderate: {
    saturday: "moderate",
    sunday: "rest",
    monday: "moderate",
    tuesday: "rest",
    wednesday: "moderate",
    thursday: "moderate",
    friday: "rest",
  },
  very: {
    saturday: "high",
    sunday: "light",
    monday: "high",
    tuesday: "moderate",
    wednesday: "high",
    thursday: "moderate",
    friday: "rest",
  },
  extra: {
    saturday: "high",
    sunday: "moderate",
    monday: "high",
    tuesday: "high",
    wednesday: "moderate",
    thursday: "high",
    friday: "light",
  },
};

const WORK_MOVEMENT_BY_TIER2_WORK: Record<
  Tier2DailyWorkLevel,
  WorkMovementLevel
> = {
  desk: "sedentary",
  standing: "light_standing",
  light_movement: "light_standing",
  moderate_active: "moderate_active",
  heavy_physical: "heavy_physical",
};

const DEFAULT_TRAINING_DAYS = new Set<DayOfWeek>([
  "saturday",
  "monday",
  "wednesday",
  "thursday",
]);

const HIGH_TRAINING_DAYS = new Set<DayOfWeek>([
  "saturday",
  "monday",
  "wednesday",
]);

const arraysEqual = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
};

const isFoodSourcesEqual = (
  a: CorePhysiologyProfile["foodSources"],
  b: CorePhysiologyProfile["foodSources"],
): boolean =>
  a.dietaryPattern === b.dietaryPattern &&
  a.notes === b.notes &&
  arraysEqual(a.proteinSources, b.proteinSources) &&
  arraysEqual(a.fatSources, b.fatSources) &&
  arraysEqual(a.fiberSources, b.fiberSources);

const isCircumferencesEqual = (
  a: CorePhysiologyProfile["circumferences"],
  b: CorePhysiologyProfile["circumferences"],
): boolean =>
  arraysEqual(a.neck, b.neck) &&
  arraysEqual(a.waist, b.waist) &&
  arraysEqual(a.hip, b.hip) &&
  Object.is(a.chest, b.chest) &&
  Object.is(a.thigh, b.thigh);

export const normalizePhysiologicalStatusForSex = (
  sex: CorePhysiologyProfile["sex"],
  status: CorePhysiologyProfile["physiologicalStatus"],
): CorePhysiologyProfile["physiologicalStatus"] => {
  if (
    sex === "male" &&
    (status === "pregnant" ||
      status === "lactating" ||
      status === "postpartum")
  ) {
    return "standard";
  }
  return status;
};

/**
 * Returns only the fields of `patch` whose value genuinely differs from `current`
 * (`nextValue !== currentValue`). Returns `null` when nothing actually changed.
 */
export const filterChangedProfilePatch = (
  current: CorePhysiologyProfile,
  patch: Partial<CorePhysiologyProfile>,
): Partial<CorePhysiologyProfile> | null => {
  const changed: Partial<CorePhysiologyProfile> = {};
  let hasChanges = false;

  const nextSex = patch.sex ?? current.sex;
  if (patch.sex !== undefined && !Object.is(patch.sex, current.sex)) {
    changed.sex = patch.sex;
    hasChanges = true;
  }

  if (patch.physiologicalStatus !== undefined || patch.sex !== undefined) {
    const requestedStatus =
      patch.physiologicalStatus ?? current.physiologicalStatus;
    const normalizedStatus = normalizePhysiologicalStatusForSex(
      nextSex,
      requestedStatus,
    );
    if (!Object.is(normalizedStatus, current.physiologicalStatus)) {
      changed.physiologicalStatus = normalizedStatus;
      hasChanges = true;
    }
  }

  for (const rawKey of Object.keys(patch) as (keyof CorePhysiologyProfile)[]) {
    if (rawKey === "sex" || rawKey === "physiologicalStatus") continue;
    const nextVal = patch[rawKey];
    if (nextVal === undefined) continue;

    if (rawKey === "circumferences") {
      const mergedCirc = {
        ...current.circumferences,
        ...(nextVal as Partial<CorePhysiologyProfile["circumferences"]>),
      };
      if (!isCircumferencesEqual(current.circumferences, mergedCirc)) {
        changed.circumferences = mergedCirc;
        hasChanges = true;
      }
      continue;
    }

    if (rawKey === "foodSources") {
      const mergedFood = {
        ...current.foodSources,
        ...(nextVal as Partial<CorePhysiologyProfile["foodSources"]>),
      };
      if (!isFoodSourcesEqual(current.foodSources, mergedFood)) {
        changed.foodSources = mergedFood;
        hasChanges = true;
      }
      continue;
    }

    if (rawKey === "mainMealOrder") {
      const nextArr = Array.isArray(nextVal) ? (nextVal as string[]) : [];
      const curArr = Array.isArray(current.mainMealOrder)
        ? current.mainMealOrder
        : [];
      const sameLength = nextArr.length === curArr.length;
      const sameElems =
        sameLength && nextArr.every((v, idx) => v === curArr[idx]);
      if (!sameElems) {
        changed.mainMealOrder = nextArr;
        hasChanges = true;
      }
      continue;
    }

    if (!Object.is(nextVal, current[rawKey])) {
      (changed as Record<string, unknown>)[rawKey] = nextVal;
      hasChanges = true;
    }
  }

  return hasChanges ? changed : null;
};

export const filterChangedSchedulePatch = (
  currentDay: DayScheduleEntry,
  patch: Partial<DayScheduleEntry>,
): Partial<DayScheduleEntry> | null => {
  const changed: Partial<DayScheduleEntry> = {};
  let hasChanges = false;

  for (const rawKey of Object.keys(patch) as (keyof DayScheduleEntry)[]) {
    if (rawKey === "day" || rawKey === "executionLog") continue;
    const nextVal = patch[rawKey];
    if (nextVal === undefined) continue;
    if (!Object.is(nextVal, currentDay[rawKey])) {
      (changed as Record<string, unknown>)[rawKey] = nextVal;
      hasChanges = true;
    }
  }

  return hasChanges ? changed : null;
};

export const filterChangedExecutionLogPatch = (
  currentLog: DailyExecutionStateLog,
  patch: Partial<DailyExecutionStateLog>,
): Partial<DailyExecutionStateLog> | null => {
  const changed: Partial<DailyExecutionStateLog> = {};
  let hasChanges = false;

  for (const rawKey of Object.keys(
    patch,
  ) as (keyof DailyExecutionStateLog)[]) {
    const nextVal = patch[rawKey];
    if (nextVal === undefined) continue;
    if (rawKey === "stateTags") {
      const nextTags = nextVal as DailyExecutionStateLog["stateTags"];
      if (!arraysEqual(currentLog.stateTags ?? [], nextTags ?? [])) {
        changed.stateTags = nextTags;
        hasChanges = true;
      }
      continue;
    }
    if (!Object.is(nextVal, currentLog[rawKey])) {
      (changed as Record<string, unknown>)[rawKey] = nextVal;
      hasChanges = true;
    }
  }

  return hasChanges ? changed : null;
};

export const filterChangedCalibrationPatch = (
  current: CalibrationSettings,
  patch: Partial<CalibrationSettings>,
): Partial<CalibrationSettings> | null => {
  const changed: Partial<CalibrationSettings> = {};
  let hasChanges = false;

  for (const rawKey of Object.keys(patch) as (keyof CalibrationSettings)[]) {
    const nextVal = patch[rawKey];
    if (nextVal === undefined) continue;
    if (!Object.is(nextVal, current[rawKey])) {
      (changed as Record<string, unknown>)[rawKey] = nextVal;
      hasChanges = true;
    }
  }

  return hasChanges ? changed : null;
};

export const deriveTier2FromStandardActivity = (
  activity: StandardActivityLevel,
): Pick<
  CorePhysiologyProfile,
  "doesExercise" | "dailyWorkLevel" | "exerciseIntensity"
> => ({ ...TIER2_FROM_STANDARD_ACTIVITY[activity] });

export const deriveStandardActivityFromTier2 = (
  profile: Pick<
    CorePhysiologyProfile,
    "doesExercise" | "dailyWorkLevel" | "exerciseType" | "exerciseIntensity"
  >,
): StandardActivityLevel => {
  const workScore = WORK_LEVEL_SCORE[profile.dailyWorkLevel] ?? 0;
  const exerciseScore = !profile.doesExercise
    ? 0
    : profile.exerciseType === "mobility"
      ? Math.min(1.5, (EXERCISE_INTENSITY_SCORE[profile.exerciseIntensity] ?? 2) * 0.5)
      : EXERCISE_INTENSITY_SCORE[profile.exerciseIntensity] ?? 2;

  const combined = workScore * 0.45 + exerciseScore * 0.55;
  if (combined <= 0.6) return "sedentary";
  if (combined <= 1.45) return "light";
  if (combined <= 2.45) return "moderate";
  if (combined <= 3.3) return "very";
  return "extra";
};

const applyScheduleTierMap = (
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  tierByDay: Record<DayOfWeek, DayExertionTier>,
  workMovement: WorkMovementLevel,
): Record<DayOfWeek, DayScheduleEntry> => {
  const nextSchedule = { ...weeklySchedule };
  for (const day of DAYS_OF_WEEK) {
    const prev = weeklySchedule[day];
    const nextTier = tierByDay[day];
    const hasTraining = nextTier === "moderate" || nextTier === "high";
    const nextTiming = hasTraining
      ? prev.workoutTiming === "none"
        ? "afternoon"
        : prev.workoutTiming
      : "none";

    if (
      prev.exertionTier !== nextTier ||
      prev.workMovement !== workMovement ||
      prev.hasTraining !== hasTraining ||
      prev.workoutTiming !== nextTiming
    ) {
      nextSchedule[day] = {
        ...prev,
        exertionTier: nextTier,
        workMovement,
        hasTraining,
        workoutTiming: nextTiming,
      };
    }
  }
  return nextSchedule;
};

const adjustScheduleForTier2Changes = (
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  profile: Pick<
    CorePhysiologyProfile,
    "doesExercise" | "exerciseType" | "exerciseIntensity" | "dailyWorkLevel"
  >,
  updateWorkMovement: boolean,
  updateExerciseCadence: boolean,
): Record<DayOfWeek, DayScheduleEntry> => {
  const targetWorkMovement =
    WORK_MOVEMENT_BY_TIER2_WORK[profile.dailyWorkLevel] ?? "sedentary";
  const nextSchedule = { ...weeklySchedule };

  const anyTrainingCurrently = DAYS_OF_WEEK.some((day) => {
    const tier = weeklySchedule[day].exertionTier;
    return tier === "moderate" || tier === "high";
  });

  for (const day of DAYS_OF_WEEK) {
    const prev = weeklySchedule[day];
    let nextTier = prev.exertionTier;
    const nextWorkMovement = updateWorkMovement
      ? targetWorkMovement
      : prev.workMovement;

    if (updateExerciseCadence) {
      if (!profile.doesExercise) {
        if (
          prev.exertionTier === "moderate" ||
          prev.exertionTier === "high" ||
          prev.exertionTier === "light"
        ) {
          nextTier = "rest";
        }
      } else if (
        profile.exerciseType === "mobility" ||
        profile.exerciseIntensity === "light"
      ) {
        if (prev.exertionTier === "high" || prev.exertionTier === "moderate") {
          nextTier = "light";
        } else if (!anyTrainingCurrently && DEFAULT_TRAINING_DAYS.has(day)) {
          nextTier = "light";
        }
      } else if (profile.exerciseIntensity === "moderate") {
        if (prev.exertionTier === "high" || prev.exertionTier === "light") {
          nextTier = "moderate";
        } else if (!anyTrainingCurrently && DEFAULT_TRAINING_DAYS.has(day)) {
          nextTier = "moderate";
        }
      } else if (
        profile.exerciseIntensity === "heavy" ||
        profile.exerciseIntensity === "very_heavy"
      ) {
        if (prev.exertionTier === "moderate") {
          if (
            profile.exerciseIntensity === "very_heavy" ||
            HIGH_TRAINING_DAYS.has(day)
          ) {
            nextTier = "high";
          }
        } else if (
          prev.exertionTier === "light" ||
          (!anyTrainingCurrently && DEFAULT_TRAINING_DAYS.has(day))
        ) {
          nextTier = HIGH_TRAINING_DAYS.has(day) ? "high" : "moderate";
        }
      }
    }

    const nextHasTraining = nextTier === "moderate" || nextTier === "high";
    const nextWorkoutTiming = nextHasTraining
      ? prev.workoutTiming === "none"
        ? "afternoon"
        : prev.workoutTiming
      : "none";

    if (
      nextTier !== prev.exertionTier ||
      nextWorkMovement !== prev.workMovement ||
      nextHasTraining !== prev.hasTraining ||
      nextWorkoutTiming !== prev.workoutTiming
    ) {
      nextSchedule[day] = {
        ...prev,
        exertionTier: nextTier,
        workMovement: nextWorkMovement,
        hasTraining: nextHasTraining,
        workoutTiming: nextWorkoutTiming,
      };
    }
  }

  return nextSchedule;
};

export interface ProfileSyncResult {
  nextProfile: CorePhysiologyProfile;
  nextSchedule: Record<DayOfWeek, DayScheduleEntry>;
  scheduleChanged: boolean;
  tier1OrTier2OrScheduleActivityChanged: boolean;
  dietPatternChanged: boolean;
}

/**
 * Event-driven cross-tier profile sync:
 * Maps changed Tier 1 / Tier 2 / Tier 3 fields across tiers in one atomic update
 * without fabricating unentered granular specifics (circumferences, sets, sleep, meds).
 */
export const applyEventDrivenProfileSync = (
  currentProfile: CorePhysiologyProfile,
  currentSchedule: Record<DayOfWeek, DayScheduleEntry>,
  changedPatch: Partial<CorePhysiologyProfile>,
): ProfileSyncResult => {
  const nextProfile: CorePhysiologyProfile = {
    ...currentProfile,
    ...changedPatch,
    circumferences: changedPatch.circumferences
      ? { ...currentProfile.circumferences, ...changedPatch.circumferences }
      : currentProfile.circumferences,
    foodSources: changedPatch.foodSources
      ? { ...currentProfile.foodSources, ...changedPatch.foodSources }
      : currentProfile.foodSources,
  };

  let nextSchedule = currentSchedule;
  let scheduleChanged = false;
  let tier1OrTier2OrScheduleActivityChanged = false;
  let dietPatternChanged = false;

  const touchedStandardActivity =
    changedPatch.standardActivityLevel !== undefined;
  const touchedTier2Activity =
    changedPatch.doesExercise !== undefined ||
    changedPatch.exerciseType !== undefined ||
    changedPatch.exerciseIntensity !== undefined ||
    changedPatch.dailyWorkLevel !== undefined;

  // 1) Tier 1 standardActivityLevel -> Tier 2 & Tier 3
  if (touchedStandardActivity && !touchedTier2Activity) {
    const derivedTier2 = deriveTier2FromStandardActivity(
      nextProfile.standardActivityLevel,
    );
    nextProfile.doesExercise = derivedTier2.doesExercise;
    nextProfile.dailyWorkLevel = derivedTier2.dailyWorkLevel;
    nextProfile.exerciseIntensity = derivedTier2.exerciseIntensity;

    const targetWorkMovement =
      WORK_MOVEMENT_BY_TIER2_WORK[derivedTier2.dailyWorkLevel];
    nextSchedule = applyScheduleTierMap(
      currentSchedule,
      STANDARD_WEEKLY_TIERS[nextProfile.standardActivityLevel],
      targetWorkMovement,
    );
    scheduleChanged = nextSchedule !== currentSchedule;
    tier1OrTier2OrScheduleActivityChanged = true;
  }

  // 2) Tier 2 exercise/work -> Tier 1 & Tier 3
  if (touchedTier2Activity) {
    if (!touchedStandardActivity) {
      nextProfile.standardActivityLevel =
        deriveStandardActivityFromTier2(nextProfile);
    }
    nextSchedule = adjustScheduleForTier2Changes(
      currentSchedule,
      nextProfile,
      changedPatch.dailyWorkLevel !== undefined,
      changedPatch.doesExercise !== undefined ||
        changedPatch.exerciseType !== undefined ||
        changedPatch.exerciseIntensity !== undefined,
    );
    scheduleChanged = nextSchedule !== currentSchedule;
    tier1OrTier2OrScheduleActivityChanged = true;
  }

  // 3) Tier 2 eating habit <-> Tier 3 dietaryPattern
  const touchedEatingHabit = changedPatch.currentEatingHabit !== undefined;
  const touchedDietaryPattern =
    changedPatch.foodSources?.dietaryPattern !== undefined &&
    changedPatch.foodSources.dietaryPattern !==
      currentProfile.foodSources.dietaryPattern;

  if (touchedEatingHabit && !touchedDietaryPattern) {
    if (nextProfile.currentEatingHabit === "vegan_plant") {
      if (nextProfile.foodSources.dietaryPattern !== "vegan") {
        nextProfile.foodSources = {
          ...nextProfile.foodSources,
          dietaryPattern: "vegan",
        };
        dietPatternChanged = true;
      }
    } else if (nextProfile.foodSources.dietaryPattern === "vegan") {
      nextProfile.foodSources = {
        ...nextProfile.foodSources,
        dietaryPattern: "omnivore",
      };
      dietPatternChanged = true;
    }
  } else if (touchedDietaryPattern) {
    dietPatternChanged = true;
    if (!touchedEatingHabit) {
      if (nextProfile.foodSources.dietaryPattern === "vegan") {
        nextProfile.currentEatingHabit = "vegan_plant";
      } else if (nextProfile.currentEatingHabit === "vegan_plant") {
        const fallbackHabit: Tier2EatingHabit = "healthy_balanced";
        nextProfile.currentEatingHabit = fallbackHabit;
      }
    }
  }

  return {
    nextProfile,
    nextSchedule,
    scheduleChanged,
    tier1OrTier2OrScheduleActivityChanged,
    dietPatternChanged,
  };
};

/**
 * Event-driven sync from Tier 3 `weeklySchedule` updates back to Tier 2 & Tier 1.
 * Summarizes weekly movement and training load without inventing granular specs.
 */
export const deriveProfileActivityFromSchedule = (
  currentProfile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): Partial<CorePhysiologyProfile> | null => {
  const workScores: Record<WorkMovementLevel, number> = {
    sedentary: 0,
    light_standing: 1,
    moderate_active: 2,
    heavy_physical: 3,
  };

  let workSum = 0;
  let highDays = 0;
  let moderateDays = 0;
  let lightDays = 0;

  for (const day of DAYS_OF_WEEK) {
    const entry = weeklySchedule[day];
    workSum += workScores[entry.workMovement] ?? 0;
    if (entry.exertionTier === "high") highDays += 1;
    else if (entry.exertionTier === "moderate") moderateDays += 1;
    else if (entry.exertionTier === "light") lightDays += 1;
  }

  const avgWork = workSum / DAYS_OF_WEEK.length;
  const trainingDays = highDays + moderateDays;

  let nextDailyWorkLevel: Tier2DailyWorkLevel;
  if (avgWork < 0.5) nextDailyWorkLevel = "desk";
  else if (avgWork < 1.5) {
    nextDailyWorkLevel =
      trainingDays >= 3 && lightDays === 0 ? "light_movement" : "standing";
  } else if (avgWork < 2.5) nextDailyWorkLevel = "moderate_active";
  else nextDailyWorkLevel = "heavy_physical";

  let nextDoesExercise = currentProfile.doesExercise;
  let nextIntensity: Tier2ExerciseIntensity = currentProfile.exerciseIntensity;

  if (trainingDays === 0 && lightDays <= 1) {
    nextDoesExercise = false;
    nextIntensity = "light";
  } else if (trainingDays === 0 && lightDays >= 2) {
    nextDoesExercise = true;
    nextIntensity = "light";
  } else {
    nextDoesExercise = true;
    if (highDays >= 4 || (highDays >= 3 && trainingDays >= 6)) {
      nextIntensity = "very_heavy";
    } else if (highDays >= 2 || trainingDays >= 5) {
      nextIntensity = "heavy";
    } else if (trainingDays >= 3) {
      nextIntensity = "moderate";
    } else {
      nextIntensity = "light";
    }
  }

  const nextStandardActivity = deriveStandardActivityFromTier2({
    doesExercise: nextDoesExercise,
    dailyWorkLevel: nextDailyWorkLevel,
    exerciseType: currentProfile.exerciseType,
    exerciseIntensity: nextIntensity,
  });

  const patch: Partial<CorePhysiologyProfile> = {};
  let changed = false;

  if (nextDoesExercise !== currentProfile.doesExercise) {
    patch.doesExercise = nextDoesExercise;
    changed = true;
  }
  if (nextDailyWorkLevel !== currentProfile.dailyWorkLevel) {
    patch.dailyWorkLevel = nextDailyWorkLevel;
    changed = true;
  }
  if (nextIntensity !== currentProfile.exerciseIntensity) {
    patch.exerciseIntensity = nextIntensity;
    changed = true;
  }
  if (nextStandardActivity !== currentProfile.standardActivityLevel) {
    patch.standardActivityLevel = nextStandardActivity;
    changed = true;
  }

  return changed ? patch : null;
};
