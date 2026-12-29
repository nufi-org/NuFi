import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import type { User } from "@/src/query/hooks/useMe";
import type {
  IntegratedNutritionPlan,
  NutritionAuditReason,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";

export const MAX_AUDIT_LOG_ENTRIES = 30;
const PERSIST_DEBOUNCE_MS = 350;

export const appendAuditEntries = (
  existing: NutritionAuditReason[] | undefined,
  incoming: NutritionAuditReason[],
): NutritionAuditReason[] => {
  if (incoming.length === 0) return existing ?? [];
  const merged = [...(existing ?? [])];
  const seen = new Set(merged.map((e) => `${e.code}::${e.rawText ?? ""}`));
  for (const item of incoming) {
    const key = `${item.code}::${item.rawText ?? ""}`;
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  return merged.slice(-MAX_AUDIT_LOG_ENTRIES);
};

interface SyncedNutritionMetrics {
  syncedBmr: number;
  syncedTdee: number;
  syncedNeed: {
    calories: number;
    protein: number;
    fat: number;
    carbs: number;
  };
}

const resolveSyncedNutritionMetrics = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
): SyncedNutritionMetrics => {
  if (state.systemTier === "standard") {
    return {
      syncedBmr: plan.standard.bmrKcal,
      syncedTdee: plan.standard.tdeeKcal,
      syncedNeed: {
        calories: plan.standard.targetCalories,
        protein: plan.standard.proteinGrams,
        fat: plan.standard.fatGrams,
        carbs: plan.standard.carbsGrams,
      },
    };
  }
  if (state.systemTier === "recommended") {
    return {
      syncedBmr: plan.recommended.combinedBmrKcal,
      syncedTdee: plan.recommended.tdeeKcal,
      syncedNeed: {
        calories: plan.recommended.targetCalories,
        protein: plan.recommended.proteinGrams,
        fat: plan.recommended.fatGrams,
        carbs: plan.recommended.carbsGrams,
      },
    };
  }
  return {
    syncedBmr: plan.energy.combinedBmrKcal,
    syncedTdee: plan.energy.weeklyAverageTdeeKcal,
    syncedNeed: {
      calories: plan.macros.weeklyAverageTargetKcal,
      protein: plan.macros.proteinGramsPerDay,
      fat: plan.macros.fatBreakdown.totalGrams,
      carbs: plan.macros.weeklyAverageCarbsGrams,
    },
  };
};

const lastWrittenVaultValues: Record<string, string> = {};
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistPayload: {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
} | null = null;

const writeIfChanged = (
  key: Parameters<typeof Storage.setItem>[0],
  value: string,
): void => {
  if (lastWrittenVaultValues[key] === value) return;
  lastWrittenVaultValues[key] = value;
  Storage.setItem(key, value);
};

const parseStoredUser = (rawUser: string): User | undefined => {
  try {
    return JSON.parse(rawUser) as User;
  } catch {
    return undefined;
  }
};

const isProfileAlignedWithSystem = (
  user: User,
  nextState: NutritionSystemState,
): boolean => {
  if (user.weight !== nextState.profile.weightKg) return false;
  if (user.height !== nextState.profile.heightCm) return false;
  if (user.age !== nextState.profile.age) return false;
  return user.gender === nextState.profile.sex;
};

const isNutritionNeedAligned = (
  user: User,
  syncedNeed: SyncedNutritionMetrics["syncedNeed"],
): boolean => {
  if (user.nutritionalNeed?.calories !== syncedNeed.calories) return false;
  if (user.nutritionalNeed?.protein !== syncedNeed.protein) return false;
  if (user.nutritionalNeed?.fat !== syncedNeed.fat) return false;
  return user.nutritionalNeed?.carbs === syncedNeed.carbs;
};

const syncUserCacheIfChanged = (
  nextState: NutritionSystemState,
  syncedNeed: SyncedNutritionMetrics["syncedNeed"],
): void => {
  const rawUser = Storage.getItem("USER");
  if (!rawUser) return;
  const user = parseStoredUser(rawUser);
  if (!user) return;
  const profileAligned = isProfileAlignedWithSystem(user, nextState);
  const needAligned = isNutritionNeedAligned(user, syncedNeed);
  if (profileAligned && needAligned) return;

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
};

export const persistAndSyncSystemNow = (
  nextState: NutritionSystemState,
  plan: IntegratedNutritionPlan,
): void => {
  const { syncedBmr, syncedTdee, syncedNeed } = resolveSyncedNutritionMetrics(
    nextState,
    plan,
  );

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
  if (
    nextState.systemTier !== "standard" &&
    plan.bodyComposition.effectiveBodyFatPct !== null
  ) {
    writeIfChanged(
      "USER_BODY_FAT",
      String(plan.bodyComposition.effectiveBodyFatPct),
    );
  }
  writeIfChanged("LOCAL_BMR", String(syncedBmr));
  writeIfChanged("LOCAL_TDEE", String(syncedTdee));
  syncUserCacheIfChanged(nextState, syncedNeed);
};

export const flushQueuedPersist = (): void => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!queuedPersistPayload) return;
  const { state, plan } = queuedPersistPayload;
  queuedPersistPayload = null;
  persistAndSyncSystemNow(state, plan);
};

export const cancelQueuedPersist = (): void => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  queuedPersistPayload = null;
};

export const clearPersistedWriteCache = (): void => {
  for (const key of Object.keys(lastWrittenVaultValues)) {
    delete lastWrittenVaultValues[key];
  }
};

export const schedulePersistAndSync = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  immediate = false,
): void => {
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
