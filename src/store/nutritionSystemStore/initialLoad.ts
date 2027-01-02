import Storage from "@/src/storage";
import type {
  CorePhysiologyProfile,
  DayExertionTier,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  clampMealsPerDay,
  createDefaultNutritionSystemState,
  DAYS_OF_WEEK,
  deriveTier2FromStandardActivity,
  DRIS_VERSION,
  normalizePhysiologicalStatusForSex,
  NUTRITION_RULES_VERSION,
  SEMANTIC_PARSER_VERSION,
} from "@/src/utils/nutritionSystem";
import { MAX_AUDIT_LOG_ENTRIES } from "./persistenceAndAudit";
import {
  normalizeOptionalSingle,
  normalizeSitePair,
  readSeedFromAppStorage,
} from "./storageSignals";

const isValidSystemTier = (value: unknown): value is NutritionSystemMode =>
  value === "standard" || value === "recommended" || value === "advanced";

const resolveSystemTier = (value: unknown): NutritionSystemMode =>
  isValidSystemTier(value) ? value : "standard";

const filterStringArray = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];

const normalizeCircumferences = (
  raw: unknown,
  fallback: CorePhysiologyProfile["circumferences"],
): CorePhysiologyProfile["circumferences"] => {
  const rawCirc = (raw ?? {}) as Partial<
    Record<"neck" | "waist" | "hip" | "chest" | "thigh", unknown>
  >;
  return {
    neck:
      rawCirc.neck !== undefined
        ? normalizeSitePair(rawCirc.neck)
        : fallback.neck,
    waist:
      rawCirc.waist !== undefined
        ? normalizeSitePair(rawCirc.waist)
        : fallback.waist,
    hip:
      rawCirc.hip !== undefined ? normalizeSitePair(rawCirc.hip) : fallback.hip,
    chest:
      rawCirc.chest !== undefined
        ? normalizeOptionalSingle(rawCirc.chest)
        : fallback.chest,
    thigh:
      rawCirc.thigh !== undefined
        ? normalizeOptionalSingle(rawCirc.thigh)
        : fallback.thigh,
  };
};

const normalizeLoadedProfile = (
  rawProfile: Partial<CorePhysiologyProfile>,
  fallbackProfile: CorePhysiologyProfile,
): CorePhysiologyProfile => {
  const normalizedSex = rawProfile.sex ?? fallbackProfile.sex;
  const normalizedStatus = normalizePhysiologicalStatusForSex(
    normalizedSex,
    rawProfile.physiologicalStatus ?? fallbackProfile.physiologicalStatus,
  );
  const resolvedStandardActivity = getActivityLevelByKey(
    rawProfile.standardActivityLevel ?? fallbackProfile.standardActivityLevel,
  ).key;
  const prefilledTier2 = deriveTier2FromStandardActivity(resolvedStandardActivity);

  return {
    ...fallbackProfile,
    ...rawProfile,
    sex: normalizedSex,
    physiologicalStatus: normalizedStatus,
    standardActivityLevel: resolvedStandardActivity,
    mealsPerDay: clampMealsPerDay(
      rawProfile.mealsPerDay,
      fallbackProfile.mealsPerDay,
    ),
    mainMealOrder: Array.isArray(rawProfile.mainMealOrder)
      ? filterStringArray(rawProfile.mainMealOrder)
      : undefined,
    takesSupplements: Boolean(rawProfile.takesSupplements),
    showWorkoutMeals: Boolean(rawProfile.showWorkoutMeals),
    showDrinkShortcut: true,
    allergies: filterStringArray(rawProfile.allergies),
    religiousDietaryRules: filterStringArray(rawProfile.religiousDietaryRules),
    ingredientBans: filterStringArray(rawProfile.ingredientBans),
    practicalConstraints: filterStringArray(rawProfile.practicalConstraints),
    healthStatusConfirmed: Boolean(rawProfile.healthStatusConfirmed),
    doesExercise:
      typeof rawProfile.doesExercise === "boolean"
        ? rawProfile.doesExercise
        : prefilledTier2.doesExercise,
    exerciseType: rawProfile.exerciseType ?? fallbackProfile.exerciseType,
    exerciseIntensity:
      rawProfile.exerciseIntensity ?? prefilledTier2.exerciseIntensity,
    dailyWorkLevel: rawProfile.dailyWorkLevel ?? prefilledTier2.dailyWorkLevel,
    currentEatingHabit:
      rawProfile.currentEatingHabit ?? fallbackProfile.currentEatingHabit,
    circumferences: normalizeCircumferences(
      rawProfile.circumferences,
      fallbackProfile.circumferences,
    ),
    foodSources: {
      ...fallbackProfile.foodSources,
      ...(rawProfile.foodSources ?? {}),
      proteinSources:
        rawProfile.foodSources?.proteinSources === undefined
          ? fallbackProfile.foodSources.proteinSources
          : filterStringArray(rawProfile.foodSources.proteinSources),
      fatSources:
        rawProfile.foodSources?.fatSources === undefined
          ? fallbackProfile.foodSources.fatSources
          : filterStringArray(rawProfile.foodSources.fatSources),
      fiberSources:
        rawProfile.foodSources?.fiberSources === undefined
          ? fallbackProfile.foodSources.fiberSources
          : filterStringArray(rawProfile.foodSources.fiberSources),
    },
  };
};

const normalizeLoadedSchedule = (
  rawSchedule: NutritionSystemState["weeklySchedule"] | undefined,
  fallbackSchedule: NutritionSystemState["weeklySchedule"],
): NutritionSystemState["weeklySchedule"] => {
  const mergedSchedule = { ...fallbackSchedule };
  for (const day of DAYS_OF_WEEK) {
    const persistedDay = rawSchedule?.[day];
    if (!persistedDay) continue;
    const inferredTier: DayExertionTier =
      persistedDay.exertionTier ??
      (persistedDay.hasTraining ? "moderate" : "rest");
    mergedSchedule[day] = {
      ...fallbackSchedule[day],
      ...persistedDay,
      exertionTier: inferredTier,
      hasTraining: inferredTier === "moderate" || inferredTier === "high",
      executionLog: {
        ...fallbackSchedule[day].executionLog,
        ...(persistedDay.executionLog ?? {}),
        stateTags: Array.isArray(persistedDay.executionLog?.stateTags)
          ? persistedDay.executionLog.stateTags
          : [],
      },
    };
  }
  return mergedSchedule;
};

const resolveOptionalProgressionTier = (
  value: unknown,
): NutritionSystemMode | null =>
  isValidSystemTier(value) ? value : null;

const normalizeLoadedProgressionMeta = (
  rawMeta: NutritionSystemState["progressionMeta"],
  resolvedTier: NutritionSystemMode,
): NonNullable<NutritionSystemState["progressionMeta"]> => ({
  initialTier: resolveOptionalProgressionTier(rawMeta?.initialTier) ?? resolvedTier,
  earlySwitchTier: resolveOptionalProgressionTier(rawMeta?.earlySwitchTier),
  dismissedNudges: {
    recommended: Boolean(rawMeta?.dismissedNudges?.recommended),
    advanced: Boolean(rawMeta?.dismissedNudges?.advanced),
  },
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const parsePersistedState = (
  raw: string,
): Partial<NutritionSystemState> | null => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    if (!parsed.profile) return null;
    return parsed as Partial<NutritionSystemState>;
  } catch {
    return null;
  }
};

const isLegacySnapshot = (parsed: Partial<NutritionSystemState>): boolean =>
  !parsed.schemaVersion || !parsed.parserVersion || !parsed.rulesVersion;

const resolveSemanticParsing = (
  parsed: Partial<NutritionSystemState>,
): boolean =>
  typeof parsed.semanticParsingEnabled === "boolean"
    ? parsed.semanticParsingEnabled
    : true;

const resolveScheduleBaselineMode = (
  parsed: Partial<NutritionSystemState>,
): NutritionSystemState["scheduleBaselineMode"] =>
  parsed.scheduleBaselineMode === "rebalanced" ? "rebalanced" : "isolated";

const resolveAuditLog = (
  parsed: Partial<NutritionSystemState>,
): NutritionSystemState["auditLog"] =>
  Array.isArray(parsed.auditLog)
    ? parsed.auditLog.slice(-MAX_AUDIT_LOG_ENTRIES)
    : [];

const buildLoadedState = (
  parsed: Partial<NutritionSystemState>,
  fallback: NutritionSystemState,
): NutritionSystemState => {
  const resolvedTier = resolveSystemTier(parsed.systemTier);
  return {
    systemTier: resolvedTier,
    profile: normalizeLoadedProfile(parsed.profile!, fallback.profile),
    weeklySchedule: normalizeLoadedSchedule(
      parsed.weeklySchedule,
      fallback.weeklySchedule,
    ),
    checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns : [],
    calibration: {
      ...fallback.calibration,
      ...(parsed.calibration ?? {}),
    },
    progressionMeta: normalizeLoadedProgressionMeta(
      parsed.progressionMeta,
      resolvedTier,
    ),
    schemaVersion: NUTRITION_RULES_VERSION,
    parserVersion: SEMANTIC_PARSER_VERSION,
    rulesVersion: NUTRITION_RULES_VERSION,
    drisVersion: DRIS_VERSION,
    semanticParsingEnabled: resolveSemanticParsing(parsed),
    migratedFromLegacy: Boolean(parsed.migratedFromLegacy || isLegacySnapshot(parsed)),
    scheduleBaselineMode: resolveScheduleBaselineMode(parsed),
    auditLog: resolveAuditLog(parsed),
    updatedAt: parsed.updatedAt ?? fallback.updatedAt,
  };
};

export const loadInitialState = (): NutritionSystemState => {
  const raw = Storage.getItem("NUTRITION_SYSTEM_STATE");
  const fallback = createDefaultNutritionSystemState(readSeedFromAppStorage());
  if (!raw) return fallback;
  const parsed = parsePersistedState(raw);
  return parsed ? buildLoadedState(parsed, fallback) : fallback;
};
