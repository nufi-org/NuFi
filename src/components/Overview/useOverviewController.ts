import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useMeals from "@/src/query/hooks/useMeals";
import useMe from "@/src/query/hooks/useMe";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import type { Food } from "@/src/screens/home/types";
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

export function useOverviewController(startDate: string, endDate: string) {
  const { t } = useTranslation();
  const [hideNumbers, setHideNumbers] = useState(false);

  const { meals } = useMeals({ startDate, endDate });
  const { me } = useMe();

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const routingStore = useAddMealRoutingStore();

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

  const totalCalories = useMemo(
    () => calculateTotalCalories(meals as Record<string, Food[]>),
    [meals],
  );

  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const liveSnapshot = useMemo(() => {
    const mainSlots = resolveConfiguredMainMealSlots(
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.mainMealOrder,
    );
    const liveSlots = normalizeLiveSlots([
      ...mainSlots,
      "snack",
      ...(nutritionState.profile.showWorkoutMeals
        ? ["pre_workout", "post_workout"]
        : []),
      ...(nutritionState.profile.showDrinkShortcut !== false ? ["drink"] : []),
    ]);
    return buildLiveMealSnapshot({
      date: startDate,
      todayDate: todayDateKey,
      dailyGoalKcal:
        activeTargets.targetCalories > 0
          ? activeTargets.targetCalories
          : me?.nutritionalNeed?.calories || 2400,
      liveSlots,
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
    me?.nutritionalNeed?.calories,
    meals,
    nutritionState.profile.mainMealOrder,
    nutritionState.profile.mealsPerDay,
    nutritionState.profile.showDrinkShortcut,
    nutritionState.profile.showWorkoutMeals,
    routingStore.prefs,
    startDate,
    todayDateKey,
  ]);

  const showPrecisionSecondaryRow =
    nutritionState.systemTier !== "standard" ||
    evaluation.unlockedCapabilities.some(
      (cap) => cap.id === "precision_macros_and_fiber",
    );

  const metrics = useMemo(
    () =>
      buildOverviewMetrics({
        t,
        hideNumbers,
        targetCalories: activeTargets.targetCalories,
        fallbackCalories: me?.nutritionalNeed?.calories ?? 2400,
        consumed: totalCalories.total,
        targets: activeTargets,
        fallbackTargets: {
          carbs: me?.nutritionalNeed?.carbs,
          protein: me?.nutritionalNeed?.protein,
          fat: me?.nutritionalNeed?.fat,
        },
        liveSnapshot,
      }),
    [
      activeTargets,
      hideNumbers,
      liveSnapshot,
      me?.nutritionalNeed?.calories,
      me?.nutritionalNeed?.carbs,
      me?.nutritionalNeed?.fat,
      me?.nutritionalNeed?.protein,
      t,
      totalCalories.total,
    ],
  );

  const toggleHideNumbers = useCallback(() => {
    setHideNumbers((prev) => !prev);
  }, []);

  return {
    hideNumbers,
    toggleHideNumbers,
    showPrecisionSecondaryRow,
    metrics,
  };
}
