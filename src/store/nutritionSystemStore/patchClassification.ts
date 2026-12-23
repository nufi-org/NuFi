import type {
  CorePhysiologyProfile,
  DayScheduleEntry,
  NutritionAuditReason,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { parseNutritionText } from "@/src/utils/nutritionSystem";

type ProfileKey = keyof CorePhysiologyProfile;
type ScheduleKey = keyof DayScheduleEntry;
type ExecutionLogKey = keyof DayScheduleEntry["executionLog"];

export const PROFILE_PATCH_KEY_GROUPS = {
  nonCalc: new Set<ProfileKey>([
    "visualAssessmentNotes",
    "performanceNotes",
    "dailyWaterTargetMl",
    "dailyWaterLoggedMl",
    "waterConsistencyDays",
    "healthStatusConfirmed",
    "takesSupplements",
    "mainMealOrder",
    "showWorkoutMeals",
    "usualWakeTime",
    "usualBedtime",
  ]),
  medicalOnly: new Set<ProfileKey>([
    "healthConditions",
    "medications",
    "labResults",
  ]),
  recommendedDietOnly: new Set<ProfileKey>(["currentEatingHabit"]),
  activitySync: new Set<ProfileKey>([
    "standardActivityLevel",
    "doesExercise",
    "exerciseType",
    "exerciseIntensity",
    "dailyWorkLevel",
  ]),
  microsOnly: new Set<ProfileKey>(["sunExposure", "foodSources"]),
} as const;

const PROFILE_BODY_COMP_ALLOWED = new Set<ProfileKey>([
  ...PROFILE_PATCH_KEY_GROUPS.medicalOnly,
  ...PROFILE_PATCH_KEY_GROUPS.nonCalc,
]);

const PROFILE_MICROS_ONLY_ALLOWED = new Set<ProfileKey>([
  ...PROFILE_PATCH_KEY_GROUPS.microsOnly,
  ...PROFILE_PATCH_KEY_GROUPS.recommendedDietOnly,
  ...PROFILE_PATCH_KEY_GROUPS.nonCalc,
]);

const PROFILE_ACTIVITY_SYNC_ALLOWED = new Set<ProfileKey>([
  ...PROFILE_PATCH_KEY_GROUPS.activitySync,
  ...PROFILE_PATCH_KEY_GROUPS.recommendedDietOnly,
  ...PROFILE_PATCH_KEY_GROUPS.nonCalc,
]);

const allPatchKeysIn = <T extends object, K extends keyof T>(
  patch: Partial<T>,
  allowed: ReadonlySet<K>,
): boolean => {
  const keys = Object.keys(patch) as K[];
  return keys.length > 0 && keys.every((key) => allowed.has(key));
};

export const profileIsPureMetadataPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => allPatchKeysIn(patch, PROFILE_PATCH_KEY_GROUPS.nonCalc);

export const profileIsBodyCompOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => allPatchKeysIn(patch, PROFILE_BODY_COMP_ALLOWED);

export const profileNeedsMicrosOnly = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => allPatchKeysIn(patch, PROFILE_MICROS_ONLY_ALLOWED);

export const profileIsActivitySyncOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => allPatchKeysIn(patch, PROFILE_ACTIVITY_SYNC_ALLOWED);

const SCHEDULE_ENERGY_KEYS: readonly ScheduleKey[] = [
  "exertionTier",
  "workMovement",
  "nonExerciseSteps",
  "mandatoryWalkingMinutes",
  "walkingPace",
  "hasTraining",
  "effortMethod",
  "setsCount",
  "trainingDurationMinutes",
  "workoutTiming",
  "dayContextFlags",
];

export const schedulePatchAffectsEnergy = (
  patch: Partial<DayScheduleEntry>,
): boolean => SCHEDULE_ENERGY_KEYS.some((key) => patch[key] !== undefined);

const PROFILE_SIGNAL_KEYS: readonly ProfileKey[] = [
  "healthConditions",
  "medications",
  "labResults",
  "allergies",
  "religiousDietaryRules",
  "foodSources",
  "physiologicalStatus",
  "usualWakeTime",
  "usualBedtime",
];

const EXECUTION_LOG_SIGNAL_KEYS: readonly ExecutionLogKey[] = [
  "adjustmentNotes",
  "mealTimingNotes",
  "headachesOrSymptoms",
  "caffeineTiming",
  "sleepHours",
  "sleepQuality",
  "wakeFeeling",
  "energyLevel",
];

export const profilePatchBumpsUsageSignals = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => PROFILE_SIGNAL_KEYS.some((key) => patch[key] !== undefined);

export const executionLogPatchBumpsUsageSignals = (
  patch: Partial<DayScheduleEntry["executionLog"]>,
): boolean => EXECUTION_LOG_SIGNAL_KEYS.some((key) => patch[key] !== undefined);

export interface SemanticConflictFieldEntry {
  field:
    | "foodSourcesNotes"
    | "healthConditions"
    | "medications"
    | "labResults"
    | "adjustmentNotes"
    | "mealTimingNotes"
    | "headachesOrSymptoms"
    | "caffeineTiming";
  text: string | undefined;
}

export const collectSemanticConflicts = (
  state: NutritionSystemState,
  entries: readonly SemanticConflictFieldEntry[],
): NutritionAuditReason[] => {
  const activeEntries = entries.filter(
    (entry): entry is { field: SemanticConflictFieldEntry["field"]; text: string } =>
      Boolean(entry.text),
  );
  if (activeEntries.length === 0) return [];

  const guardCtx = {
    enabled: state.semanticParsingEnabled !== false,
    activeAllergies: state.profile.allergies,
    activeReligiousRules: state.profile.religiousDietaryRules,
    dietaryPattern: state.profile.foodSources.dietaryPattern,
  };

  const conflicts: NutritionAuditReason[] = [];
  for (const entry of activeEntries) {
    conflicts.push(
      ...parseNutritionText(entry.text, {
        ...guardCtx,
        field: entry.field,
      }).conflicts,
    );
  }
  return conflicts;
};
