import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import FoodListItem from "@/src/components/FoodListItem";
import SearchBar from "@/src/components/SearchBar";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import {
  getFirstParam,
  resolveAddMealFocusSection,
} from "@/src/utils/navigation/focusTarget";
import useDebounce from "@/src/hooks/useDebounce";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  Food as FoodType,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import type { FoodToInsert } from "@/src/utils/services";
import type { MealTime as HomeMealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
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
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import { LiveMealRoutingBar } from "./components/LiveMealRoutingBar";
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
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import { Ionicons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { format } from "date-fns";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  AppState,
  Text,
  View,
} from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import { SelectedFoodsList } from "./components/SelectedFoodsList";
import { SupplementEntrySection } from "./components/SupplementEntrySection";
import { MealTime } from "./constants";
import {
  addOrToggleMealFood,
  formatQuantityValue,
  getMealTimeMeta,
  QUANTITY_STEP,
  removeMealFood,
  SelectedMealFood,
  updateMealFoodQuantity,
} from "./selectionUtils";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

type FoodsListRow =
  | {
      type: "section";
      id: string;
      title: string;
      subtitle: string;
      variant: "contextual" | "history" | "popular" | "catalog";
    }
  | {
      type: "food";
      id: string;
      food: Datum;
      frequency?: number;
    };

const AddMeals = () => {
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

  // Stale-snapshot guard: invalidate manual override only if slot list changed and slot vanished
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
    const previousOverride = undoOverrideStack[undoOverrideStack.length - 1] ?? null;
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

  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);

  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => {
      if (item.type === "section") {
        const iconName =
          item.variant === "contextual"
            ? mealMeta.iconName
            : item.variant === "history"
              ? "restaurant-outline"
              : item.variant === "catalog"
                ? "library-outline"
                : "flame-outline";
        const iconColor =
          item.variant === "contextual"
            ? mealMeta.accentColor
            : item.variant === "history"
              ? "#059669"
              : item.variant === "catalog"
                ? "#64748B"
                : "#F59E0B";

        return (
          <View
            className="px-3.5 pb-1.5 pt-3.5"
            style={{ direction: isRTL ? "rtl" : "ltr" }}
          >
            <View className="flex-row items-center gap-2">
              <Ionicons name={iconName} size={17} color={iconColor} />
              <Text
                className="flex-1 text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100"
                style={{ textAlign: isRTL ? "right" : "left" }}
              >
                {item.title}
              </Text>
            </View>
            <Text
              className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
              style={{ textAlign: isRTL ? "right" : "left" }}
            >
              {item.subtitle}
            </Text>
          </View>
        );
      }

      const selectedQty = selectedQuantityMap.get(item.food.id);
      const quantityDisplay =
        selectedQty !== undefined
          ? t("home.addMeal.SERVING_MULTIPLIER", {
              qty: formatQuantityValue(selectedQty),
              grams: Math.round(selectedQty * 100),
            })
          : undefined;

      return (
        <FoodListItem
          food={item.food}
          frequency={item.frequency}
          onPress={handleFoodPress}
          onLongPress={handleLongPress}
          selectedQuantity={selectedQty}
          quantityDisplay={quantityDisplay}
          onIncrementQuantity={handleIncrementFood}
          onDecrementQuantity={handleDecrementFood}
        />
      );
    },
    [
      handleDecrementFood,
      handleFoodPress,
      handleIncrementFood,
      handleLongPress,
      isRTL,
      mealMeta.accentColor,
      mealMeta.iconName,
      selectedQuantityMap,
      t,
    ],
  );

  const emptyListComponent = useMemo(
    () => (
      <View className="flex-1 items-center justify-center px-6 py-6">
        <LottieView
          source={EmptyLottieGreen}
          autoPlay
          loop
          style={{ width: emptyAnimSize, height: emptyAnimSize }}
          webStyle={{ width: emptyAnimSize, height: emptyAnimSize }}
        />
        <Text className="text-center text-lg font-semibold text-gray-500 dark:text-gray-400">
          {!isPreSearchMode && isError
            ? t("foods.fetchError")
            : !isPreSearchMode && isLoading
              ? t("foods.loading")
              : allCategoriesHidden
                ? t("foods.search.allHiddenHint")
                : t("foods.noResults")}
        </Text>
      </View>
    ),
    [allCategoriesHidden, emptyAnimSize, isError, isLoading, isPreSearchMode, t],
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

  // Preserve the existing Supplements entry experience with shared consumedAt override chip
  if (isSupplementCategory) {
    const supplementHeaderText = `${t("home.addMeal.ADD_SUPPLEMENT_HEADER")} / ${t("Meals.SUPPLEMENTS")}`;
    return (
      <View style={{ flex: 1 }} className="bg-white dark:bg-black">
        <View style={{ flex: 1 }} className="flex-col gap-2 p-4">
          <Text className="text-xl font-semibold text-gray-900 dark:text-gray-100">
            {supplementHeaderText}
          </Text>

          <View className="gap-1.5">
            <ConsumedAtChip
              variant="form"
              testID="add-supplement-consumed-at-chip"
            />
          </View>

          <SupplementEntrySection
            dateValid
            isSaving={isPending}
            saveErrorMessage={effectiveSupplementSaveError}
            onInvalidDate={() =>
              setSupplementSaveError(t("home.addMeal.INVALID_DATE"))
            }
            onSave={handleSaveSupplements}
          />
        </View>
      </View>
    );
  }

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

  return (
    <FocusHighlightProvider
      targetId={resolvedFocusSection ?? null}
      targetNonce={resolvedFocusNonce}
    >
      <View className="flex-1 bg-white dark:bg-black">
        {/* Compact meal target indicator + collapsible date chip */}
        <View
          testID="add-meal-context-bar"
          className="flex-row items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1 dark:border-zinc-900 dark:bg-black"
          style={{ direction: isRTL ? "rtl" : "ltr" }}
        >
          <View
            className={`min-w-0 shrink flex-row items-center gap-1.5 rounded-full border px-2.5 py-1 ${mealMeta.badgeBgClass} ${mealMeta.badgeBorderClass}`}
          >
            <Ionicons
              name={mealMeta.iconName}
              size={14}
              color={mealMeta.accentColor}
            />
            <Text
              numberOfLines={1}
              className={`shrink text-xs font-bold ${mealMeta.badgeTextClass}`}
            >
              {t("home.addMeal.ADDING_TO_MEAL", { meal: mealLabelEmoji })}
            </Text>
          </View>

          <FocusHighlight id="consumed_at" borderRadius={999}>
            <ConsumedAtChip testID="add-meal-consumed-at-chip" />
          </FocusHighlight>
        </View>

        {/* Live destination routing, coalesced notice banner, draft Undo & per-slot budgets */}
        <LiveMealRoutingBar
          snapshot={liveSnapshot}
          activeSlotId={effectiveMealTime}
          slotLabelResolver={resolveSlotShortLabel}
          routingDecision={routingDecision}
          canUndoDraft={undoOverrideStack.length > 0}
          dismissedNoticeIds={routingStore.dismissedNoticeIds}
          selectedItemKey={primarySelectedKey}
          hasLearnedPrefForSelectedItem={hasLearnedPrefForSelected}
          onSelectSlot={handleSelectDestinationSlot}
          onUndoDraft={handleUndoDraft}
          onDismissNotice={dismissNoticeForSession}
          onToggleOffDay={() => toggleOffDayMode(targetDateKey)}
          onToggleStrictNoOverflow={() =>
            setStrictNoOverflow(!routingStore.prefs.strictNoOverflow)
          }
          onUpdateSlotTarget={setSlotTargetOverride}
          onToggleLockSlot={toggleLockSlot}
          onAbsorbDelta={(slotId, deltaKcal) => {
            const currentTargets: Record<string, number> = {};
            for (const b of liveSnapshot.slotBudgets) {
              currentTargets[b.slotId] = b.target;
            }
            absorbDeltaFromSlot({
              sourceSlotId: slotId,
              deltaKcal,
              dailyGoalKcal: liveSnapshot.referenceGoalKcal,
              slots: liveSnapshot.orderedSlots,
              currentTargets,
            });
          }}
          onResetDistribution={resetCalorieDistribution}
          onResetItemPreference={resetItemLearnedPreference}
          onResetAllPreferences={resetAllLearnedPreferences}
        />

        {/* Exact FoodsScreen SearchBar (search, clear, category filter, voice input, camera scan) */}
        <FocusHighlight id="voice_camera" borderRadius={16}>
          <SearchBar
            value={searchTerm}
            onChangeText={setSearchTerm}
            categories={visibleCategories}
            excludedCategoryIds={excludedCategoryIds}
            onToggleCategory={handleToggleCategory}
            onSelectAllCategories={handleSelectAllCategories}
            onClearAllCategories={handleClearAllCategories}
            showVoiceButton
            targetMealTime={mealMeta.mealTime as unknown as HomeMealTime}
            targetMealLabel={mealLabelEmoji}
            preserveTimestampOnVoiceExit
            focusSearchOnVoiceManual
            onVoiceSaved={handleVoiceSaved}
          />
        </FocusHighlight>

      {/* Exact FoodsScreen FlashList surface with FoodListItem cards */}
      <View
        className="flex-1 bg-slate-50/70 dark:bg-black"
        style={{ overflow: "hidden" }}
      >
        <FlashList
          ref={flashListRef}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: 4,
            paddingBottom: selectedItems.length > 0 ? 96 : 28,
          }}
          data={listData}
          keyExtractor={keyExtractor}
          getItemType={getItemType}
          renderItem={renderListRow}
          onEndReachedThreshold={0.4}
          onEndReached={handleEndReached}
          ListEmptyComponent={emptyListComponent}
        />
      </View>

      {/* Compact floating selection summary button + quick-save button */}
      <SelectedFoodsList
        selectedItems={selectedItems}
        mealMeta={mealMeta}
        mealLabelOverride={mealLabelEmoji}
        shortLabelOverride={mealShortName}
        dateLabel={formattedDateChip}
        isSaving={isPending}
        onIncrementQuantity={handleIncrementById}
        onDecrementQuantity={handleDecrementById}
        onRemoveFood={handleRemoveFood}
        onClearAll={handleClearAll}
        onSave={handleSave}
      />
    </View>
    </FocusHighlightProvider>
  );
};

export default AddMeals;
