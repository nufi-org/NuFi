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
  applyEventDrivenProfileSync,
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
  type DailyTrackedNutritionTotals,
  DAYS_OF_WEEK,
  deriveProfileActivityFromSchedule,
  deriveTier2FromStandardActivity,
  evaluateNutritionCapabilities,
  filterChangedCalibrationPatch,
  filterChangedExecutionLogPatch,
  filterChangedProfilePatch,
  filterChangedSchedulePatch,
  formatLocalDateKey,
  normalizePhysiologicalStatusForSex,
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
  const appSignals = readAppUsageSignalsFromStorage();

  return {
    sex,
    age: parseNum(Storage.getItem("USER_AGE")) ?? user?.age ?? 28,
    heightCm: parseNum(Storage.getItem("USER_HEIGHT")) ?? user?.height ?? 175,
    weightKg: parseNum(Storage.getItem("USER_WEIGHT")) ?? user?.weight ?? 75,
    goal,
    directBodyFatPct: parseNum(Storage.getItem("USER_BODY_FAT")) ?? null,
    standardActivityLevel,
    ...(appSignals.todayWaterMl > 0
      ? { dailyWaterLoggedMl: appSignals.todayWaterMl }
      : {}),
  };
};

const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TIER_RANK: Record<NutritionSystemMode, number> = {
  standard: 1,
  recommended: 2,
  advanced: 3,
};

const CORE_FOOD_MICRO_FIELDS: { targetId: string; field: string }[] = [
  { targetId: "sodium", field: "sodium" },
  { targetId: "potassium", field: "potassium" },
  { targetId: "magnesium", field: "magnesium" },
  { targetId: "iron", field: "iron" },
  { targetId: "zinc", field: "zinc" },
  { targetId: "vitamin_b12", field: "vitamin_b_12" },
  { targetId: "vitamin_d", field: "vitamin_d" },
  { targetId: "vitamin_c", field: "vitamin_c" },
  { targetId: "calcium", field: "calcium" },
];

const getOrCreateDayLog = (
  map: Map<string, DailyTrackedNutritionTotals>,
  date: string,
): DailyTrackedNutritionTotals => {
  const existing = map.get(date);
  if (existing) return existing;
  const fresh: DailyTrackedNutritionTotals = {
    date,
    mealsCount: 0,
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 0,
    hasMicronutrientData: false,
    micronutrientTotals: {},
  };
  map.set(date, fresh);
  return fresh;
};

export const readAppUsageSignalsFromStorage = (): {
  waterEntriesCount: number;
  todayWaterMl: number;
  loggedMealsCount: number;
  dailyLogs: DailyTrackedNutritionTotals[];
} => {
  const todayIso = formatLocalDateKey(new Date());
  let waterEntriesCount = 0;
  let todayWaterMl = 0;
  let loggedMealsCount = 0;
  const dailyMap = new Map<string, DailyTrackedNutritionTotals>();

  try {
    const rawWater = Storage.getItem("WATER_INTAKES");
    if (rawWater) {
      const parsed = JSON.parse(rawWater) as {
        createdAt?: string;
        day?: string;
        ml?: number;
      }[];
      if (Array.isArray(parsed)) {
        waterEntriesCount = parsed.length;
        for (const item of parsed) {
          const itemDay = (
            item.day ??
            (typeof item.createdAt === "string"
              ? item.createdAt.slice(0, 10)
              : "")
          ).slice(0, 10);
          const ml = typeof item.ml === "number" && Number.isFinite(item.ml) ? item.ml : 0;
          if (itemDay === todayIso) {
            todayWaterMl += ml;
          }
          if (ISO_DAY_REGEX.test(itemDay) && ml > 0) {
            const dayLog = getOrCreateDayLog(dailyMap, itemDay);
            dayLog.waterMl += ml;
          }
        }
      }
    }
  } catch {
    // ignore malformed water data
  }

  try {
    const rawMeals = Storage.getItem("MEALS");
    if (rawMeals) {
      const parsed = JSON.parse(rawMeals) as {
        createdAt?: string;
        day?: string;
        food?: Record<string, unknown>[];
      }[];
      if (Array.isArray(parsed)) {
        loggedMealsCount = parsed.length;
        for (const meal of parsed) {
          const mealDay = (
            meal.day ??
            (typeof meal.createdAt === "string"
              ? meal.createdAt.slice(0, 10)
              : "")
          ).slice(0, 10);
          if (!ISO_DAY_REGEX.test(mealDay)) continue;
          const dayLog = getOrCreateDayLog(dailyMap, mealDay);
          dayLog.mealsCount += 1;
          const foods = Array.isArray(meal.food) ? meal.food : [];
          for (const food of foods) {
            if (!food || typeof food !== "object") continue;
            const rawMult = Number(food.multiplier);
            const mult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;

            dayLog.calories += (Number(food.energy) || 0) * mult;
            dayLog.proteinGrams += (Number(food.protein) || 0) * mult;
            dayLog.carbsGrams += (Number(food.carbohydrate) || 0) * mult;
            dayLog.fatGrams += (Number(food.total_fat ?? food.fat) || 0) * mult;

            for (const { targetId, field } of CORE_FOOD_MICRO_FIELDS) {
              const val = (Number(food[field]) || 0) * mult;
              if (val > 0) {
                dayLog.hasMicronutrientData = true;
                dayLog.micronutrientTotals[targetId] =
                  (dayLog.micronutrientTotals[targetId] ?? 0) + val;
              }
            }

            const directFolate = (Number(food.folate) || 0) * mult;
            if (directFolate > 0) {
              dayLog.hasMicronutrientData = true;
              dayLog.micronutrientTotals.folate =
                (dayLog.micronutrientTotals.folate ?? 0) + directFolate;
            } else if (Array.isArray(food.additionalNutrients)) {
              for (const extra of food.additionalNutrients as {
                id?: number;
                name_en?: string;
                value?: number;
                amount?: number;
              }[]) {
                if (
                  extra &&
                  (extra.id === 1177 ||
                    extra.name_en?.toLowerCase().includes("folate"))
                ) {
                  const val = (Number(extra.amount ?? extra.value) || 0) * mult;
                  if (val > 0) {
                    dayLog.hasMicronutrientData = true;
                    dayLog.micronutrientTotals.folate =
                      (dayLog.micronutrientTotals.folate ?? 0) + val;
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // ignore malformed meals data
  }

  const dailyLogs = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  return { waterEntriesCount, todayWaterMl, loggedMealsCount, dailyLogs };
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
    const normalizedStatus = normalizePhysiologicalStatusForSex(
      normalizedSex,
      rawStatus,
    );
    const resolvedStandardActivity = getActivityLevelByKey(
      parsed.profile.standardActivityLevel ??
        fallback.profile.standardActivityLevel,
    ).key;
    const prefilledTier2 = deriveTier2FromStandardActivity(
      resolvedStandardActivity,
    );

    const mergedProfile: CorePhysiologyProfile = {
      ...fallback.profile,
      ...parsed.profile,
      sex: normalizedSex,
      physiologicalStatus: normalizedStatus,
      standardActivityLevel: resolvedStandardActivity,
      healthStatusConfirmed: Boolean(parsed.profile.healthStatusConfirmed),
      doesExercise:
        typeof parsed.profile.doesExercise === "boolean"
          ? parsed.profile.doesExercise
          : prefilledTier2.doesExercise,
      exerciseType:
        parsed.profile.exerciseType ?? fallback.profile.exerciseType,
      exerciseIntensity:
        parsed.profile.exerciseIntensity ?? prefilledTier2.exerciseIntensity,
      dailyWorkLevel:
        parsed.profile.dailyWorkLevel ?? prefilledTier2.dailyWorkLevel,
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
        : "standard";

    const resolvedInitialTier: NutritionSystemMode =
      parsed.progressionMeta?.initialTier === "standard" ||
      parsed.progressionMeta?.initialTier === "recommended" ||
      parsed.progressionMeta?.initialTier === "advanced"
        ? parsed.progressionMeta.initialTier
        : resolvedTier;

    const resolvedEarlySwitchTier: NutritionSystemMode | null =
      parsed.progressionMeta?.earlySwitchTier === "standard" ||
      parsed.progressionMeta?.earlySwitchTier === "recommended" ||
      parsed.progressionMeta?.earlySwitchTier === "advanced"
        ? parsed.progressionMeta.earlySwitchTier
        : null;

    return {
      systemTier: resolvedTier,
      profile: mergedProfile,
      weeklySchedule: mergedSchedule,
      checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns : [],
      calibration: {
        ...fallback.calibration,
        ...(parsed.calibration ?? {}),
      },
      progressionMeta: {
        initialTier: resolvedInitialTier,
        earlySwitchTier: resolvedEarlySwitchTier,
        dismissedNudges: {
          recommended: Boolean(
            parsed.progressionMeta?.dismissedNudges?.recommended,
          ),
          advanced: Boolean(parsed.progressionMeta?.dismissedNudges?.advanced),
        },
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

const RECOMMENDED_DIET_ONLY_KEYS = new Set<keyof CorePhysiologyProfile>([
  "currentEatingHabit",
]);

const ACTIVITY_SYNC_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "standardActivityLevel",
  "doesExercise",
  "exerciseType",
  "exerciseIntensity",
  "dailyWorkLevel",
]);

const profileIsActivitySyncOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) =>
        ACTIVITY_SYNC_PROFILE_KEYS.has(k) ||
        RECOMMENDED_DIET_ONLY_KEYS.has(k) ||
        NON_CALC_PROFILE_KEYS.has(k),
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
      RECOMMENDED_DIET_ONLY_KEYS.has(k) ||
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
  usageSignalsRevision: number;
  hydrate: () => void;
  syncUsageSignals: () => void;
  flushPersistence: () => void;
  setSystemTier: (tier: NutritionSystemMode) => void;
  dismissProgressionNudge: (targetTier: "recommended" | "advanced") => void;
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
    usageSignalsRevision: 0,

    hydrate: () => {
      if (get().hydrated) return;
      const loaded = loadInitialState();
      const plan = computeIntegratedNutritionPlan(loaded);
      set((prev) => ({
        state: loaded,
        plan,
        hydrated: true,
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
    },

    syncUsageSignals: () => {
      const signals = readAppUsageSignalsFromStorage();
      const current = get().state;
      const prevPlan = get().plan;
      const nextWater =
        signals.todayWaterMl > 0
          ? signals.todayWaterMl
          : current.profile.dailyWaterLoggedMl;
      const waterChanged = nextWater !== current.profile.dailyWaterLoggedMl;

      if (waterChanged) {
        const nextState: NutritionSystemState = {
          ...current,
          profile: {
            ...current.profile,
            dailyWaterLoggedMl: nextWater,
          },
          updatedAt: new Date().toISOString(),
        };
        schedulePersistAndSync(nextState, prevPlan);
        set((prev) => ({
          state: nextState,
          usageSignalsRevision: prev.usageSignalsRevision + 1,
        }));
        return;
      }

      set((prev) => ({
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
    },

    flushPersistence: () => {
      flushQueuedPersist();
    },

    setSystemTier: (tier) => {
      const current = get().state;
      if (current.systemTier === tier) return;
      const prevPlan = get().plan;
      const existingMeta = current.progressionMeta ?? {
        initialTier: current.systemTier,
        earlySwitchTier: null,
        dismissedNudges: {},
      };

      let nextEarlySwitchTier = existingMeta.earlySwitchTier;
      if (TIER_RANK[tier] > TIER_RANK[current.systemTier]) {
        const evaluation = evaluateNutritionCapabilities(
          current,
          prevPlan,
          undefined,
          readAppUsageSignalsFromStorage(),
        );
        if (evaluation.progressionNudge?.targetTier !== tier) {
          nextEarlySwitchTier = tier;
        }
      }

      const nextState: NutritionSystemState = {
        ...current,
        systemTier: tier,
        progressionMeta: {
          ...existingMeta,
          earlySwitchTier: nextEarlySwitchTier,
        },
        updatedAt: new Date().toISOString(),
      };
      schedulePersistAndSync(nextState, prevPlan, true);
      set({ state: nextState });
    },

    dismissProgressionNudge: (targetTier) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingMeta = current.progressionMeta ?? {
        initialTier: current.systemTier,
        earlySwitchTier: null,
        dismissedNudges: {},
      };
      if (existingMeta.dismissedNudges[targetTier]) return;

      const nextState: NutritionSystemState = {
        ...current,
        progressionMeta: {
          ...existingMeta,
          dismissedNudges: {
            ...existingMeta.dismissedNudges,
            [targetTier]: true,
          },
        },
        updatedAt: new Date().toISOString(),
      };
      schedulePersistAndSync(nextState, prevPlan, true);
      set({ state: nextState });
    },

    updateProfile: (patch) => {
      const current = get().state;
      const changedPatch = filterChangedProfilePatch(current.profile, patch);
      if (!changedPatch) return;

      const prevPlan = get().plan;
      const syncResult = applyEventDrivenProfileSync(
        current.profile,
        current.weeklySchedule,
        changedPatch,
      );

      const nextState: NutritionSystemState = {
        ...current,
        profile: syncResult.nextProfile,
        weeklySchedule: syncResult.nextSchedule,
        updatedAt: new Date().toISOString(),
      };

      let nextPlan: IntegratedNutritionPlan;
      if (
        profileIsPureMetadataPatch(changedPatch) &&
        !syncResult.scheduleChanged &&
        !syncResult.dietPatternChanged
      ) {
        nextPlan = prevPlan;
      } else if (profileIsBodyCompOnlyPatch(changedPatch)) {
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
      } else if (
        profileNeedsMicrosOnly(changedPatch) &&
        !syncResult.tier1OrTier2OrScheduleActivityChanged
      ) {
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
      } else if (profileIsActivitySyncOnlyPatch(changedPatch)) {
        const standard = computeStandardTierSummary(nextState.profile);
        const recommended = computeRecommendedTierSummary(
          nextState.profile,
          prevPlan.bodyComposition,
        );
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
          standard,
          recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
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
      const changedPatch = filterChangedSchedulePatch(prevDay, patch);
      if (!changedPatch) return;

      const nextTier = changedPatch.exertionTier ?? prevDay.exertionTier;
      const tierHasTraining = nextTier === "moderate" || nextTier === "high";
      const nextWorkoutTiming =
        changedPatch.workoutTiming ??
        (changedPatch.exertionTier
          ? tierHasTraining
            ? prevDay.workoutTiming === "none"
              ? "afternoon"
              : prevDay.workoutTiming
            : "none"
          : prevDay.workoutTiming);

      const nextSchedule = {
        ...current.weeklySchedule,
        [day]: {
          ...prevDay,
          ...changedPatch,
          exertionTier: nextTier,
          hasTraining:
            changedPatch.hasTraining !== undefined
              ? changedPatch.hasTraining
              : tierHasTraining,
          workoutTiming: nextWorkoutTiming,
          day,
        },
      };

      const affectsEnergy = schedulePatchAffectsEnergy(changedPatch);
      const activitySyncPatch = affectsEnergy
        ? deriveProfileActivityFromSchedule(current.profile, nextSchedule)
        : null;

      const nextState: NutritionSystemState = {
        ...current,
        profile: activitySyncPatch
          ? { ...current.profile, ...activitySyncPatch }
          : current.profile,
        weeklySchedule: nextSchedule,
        updatedAt: new Date().toISOString(),
      };

      let nextPlan: IntegratedNutritionPlan = prevPlan;
      if (affectsEnergy) {
        const standard = activitySyncPatch
          ? computeStandardTierSummary(nextState.profile)
          : prevPlan.standard;
        const recommended = activitySyncPatch
          ? computeRecommendedTierSummary(
              nextState.profile,
              prevPlan.bodyComposition,
            )
          : prevPlan.recommended;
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
          standard,
          recommended,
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
      const changedLog = filterChangedExecutionLogPatch(
        existingDay.executionLog,
        patch,
      );
      if (!changedLog) return;

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: {
              ...existingDay.executionLog,
              ...changedLog,
            },
          },
        },
        updatedAt: new Date().toISOString(),
      };

      let nextPlan = prevPlan;
      if (changedLog.adherenceStatus !== undefined) {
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
      let anyTarget = false;
      for (const target of targetDays) {
        if (target === sourceDay) continue;
        anyTarget = true;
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
      if (!anyTarget) return;

      const activitySyncPatch = deriveProfileActivityFromSchedule(
        current.profile,
        updatedSchedule,
      );

      const nextState: NutritionSystemState = {
        ...current,
        profile: activitySyncPatch
          ? { ...current.profile, ...activitySyncPatch }
          : current.profile,
        weeklySchedule: updatedSchedule,
        updatedAt: new Date().toISOString(),
      };

      const standard = activitySyncPatch
        ? computeStandardTierSummary(nextState.profile)
        : prevPlan.standard;
      const recommended = activitySyncPatch
        ? computeRecommendedTierSummary(
            nextState.profile,
            prevPlan.bodyComposition,
          )
        : prevPlan.recommended;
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
        standard,
        recommended,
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
      const nextCheckIns = current.checkIns.filter((item) => item.id !== id);
      if (nextCheckIns.length === current.checkIns.length) return;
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

    updateCalibration: (patch) => {
      const current = get().state;
      const changedPatch = filterChangedCalibrationPatch(
        current.calibration,
        patch,
      );
      if (!changedPatch) return;

      const prevPlan = get().plan;
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          ...changedPatch,
        },
        updatedAt: new Date().toISOString(),
      };
      const macros =
        changedPatch.manualCalorieAdjustmentKcal !== undefined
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
