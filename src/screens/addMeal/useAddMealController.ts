import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { format } from "date-fns";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import useDebounce from "@/src/hooks/useDebounce";
import { getDateLocale } from "@/src/i18n/dateLocale";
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
  buildLiveMealSnapshot,
  computeSlotListVersion,
  formatLocalDateKey,
  inferServingBucket,
  isCategoryRelevantForDrink,
  isFoodAllowedForDrinkSearch,
  normalizeItemKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveConfiguredMainMealSlots,
  resolveMealSlotLabel,
  resolveTargetSlot,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FoodToInsert } from "@/src/utils/services";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import { MealTime } from "./constants";
import {
  absorbDeltaFromSlot,
  dismissNoticeForSession,
  recordCommittedMealRouting,
  resetAllLearnedPreferences,
  resetCalorieDistribution,
  resetItemLearnedPreference,
  saveHistoricalTargetSnapshot,
  setSlotTargetOverride,
  setStrictNoOverflow,
  toggleLockSlot,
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
import type { FoodsListRow } from "./types";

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
  const mealsPerDay = nutritionState.profile.mealsPerDay;
  const mainMealOrder = nutritionState.profile.mainMealOrder;
  const showWorkoutMeals = nutritionState.profile.showWorkoutMeals;
  const showDrinkShortcut = nutritionState.profile.showDrinkShortcut !== false;

  const orderedMainSlots = useMemo(
    () => resolveConfiguredMainMealSlots(mealsPerDay, mainMealOrder),
    [mainMealOrder, mealsPerDay],
  );

  const liveSlots = useMemo(() => {
    const raw: string[] = [...orderedMainSlots, "snack"];
    if (showWorkoutMeals) {
      raw.push("pre_workout", "post_workout");
    }
    if (showDrinkShortcut || isDrinkMode) {
      raw.push("drink");
    }
    if (!raw.includes(mealMeta.mealTime) && !isSupplementCategory) {
      raw.push(mealMeta.mealTime);
    }
    return normalizeLiveSlots(raw);
  }, [
    isDrinkMode,
    isSupplementCategory,
    mealMeta.mealTime,
    orderedMainSlots,
    showDrinkShortcut,
    showWorkoutMeals,
  ]);

  const liveSlotListVersion = useMemo(
    () => computeSlotListVersion(liveSlots),
    [liveSlots],
  );
  const flashListRef = useRef(null);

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
  const [explicitSlotOverride, setExplicitSlotOverride] = useState<string | null>(
    null,
  );
  const [overrideSlotListVersion, setOverrideSlotListVersion] = useState<string>(
    liveSlotListVersion,
  );
  const [undoOverrideStack, setUndoOverrideStack] = useState<(string | null)[]>(
    [],
  );
  const routingStore = useAddMealRoutingStore();

  const startDateParam = Array.isArray(startDate) ? startDate[0] : startDate;
  const targetDateKey = useMemo(() => {
    if (startDateParam && /^\d{4}-\d{2}-\d{2}/.test(startDateParam)) {
      return startDateParam.slice(0, 10);
    }
    return formatLocalDateKey(entryConsumedAt);
  }, [entryConsumedAt, startDateParam]);
  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(nutritionState, nutritionPlan, targetDateKey),
    [nutritionPlan, nutritionState, targetDateKey],
  );
  const { meals: dayMeals } = useMeals({
    startDate: targetDateKey,
    endDate: targetDateKey,
  });
  const { water: dayWater } = useWater({ date: targetDateKey });

  const validExplicitOverride = useMemo(() => {
    if (!explicitSlotOverride) return null;
    if (
      overrideSlotListVersion !== liveSlotListVersion &&
      !liveSlots.some((s) => s.id === explicitSlotOverride)
    ) {
      return null;
    }
    return liveSlots.some((s) => s.id === explicitSlotOverride)
      ? explicitSlotOverride
      : null;
  }, [
    explicitSlotOverride,
    liveSlotListVersion,
    liveSlots,
    overrideSlotListVersion,
  ]);

  const baseLiveSnapshot = useMemo(
    () =>
      buildLiveMealSnapshot({
        date: targetDateKey,
        todayDate: todayDateKey,
        dailyGoalKcal: activeTargets.targetCalories,
        liveSlots,
        mealsBySlot: dayMeals,
        preferences: routingStore.prefs,
        waterMl: dayWater?.daily_total ?? 0,
        waterTargetMl: activeTargets.hydrationTargetMl,
        isDraft: true,
      }),
    [
      activeTargets.hydrationTargetMl,
      activeTargets.targetCalories,
      dayMeals,
      dayWater?.daily_total,
      liveSlots,
      routingStore.prefs,
      targetDateKey,
      todayDateKey,
    ],
  );

  const primarySelectedFood = selectedItems[0]?.food ?? null;
  const primarySelectedKey = useMemo(
    () => (primarySelectedFood ? normalizeItemKey(primarySelectedFood) : null),
    [primarySelectedFood],
  );
  const hasLearnedPrefForSelected = Boolean(
    primarySelectedKey &&
      routingStore.prefs.learnedPreferences[primarySelectedKey],
  );

  const routingDecision = useMemo(() => {
    if (isSupplementCategory || !primarySelectedFood) return null;
    return resolveTargetSlot({
      food: {
        ...primarySelectedFood,
        multiplier: selectedItems[0]?.quantity ?? 1,
      },
      liveSlots: baseLiveSnapshot.orderedSlots,
      slotBudgets: baseLiveSnapshot.slotBudgets,
      learnedPreferences: routingStore.prefs.learnedPreferences,
      explicitOverrideSlotId: validExplicitOverride,
      lastMainMealSlotId: mealMeta.mealTime,
      actualTimeIso: entryConsumedAt.toISOString(),
      now: evaluatedNow,
      offDayMode: baseLiveSnapshot.offDayMode,
      strictNoOverflow: baseLiveSnapshot.strictNoOverflow,
    });
  }, [
    baseLiveSnapshot.offDayMode,
    baseLiveSnapshot.orderedSlots,
    baseLiveSnapshot.slotBudgets,
    baseLiveSnapshot.strictNoOverflow,
    entryConsumedAt,
    evaluatedNow,
    isSupplementCategory,
    mealMeta.mealTime,
    primarySelectedFood,
    routingStore.prefs.learnedPreferences,
    selectedItems,
    validExplicitOverride,
  ]);

  const effectiveMealTime = (validExplicitOverride ??
    routingDecision?.destinationSlot ??
    mealMeta.mealTime) as MealTime;

  const liveSnapshot = useMemo(
    () =>
      routingDecision
        ? buildLiveMealSnapshot({
            date: targetDateKey,
            todayDate: todayDateKey,
            dailyGoalKcal: activeTargets.targetCalories,
            liveSlots,
            mealsBySlot: dayMeals,
            preferences: routingStore.prefs,
            waterMl: dayWater?.daily_total ?? 0,
            waterTargetMl: activeTargets.hydrationTargetMl,
            isDraft: true,
            routingPreview: routingDecision,
          })
        : baseLiveSnapshot,
    [
      activeTargets.hydrationTargetMl,
      activeTargets.targetCalories,
      baseLiveSnapshot,
      dayMeals,
      dayWater?.daily_total,
      liveSlots,
      routingDecision,
      routingStore.prefs,
      targetDateKey,
      todayDateKey,
    ],
  );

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
        if (active && loaded.length > 0) {
          setCategories(loaded);
        }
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
        if (!active) return;
        const mapped: Datum[] = res.data
          .filter((item) => isFoodAllowedForDrinkSearch(item))
          .map((item) => {
            const catInfo = getUsdaCategoryInfo(item.categoryId, i18n.language);
            return {
              id: item.id,
              name: localizeFoodDisplayName(item, i18n.language),
              name_en: item.name_en,
              name_ar: item.name_ar,
              carbohydrate: item.carbohydrate,
              protein: item.protein,
              fat: item.fat,
              energy: item.energy,
              image: item.image || "",
              categoryId: item.categoryId,
              category: catInfo.name,
              category_ar: catInfo.name_ar,
            };
          });
        setDrinkFallbackPicks(mapped);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [i18n.language, isDrinkMode]);

  useEffect(() => {
    if (isSupplementCategory) return;
    const unsubscribeHistory = subscribeFoodLogHistory(() => {
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);
    });
    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") {
          setEvaluatedNow(new Date());
        }
      },
    );
    return () => {
      unsubscribeHistory();
      appStateSubscription.remove();
    };
  }, [isSupplementCategory]);

  useFocusEffect(
    useCallback(() => {
      if (isSupplementCategory) return;
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);
    }, [isSupplementCategory]),
  );

  const handleToggleCategory = useCallback((categoryId: number) => {
    setExcludedCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId],
    );
  }, []);

  const handleSelectAllCategories = useCallback(() => {
    setExcludedCategoryIds([]);
  }, []);

  const handleVoiceSaved = useCallback(() => {
    setEvaluatedNow(new Date());
    setHistoryRevision((prev) => prev + 1);
  }, []);

  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const excludedKey = useMemo(
    () =>
      excludedCategoryIds
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    [excludedCategoryIds],
  );
  const filterSignature = `${debouncedSearchTerm}::${excludedKey}::${mealMeta.mealTime}`;

  const [pagination, setPagination] = useState<{
    signature: string;
    count: number;
  }>({ signature: filterSignature, count: PAGE_SIZE });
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
    () =>
      isDrinkMode
        ? categories.filter((c) => isCategoryRelevantForDrink(c.id))
        : categories,
    [categories, isDrinkMode],
  );

  const handleClearAllCategories = useCallback(() => {
    setExcludedCategoryIds(visibleCategories.map((c) => c.id));
  }, [visibleCategories]);

  const preSearchRows = useMemo<FoodsListRow[]>(() => {
    if (isSupplementCategory || !isPreSearchMode) {
      return [];
    }
    void historyRevision;
    const groups = getPreSearchFoodGroups({
      now: evaluatedNow,
      language: i18n.language,
      excludedCategoryIds,
      mealTime: mealMeta.mealTime,
    });

    const rows: FoodsListRow[] = [];

    if (groups.mode === "fallback") {
      if (isDrinkMode && drinkFallbackPicks.length > 0) {
        const excludedSet = new Set(excludedCategoryIds);
        const filteredDrinks = drinkFallbackPicks.filter(
          (food) =>
            food.categoryId === undefined || !excludedSet.has(food.categoryId),
        );
        if (filteredDrinks.length > 0) {
          rows.push({
            type: "section",
            id: "section-drink-popular",
            title: t(mealMeta.preSearchTitleKey),
            subtitle: t(mealMeta.preSearchSubtitleKey),
            variant: "contextual",
          });
          for (const food of filteredDrinks) {
            rows.push({
              type: "food",
              id: `drink-popular-${food.id}`,
              food,
            });
          }
          return rows;
        }
      }
      if (groups.fallback.length > 0) {
        rows.push({
          type: "section",
          id: "section-popular",
          title: t("foods.preSearch.popularTitle"),
          subtitle: t("foods.preSearch.popularSubtitle"),
          variant: "popular",
        });
        for (const food of groups.fallback) {
          rows.push({
            type: "food",
            id: `popular-${food.id}`,
            food,
          });
        }
      }
      return rows;
    }

    if (groups.group1.length > 0) {
      rows.push({
        type: "section",
        id: `section-contextual-${mealMeta.mealTime}`,
        title: t(mealMeta.preSearchTitleKey),
        subtitle: t(mealMeta.preSearchSubtitleKey),
        variant: "contextual",
      });
      for (const item of groups.group1) {
        rows.push({
          type: "food",
          id: `group1-${item.food.id}`,
          food: item.food,
          frequency: item.frequency,
        });
      }
    }

    if (groups.group2.length > 0) {
      rows.push({
        type: "section",
        id: "section-other-history",
        title: t("foods.preSearch.otherHistoryTitle"),
        subtitle: t("foods.preSearch.otherHistorySubtitle"),
        variant: "history",
      });
      for (const item of groups.group2) {
        rows.push({
          type: "food",
          id: `group2-${item.food.id}`,
          food: item.food,
          frequency: item.frequency,
        });
      }
    }

    return rows;
  }, [
    drinkFallbackPicks,
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    i18n.language,
    isDrinkMode,
    isPreSearchMode,
    isSupplementCategory,
    mealMeta.mealTime,
    mealMeta.preSearchSubtitleKey,
    mealMeta.preSearchTitleKey,
    t,
  ]);

  const displayedSearchRows = useMemo<FoodsListRow[]>(() => {
    if (isSupplementCategory || isPreSearchMode) {
      return [];
    }
    const visibleFoods = results.slice(0, displayCount);
    const hasHistoryMatches = visibleFoods.some((food) => food.fromHistory);
    if (!hasHistoryMatches) {
      return visibleFoods.map((food) => ({
        type: "food",
        id: food.id,
        food,
        frequency: food.historyFrequency,
      }));
    }

    const rows: FoodsListRow[] = [];
    let addedHistoryHeader = false;
    let addedCatalogHeader = false;

    for (const food of visibleFoods) {
      if (food.fromHistory) {
        if (!addedHistoryHeader) {
          rows.push({
            type: "section",
            id: "section-search-history",
            title: t("foods.search.historySectionTitle"),
            subtitle: t("foods.search.historySectionSubtitle"),
            variant: "history",
          });
          addedHistoryHeader = true;
        }
      } else if (!addedCatalogHeader) {
        rows.push({
          type: "section",
          id: "section-search-catalog",
          title: t("foods.search.catalogSectionTitle"),
          subtitle: t("foods.search.catalogSectionSubtitle"),
          variant: "catalog",
        });
        addedCatalogHeader = true;
      }

      rows.push({
        type: "food",
        id: food.id,
        food,
        frequency: food.historyFrequency,
      });
    }

    return rows;
  }, [displayCount, isPreSearchMode, isSupplementCategory, results, t]);

  const listData = isPreSearchMode ? preSearchRows : displayedSearchRows;

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) {
      return;
    }
    if (displayCount < results.length) {
      setPagination((prev) => {
        const base =
          prev.signature === filterSignature ? prev.count : PAGE_SIZE;
        return {
          signature: filterSignature,
          count: Math.min(base + PAGE_SIZE, results.length),
        };
      });
    } else if (hasNextPage && !isFetchingNextPage) {
      setPagination((prev) => {
        const base =
          prev.signature === filterSignature ? prev.count : PAGE_SIZE;
        return {
          signature: filterSignature,
          count: base + PAGE_SIZE,
        };
      });
      void fetchNextPage();
    }
  }, [
    displayCount,
    fetchNextPage,
    filterSignature,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    results.length,
  ]);

  const { insertMeal, isPending, isSuccess, isError: isSaveError, error } =
    useInsertMeal({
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
      router.back();
    }
  }, [isSuccess, resetToNow]);

  useEffect(() => {
    if (isSaveError && error && !isSupplementCategory) {
      Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
    }
  }, [error, isSaveError, isSupplementCategory, t]);

  const effectiveSupplementSaveError =
    supplementSaveError ??
    (isSupplementCategory && isSaveError && error
      ? error.message || t("home.addMeal.ERROR_SAVE_SUPPLEMENT")
      : null);

  const selectedQuantityMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of selectedItems) {
      map.set(entry.food.id, entry.quantity);
    }
    return map;
  }, [selectedItems]);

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
    (food: FoodType) => {
      handleIncrementById(food.id);
    },
    [handleIncrementById],
  );

  const handleDecrementFood = useCallback(
    (food: FoodType) => {
      handleDecrementById(food.id);
    },
    [handleDecrementById],
  );

  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedItems((prev) => removeMealFood(prev, foodId));
  }, []);

  const handleClearAll = useCallback(() => {
    setSelectedItems([]);
  }, []);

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
      setUndoOverrideStack((prev) => [...prev, validExplicitOverride]);
      setExplicitSlotOverride(slotId);
      setOverrideSlotListVersion(liveSlotListVersion);
    },
    [liveSlotListVersion, validExplicitOverride],
  );

  const handleUndoDraft = useCallback(() => {
    if (undoOverrideStack.length === 0) return;
    const previousOverride =
      undoOverrideStack[undoOverrideStack.length - 1] ?? null;
    setUndoOverrideStack((prev) => prev.slice(0, -1));
    setExplicitSlotOverride(previousOverride);
  }, [undoOverrideStack]);

  const handleSave = () => {
    if (selectedItems.length === 0) {
      Alert.alert(
        t("home.addMeal.SELECT_FOOD_TITLE"),
        t("home.addMeal.SELECT_FOOD_MESSAGE"),
      );
      return;
    }
    if (isPending) {
      return;
    }
    const payload = getSubmitPayload();
    const resolvedSlot = effectiveMealTime;
    const slotTargetsSnapshot: Record<string, number> = {};
    for (const b of liveSnapshot.slotBudgets) {
      slotTargetsSnapshot[b.slotId] = b.target;
    }
    saveHistoricalTargetSnapshot(
      {
        date: payload.day,
        dailyGoalKcal: liveSnapshot.referenceGoalKcal,
        slotTargets: slotTargetsSnapshot,
        snapshotVersion: liveSnapshot.snapshotVersion,
        capturedAt: new Date().toISOString(),
        isLocked: payload.day < todayDateKey,
      },
      todayDateKey,
    );
    const tsMs = payload.date.getTime();
    for (const entry of selectedItems) {
      const key = normalizeItemKey(entry.food);
      if (key) {
        recordCommittedMealRouting({
          itemKey: key,
          slotId: resolvedSlot,
          timestampMs: tsMs,
          servingBucket: inferServingBucket(entry.quantity, entry.food.energy),
          isPostSaveEdit: false,
        });
      }
    }
    insertMeal({
      foods: selectedItems.map((entry) => ({
        id: entry.food.id,
        multiplier: entry.quantity,
      })),
      mealTime: resolvedSlot,
      date: payload.date,
      consumedAt: payload.consumedAt,
      timezone: payload.timezone,
      utcOffsetMinutes: payload.utcOffsetMinutes,
    });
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

  const allCategoriesHidden =
    visibleCategories.length > 0 &&
    excludedCategoryIds.length >= visibleCategories.length;

  const formattedDateChip = useMemo(() => {
    try {
      return format(entryConsumedAt, "MMM d", {
        locale: getDateLocale(i18n.language),
      });
    } catch {
      return format(entryConsumedAt, "yyyy-MM-dd");
    }
  }, [entryConsumedAt, i18n.language]);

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

  const mealLabelEmoji = resolveMealSlotLabel({
    mealTime: effectiveMealTime as unknown as HomeMealTime,
    orderedMainSlots,
    t,
    variant: "full",
  });
  const mealShortName = resolveMealSlotLabel({
    mealTime: effectiveMealTime as unknown as HomeMealTime,
    orderedMainSlots,
    t,
    variant: "short",
  });

  return {
    isRTL,
    emptyAnimSize,
    resolvedFocusSection,
    resolvedFocusNonce,
    isSupplementCategory,
    mealMeta,
    effectiveMealTime,
    mealLabelEmoji,
    mealShortName,
    formattedDateChip,
    liveSnapshot,
    routingDecision,
    primarySelectedKey,
    hasLearnedPrefForSelected,
    undoOverrideStack,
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
    handleVoiceSaved,
    listData,
    flashListRef,
    handleEndReached,
    allCategoriesHidden,
    isPreSearchMode,
    isError,
    isLoading,
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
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
