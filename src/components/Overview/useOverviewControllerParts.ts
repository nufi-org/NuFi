import { useMemo } from "react";
import type { TFunction } from "i18next";
import useMeals from "@/src/query/hooks/useMeals";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  buildLiveMealSnapshot,
  evaluateNutritionCapabilities,
  formatLocalDateKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveConfiguredMainMealSlots,
} from "@/src/utils/nutritionSystem";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import { buildOverviewMetrics } from "./overviewViewModel";

export function useOverviewNutritionSignals(startDate: string) {
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs whenever state or meal/water signal revision changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );
  const evaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        startDate,
        appSignals,
      ),
    [nutritionState, nutritionPlan, startDate, appSignals],
  );
  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(
        nutritionState,
        nutritionPlan,
        startDate,
        evaluation,
      ),
    [nutritionState, nutritionPlan, startDate, evaluation],
  );
  return { nutritionState, appSignals, evaluation, activeTargets };
}

function resolveLiveSlots(profile: {
  mealsPerDay: number;
  mainMealOrder?: Parameters<typeof resolveConfiguredMainMealSlots>[1];
  showWorkoutMeals: boolean;
  showDrinkShortcut?: boolean;
}) {
  const mainSlots = resolveConfiguredMainMealSlots(
    profile.mealsPerDay,
    profile.mainMealOrder,
  );
  return normalizeLiveSlots([
    ...mainSlots,
    "snack",
    ...(profile.showWorkoutMeals ? ["pre_workout", "post_workout"] : []),
    ...(profile.showDrinkShortcut !== false ? ["drink"] : []),
  ]);
}

export function useOverviewLiveSnapshot(params: {
  startDate: string;
  signals: ReturnType<typeof useOverviewNutritionSignals>;
  meals: ReturnType<typeof useMeals>["meals"];
  fallbackTargetCalories: number | undefined;
}) {
  const { startDate, signals, meals, fallbackTargetCalories } = params;
  const routingStore = useAddMealRoutingStore();
  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const { nutritionState, appSignals, activeTargets } = signals;
  const liveSnapshot = useMemo(() => {
    const profile = nutritionState.profile;
    return buildLiveMealSnapshot({
      date: startDate,
      todayDate: todayDateKey,
      dailyGoalKcal:
        activeTargets.targetCalories > 0
          ? activeTargets.targetCalories
          : fallbackTargetCalories || 2400,
      liveSlots: resolveLiveSlots(profile),
      mealsBySlot: meals,
      preferences: routingStore.prefs,
      waterMl: appSignals.todayWaterMl,
      waterTargetMl: activeTargets.hydrationTargetMl,
      dailyLogs: appSignals.dailyLogs,
      isDraft: false,
    });
  }, [
    activeTargets.hydrationTargetMl,
    activeTargets.targetCalories,
    appSignals.dailyLogs,
    appSignals.todayWaterMl,
    fallbackTargetCalories,
    meals,
    nutritionState.profile,
    routingStore.prefs,
    startDate,
    todayDateKey,
  ]);
  return liveSnapshot;
}

type NutritionalNeedFallbacks = {
  calories?: number;
  carbs?: number;
  protein?: number;
  fat?: number;
} | null | undefined;

function buildMetricsParams(params: {
  t: TFunction;
  hideNumbers: boolean;
  activeTargets: ReturnType<typeof useOverviewNutritionSignals>["activeTargets"];
  consumed: ReturnType<typeof calculateTotalCalories>["total"];
  liveSnapshot: ReturnType<typeof useOverviewLiveSnapshot>;
  nutritionalNeed: NutritionalNeedFallbacks;
}) {
  const { t, hideNumbers, activeTargets, consumed, liveSnapshot, nutritionalNeed } = params;
  return {
    t,
    hideNumbers,
    targetCalories: activeTargets.targetCalories,
    fallbackCalories: nutritionalNeed?.calories ?? 2400,
    consumed,
    targets: activeTargets,
    fallbackTargets: {
      carbs: nutritionalNeed?.carbs,
      protein: nutritionalNeed?.protein,
      fat: nutritionalNeed?.fat,
    },
    liveSnapshot,
  };
}

export function useOverviewMetricsModel(params: {
  t: TFunction;
  hideNumbers: boolean;
  signals: ReturnType<typeof useOverviewNutritionSignals>;
  totalCalories: ReturnType<typeof calculateTotalCalories>;
  liveSnapshot: ReturnType<typeof useOverviewLiveSnapshot>;
  nutritionalNeed: NutritionalNeedFallbacks;
}) {
  const { t, hideNumbers, signals, totalCalories, liveSnapshot, nutritionalNeed } = params;
  const activeTargets = signals.activeTargets;
  return useMemo(
    () =>
      buildOverviewMetrics(
        buildMetricsParams({
          t,
          hideNumbers,
          activeTargets,
          consumed: totalCalories.total,
          liveSnapshot,
          nutritionalNeed,
        }),
      ),
    [
      activeTargets,
      hideNumbers,
      liveSnapshot,
      nutritionalNeed,
      t,
      totalCalories.total,
    ],
  );
}

