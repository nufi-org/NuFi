import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import type { TFunction } from "i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  formatLocalDateKey,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem";
import type { FoodToInsert } from "@/src/utils/services";
import {
  absorbDeltaFromSlot,
  recordCommittedMealRouting,
  saveHistoricalTargetSnapshot,
  setStrictNoOverflow,
  toggleOffDayMode,
  useAddMealRoutingStore,
} from "./mealRoutingStore";
import {
  buildCommitMealDraftSummary,
  deriveLiveSlots,
  deriveMealDraftState,
  formatDateChipSafe,
  popSlotOverride,
  pushSlotOverride,
  resolveStartDateParam,
  resolveTargetDateKey,
  validateMealSaveDraft,
} from "./addMealDraftMachine";
import {
  getMealTimeMeta,
  type SelectedMealFood,
} from "./selectionUtils";

interface UseAddMealDraftControllerOptions {
  startDate?: string;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  isSupplementCategory: boolean;
  selectedItems: SelectedMealFood[];
  evaluatedNow: Date;
  language: string;
  t: TFunction;
}

interface EntrySubmitPayload {
  date: Date;
  day: string;
  consumedAt: string;
  timezone?: string;
  utcOffsetMinutes?: number;
}

const useAddMealDraftState = ({
  startDate,
  mealMeta,
  isSupplementCategory,
  selectedItems,
  evaluatedNow,
  language,
  t,
}: UseAddMealDraftControllerOptions) => {
  const nutritionState = useNutritionSystemStore((state) => state.state);
  const nutritionPlan = useNutritionSystemStore((state) => state.plan);
  const showDrinkShortcut = nutritionState.profile.showDrinkShortcut !== false;
  const isDrinkMode = mealMeta.mealTime === "drink";
  const { orderedMainSlots, liveSlots, liveSlotListVersion } = useMemo(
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
  const {
    consumedAt: entryConsumedAt,
    initializeForDay,
    getSubmitPayload,
    resetToNow,
  } = useEntryTimestamp();
  const routingStore = useAddMealRoutingStore();
  const startDateParam = resolveStartDateParam(startDate);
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

  const [slotOverride, setSlotOverride] = useState<{
    explicitSlotOverride: string | null;
    overrideSlotListVersion: string;
    undoOverrideStack: (string | null)[];
  }>({
    explicitSlotOverride: null,
    overrideSlotListVersion: liveSlotListVersion,
    undoOverrideStack: [],
  });
  const draft = useMemo(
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
        mealTime: mealMeta.mealTime,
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
      mealMeta.mealTime,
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

  const handleSelectDestinationSlot = useCallback(
    (slotId: string) => {
      setSlotOverride((prev) =>
        pushSlotOverride(
          prev,
          slotId,
          draft.validExplicitOverride,
          liveSlotListVersion,
        ),
      );
    },
    [draft.validExplicitOverride, liveSlotListVersion],
  );
  const handleUndoDraft = useCallback(() => {
    setSlotOverride((prev) => popSlotOverride(prev) ?? prev);
  }, []);
  const handleToggleOffDay = useCallback(() => {
    toggleOffDayMode(targetDateKey);
  }, [targetDateKey]);
  const handleToggleStrictNoOverflow = useCallback(() => {
    setStrictNoOverflow(!routingStore.prefs.strictNoOverflow);
  }, [routingStore.prefs.strictNoOverflow]);
  const handleAbsorbDelta = useCallback(
    (slotId: string, deltaKcal: number) => {
      const currentTargets: Record<string, number> = {};
      for (const budget of draft.liveSnapshot.slotBudgets) {
        currentTargets[budget.slotId] = budget.target;
      }
      absorbDeltaFromSlot({
        sourceSlotId: slotId,
        deltaKcal,
        dailyGoalKcal: draft.liveSnapshot.referenceGoalKcal,
        slots: draft.liveSnapshot.orderedSlots,
        currentTargets,
      });
    },
    [
      draft.liveSnapshot.orderedSlots,
      draft.liveSnapshot.referenceGoalKcal,
      draft.liveSnapshot.slotBudgets,
    ],
  );
  const resolveSlotShortLabel = useCallback(
    (slotId: string) =>
      resolveMealSlotLabel({
        mealTime: slotId as HomeMealTime,
        orderedMainSlots,
        t,
        variant: "short",
      }),
    [orderedMainSlots, t],
  );

  return {
    effectiveMealTime: draft.effectiveMealTime,
    mealLabelEmoji: resolveMealSlotLabel({
      mealTime: draft.effectiveMealTime as unknown as HomeMealTime,
      orderedMainSlots,
      t,
      variant: "full",
    }),
    mealShortName: resolveMealSlotLabel({
      mealTime: draft.effectiveMealTime as unknown as HomeMealTime,
      orderedMainSlots,
      t,
      variant: "short",
    }),
    formattedDateChip: formatDateChipSafe(entryConsumedAt, language),
    liveSnapshot: draft.liveSnapshot,
    routingDecision: draft.routingDecision,
    primarySelectedKey: draft.primarySelectedKey,
    hasLearnedPrefForSelected: draft.hasLearnedPrefForSelected,
    routingStore,
    targetDateKey,
    todayDateKey,
    entryConsumedAt,
    getSubmitPayload,
    resetToNow,
    undoOverrideStack: slotOverride.undoOverrideStack,
    handleSelectDestinationSlot,
    handleUndoDraft,
    handleToggleOffDay,
    handleToggleStrictNoOverflow,
    handleAbsorbDelta,
    resolveSlotShortLabel,
  };
};

interface UseAddMealSubmissionOptions {
  selectedItems: SelectedMealFood[];
  isSupplementCategory: boolean;
  effectiveMealTime: ReturnType<
    typeof deriveMealDraftState
  >["effectiveMealTime"];
  liveSnapshot: ReturnType<typeof deriveMealDraftState>["liveSnapshot"];
  entryConsumedAt: Date;
  getSubmitPayload: () => EntrySubmitPayload;
  resetToNow: () => void;
  todayDateKey: string;
  t: TFunction;
}

const useAddMealSubmission = ({
  selectedItems,
  isSupplementCategory,
  effectiveMealTime,
  liveSnapshot,
  entryConsumedAt,
  getSubmitPayload,
  resetToNow,
  todayDateKey,
  t,
}: UseAddMealSubmissionOptions) => {
  const [supplementSaveError, setSupplementSaveError] = useState<string | null>(
    null,
  );
  const {
    insertMeal,
    isPending,
    isSuccess,
    isError: isSaveError,
    error,
  } = useInsertMeal({
    foods: selectedItems.map((entry) => ({
      id: entry.food.id,
      multiplier: entry.quantity,
    })),
    mealTime: isSupplementCategory ? "supplements" : effectiveMealTime,
    date: entryConsumedAt,
  });

  useEffect(() => {
    if (isSuccess) {
      resetToNow();
      if (typeof router.canGoBack !== "function" || router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(auth)/(tabs)/(home)");
      }
    }
  }, [isSuccess, resetToNow]);
  useEffect(() => {
    if (isSaveError && error && !isSupplementCategory) {
      Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
    }
  }, [error, isSaveError, isSupplementCategory, t]);

  const handleSave = () => {
    const validation = validateMealSaveDraft(selectedItems, isPending);
    if (!validation.ok) {
      if (validation.reason === "empty") {
        Alert.alert(
          t("home.addMeal.SELECT_FOOD_TITLE"),
          t("home.addMeal.SELECT_FOOD_MESSAGE"),
        );
      }
      return;
    }

    const summary = buildCommitMealDraftSummary({
      selectedItems,
      effectiveMealTime,
      liveSnapshot,
      payload: getSubmitPayload(),
      todayDateKey,
      nowIso: new Date().toISOString(),
    });
    saveHistoricalTargetSnapshot(summary.historicalSnapshot, todayDateKey);
    for (const record of summary.routingRecords) {
      recordCommittedMealRouting(record);
    }
    insertMeal(summary.insertPayload);
  };

  const handleSaveSupplements = useCallback(
    (supplementFoods: FoodToInsert[]) => {
      if (isPending) return;
      setSupplementSaveError(null);
      const payload = getSubmitPayload();
      insertMeal({
        foods: supplementFoods,
        mealTime: "supplements",
        date: payload.date,
        consumedAt: payload.consumedAt,
        timezone: payload.timezone,
        utcOffsetMinutes: payload.utcOffsetMinutes,
      });
    },
    [getSubmitPayload, insertMeal, isPending],
  );
  const handleInvalidSupplementDate = useCallback(() => {
    setSupplementSaveError(t("home.addMeal.INVALID_DATE"));
  }, [t]);
  const effectiveSupplementSaveError =
    supplementSaveError ??
    (isSupplementCategory && isSaveError && error
      ? error.message || t("home.addMeal.ERROR_SAVE_SUPPLEMENT")
      : null);

  return {
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
    handleSave,
    handleSaveSupplements,
    handleInvalidSupplementDate,
  };
};

export const useAddMealDraftController = (
  options: UseAddMealDraftControllerOptions,
) => {
  const draftState = useAddMealDraftState(options);
  const submission = useAddMealSubmission({
    selectedItems: options.selectedItems,
    isSupplementCategory: options.isSupplementCategory,
    effectiveMealTime: draftState.effectiveMealTime,
    liveSnapshot: draftState.liveSnapshot,
    entryConsumedAt: draftState.entryConsumedAt,
    getSubmitPayload: draftState.getSubmitPayload,
    resetToNow: draftState.resetToNow,
    todayDateKey: draftState.todayDateKey,
    t: options.t,
  });

  return {
    ...draftState,
    ...submission,
  };
};
