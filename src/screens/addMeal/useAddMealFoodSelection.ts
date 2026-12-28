import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import type { TFunction } from "i18next";
import useDebounce from "@/src/hooks/useDebounce";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  Food as FoodType,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import {
  buildDisplayedSearchRows,
  buildExcludedCategoryKey,
  buildPreSearchRows,
  buildSelectedQuantityMap,
  computeAllCategoriesHidden,
  computePaginationState,
  computeVisibleCategories,
  mapDrinkFallbackPicks,
} from "./addMealDraftMachine";
import {
  addOrToggleMealFood,
  getMealTimeMeta,
  QUANTITY_STEP,
  removeMealFood,
  SelectedMealFood,
  updateMealFoodQuantity,
} from "./selectionUtils";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

interface UseAddMealFoodSelectionOptions {
  isSupplementCategory: boolean;
  isDrinkMode: boolean;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  language: string;
  t: TFunction;
}

export const useAddMealFoodSelection = ({
  isSupplementCategory,
  isDrinkMode,
  mealMeta,
  language,
  t,
}: UseAddMealFoodSelectionOptions) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedItems, setSelectedItems] = useState<SelectedMealFood[]>([]);
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(() =>
    getStaticFoodCategories(),
  );
  const [drinkFallbackPicks, setDrinkFallbackPicks] = useState<Datum[]>([]);
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);
  const [evaluatedNow, setEvaluatedNow] = useState(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);

  const bumpHistoryClock = useCallback(() => {
    setEvaluatedNow(new Date());
    setHistoryRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (isSupplementCategory) return;
    let active = true;
    void getAvailableFoodCategories().then(
      (loaded) => {
        if (!active) return;
        if (loaded.length > 0) setCategories(loaded);
        bumpHistoryClock();
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [bumpHistoryClock, isSupplementCategory]);

  useEffect(() => {
    if (!isDrinkMode) return;
    let active = true;
    void searchAllFoods({
      searchTerm: "",
      categoryId: 14,
      page: 1,
      pageSize: 18,
      language,
    }).then(
      (res) => {
        if (active) {
          setDrinkFallbackPicks(mapDrinkFallbackPicks(res.data, language));
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [historyRevision, isDrinkMode, language]);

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
      if (isSupplementCategory) return;
      bumpHistoryClock();
      let active = true;
      void getAvailableFoodCategories().then(
        (loaded) => {
          if (!active) return;
          if (loaded.length > 0) setCategories(loaded);
          bumpHistoryClock();
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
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
      language,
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
    isDrinkMode,
    isPreSearchMode,
    isSupplementCategory,
    language,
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
    () => setExcludedCategoryIds(visibleCategories.map((category) => category.id)),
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

  return {
    searchTerm,
    setSearchTerm,
    selectedItems,
    selectedQuantityMap,
    visibleCategories,
    excludedCategoryIds,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    handleVoiceSaved: bumpHistoryClock,
    listData: isPreSearchMode ? preSearchRows : displayedSearchRows,
    handleEndReached,
    evaluatedNow,
    allCategoriesHidden: computeAllCategoriesHidden(
      visibleCategories,
      excludedCategoryIds,
    ),
    isPreSearchMode,
    isError,
    isLoading,
    handleFoodPress,
    handleIncrementById,
    handleDecrementById,
    handleIncrementFood,
    handleDecrementFood,
    handleRemoveFood,
    handleClearAll,
  };
};
