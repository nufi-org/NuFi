import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AppState } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import useDebounce from "@/src/hooks/useDebounce";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  Food as FoodType,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import {
  getFirstParam,
  resolveAddMealFocusSection,
} from "@/src/utils/navigation/focusTarget";
import {
  formatLocalDateKey,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FoodToInsert } from "@/src/utils/services";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import {
  buildCommitMealDraftSummary,
  buildDisplayedSearchRows,
  buildExcludedCategoryKey,
  buildPreSearchRows,
  buildSelectedQuantityMap,
  computeAllCategoriesHidden,
  computePaginationState,
  computeVisibleCategories,
  deriveLiveSlots,
  deriveMealDraftState,
  formatDateChipSafe,
  mapDrinkFallbackPicks,
  popSlotOverride,
  pushSlotOverride,
  resolveStartDateParam,
  resolveTargetDateKey,
  validateMealSaveDraft,
} from "./addMealDraftMachine";
import { MealTime } from "./constants";
import {
  absorbDeltaFromSlot,
  recordCommittedMealRouting,
  saveHistoricalTargetSnapshot,
  setStrictNoOverflow,
  toggleOffDayMode,
  useAddMealRoutingStore,
} from "./mealRoutingStore";
import {
  addOrToggleMealFood,
  getMealTimeMeta,
  QUANTITY_STEP,
  removeMealFood,
  SelectedMealFood,
  updateMealFoodQuantity,
} from "./selectionUtils";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

export const useAddMealController = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const emptyAnimSize = responsiveSize(200, { min: 140, max: 240 });

  const { mealTime, startDate, focusSection, focusTs } = useLocalSearchParams<{
    mealTime: MealTime;
    startDate: string;
    endDate: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const resolvedFocusSection = resolveAddMealFocusSection(focusSection);
  const resolvedFocusNonce = getFirstParam(focusTs) ?? null;

  const isSupplementCategory = mealTime === "supplements";
  const mealMeta = useMemo(() => getMealTimeMeta(mealTime), [mealTime]);
  const isDrinkMode = mealMeta.mealTime === "drink";

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const showDrinkShortcut = nutritionState.profile.showDrinkShortcut !== false;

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

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedItems, setSelectedItems] = useState<SelectedMealFood[]>([]);
  const [supplementSaveError, setSupplementSaveError] = useState<string | null>(
    null,
  );
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(() =>
    getStaticFoodCategories(),
  );
  const [drinkFallbackPicks, setDrinkFallbackPicks] = useState<Datum[]>([]);
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);
  const [evaluatedNow, setEvaluatedNow] = useState<Date>(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);
  const [slotOverride, setSlotOverride] = useState<{
    explicitSlotOverride: string | null;
    overrideSlotListVersion: string;
    undoOverrideStack: (string | null)[];
  }>({
    explicitSlotOverride: null,
    overrideSlotListVersion: liveSlotListVersion,
    undoOverrideStack: [],
  });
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

  const bumpHistoryClock = useCallback(() => {
    setEvaluatedNow(new Date());
    setHistoryRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    initializeForDay(startDateParam);
    return () => {
      resetToNow();
    };
  }, [initializeForDay, resetToNow, startDateParam]);

  useEffect(() => {
    if (isSupplementCategory) return;
    let active = true;
    void getAvailableFoodCategories().then(
      (loaded) => {
        if (active && loaded.length > 0) setCategories(loaded);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [isSupplementCategory]);

  useEffect(() => {
    if (!isDrinkMode) return;
    let active = true;
    void searchAllFoods({
      searchTerm: "",
      categoryId: 14,
      page: 1,
      pageSize: 18,
      language: i18n.language,
    }).then(
      (res) => {
        if (active) {
          setDrinkFallbackPicks(mapDrinkFallbackPicks(res.data, i18n.language));
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [i18n.language, isDrinkMode]);

  useEffect(() => {
    if (isSupplementCategory) return;
    const unsubscribeHistory = subscribeFoodLogHistory(bumpHistoryClock);
    const appStateSubscription = AppState.addEventListener("change", (next) => {
      if (next === "active") setEvaluatedNow(new Date());
    });
    return () => {
      unsubscribeHistory();
      appStateSubscription.remove();
    };
  }, [bumpHistoryClock, isSupplementCategory]);

  useFocusEffect(
    useCallback(() => {
      if (!isSupplementCategory) bumpHistoryClock();
    }, [bumpHistoryClock, isSupplementCategory]),
  );

  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const excludedKey = useMemo(
    () => buildExcludedCategoryKey(excludedCategoryIds),
    [excludedCategoryIds],
  );
  const filterSignature = `${debouncedSearchTerm}::${excludedKey}::${mealMeta.mealTime}`;

  const [pagination, setPagination] = useState({
    signature: filterSignature,
    count: PAGE_SIZE,
  });
  const displayCount =
    pagination.signature === filterSignature ? pagination.count : PAGE_SIZE;

  const isPreSearchMode =
    !isSupplementCategory &&
    (searchTerm.trim().length === 0 || debouncedSearchTerm.trim().length === 0);

  const {
    results,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError,
  } = useFoodSearch({
    searchTerm: debouncedSearchTerm,
    pageSize: PAGE_SIZE,
    excludedCategoryIds,
    mealTime: mealMeta.mealTime,
    enabled: !isSupplementCategory && !isPreSearchMode,
  });

  const visibleCategories = useMemo(
    () => computeVisibleCategories(categories, isDrinkMode),
    [categories, isDrinkMode],
  );

  const preSearchRows = useMemo(() => {
    if (isSupplementCategory || !isPreSearchMode) return [];
    void historyRevision;
    const groups = getPreSearchFoodGroups({
      now: evaluatedNow,
      language: i18n.language,
      excludedCategoryIds,
      mealTime: mealMeta.mealTime,
    });
    return buildPreSearchRows({
      groups,
      isDrinkMode,
      drinkFallbackPicks,
      excludedCategoryIds,
      mealMeta,
      t,
    });
  }, [
    drinkFallbackPicks,
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    i18n.language,
    isDrinkMode,
    isPreSearchMode,
    isSupplementCategory,
    mealMeta,
    t,
  ]);

  const displayedSearchRows = useMemo(
    () =>
      isSupplementCategory || isPreSearchMode
        ? []
        : buildDisplayedSearchRows({ results, displayCount, t }),
    [displayCount, isPreSearchMode, isSupplementCategory, results, t],
  );

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) return;
    const action = computePaginationState({
      prevSignature: pagination.signature,
      prevCount: pagination.count,
      filterSignature,
      pageSize: PAGE_SIZE,
      totalLoaded: results.length,
      hasNextPage: Boolean(hasNextPage),
      isFetchingNextPage,
    });
    if (action.nextCount !== null) {
      setPagination({ signature: filterSignature, count: action.nextCount });
    }
    if (action.shouldFetchNext) {
      void fetchNextPage();
    }
  }, [
    fetchNextPage,
    filterSignature,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    pagination.count,
    pagination.signature,
    results.length,
  ]);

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
    mealTime: isSupplementCategory ? "supplements" : draft.effectiveMealTime,
    date: entryConsumedAt,
  });

  useEffect(() => {
    if (isSuccess) {
      resetToNow();
      router.back();
    }
  }, [isSuccess, resetToNow]);

  useEffect(() => {
    if (isSaveError && error && !isSupplementCategory) {
      Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
    }
  }, [error, isSaveError, isSupplementCategory, t]);

  const selectedQuantityMap = useMemo(
    () => buildSelectedQuantityMap(selectedItems),
    [selectedItems],
  );

  const handleToggleCategory = useCallback((categoryId: number) => {
    setExcludedCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId],
    );
  }, []);

  const handleSelectAllCategories = useCallback(
    () => setExcludedCategoryIds([]),
    [],
  );

  const handleClearAllCategories = useCallback(
    () => setExcludedCategoryIds(visibleCategories.map((c) => c.id)),
    [visibleCategories],
  );

  const handleFoodPress = useCallback(
    (food: FoodType) => {
      setSelectedItems((prev) => {
        const result = addOrToggleMealFood(prev, food);
        if (result.status === "limit") {
          Alert.alert(
            t("home.addMeal.FOOD_LIMIT_TITLE"),
            t("home.addMeal.FOOD_LIMIT_MESSAGE"),
          );
        }
        return result.items;
      });
    },
    [t],
  );

  const handleIncrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, QUANTITY_STEP),
    );
  }, []);

  const handleDecrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, -QUANTITY_STEP),
    );
  }, []);

  const handleIncrementFood = useCallback(
    (food: FoodType) => handleIncrementById(food.id),
    [handleIncrementById],
  );

  const handleDecrementFood = useCallback(
    (food: FoodType) => handleDecrementById(food.id),
    [handleDecrementById],
  );

  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedItems((prev) => removeMealFood(prev, foodId));
  }, []);

  const handleClearAll = useCallback(() => setSelectedItems([]), []);

  const handleLongPress = useCallback(
    (food: FoodType) => {
      const payload = getSubmitPayload();
      router.push({
        pathname: "/measurement",
        params: {
          food: food.id,
          mealTime: mealMeta.mealTime,
          startDate: payload.day,
          preserveTimestamp: "1",
        },
      });
    },
    [getSubmitPayload, mealMeta.mealTime],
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
      effectiveMealTime: draft.effectiveMealTime,
      liveSnapshot: draft.liveSnapshot,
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

  const formattedDateChip = useMemo(
    () => formatDateChipSafe(entryConsumedAt, i18n.language),
    [entryConsumedAt, i18n.language],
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

  const effectiveSupplementSaveError =
    supplementSaveError ??
    (isSupplementCategory && isSaveError && error
      ? error.message || t("home.addMeal.ERROR_SAVE_SUPPLEMENT")
      : null);

  const handleInvalidSupplementDate = useCallback(() => {
    setSupplementSaveError(t("home.addMeal.INVALID_DATE"));
  }, [t]);

  const handleToggleOffDay = useCallback(() => {
    toggleOffDayMode(targetDateKey);
  }, [targetDateKey]);

  const handleToggleStrictNoOverflow = useCallback(() => {
    setStrictNoOverflow(!routingStore.prefs.strictNoOverflow);
  }, [routingStore.prefs.strictNoOverflow]);

  const handleAbsorbDelta = useCallback(
    (slotId: string, deltaKcal: number) => {
      const currentTargets: Record<string, number> = {};
      for (const b of draft.liveSnapshot.slotBudgets) {
        currentTargets[b.slotId] = b.target;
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

  return {
    isRTL,
    emptyAnimSize,
    resolvedFocusSection,
    resolvedFocusNonce,
    isSupplementCategory,
    mealMeta,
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
    formattedDateChip,
    liveSnapshot: draft.liveSnapshot,
    routingDecision: draft.routingDecision,
    primarySelectedKey: draft.primarySelectedKey,
    hasLearnedPrefForSelected: draft.hasLearnedPrefForSelected,
    undoOverrideStack: slotOverride.undoOverrideStack,
    routingStore,
    targetDateKey,
    selectedItems,
    selectedQuantityMap,
    searchTerm,
    setSearchTerm,
    visibleCategories,
    excludedCategoryIds,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    handleVoiceSaved: bumpHistoryClock,
    listData: isPreSearchMode ? preSearchRows : displayedSearchRows,
    handleEndReached,
    allCategoriesHidden: computeAllCategoriesHidden(
      visibleCategories,
      excludedCategoryIds,
    ),
    isPreSearchMode,
    isError,
    isLoading,
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
    handleInvalidSupplementDate,
    handleToggleOffDay,
    handleToggleStrictNoOverflow,
    handleAbsorbDelta,
    handleFoodPress,
    handleIncrementById,
    handleDecrementById,
    handleIncrementFood,
    handleDecrementFood,
    handleRemoveFood,
    handleClearAll,
    handleLongPress,
    handleSelectDestinationSlot,
    handleUndoDraft,
    handleSave,
    handleSaveSupplements,
    resolveSlotShortLabel,
  };
};
