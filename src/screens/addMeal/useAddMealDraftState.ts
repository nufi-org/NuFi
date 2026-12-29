import { useEffect, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  formatLocalDateKey,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem";
import {
  useAddMealRoutingStore,
} from "./mealRoutingStore";
import {
  deriveLiveSlots,
  deriveMealDraftState,
  formatDateChipSafe,
  resolveStartDateParam,
  resolveTargetDateKey,
} from "./addMealDraftMachine";
import {
  getMealTimeMeta,
  type SelectedMealFood,
} from "./selectionUtils";

export interface UseAddMealDraftControllerOptions {
  startDate?: string;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  isSupplementCategory: boolean;
  selectedItems: SelectedMealFood[];
  evaluatedNow: Date;
  language: string;
  t: TFunction;
}

const useAddMealDraftContext = (options: { startDate?: string }) => {
  const nutritionState = useNutritionSystemStore((state) => state.state);
  const nutritionPlan = useNutritionSystemStore((state) => state.plan);
  const {
    consumedAt: entryConsumedAt,
    initializeForDay,
    getSubmitPayload,
    resetToNow,
  } = useEntryTimestamp();
  const routingStore = useAddMealRoutingStore();
  const startDateParam = resolveStartDateParam(options.startDate);
  const targetDateKey = useMemo(
    () => resolveTargetDateKey(startDateParam, entryConsumedAt),
    [entryConsumedAt, startDateParam],
  );
  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const { meals: dayMeals } = useMeals({
    startDate: targetDateKey,
    endDate: targetDateKey,
  });
  const { water: dayWater } = useWater({ date: targetDateKey });

  useEffect(() => {
    initializeForDay(startDateParam);
    return () => {
      resetToNow();
    };
  }, [initializeForDay, resetToNow, startDateParam]);

  return {
    nutritionState,
    nutritionPlan,
    entryConsumedAt,
    getSubmitPayload,
    resetToNow,
    routingStore,
    targetDateKey,
    todayDateKey,
    dayMeals,
    dayWater,
  };
};

const useAddMealLiveSlots = (options: {
  nutritionState: ReturnType<typeof useNutritionSystemStore.getState>["state"];
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  isSupplementCategory: boolean;
}) => {
  const { nutritionState, mealMeta, isSupplementCategory } = options;
  const showDrinkShortcut = nutritionState.profile.showDrinkShortcut !== false;
  const isDrinkMode = mealMeta.mealTime === "drink";
  return useMemo(
    () =>
      deriveLiveSlots({
        mealsPerDay: nutritionState.profile.mealsPerDay,
        mainMealOrder: nutritionState.profile.mainMealOrder,
        showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
        showDrinkShortcut,
        isDrinkMode,
        isSupplementCategory,
        mealTime: mealMeta.mealTime,
      }),
    [
      isDrinkMode,
      isSupplementCategory,
      mealMeta.mealTime,
      nutritionState.profile.mainMealOrder,
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.showWorkoutMeals,
      showDrinkShortcut,
    ],
  );
};

const useAddMealDraftDerived = (options: {
  context: ReturnType<typeof useAddMealDraftContext>;
  liveSlots: ReturnType<typeof deriveLiveSlots>["liveSlots"];
  liveSlotListVersion: string;
  slotOverride: {
    explicitSlotOverride: string | null;
    overrideSlotListVersion: string;
    undoOverrideStack: (string | null)[];
  };
  selectedItems: SelectedMealFood[];
  isSupplementCategory: boolean;
  mealTime: ReturnType<typeof getMealTimeMeta>["mealTime"];
  evaluatedNow: Date;
}) => {
  const {
    context,
    liveSlots,
    liveSlotListVersion,
    slotOverride,
    selectedItems,
    isSupplementCategory,
    mealTime,
    evaluatedNow,
  } = options;
  const { nutritionState, nutritionPlan, targetDateKey, todayDateKey, dayMeals, dayWater, entryConsumedAt, routingStore } =
    context;
  return useMemo(
    () =>
      deriveMealDraftState({
        nutritionState,
        nutritionPlan,
        targetDateKey,
        todayDateKey,
        liveSlots,
        liveSlotListVersion,
        dayMeals,
        waterMl: dayWater?.daily_total ?? 0,
        routingPrefs: routingStore.prefs,
        selectedItems,
        explicitSlotOverride: slotOverride.explicitSlotOverride,
        overrideSlotListVersion: slotOverride.overrideSlotListVersion,
        isSupplementCategory,
        mealTime,
        entryConsumedAt,
        evaluatedNow,
      }),
    [
      dayMeals,
      dayWater?.daily_total,
      entryConsumedAt,
      evaluatedNow,
      isSupplementCategory,
      liveSlotListVersion,
      liveSlots,
      mealTime,
      nutritionPlan,
      nutritionState,
      routingStore.prefs,
      selectedItems,
      slotOverride.explicitSlotOverride,
      slotOverride.overrideSlotListVersion,
      targetDateKey,
      todayDateKey,
    ],
  );
};

export const useAddMealDraftState = (
  options: UseAddMealDraftControllerOptions,
) => {
  const { mealMeta, isSupplementCategory, selectedItems, evaluatedNow, language, t } = options;
  const context = useAddMealDraftContext({ startDate: options.startDate });
  const liveSlots = useAddMealLiveSlots({
    nutritionState: context.nutritionState,
    mealMeta,
    isSupplementCategory,
  });
  const liveSlotListVersion = liveSlots.liveSlotListVersion;
  const [slotOverride, setSlotOverride] = useState<{
    explicitSlotOverride: string | null;
    overrideSlotListVersion: string;
    undoOverrideStack: (string | null)[];
  }>({
    explicitSlotOverride: null,
    overrideSlotListVersion: liveSlotListVersion,
    undoOverrideStack: [],
  });
  const draft = useAddMealDraftDerived({
    context,
    liveSlots: liveSlots.liveSlots,
    liveSlotListVersion,
    slotOverride,
    selectedItems,
    isSupplementCategory,
    mealTime: mealMeta.mealTime,
    evaluatedNow,
  });
  return {
    ...context,
    orderedMainSlots: liveSlots.orderedMainSlots,
    liveSlotListVersion,
    slotOverride,
    setSlotOverride,
    draft,
    language,
    t,
  };
};

export const buildMealDraftLabels = (options: {
  effectiveMealTime: string;
  orderedMainSlots: ReturnType<typeof deriveLiveSlots>["orderedMainSlots"];
  entryConsumedAt: Date;
  language: string;
  t: TFunction;
}) => {
  const { effectiveMealTime, orderedMainSlots, entryConsumedAt, language, t } = options;
  const mealTime = effectiveMealTime as unknown as HomeMealTime;
  return {
    mealLabelEmoji: resolveMealSlotLabel({
      mealTime,
      orderedMainSlots,
      t,
      variant: "full",
    }),
    mealShortName: resolveMealSlotLabel({
      mealTime,
      orderedMainSlots,
      t,
      variant: "short",
    }),
    formattedDateChip: formatDateChipSafe(entryConsumedAt, language),
  };
};
