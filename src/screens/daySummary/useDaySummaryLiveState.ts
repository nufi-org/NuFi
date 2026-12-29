import { useMemo } from "react";
import { Food, MealTime } from "@/src/screens/home/types";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  buildLiveMealSnapshot,
  formatLocalDateKey,
  resolveActiveDailyTargets,
  resolveVisibleMealSlots,
} from "@/src/utils/nutritionSystem";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import {
  resolveDaySummarySections,
  resolveLiveSlots,
} from "./daySummarySectionModel";

export function useDaySummaryLiveState(params: {
  effectiveStartDate: string;
  meals: Record<string, Food[]> | undefined;
  waterDailyTotal: number | undefined;
}) {
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    params.effectiveStartDate,
  );
  const visibleSlots = resolveVisibleMealSlots({
    mealsPerDay: nutritionState.profile.mealsPerDay,
    mainMealOrder: nutritionState.profile.mainMealOrder,
    takesSupplements: nutritionState.profile.takesSupplements,
    doesExercise: nutritionState.profile.doesExercise,
    showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
    loggedMealsByType: params.meals,
    keepLoggedSupplements: true,
  });
  const routingStore = useAddMealRoutingStore();
  const todayDateKey = formatLocalDateKey(new Date());
  const liveSlots = resolveLiveSlots(visibleSlots, params.meals);
  const liveSnapshot = buildLiveMealSnapshot({
    date: params.effectiveStartDate,
    todayDate: todayDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    liveSlots,
    mealsBySlot: params.meals,
    preferences: routingStore.prefs,
    waterMl: params.waterDailyTotal ?? appSignals.todayWaterMl,
    waterTargetMl: activeTargets.hydrationTargetMl,
    dailyLogs: appSignals.dailyLogs,
    isDraft: false,
  });
  const budgetBySlot = new Map(
    liveSnapshot.slotBudgets.map((b) => [b.slotId, b]),
  );
  const calculated = calculateTotalCalories(
    params.meals as Record<string, Food[]>,
  );
  const sectionTypes = resolveDaySummarySections(visibleSlots, params.meals);
  const primaryAddMealSlot =
    visibleSlots.configuredMainSlots[0] ?? MealTime.Breakfast;
  return {
    visibleSlots,
    liveSnapshot,
    budgetBySlot,
    calculated,
    sectionTypes,
    primaryAddMealSlot,
  };
}
