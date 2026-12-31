import { create } from "zustand";
import type {
  CalibrationCheckIn,
  CalibrationSettings,
  CorePhysiologyProfile,
  DailyStateTag,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import {
  applyEventDrivenProfileSync,
  computeBodyComposition,
  computeCalibration,
  computeEnergyExpenditure,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeMicronutrients,
  computeRecommendedTierSummary,
  computeStandardTierSummary,
  createDefaultNutritionSystemState,
  deriveProfileActivityFromSchedule,
  evaluateNutritionCapabilities,
  filterChangedCalibrationPatch,
  filterChangedExecutionLogPatch,
  filterChangedProfilePatch,
  filterChangedSchedulePatch,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import { loadInitialState } from "./nutritionSystemStore/initialLoad";
import {
  collectSemanticConflicts,
  executionLogPatchBumpsUsageSignals,
  profileIsActivitySyncOnlyPatch,
  profileIsBodyCompOnlyPatch,
  profileIsPureMetadataPatch,
  profileNeedsMicrosOnly,
  profilePatchBumpsUsageSignals,
  schedulePatchAffectsEnergy,
} from "./nutritionSystemStore/patchClassification";
import {
  appendAuditEntries,
  cancelQueuedPersist,
  clearPersistedWriteCache,
  flushQueuedPersist,
  schedulePersistAndSync,
} from "./nutritionSystemStore/persistenceAndAudit";
import {
  readAppUsageSignalsFromStorage,
  readSeedFromAppStorage,
} from "./nutritionSystemStore/storageSignals";

export {
  cancelQueuedPersist,
  clearPersistedWriteCache,
  readAppUsageSignalsFromStorage,
};

const TIER_RANK: Record<NutritionSystemMode, number> = {
  standard: 1,
  recommended: 2,
  advanced: 3,
};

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
  rebalanceWeekSchedule: () => void;
  setScheduleBaselineMode: (mode: "isolated" | "rebalanced") => void;
  setSemanticParsingEnabled: (enabled: boolean) => void;
  addCheckIn: (entry: Omit<CalibrationCheckIn, "id">) => void;
  removeCheckIn: (id: string) => void;
  updateCalibration: (patch: Partial<CalibrationSettings>) => void;
  applyRecommendedAdjustment: () => void;
  markComprehensiveReviewDone: () => void;
  resetAll: () => void;
}

const getProgressionMeta = (state: NutritionSystemState) =>
  state.progressionMeta ?? {
    initialTier: state.systemTier,
    earlySwitchTier: null,
    dismissedNudges: {},
  };

const recomputeEnergyPlanSlices = (
  nextState: NutritionSystemState,
  prevPlan: IntegratedNutritionPlan,
  recomputeTierSummaries: boolean,
): IntegratedNutritionPlan => {
  const manualAdj = nextState.calibration.manualCalorieAdjustmentKcal ?? 0;
  const standard = recomputeTierSummaries
    ? computeStandardTierSummary(nextState.profile, manualAdj)
    : prevPlan.standard;
  const recommended = recomputeTierSummaries
    ? computeRecommendedTierSummary(
        nextState.profile,
        prevPlan.bodyComposition,
        manualAdj,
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
    { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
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
  return {
    standard,
    recommended,
    bodyComposition: prevPlan.bodyComposition,
    energy,
    macros,
    micronutrients,
    calibration,
  };
};

const recomputeCalibrationOnlyPlan = (
  nextState: NutritionSystemState,
  prevPlan: IntegratedNutritionPlan,
): IntegratedNutritionPlan => ({
  ...prevPlan,
  calibration: computeCalibration(
    nextState.profile,
    prevPlan.energy,
    prevPlan.macros,
    nextState.checkIns,
    nextState.calibration,
  ),
});

const recomputeCalorieAdjustedPlan = (
  nextState: NutritionSystemState,
  prevPlan: IntegratedNutritionPlan,
): IntegratedNutritionPlan => {
  const manualAdj = nextState.calibration.manualCalorieAdjustmentKcal;
  const standard = computeStandardTierSummary(nextState.profile, manualAdj);
  const recommended = computeRecommendedTierSummary(
    nextState.profile,
    prevPlan.bodyComposition,
    manualAdj,
  );
  const macros = computeMacrosAndFiber(
    nextState.profile,
    prevPlan.bodyComposition,
    prevPlan.energy,
    nextState.weeklySchedule,
    nextState.calibration,
    { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
  );
  const calibration = computeCalibration(
    nextState.profile,
    prevPlan.energy,
    macros,
    nextState.checkIns,
    nextState.calibration,
  );
  return {
    ...prevPlan,
    standard,
    recommended,
    macros,
    calibration,
  };
};

const isMetadataOnlyProfileUpdate = (
  changedPatch: Partial<CorePhysiologyProfile>,
  syncResult: ReturnType<typeof applyEventDrivenProfileSync>,
): boolean => {
  if (!profileIsPureMetadataPatch(changedPatch)) return false;
  if (syncResult.scheduleChanged) return false;
  if (syncResult.dietPatternChanged) return false;
  return true;
};

const isMicrosOnlyProfileUpdate = (
  changedPatch: Partial<CorePhysiologyProfile>,
  syncResult: ReturnType<typeof applyEventDrivenProfileSync>,
): boolean => {
  if (!profileNeedsMicrosOnly(changedPatch)) return false;
  if (syncResult.tier1OrTier2OrScheduleActivityChanged) return false;
  return true;
};

const resolveProfileUpdatedPlan = (
  nextState: NutritionSystemState,
  prevPlan: IntegratedNutritionPlan,
  changedPatch: Partial<CorePhysiologyProfile>,
  syncResult: ReturnType<typeof applyEventDrivenProfileSync>,
): IntegratedNutritionPlan => {
  const manualAdj = nextState.calibration.manualCalorieAdjustmentKcal ?? 0;

  if (isMetadataOnlyProfileUpdate(changedPatch, syncResult)) {
    if (changedPatch.mainMealOrder !== undefined) {
      return {
        ...prevPlan,
        macros: computeMacrosAndFiber(
          nextState.profile,
          prevPlan.bodyComposition,
          prevPlan.energy,
          nextState.weeklySchedule,
          nextState.calibration,
          { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
        ),
      };
    }
    return prevPlan;
  }
  if (profileIsBodyCompOnlyPatch(changedPatch)) {
    const bodyComposition = computeBodyComposition(nextState.profile);
    return {
      ...prevPlan,
      standard: computeStandardTierSummary(nextState.profile, manualAdj),
      recommended: computeRecommendedTierSummary(
        nextState.profile,
        bodyComposition,
        manualAdj,
      ),
      bodyComposition,
    };
  }
  if (isMicrosOnlyProfileUpdate(changedPatch, syncResult)) {
    return {
      ...prevPlan,
      recommended: computeRecommendedTierSummary(
        nextState.profile,
        prevPlan.bodyComposition,
        manualAdj,
      ),
      micronutrients: computeMicronutrients(
        nextState.profile,
        nextState.weeklySchedule,
      ),
    };
  }
  if (profileIsActivitySyncOnlyPatch(changedPatch)) {
    return recomputeEnergyPlanSlices(nextState, prevPlan, true);
  }
  return computeIntegratedNutritionPlan(nextState);
};

const resolveExecutionLogUpdatedPlan = (
  nextState: NutritionSystemState,
  prevPlan: IntegratedNutritionPlan,
  changedLog: Partial<DayScheduleEntry["executionLog"]>,
): {
  nextPlan: IntegratedNutritionPlan;
  affectsAdherence: boolean;
  affectsMicrosOnly: boolean;
} => {
  const affectsAdherence = changedLog.adherenceStatus !== undefined;
  const affectsMicrosOnly =
    !affectsAdherence &&
    (changedLog.menstrualCyclePhase !== undefined ||
      changedLog.stateTags !== undefined);

  if (affectsAdherence) {
    return {
      nextPlan: recomputeEnergyPlanSlices(nextState, prevPlan, false),
      affectsAdherence,
      affectsMicrosOnly,
    };
  }
  if (affectsMicrosOnly) {
    return {
      nextPlan: {
        ...prevPlan,
        micronutrients: computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        ),
      },
      affectsAdherence,
      affectsMicrosOnly,
    };
  }
  return { nextPlan: prevPlan, affectsAdherence, affectsMicrosOnly };
};

const initialState = loadInitialState();
const initialPlan = computeIntegratedNutritionPlan(initialState);
let lastSyncedUsageSignals = readAppUsageSignalsFromStorage();

export const useNutritionSystemStore = create<NutritionSystemStore>(
  (set, get) => ({
    state: initialState,
    plan: initialPlan,
    hydrated: false,
    usageSignalsRevision: 0,

    hydrate: () => {
      if (get().hydrated) return;
      const current = get().state;
      const loaded = loadInitialState();
      if (JSON.stringify(loaded) === JSON.stringify(current)) {
        set({ hydrated: true });
        return;
      }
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
      const signalsChanged = signals !== lastSyncedUsageSignals;
      lastSyncedUsageSignals = signals;
      const current = get().state;
      const prevPlan = get().plan;
      const nextWater =
        Number.isFinite(signals.todayWaterMl) && signals.todayWaterMl > 0
          ? signals.todayWaterMl
          : current.profile.dailyWaterLoggedMl;

      if (nextWater !== current.profile.dailyWaterLoggedMl) {
        const nextState: NutritionSystemState = {
          ...current,
          profile: { ...current.profile, dailyWaterLoggedMl: nextWater },
          updatedAt: new Date().toISOString(),
        };
        schedulePersistAndSync(nextState, prevPlan);
        set((prev) => ({
          state: nextState,
          usageSignalsRevision: prev.usageSignalsRevision + 1,
        }));
        return;
      }

      if (!signalsChanged) return;
      set((prev) => ({ usageSignalsRevision: prev.usageSignalsRevision + 1 }));
    },

    flushPersistence: () => {
      flushQueuedPersist();
    },

    setSystemTier: (tier) => {
      const current = get().state;
      if (current.systemTier === tier) return;
      const prevPlan = get().plan;
      const existingMeta = getProgressionMeta(current);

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
      const existingMeta = getProgressionMeta(current);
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

      const baseNextState: NutritionSystemState = {
        ...current,
        profile: syncResult.nextProfile,
        weeklySchedule: syncResult.nextSchedule,
        updatedAt: new Date().toISOString(),
      };
      const nextAuditConflicts = collectSemanticConflicts(baseNextState, [
        { field: "foodSourcesNotes", text: changedPatch.foodSources?.notes },
        { field: "healthConditions", text: changedPatch.healthConditions },
        { field: "medications", text: changedPatch.medications },
        { field: "labResults", text: changedPatch.labResults },
        {
          field: "visualAssessmentNotes",
          text: changedPatch.visualAssessmentNotes,
        },
        { field: "performanceNotes", text: changedPatch.performanceNotes },
      ]);
      const nextState: NutritionSystemState =
        nextAuditConflicts.length > 0
          ? {
              ...baseNextState,
              auditLog: appendAuditEntries(
                baseNextState.auditLog,
                nextAuditConflicts,
              ),
            }
          : baseNextState;

      const nextPlan = resolveProfileUpdatedPlan(
        nextState,
        prevPlan,
        changedPatch,
        syncResult,
      );
      const shouldBump =
        nextAuditConflicts.length > 0 ||
        profilePatchBumpsUsageSignals(changedPatch);

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: shouldBump
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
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
      const nextPlan = affectsEnergy
        ? recomputeEnergyPlanSlices(
            nextState,
            prevPlan,
            Boolean(activitySyncPatch),
          )
        : changedPatch.sportType !== undefined
          ? {
              ...prevPlan,
              micronutrients: computeMicronutrients(
                nextState.profile,
                nextState.weeklySchedule,
              ),
            }
          : prevPlan;
      const shouldBump = affectsEnergy || changedPatch.sportType !== undefined;

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: shouldBump
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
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

      const incomingConflicts = collectSemanticConflicts(current, [
        { field: "adjustmentNotes", text: changedLog.adjustmentNotes },
        { field: "mealTimingNotes", text: changedLog.mealTimingNotes },
        { field: "headachesOrSymptoms", text: changedLog.headachesOrSymptoms },
        { field: "caffeineTiming", text: changedLog.caffeineTiming },
      ]);

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: { ...existingDay.executionLog, ...changedLog },
          },
        },
        auditLog:
          incomingConflicts.length > 0
            ? appendAuditEntries(current.auditLog, incomingConflicts)
            : current.auditLog,
        updatedAt: new Date().toISOString(),
      };

      const { nextPlan, affectsAdherence, affectsMicrosOnly } =
        resolveExecutionLogUpdatedPlan(nextState, prevPlan, changedLog);
      const shouldBump =
        affectsAdherence ||
        affectsMicrosOnly ||
        incomingConflicts.length > 0 ||
        executionLogPatchBumpsUsageSignals(changedLog);

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: shouldBump
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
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
      const nextPlan: IntegratedNutritionPlan =
        tag === "menstrual_shift"
          ? {
              ...prevPlan,
              micronutrients: computeMicronutrients(
                nextState.profile,
                nextState.weeklySchedule,
              ),
            }
          : prevPlan;

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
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
      const nextPlan = recomputeEnergyPlanSlices(
        nextState,
        prevPlan,
        Boolean(activitySyncPatch),
      );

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
      const nextPlan = recomputeCalibrationOnlyPlan(nextState, prevPlan);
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
      const nextPlan = recomputeCalibrationOnlyPlan(nextState, prevPlan);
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
        calibration: { ...current.calibration, ...changedPatch },
        updatedAt: new Date().toISOString(),
      };
      const nextPlan =
        changedPatch.manualCalorieAdjustmentKcal !== undefined
          ? recomputeCalorieAdjustedPlan(nextState, prevPlan)
          : recomputeCalibrationOnlyPlan(nextState, prevPlan);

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
      const nextPlan = recomputeCalorieAdjustedPlan(nextState, prevPlan);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    markComprehensiveReviewDone: () => {
      const current = get().state;
      const prevPlan = get().plan;
      const todayIso = formatLocalDateKey(new Date());
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          lastComprehensiveReviewDate: todayIso,
        },
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = recomputeCalibrationOnlyPlan(nextState, prevPlan);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    rebalanceWeekSchedule: () => {
      const current = get().state;
      const nextState: NutritionSystemState = {
        ...current,
        scheduleBaselineMode: "rebalanced",
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    setScheduleBaselineMode: (mode) => {
      const current = get().state;
      if ((current.scheduleBaselineMode ?? "isolated") === mode) return;
      const nextState: NutritionSystemState = {
        ...current,
        scheduleBaselineMode: mode,
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    setSemanticParsingEnabled: (enabled) => {
      const current = get().state;
      if ((current.semanticParsingEnabled !== false) === enabled) return;
      const nextState: NutritionSystemState = {
        ...current,
        semanticParsingEnabled: enabled,
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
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
