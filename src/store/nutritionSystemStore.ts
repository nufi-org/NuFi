import { create } from "zustand";
import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import type { User } from "@/src/query/hooks/useMe";
import type {
  CalibrationCheckIn,
  CalibrationSettings,
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  NutritionGoal,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  averageSiteReadings,
  computeBodyComposition,
  computeCalibration,
  computeEnergyExpenditure,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeMicronutrients,
  computeRecommendedTierSummary,
  computeStandardTierSummary,
  createDefaultNutritionSystemState,
  DAYS_OF_WEEK,
} from "@/src/utils/nutritionSystem";

const PERSIST_DEBOUNCE_MS = 350;

const parseNum = (raw: string | undefined): number | undefined => {
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const normalizeSitePair = (raw: unknown): CircumferenceSiteReadings => {
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
    );
    if (raw.length > 2 && valid.length >= 3) {
      return [averageSiteReadings(valid), null];
    }
    return [
      typeof raw[0] === "number" && Number.isFinite(raw[0]) ? raw[0] : null,
      typeof raw[1] === "number" && Number.isFinite(raw[1]) ? raw[1] : null,
    ];
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return [raw, null];
  }
  return [null, null];
};

const normalizeOptionalSingle = (raw: unknown): number | null => {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (Array.isArray(raw)) return averageSiteReadings(raw);
  return null;
};

const readSeedFromAppStorage = (): Partial<CorePhysiologyProfile> => {
  const rawUser = Storage.getItem("USER");
  let user: Partial<User> | undefined;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as Partial<User>;
    } catch {
      user = undefined;
    }
  }

  const gender = Storage.getItem("USER_GENDER") ?? user?.gender;
  const sex = gender === "female" ? "female" : "male";
  const rawGoal = Storage.getItem("USER_TARGET_GOAL");
  const goal: NutritionGoal =
    rawGoal === "cut" || rawGoal === "bulk" || rawGoal === "maintain"
      ? rawGoal
      : "maintain";

  const fixedActivity = Storage.getItem("USER_FIXED_ACTIVITY");
  const standardActivityLevel = getActivityLevelByKey(fixedActivity).key;

  return {
    sex,
    age: parseNum(Storage.getItem("USER_AGE")) ?? user?.age ?? 28,
    heightCm: parseNum(Storage.getItem("USER_HEIGHT")) ?? user?.height ?? 175,
    weightKg: parseNum(Storage.getItem("USER_WEIGHT")) ?? user?.weight ?? 75,
    goal,
    directBodyFatPct: parseNum(Storage.getItem("USER_BODY_FAT")) ?? null,
    standardActivityLevel,
  };
};

const loadInitialState = (): NutritionSystemState => {
  const raw = Storage.getItem("NUTRITION_SYSTEM_STATE");
  const fallback = createDefaultNutritionSystemState(readSeedFromAppStorage());
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<NutritionSystemState>;
    if (!parsed || typeof parsed !== "object" || !parsed.profile) {
      return fallback;
    }

    const rawCirc = (parsed.profile.circumferences ?? {}) as Partial<
      Record<"neck" | "waist" | "hip" | "chest" | "thigh", unknown>
    >;

    const normalizedSex = parsed.profile.sex ?? fallback.profile.sex;
    const rawStatus =
      parsed.profile.physiologicalStatus ?? fallback.profile.physiologicalStatus;
    const normalizedStatus =
      normalizedSex === "male" &&
      (rawStatus === "pregnant" ||
        rawStatus === "lactating" ||
        rawStatus === "postpartum")
        ? "standard"
        : rawStatus;

    const mergedProfile: CorePhysiologyProfile = {
      ...fallback.profile,
      ...parsed.profile,
      sex: normalizedSex,
      physiologicalStatus: normalizedStatus,
      standardActivityLevel: getActivityLevelByKey(
        parsed.profile.standardActivityLevel ??
          fallback.profile.standardActivityLevel,
      ).key,
      healthStatusConfirmed: Boolean(parsed.profile.healthStatusConfirmed),
      doesExercise:
        typeof parsed.profile.doesExercise === "boolean"
          ? parsed.profile.doesExercise
          : fallback.profile.doesExercise,
      exerciseType:
        parsed.profile.exerciseType ?? fallback.profile.exerciseType,
      exerciseIntensity:
        parsed.profile.exerciseIntensity ?? fallback.profile.exerciseIntensity,
      dailyWorkLevel:
        parsed.profile.dailyWorkLevel ?? fallback.profile.dailyWorkLevel,
      currentEatingHabit:
        parsed.profile.currentEatingHabit ?? fallback.profile.currentEatingHabit,
      circumferences: {
        neck:
          rawCirc.neck !== undefined
            ? normalizeSitePair(rawCirc.neck)
            : fallback.profile.circumferences.neck,
        waist:
          rawCirc.waist !== undefined
            ? normalizeSitePair(rawCirc.waist)
            : fallback.profile.circumferences.waist,
        hip:
          rawCirc.hip !== undefined
            ? normalizeSitePair(rawCirc.hip)
            : fallback.profile.circumferences.hip,
        chest:
          rawCirc.chest !== undefined
            ? normalizeOptionalSingle(rawCirc.chest)
            : fallback.profile.circumferences.chest,
        thigh:
          rawCirc.thigh !== undefined
            ? normalizeOptionalSingle(rawCirc.thigh)
            : fallback.profile.circumferences.thigh,
      },
      foodSources: {
        ...fallback.profile.foodSources,
        ...(parsed.profile.foodSources ?? {}),
      },
    };

    const mergedSchedule = { ...fallback.weeklySchedule };
    for (const day of DAYS_OF_WEEK) {
      const persistedDay = parsed.weeklySchedule?.[day];
      if (persistedDay) {
        const inferredTier: DayExertionTier =
          persistedDay.exertionTier ??
          (persistedDay.hasTraining ? "moderate" : "rest");
        mergedSchedule[day] = {
          ...fallback.weeklySchedule[day],
          ...persistedDay,
          exertionTier: inferredTier,
          hasTraining: inferredTier === "moderate" || inferredTier === "high",
          executionLog: {
            ...fallback.weeklySchedule[day].executionLog,
            ...(persistedDay.executionLog ?? {}),
            stateTags: Array.isArray(persistedDay.executionLog?.stateTags)
              ? persistedDay.executionLog.stateTags
              : [],
          },
        };
      }
    }

    const resolvedTier: NutritionSystemMode =
      parsed.systemTier === "standard" ||
      parsed.systemTier === "recommended" ||
      parsed.systemTier === "advanced"
        ? parsed.systemTier
        : "advanced";

    return {
      systemTier: resolvedTier,
      profile: mergedProfile,
      weeklySchedule: mergedSchedule,
      checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns : [],
      calibration: {
        ...fallback.calibration,
        ...(parsed.calibration ?? {}),
      },
      updatedAt: parsed.updatedAt ?? fallback.updatedAt,
    };
  } catch {
    return fallback;
  }
};

/* ---------- Diff-Checked & Debounced Vault Persistence ---------- */

const lastWrittenVaultValues: Record<string, string> = {};
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistPayload: {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
} | null = null;

const writeIfChanged = (
  key: Parameters<typeof Storage.setItem>[0],
  value: string,
) => {
  if (lastWrittenVaultValues[key] === value) return;
  lastWrittenVaultValues[key] = value;
  Storage.setItem(key, value);
};

const persistAndSyncSystemNow = (
  nextState: NutritionSystemState,
  plan: IntegratedNutritionPlan,
) => {
  const isStandard = nextState.systemTier === "standard";
  const isRecommended = nextState.systemTier === "recommended";
  const syncedBmr = isStandard
    ? plan.standard.bmrKcal
    : isRecommended
      ? plan.recommended.combinedBmrKcal
      : plan.energy.combinedBmrKcal;
  const syncedTdee = isStandard
    ? plan.standard.tdeeKcal
    : isRecommended
      ? plan.recommended.tdeeKcal
      : plan.energy.weeklyAverageTdeeKcal;
  const syncedNeed = isStandard
    ? {
        calories: plan.standard.targetCalories,
        protein: plan.standard.proteinGrams,
        fat: plan.standard.fatGrams,
        carbs: plan.standard.carbsGrams,
      }
    : isRecommended
      ? {
          calories: plan.recommended.targetCalories,
          protein: plan.recommended.proteinGrams,
          fat: plan.recommended.fatGrams,
          carbs: plan.recommended.carbsGrams,
        }
      : {
          calories: plan.macros.weeklyAverageTargetKcal,
          protein: plan.macros.proteinGramsPerDay,
          fat: plan.macros.fatBreakdown.totalGrams,
          carbs: plan.macros.weeklyAverageCarbsGrams,
        };

  writeIfChanged("NUTRITION_SYSTEM_STATE", JSON.stringify(nextState));
  writeIfChanged("USER_WEIGHT", String(nextState.profile.weightKg));
  writeIfChanged("USER_HEIGHT", String(nextState.profile.heightCm));
  writeIfChanged("USER_AGE", String(nextState.profile.age));
  writeIfChanged("USER_GENDER", nextState.profile.sex);
  writeIfChanged("USER_TARGET_GOAL", nextState.profile.goal);
  writeIfChanged(
    "USER_FIXED_ACTIVITY",
    nextState.profile.standardActivityLevel,
  );
  if (!isStandard && plan.bodyComposition.effectiveBodyFatPct !== null) {
    writeIfChanged(
      "USER_BODY_FAT",
      String(plan.bodyComposition.effectiveBodyFatPct),
    );
  }
  writeIfChanged("LOCAL_BMR", String(syncedBmr));
  writeIfChanged("LOCAL_TDEE", String(syncedTdee));

  const rawUser = Storage.getItem("USER");
  if (rawUser) {
    try {
      const user = JSON.parse(rawUser) as User;
      const userChanged =
        user.weight !== nextState.profile.weightKg ||
        user.height !== nextState.profile.heightCm ||
        user.age !== nextState.profile.age ||
        user.gender !== nextState.profile.sex ||
        user.nutritionalNeed?.calories !== syncedNeed.calories ||
        user.nutritionalNeed?.protein !== syncedNeed.protein ||
        user.nutritionalNeed?.fat !== syncedNeed.fat ||
        user.nutritionalNeed?.carbs !== syncedNeed.carbs;

      if (userChanged) {
        const updatedUser: User = {
          ...user,
          weight: nextState.profile.weightKg,
          height: nextState.profile.heightCm,
          age: nextState.profile.age,
          gender: nextState.profile.sex,
          nutritionalNeed: syncedNeed,
        };
        const serializedUser = JSON.stringify(updatedUser);
        lastWrittenVaultValues.USER = serializedUser;
        Storage.setItem("USER", serializedUser);
        _queryClient.setQueryData(["me"], updatedUser);
      }
    } catch {
      // ignore malformed cached user
    }
  }
};

const flushQueuedPersist = () => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!queuedPersistPayload) return;
  const { state, plan } = queuedPersistPayload;
  queuedPersistPayload = null;
  persistAndSyncSystemNow(state, plan);
};

const schedulePersistAndSync = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  immediate = false,
) => {
  if (immediate) {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    queuedPersistPayload = null;
    persistAndSyncSystemNow(state, plan);
    return;
  }

  queuedPersistPayload = { state, plan };
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    flushQueuedPersist();
  }, PERSIST_DEBOUNCE_MS);
};

/* ---------- Incremental Plan Recomputation ---------- */

const NON_CALC_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "visualAssessmentNotes",
  "performanceNotes",
  "dailyWaterTargetMl",
  "dailyWaterLoggedMl",
  "waterConsistencyDays",
  "healthStatusConfirmed",
]);

const MEDICAL_ONLY_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "healthConditions",
  "medications",
  "labResults",
]);

const RECOMMENDED_ONLY_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "doesExercise",
  "exerciseType",
  "exerciseIntensity",
  "dailyWorkLevel",
  "currentEatingHabit",
]);

const profileIsStandardActivityOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) => k === "standardActivityLevel" || NON_CALC_PROFILE_KEYS.has(k),
    )
  );
};

const profileIsRecommendedOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) =>
        RECOMMENDED_ONLY_PROFILE_KEYS.has(k) || NON_CALC_PROFILE_KEYS.has(k),
    )
  );
};

const profileNeedsMicrosOnly = (patch: Partial<CorePhysiologyProfile>): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  if (keys.length === 0) return false;
  return keys.every(
    (k) =>
      k === "sunExposure" ||
      k === "foodSources" ||
      NON_CALC_PROFILE_KEYS.has(k),
  );
};

const profileIsPureMetadataPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return keys.length > 0 && keys.every((k) => NON_CALC_PROFILE_KEYS.has(k));
};

const profileIsBodyCompOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) => MEDICAL_ONLY_PROFILE_KEYS.has(k) || NON_CALC_PROFILE_KEYS.has(k),
    )
  );
};

const schedulePatchAffectsEnergy = (patch: Partial<DayScheduleEntry>): boolean =>
  patch.exertionTier !== undefined ||
  patch.workMovement !== undefined ||
  patch.nonExerciseSteps !== undefined ||
  patch.mandatoryWalkingMinutes !== undefined ||
  patch.walkingPace !== undefined ||
  patch.hasTraining !== undefined ||
  patch.effortMethod !== undefined ||
  patch.setsCount !== undefined ||
  patch.trainingDurationMinutes !== undefined ||
  patch.workoutTiming !== undefined;

interface NutritionSystemStore {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  hydrated: boolean;
  hydrate: () => void;
  flushPersistence: () => void;
  setSystemTier: (tier: NutritionSystemMode) => void;
  updateProfile: (patch: Partial<CorePhysiologyProfile>) => void;
  updateDaySchedule: (
    day: DayOfWeek,
    patch: Partial<DayScheduleEntry>,
  ) => void;
  updateDayExecutionLog: (
    day: DayOfWeek,
    patch: Partial<DayScheduleEntry["executionLog"]>,
  ) => void;
  toggleDayStateTag: (day: DayOfWeek, tag: DailyStateTag) => void;
  copyDaySchedule: (sourceDay: DayOfWeek, targetDays: DayOfWeek[]) => void;
  addCheckIn: (entry: Omit<CalibrationCheckIn, "id">) => void;
  removeCheckIn: (id: string) => void;
  updateCalibration: (patch: Partial<CalibrationSettings>) => void;
  applyRecommendedAdjustment: () => void;
  markComprehensiveReviewDone: () => void;
  resetAll: () => void;
}

const initialState = loadInitialState();
const initialPlan = computeIntegratedNutritionPlan(initialState);

export const useNutritionSystemStore = create<NutritionSystemStore>(
  (set, get) => ({
    state: initialState,
    plan: initialPlan,
    hydrated: false,

    hydrate: () => {
      if (get().hydrated) return;
      const loaded = loadInitialState();
      const plan = computeIntegratedNutritionPlan(loaded);
      set({ state: loaded, plan, hydrated: true });
    },

    flushPersistence: () => {
      flushQueuedPersist();
    },

    setSystemTier: (tier) => {
      const current = get().state;
      if (current.systemTier === tier) return;
      const prevPlan = get().plan;
      const nextState: NutritionSystemState = {
        ...current,
        systemTier: tier,
        updatedAt: new Date().toISOString(),
      };
      schedulePersistAndSync(nextState, prevPlan, true);
      set({ state: nextState });
    },

    updateProfile: (patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const nextSex = patch.sex ?? current.profile.sex;
      const rawNextStatus =
        patch.physiologicalStatus ?? current.profile.physiologicalStatus;
      const nextStatus =
        nextSex === "male" &&
        (rawNextStatus === "pregnant" ||
          rawNextStatus === "lactating" ||
          rawNextStatus === "postpartum")
          ? "standard"
          : rawNextStatus;

      const nextState: NutritionSystemState = {
        ...current,
        profile: {
          ...current.profile,
          ...patch,
          sex: nextSex,
          physiologicalStatus: nextStatus,
          circumferences: patch.circumferences
            ? { ...current.profile.circumferences, ...patch.circumferences }
            : current.profile.circumferences,
          foodSources: patch.foodSources
            ? { ...current.profile.foodSources, ...patch.foodSources }
            : current.profile.foodSources,
        },
        updatedAt: new Date().toISOString(),
      };

      let nextPlan: IntegratedNutritionPlan;
      if (profileIsPureMetadataPatch(patch)) {
        nextPlan = prevPlan;
      } else if (profileIsStandardActivityOnlyPatch(patch)) {
        nextPlan = {
          ...prevPlan,
          standard: computeStandardTierSummary(nextState.profile),
        };
      } else if (profileIsRecommendedOnlyPatch(patch)) {
        nextPlan = {
          ...prevPlan,
          recommended: computeRecommendedTierSummary(
            nextState.profile,
            prevPlan.bodyComposition,
          ),
        };
      } else if (profileIsBodyCompOnlyPatch(patch)) {
        const bodyComposition = computeBodyComposition(nextState.profile);
        nextPlan = {
          ...prevPlan,
          standard: computeStandardTierSummary(nextState.profile),
          recommended: computeRecommendedTierSummary(
            nextState.profile,
            bodyComposition,
          ),
          bodyComposition,
        };
      } else if (profileNeedsMicrosOnly(patch)) {
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        nextPlan = {
          ...prevPlan,
          recommended: computeRecommendedTierSummary(
            nextState.profile,
            prevPlan.bodyComposition,
          ),
          micronutrients,
        };
      } else {
        nextPlan = computeIntegratedNutritionPlan(nextState);
      }

      schedulePersistAndSync(nextState, nextPlan);
      set({ state: nextState, plan: nextPlan });
    },

    updateDaySchedule: (day, patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const prevDay = current.weeklySchedule[day];
      const nextTier = patch.exertionTier ?? prevDay.exertionTier;
      const tierHasTraining = nextTier === "moderate" || nextTier === "high";
      const nextWorkoutTiming =
        patch.workoutTiming ??
        (patch.exertionTier
          ? tierHasTraining
            ? prevDay.workoutTiming === "none"
              ? "afternoon"
              : prevDay.workoutTiming
            : "none"
          : prevDay.workoutTiming);

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...prevDay,
            ...patch,
            exertionTier: nextTier,
            hasTraining:
              patch.hasTraining !== undefined
                ? patch.hasTraining
                : tierHasTraining,
            workoutTiming: nextWorkoutTiming,
            day,
          },
        },
        updatedAt: new Date().toISOString(),
      };

      let nextPlan: IntegratedNutritionPlan = prevPlan;
      if (schedulePatchAffectsEnergy(patch)) {
        const energy = computeEnergyExpenditure(
          nextState.profile,
          prevPlan.bodyComposition,
          nextState.weeklySchedule,
        );
        const macros = computeMacrosAndFiber(
          nextState.profile,
          prevPlan.bodyComposition,
          energy,
          nextState.weeklySchedule,
          nextState.calibration,
        );
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        const calibration = computeCalibration(
          nextState.profile,
          energy,
          macros,
          nextState.checkIns,
          nextState.calibration,
        );
        nextPlan = {
          standard: prevPlan.standard,
          recommended: prevPlan.recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
        };
      }

      schedulePersistAndSync(nextState, nextPlan);
      set({ state: nextState, plan: nextPlan });
    },

    updateDayExecutionLog: (day, patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingDay = current.weeklySchedule[day];
      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: {
              ...existingDay.executionLog,
              ...patch,
            },
          },
        },
        updatedAt: new Date().toISOString(),
      };

      let nextPlan = prevPlan;
      if (patch.adherenceStatus !== undefined) {
        const energy = computeEnergyExpenditure(
          nextState.profile,
          prevPlan.bodyComposition,
          nextState.weeklySchedule,
        );
        const macros = computeMacrosAndFiber(
          nextState.profile,
          prevPlan.bodyComposition,
          energy,
          nextState.weeklySchedule,
          nextState.calibration,
        );
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        const calibration = computeCalibration(
          nextState.profile,
          energy,
          macros,
          nextState.checkIns,
          nextState.calibration,
        );
        nextPlan = {
          standard: prevPlan.standard,
          recommended: prevPlan.recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
        };
      }

      schedulePersistAndSync(nextState, nextPlan);
      set({ state: nextState, plan: nextPlan });
    },

    toggleDayStateTag: (day, tag) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingDay = current.weeklySchedule[day];
      const existingTags = existingDay.executionLog.stateTags ?? [];
      const nextTags = existingTags.includes(tag)
        ? existingTags.filter((item) => item !== tag)
        : [...existingTags, tag];

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: {
              ...existingDay.executionLog,
              stateTags: nextTags,
            },
          },
        },
        updatedAt: new Date().toISOString(),
      };

      schedulePersistAndSync(nextState, prevPlan);
      set({ state: nextState });
    },

    copyDaySchedule: (sourceDay, targetDays) => {
      const current = get().state;
      const prevPlan = get().plan;
      const source = current.weeklySchedule[sourceDay];
      const updatedSchedule = { ...current.weeklySchedule };
      for (const target of targetDays) {
        if (target === sourceDay) continue;
        updatedSchedule[target] = {
          ...source,
          day: target,
          executionLog: {
            ...updatedSchedule[target].executionLog,
            stateTags: [
              ...(updatedSchedule[target].executionLog.stateTags ?? []),
            ],
          },
        };
      }
      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: updatedSchedule,
        updatedAt: new Date().toISOString(),
      };

      const energy = computeEnergyExpenditure(
        nextState.profile,
        prevPlan.bodyComposition,
        nextState.weeklySchedule,
      );
      const macros = computeMacrosAndFiber(
        nextState.profile,
        prevPlan.bodyComposition,
        energy,
        nextState.weeklySchedule,
        nextState.calibration,
      );
      const micronutrients = computeMicronutrients(
        nextState.profile,
        nextState.weeklySchedule,
      );
      const calibration = computeCalibration(
        nextState.profile,
        energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        standard: prevPlan.standard,
        recommended: prevPlan.recommended,
        bodyComposition: prevPlan.bodyComposition,
        energy,
        macros,
        micronutrients,
        calibration,
      };

      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    addCheckIn: (entry) => {
      const current = get().state;
      const prevPlan = get().plan;
      const newEntry: CalibrationCheckIn = {
        ...entry,
        id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const nextCheckIns = [
        ...current.checkIns.filter((item) => item.date !== entry.date),
        newEntry,
      ].sort((a, b) => a.date.localeCompare(b.date));

      const nextState: NutritionSystemState = {
        ...current,
        checkIns: nextCheckIns,
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    removeCheckIn: (id) => {
      const current = get().state;
      const prevPlan = get().plan;
      const nextState: NutritionSystemState = {
        ...current,
        checkIns: current.checkIns.filter((item) => item.id !== id),
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    updateCalibration: (patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          ...patch,
        },
        updatedAt: new Date().toISOString(),
      };
      const macros =
        patch.manualCalorieAdjustmentKcal !== undefined
          ? computeMacrosAndFiber(
              nextState.profile,
              prevPlan.bodyComposition,
              prevPlan.energy,
              nextState.weeklySchedule,
              nextState.calibration,
            )
          : prevPlan.macros;
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        macros,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan);
      set({ state: nextState, plan: nextPlan });
    },

    applyRecommendedAdjustment: () => {
      const current = get().state;
      const prevPlan = get().plan;
      const delta = prevPlan.calibration.recommendedAdjustmentKcal;
      if (delta === 0) return;
      const nextAdj = Math.max(
        -300,
        Math.min(300, current.calibration.manualCalorieAdjustmentKcal + delta),
      );
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          manualCalorieAdjustmentKcal: nextAdj,
        },
        updatedAt: new Date().toISOString(),
      };
      const macros = computeMacrosAndFiber(
        nextState.profile,
        prevPlan.bodyComposition,
        prevPlan.energy,
        nextState.weeklySchedule,
        nextState.calibration,
      );
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        macros,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    markComprehensiveReviewDone: () => {
      const current = get().state;
      const prevPlan = get().plan;
      const todayIso = new Date().toISOString().slice(0, 10);
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          lastComprehensiveReviewDate: todayIso,
        },
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    resetAll: () => {
      const fresh = createDefaultNutritionSystemState(readSeedFromAppStorage());
      const plan = computeIntegratedNutritionPlan(fresh);
      schedulePersistAndSync(fresh, plan, true);
      set({ state: fresh, plan });
    },
  }),
);
