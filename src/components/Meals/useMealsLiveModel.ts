import useMe from "@/src/query/hooks/useMe";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import { Food } from "@/src/screens/home/types";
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
import { useMemo } from "react";
import { buildLiveSlotOrder, resolveEffectiveDateKey } from "./mealSlotUtils";

type UseMealsLiveModelParams = {
  startDate: string;
  endDate: string;
};

export const useMealsLiveModel = ({
  startDate,
  endDate,
}: UseMealsLiveModelParams) => {
  const todayDateKey = formatLocalDateKey(new Date());
  const effectiveDate = resolveEffectiveDateKey(startDate, new Date());

  const { meals } = useMeals({ startDate, endDate });
  const { water } = useWater({ date: effectiveDate });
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

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(nutritionState, nutritionPlan, effectiveDate),
    [nutritionState, nutritionPlan, effectiveDate],
  );

  const totalCalories =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 0;

  const visibleSlots = useMemo(
    () =>
      resolveVisibleMealSlots({
        mealsPerDay: nutritionState.profile.mealsPerDay,
        mainMealOrder: nutritionState.profile.mainMealOrder,
        takesSupplements: nutritionState.profile.takesSupplements,
        doesExercise: nutritionState.profile.doesExercise,
        showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
        loggedMealsByType: meals,
        keepLoggedSupplements: true,
      }),
    [
      meals,
      nutritionState.profile.doesExercise,
      nutritionState.profile.mainMealOrder,
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.showWorkoutMeals,
      nutritionState.profile.takesSupplements,
    ],
  );

  const liveSlots = useMemo(
    () => buildLiveSlotOrder(visibleSlots, meals),
    [meals, visibleSlots],
  );

  const liveSnapshot = useMemo(
    () =>
      buildLiveMealSnapshot({
        date: effectiveDate,
        todayDate: todayDateKey,
        dailyGoalKcal: totalCalories,
        liveSlots,
        mealsBySlot: meals,
        preferences: routingStore.prefs,
        waterMl: water?.daily_total ?? appSignals.todayWaterMl,
        waterTargetMl: activeTargets.hydrationTargetMl,
        dailyLogs: appSignals.dailyLogs,
        isDraft: false,
      }),
    [
      activeTargets.hydrationTargetMl,
      appSignals.dailyLogs,
      appSignals.todayWaterMl,
      effectiveDate,
      liveSlots,
      meals,
      routingStore.prefs,
      todayDateKey,
      totalCalories,
      water?.daily_total,
    ],
  );

  const hasCustomSplit =
    Object.keys(routingStore.prefs.slotTargetOverrides).length > 0 ||
    routingStore.prefs.lockedSlots.length > 0;

  return {
    effectiveDate,
    visibleSlots,
    liveSnapshot,
    hasCustomSplit,
    normalizedMeals: (meals || {}) as { [key: string]: Food[] },
  };
};
