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

const WORK_MOVEMENT_SCORES: Record<WorkMovementLevel, number> = {
  sedentary: 0,
  light_standing: 1,
  moderate_active: 2,
  heavy_physical: 3,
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

type KeyDiffResolver<T extends object> = (
  current: T,
  nextVal: unknown,
) => { changed: boolean; value?: unknown };

interface DiffPatchOptions<T extends object> {
  skipKeys?: ReadonlySet<keyof T>;
  customResolvers?: Partial<Record<keyof T, KeyDiffResolver<T>>>;
}

interface EvaluatedPatchKey {
  changed: boolean;
  value?: unknown;
}

const evaluatePatchKey = <T extends object>(
  current: T,
  patch: Partial<T>,
  key: keyof T,
  options: DiffPatchOptions<T>,
): EvaluatedPatchKey => {
  if (options.skipKeys?.has(key)) return { changed: false };
  const nextVal = patch[key];
  if (nextVal === undefined) return { changed: false };
  const custom = options.customResolvers?.[key];
  if (custom) {
    const outcome = custom(current, nextVal);
    return outcome.changed ? { changed: true, value: outcome.value } : { changed: false };
  }
  if (Object.is(nextVal, current[key])) return { changed: false };
  return { changed: true, value: nextVal };
};

const diffPatchByKeys = <T extends object>(
  current: T,
  patch: Partial<T>,
  options: DiffPatchOptions<T> = {},
): Partial<T> | null => {
  const changed: Partial<T> = {};
  let hasChanges = false;
  const record = changed as Record<keyof T, unknown>;
  for (const key of Object.keys(patch) as (keyof T)[]) {
    const outcome = evaluatePatchKey(current, patch, key, options);
    if (!outcome.changed) continue;
    record[key] = outcome.value;
    hasChanges = true;
  }
  return hasChanges ? changed : null;
};
const PROFILE_SKIP_KEYS = new Set<keyof CorePhysiologyProfile>([
  "sex",
  "physiologicalStatus",
]);

const PROFILE_DIFF_RESOLVERS: Partial<
  Record<keyof CorePhysiologyProfile, KeyDiffResolver<CorePhysiologyProfile>>
> = {
  circumferences: (current, nextVal) => {
    const merged = {
      ...current.circumferences,
      ...(nextVal as Partial<CorePhysiologyProfile["circumferences"]>),
    };
    return {
      changed: !isCircumferencesEqual(current.circumferences, merged),
      value: merged,
    };
  },
  foodSources: (current, nextVal) => {
    const merged = {
      ...current.foodSources,
      ...(nextVal as Partial<CorePhysiologyProfile["foodSources"]>),
    };
    return {
      changed: !isFoodSourcesEqual(current.foodSources, merged),
      value: merged,
    };
  },
  mainMealOrder: (current, nextVal) => {
    const nextArr = Array.isArray(nextVal) ? (nextVal as string[]) : [];
    const curArr = Array.isArray(current.mainMealOrder)
      ? current.mainMealOrder
      : [];
    return {
      changed: !arraysEqual(curArr, nextArr),
      value: nextArr,
    };
  },
};

export const filterChangedProfilePatch = (
  current: CorePhysiologyProfile,
  patch: Partial<CorePhysiologyProfile>,
): Partial<CorePhysiologyProfile> | null => {
  const baseDiff = diffPatchByKeys(current, patch, {
    skipKeys: PROFILE_SKIP_KEYS,
    customResolvers: PROFILE_DIFF_RESOLVERS,
  });
  const changed: Partial<CorePhysiologyProfile> = baseDiff ? { ...baseDiff } : {};
  let hasChanges = baseDiff !== null;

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

  return hasChanges ? changed : null;
};

const SCHEDULE_SKIP_KEYS = new Set<keyof DayScheduleEntry>([
  "day",
  "executionLog",
]);

export const filterChangedSchedulePatch = (
  currentDay: DayScheduleEntry,
  patch: Partial<DayScheduleEntry>,
): Partial<DayScheduleEntry> | null =>
  diffPatchByKeys(currentDay, patch, { skipKeys: SCHEDULE_SKIP_KEYS });

const EXECUTION_LOG_RESOLVERS: Partial<
  Record<keyof DailyExecutionStateLog, KeyDiffResolver<DailyExecutionStateLog>>
> = {
  stateTags: (currentLog, nextVal) => {
    const nextTags = nextVal as DailyExecutionStateLog["stateTags"];
    return {
      changed: !arraysEqual(currentLog.stateTags ?? [], nextTags ?? []),
      value: nextTags,
    };
  },
};

export const filterChangedExecutionLogPatch = (
  currentLog: DailyExecutionStateLog,
  patch: Partial<DailyExecutionStateLog>,
): Partial<DailyExecutionStateLog> | null =>
  diffPatchByKeys(currentLog, patch, {
    customResolvers: EXECUTION_LOG_RESOLVERS,
  });

export const filterChangedCalibrationPatch = (
  current: CalibrationSettings,
  patch: Partial<CalibrationSettings>,
): Partial<CalibrationSettings> | null => diffPatchByKeys(current, patch);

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

const updateDayScheduleEntry = (
  prev: DayScheduleEntry,
  nextTier: DayExertionTier,
  nextWorkMovement: WorkMovementLevel,
): DayScheduleEntry | null => {
  const nextHasTraining = nextTier === "moderate" || nextTier === "high";
  const nextWorkoutTiming = nextHasTraining
    ? prev.workoutTiming === "none"
      ? "afternoon"
      : prev.workoutTiming
    : "none";

  const unchanged =
    prev.exertionTier === nextTier &&
    prev.workMovement === nextWorkMovement &&
    prev.hasTraining === nextHasTraining &&
    prev.workoutTiming === nextWorkoutTiming;
  if (unchanged) return null;

  return {
    ...prev,
    exertionTier: nextTier,
    workMovement: nextWorkMovement,
    hasTraining: nextHasTraining,
    workoutTiming: nextWorkoutTiming,
  };
};

const applyScheduleTierMap = (
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  tierByDay: Record<DayOfWeek, DayExertionTier>,
  workMovement: WorkMovementLevel,
): Record<DayOfWeek, DayScheduleEntry> => {
  let nextSchedule = weeklySchedule;
  for (const day of DAYS_OF_WEEK) {
    const updated = updateDayScheduleEntry(
      weeklySchedule[day],
      tierByDay[day],
      workMovement,
    );
    if (!updated) continue;
    if (nextSchedule === weeklySchedule) nextSchedule = { ...weeklySchedule };
    nextSchedule[day] = updated;
  }
  return nextSchedule;
};

const resolveModerateTrainingTier = (
  currentTier: DayExertionTier,
  isDefaultDay: boolean,
): DayExertionTier => {
  const shouldModerate =
    currentTier === "high" || currentTier === "light" || isDefaultDay;
  return shouldModerate ? "moderate" : currentTier;
};

const resolveHeavyTrainingTier = ({
  day,
  currentTier,
  intensity,
  isDefaultDay,
}: {
  day: DayOfWeek;
  currentTier: DayExertionTier;
  intensity: Tier2ExerciseIntensity;
  isDefaultDay: boolean;
}): DayExertionTier => {
  const isHighDay = HIGH_TRAINING_DAYS.has(day);
  if (currentTier === "moderate") {
    return intensity === "very_heavy" || isHighDay ? "high" : currentTier;
  }
  if (currentTier === "light" || isDefaultDay) {
    return isHighDay ? "high" : "moderate";
  }
  return currentTier;
};

const resolveLightTrainingTier = ({
  currentTier,
  isDefaultDay,
}: {
  currentTier: DayExertionTier;
  isDefaultDay: boolean;
}): DayExertionTier => {
  if (currentTier === "high") return "light";
  if (currentTier === "moderate") return "light";
  if (isDefaultDay) return "light";
  return currentTier;
};

const isLightExerciseProfile = (
  profile: Pick<CorePhysiologyProfile, "exerciseType" | "exerciseIntensity">,
): boolean =>
  profile.exerciseType === "mobility" ||
  profile.exerciseIntensity === "light";

const resolveNextTierForTier2Change = (
  day: DayOfWeek,
  currentTier: DayExertionTier,
  profile: Pick<
    CorePhysiologyProfile,
    "doesExercise" | "exerciseType" | "exerciseIntensity"
  >,
  anyTrainingCurrently: boolean,
): DayExertionTier => {
  if (!profile.doesExercise) {
    return currentTier === "rest" ? currentTier : "rest";
  }
  const isDefaultDay = !anyTrainingCurrently && DEFAULT_TRAINING_DAYS.has(day);
  if (isLightExerciseProfile(profile)) {
    return resolveLightTrainingTier({ currentTier, isDefaultDay });
  }
  if (profile.exerciseIntensity === "moderate") {
    return resolveModerateTrainingTier(currentTier, isDefaultDay);
  }
  return resolveHeavyTrainingTier({
    day,
    currentTier,
    intensity: profile.exerciseIntensity,
    isDefaultDay,
  });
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
  const anyTrainingCurrently = DAYS_OF_WEEK.some((day) => {
    const tier = weeklySchedule[day].exertionTier;
    return tier === "moderate" || tier === "high";
  });

  let nextSchedule = weeklySchedule;
  for (const day of DAYS_OF_WEEK) {
    const prev = weeklySchedule[day];
    const nextTier = updateExerciseCadence
      ? resolveNextTierForTier2Change(
          day,
          prev.exertionTier,
          profile,
          anyTrainingCurrently,
        )
      : prev.exertionTier;
    const nextWork = updateWorkMovement ? targetWorkMovement : prev.workMovement;
    const updated = updateDayScheduleEntry(prev, nextTier, nextWork);
    if (!updated) continue;
    if (nextSchedule === weeklySchedule) nextSchedule = { ...weeklySchedule };
    nextSchedule[day] = updated;
  }
  return nextSchedule;
};

const didPatchChangeDietaryPattern = (
  currentProfile: CorePhysiologyProfile,
  changedPatch: Partial<CorePhysiologyProfile>,
): boolean => {
  const nextPattern = changedPatch.foodSources?.dietaryPattern;
  if (nextPattern === undefined) return false;
  return nextPattern !== currentProfile.foodSources.dietaryPattern;
};

const syncPatternFromEatingHabit = (
  nextProfile: CorePhysiologyProfile,
): boolean => {
  const targetPattern =
    nextProfile.currentEatingHabit === "vegan_plant" ? "vegan" : "omnivore";
  const currentPattern = nextProfile.foodSources.dietaryPattern;
  const shouldUpdate =
    targetPattern === "vegan"
      ? currentPattern !== "vegan"
      : currentPattern === "vegan";
  if (!shouldUpdate) return false;
  nextProfile.foodSources = {
    ...nextProfile.foodSources,
    dietaryPattern: targetPattern,
  };
  return true;
};

const syncEatingHabitFromPattern = (
  nextProfile: CorePhysiologyProfile,
): void => {
  if (nextProfile.foodSources.dietaryPattern === "vegan") {
    nextProfile.currentEatingHabit = "vegan_plant";
    return;
  }
  const fallbackHabit: Tier2EatingHabit = "healthy_balanced";
  if (nextProfile.currentEatingHabit === "vegan_plant") {
    nextProfile.currentEatingHabit = fallbackHabit;
  }
};

const syncDietaryHabitAndPattern = (
  nextProfile: CorePhysiologyProfile,
  currentProfile: CorePhysiologyProfile,
  changedPatch: Partial<CorePhysiologyProfile>,
): boolean => {
  const touchedEatingHabit = changedPatch.currentEatingHabit !== undefined;
  const touchedDietaryPattern = didPatchChangeDietaryPattern(
    currentProfile,
    changedPatch,
  );
  if (touchedEatingHabit && !touchedDietaryPattern) {
    return syncPatternFromEatingHabit(nextProfile);
  }
  if (!touchedDietaryPattern) return false;
  if (!touchedEatingHabit) syncEatingHabitFromPattern(nextProfile);
  return true;
};
export interface ProfileSyncResult {
  nextProfile: CorePhysiologyProfile;
  nextSchedule: Record<DayOfWeek, DayScheduleEntry>;
  scheduleChanged: boolean;
  tier1OrTier2OrScheduleActivityChanged: boolean;
  dietPatternChanged: boolean;
}

const mergeProfileWithPatch = (
  currentProfile: CorePhysiologyProfile,
  changedPatch: Partial<CorePhysiologyProfile>,
): CorePhysiologyProfile => ({
  ...currentProfile,
  ...changedPatch,
  circumferences: changedPatch.circumferences
    ? { ...currentProfile.circumferences, ...changedPatch.circumferences }
    : currentProfile.circumferences,
  foodSources: changedPatch.foodSources
    ? { ...currentProfile.foodSources, ...changedPatch.foodSources }
    : currentProfile.foodSources,
});

const TIER2_ACTIVITY_KEYS: readonly (keyof CorePhysiologyProfile)[] = [
  "doesExercise",
  "exerciseType",
  "exerciseIntensity",
  "dailyWorkLevel",
];

const EXERCISE_CADENCE_KEYS: readonly (keyof CorePhysiologyProfile)[] = [
  "doesExercise",
  "exerciseType",
  "exerciseIntensity",
];

const hasAnyDefinedField = (
  patch: Partial<CorePhysiologyProfile>,
  keys: readonly (keyof CorePhysiologyProfile)[],
): boolean => keys.some((key) => patch[key] !== undefined);

const syncTier2Activity = ({
  nextProfile,
  currentSchedule,
  changedPatch,
  touchedStandardActivity,
}: {
  nextProfile: CorePhysiologyProfile;
  currentSchedule: Record<DayOfWeek, DayScheduleEntry>;
  changedPatch: Partial<CorePhysiologyProfile>;
  touchedStandardActivity: boolean;
}): Record<DayOfWeek, DayScheduleEntry> => {
  if (!touchedStandardActivity) {
    nextProfile.standardActivityLevel =
      deriveStandardActivityFromTier2(nextProfile);
  }
  return adjustScheduleForTier2Changes(
    currentSchedule,
    nextProfile,
    changedPatch.dailyWorkLevel !== undefined,
    hasAnyDefinedField(changedPatch, EXERCISE_CADENCE_KEYS),
  );
};

export const applyEventDrivenProfileSync = (
  currentProfile: CorePhysiologyProfile,
  currentSchedule: Record<DayOfWeek, DayScheduleEntry>,
  changedPatch: Partial<CorePhysiologyProfile>,
): ProfileSyncResult => {
  const nextProfile = mergeProfileWithPatch(currentProfile, changedPatch);
  let nextSchedule = currentSchedule;
  let tier1OrTier2OrScheduleActivityChanged = false;
  const touchedStandardActivity =
    changedPatch.standardActivityLevel !== undefined;
  const touchedTier2Activity = hasAnyDefinedField(
    changedPatch,
    TIER2_ACTIVITY_KEYS,
  );

  if (touchedStandardActivity && !touchedTier2Activity) {
    const derivedTier2 = deriveTier2FromStandardActivity(
      nextProfile.standardActivityLevel,
    );
    Object.assign(nextProfile, derivedTier2);
    nextSchedule = applyScheduleTierMap(
      currentSchedule,
      STANDARD_WEEKLY_TIERS[nextProfile.standardActivityLevel],
      WORK_MOVEMENT_BY_TIER2_WORK[derivedTier2.dailyWorkLevel],
    );
    tier1OrTier2OrScheduleActivityChanged = true;
  } else if (touchedTier2Activity) {
    nextSchedule = syncTier2Activity({
      nextProfile,
      currentSchedule,
      changedPatch,
      touchedStandardActivity,
    });
    tier1OrTier2OrScheduleActivityChanged = true;
  }

  const dietPatternChanged = syncDietaryHabitAndPattern(
    nextProfile,
    currentProfile,
    changedPatch,
  );
  return {
    nextProfile,
    nextSchedule,
    scheduleChanged: nextSchedule !== currentSchedule,
    tier1OrTier2OrScheduleActivityChanged,
    dietPatternChanged,
  };
};
const classifyDailyWorkLevel = (
  avgWork: number,
  trainingDays: number,
  lightDays: number,
): Tier2DailyWorkLevel => {
  if (avgWork < 0.5) return "desk";
  if (avgWork < 1.5) {
    return trainingDays >= 3 && lightDays === 0 ? "light_movement" : "standing";
  }
  return avgWork < 2.5 ? "moderate_active" : "heavy_physical";
};

const isVeryHeavyExerciseLoad = (
  highDays: number,
  trainingDays: number,
): boolean => {
  if (highDays >= 4) return true;
  return highDays >= 3 && trainingDays >= 6;
};

const isHeavyExerciseLoad = (
  highDays: number,
  trainingDays: number,
): boolean => highDays >= 2 || trainingDays >= 5;

const resolveExerciseIntensity = (
  highDays: number,
  trainingDays: number,
): Tier2ExerciseIntensity => {
  if (trainingDays === 0) return "light";
  if (isVeryHeavyExerciseLoad(highDays, trainingDays)) return "very_heavy";
  if (isHeavyExerciseLoad(highDays, trainingDays)) return "heavy";
  return trainingDays >= 3 ? "moderate" : "light";
};

const classifyExerciseLoad = (
  highDays: number,
  trainingDays: number,
  lightDays: number,
): { doesExercise: boolean; intensity: Tier2ExerciseIntensity } => {
  const hasTraining = trainingDays > 0 || lightDays > 1;
  if (!hasTraining) return { doesExercise: false, intensity: "light" };
  return {
    doesExercise: true,
    intensity: resolveExerciseIntensity(highDays, trainingDays),
  };
};
export const deriveProfileActivityFromSchedule = (
  currentProfile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): Partial<CorePhysiologyProfile> | null => {
  let workSum = 0;
  let highDays = 0;
  let moderateDays = 0;
  let lightDays = 0;

  for (const day of DAYS_OF_WEEK) {
    const entry = weeklySchedule[day];
    workSum += WORK_MOVEMENT_SCORES[entry.workMovement] ?? 0;
    if (entry.exertionTier === "high") highDays += 1;
    else if (entry.exertionTier === "moderate") moderateDays += 1;
    else if (entry.exertionTier === "light") lightDays += 1;
  }

  const trainingDays = highDays + moderateDays;
  const dailyWorkLevel = classifyDailyWorkLevel(
    workSum / DAYS_OF_WEEK.length,
    trainingDays,
    lightDays,
  );
  const { doesExercise, intensity } = classifyExerciseLoad(
    highDays,
    trainingDays,
    lightDays,
  );
  const standardActivityLevel = deriveStandardActivityFromTier2({
    doesExercise,
    dailyWorkLevel,
    exerciseType: currentProfile.exerciseType,
    exerciseIntensity: intensity,
  });

  return diffPatchByKeys(currentProfile, {
    doesExercise,
    dailyWorkLevel,
    exerciseIntensity: intensity,
    standardActivityLevel,
  });
};
