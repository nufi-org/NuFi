import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type LayoutChangeEvent,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect } from "expo-router";
import type { TFunction } from "i18next";
import useDebounce from "@/src/hooks/useDebounce";
import {
  FOOD_SEARCH_PAGE_SIZE,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { EMPTY_LAYOUT, useCustomizationStore } from "@/src/store/customizationStore";
import {
  getAvailableFoodCategories,
  getStaticFoodCategories,
  type FoodCategoryFilterOption,
} from "@/src/utils/usdaDatabase";
import {
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import { useProportionalScale } from "@/src/utils/scaling";
import { subscribeAppResume } from "@/src/utils/performance/resumeGuard";
import {
  buildDisplayedSearchRows,
  buildPreSearchRows,
  parseCameraResults,
  resolveAllCategoriesHidden,
  resolveExcludedCategoryKey,
  resolveFoodsResultsHeight,
  resolvePreSearchMode,
  resolveUpdatedLayoutHeight,
  type FoodsListRow,
} from "./foodsScreenLogic";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;
const SEARCH_HEADER_ESTIMATE = 72;

export const useFoodsHistoryState = () => {
  const [evaluatedNow, setEvaluatedNow] = useState<Date>(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);
  const bumpHistoryRevision = useCallback(() => {
    setHistoryRevision((prev) => prev + 1);
  }, []);
  const refreshHistory = useCallback(() => {
    setEvaluatedNow(new Date());
    setHistoryRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const unsubscribeHistory = subscribeFoodLogHistory(refreshHistory);
    const disposeResume = subscribeAppResume(() => {
      setEvaluatedNow((prev) => {
        const next = new Date();
        const sameMinute =
          prev.getFullYear() === next.getFullYear() &&
          prev.getMonth() === next.getMonth() &&
          prev.getDate() === next.getDate() &&
          prev.getHours() === next.getHours() &&
          prev.getMinutes() === next.getMinutes();
        return sameMinute ? prev : next;
      });
    });
    return () => {
      unsubscribeHistory();
      disposeResume();
    };
  }, [refreshHistory]);

  return {
    evaluatedNow,
    historyRevision,
    refreshHistory,
    bumpHistoryRevision,
  };
};

export const useFoodsCategoryState = () => {
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(
    () => getStaticFoodCategories(),
  );
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);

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

  const handleClearAllCategories = useCallback(() => {
    setExcludedCategoryIds(categories.map((category) => category.id));
  }, [categories]);

  return {
    categories,
    setCategories,
    excludedCategoryIds,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
  };
};

const hasSameCategoryFields = (
  category: FoodCategoryFilterOption,
  next: FoodCategoryFilterOption | undefined,
): boolean => {
  if (!next) return false;
  if (category.id !== next.id) return false;
  if (category.en !== next.en) return false;
  if (category.ar !== next.ar) return false;
  if (category.icon !== next.icon) return false;
  return category.count === next.count;
};

const areFoodCategoriesEqual = (
  previous: FoodCategoryFilterOption[],
  loaded: FoodCategoryFilterOption[],
): boolean =>
  previous.length === loaded.length &&
  previous.every((category, index) =>
    hasSameCategoryFields(category, loaded[index]),
  );

const loadFoodsFocusData = (params: {
  isActive: () => boolean;
  setCategories: React.Dispatch<
    React.SetStateAction<FoodCategoryFilterOption[]>
  >;
  setWidgets: React.Dispatch<React.SetStateAction<CustomizableWidget[]>>;
}) => {
  const { isActive, setCategories, setWidgets } = params;
  void getAvailableFoodCategories().then(
    (loaded) => {
      if (!isActive() || loaded.length === 0) return;
      setCategories((previous) =>
        areFoodCategoriesEqual(previous, loaded) ? previous : loaded,
      );
    },
    () => undefined,
  );
  void getUnifiedWidgetRegistry("foods").then(
    (loaded) => {
      if (isActive()) setWidgets(loaded);
    },
    () => undefined,
  );
};

export const useFoodsFocusSync = (params: {
  refreshHistory: () => void;
  setCategories: React.Dispatch<
    React.SetStateAction<FoodCategoryFilterOption[]>
  >;
  setWidgets: React.Dispatch<React.SetStateAction<CustomizableWidget[]>>;
}) => {
  const { refreshHistory, setCategories, setWidgets } = params;
  useFocusEffect(
    useCallback(() => {
      refreshHistory();
      let active = true;
      loadFoodsFocusData({
        isActive: () => active,
        setCategories,
        setWidgets,
      });
      return () => {
        active = false;
      };
    }, [refreshHistory, setCategories, setWidgets]),
  );
};

export const useFoodsLayoutState = () => {
  const [containerHeight, setContainerHeight] = useState(0);
  const [searchBarHeight, setSearchBarHeight] = useState(
    SEARCH_HEADER_ESTIMATE,
  );

  const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setContainerHeight((current) =>
      resolveUpdatedLayoutHeight(nextHeight, current),
    );
  }, []);

  const handleSearchBarLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setSearchBarHeight((current) =>
      resolveUpdatedLayoutHeight(nextHeight, current),
    );
  }, []);

  return {
    containerHeight,
    searchBarHeight,
    handleContainerLayout,
    handleSearchBarLayout,
  };
};

export const useFoodsSearchPagination = (params: {
  filterSignature: string;
  resultsLength: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPreSearchMode: boolean;
  fetchNextPage: ReturnType<typeof useFoodSearch>["fetchNextPage"];
}) => {
  const {
    filterSignature,
    resultsLength,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    fetchNextPage,
  } = params;
  const [prevFilterSignature, setPrevFilterSignature] =
    useState(filterSignature);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (filterSignature !== prevFilterSignature) {
    setPrevFilterSignature(filterSignature);
    setDisplayCount(PAGE_SIZE);
  }

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) return;
    if (displayCount < resultsLength) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, resultsLength));
      return;
    }
    if (!hasNextPage) return;
    if (isFetchingNextPage) return;
    setDisplayCount((prev) => prev + PAGE_SIZE);
    void fetchNextPage();
  }, [
    displayCount,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    resultsLength,
  ]);

  return { displayCount, handleEndReached };
};

export const useFoodsSearchController = (params: {
  resultsFromCamera?: string;
  excludedCategoryIds: number[];
  t: TFunction;
}) => {
  const { resultsFromCamera, excludedCategoryIds, t } = params;
  const [searchTerm, setSearchTerm] = useState(() =>
    resultsFromCamera ? t("foods.cameraDetected") : "",
  );
  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const excludedKey = useMemo(
    () => resolveExcludedCategoryKey(excludedCategoryIds),
    [excludedCategoryIds],
  );
  const filterSignature = `${debouncedSearchTerm}::${excludedKey}`;
  const parsedCameraResults = useMemo(
    () => parseCameraResults(resultsFromCamera),
    [resultsFromCamera],
  );
  const isPreSearchMode = resolvePreSearchMode({
    hasCameraResults: Array.isArray(parsedCameraResults),
    searchTerm,
    debouncedSearchTerm,
  });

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
    initialData: parsedCameraResults as any,
    enabled: !isPreSearchMode,
  });

  const { displayCount, handleEndReached } = useFoodsSearchPagination({
    filterSignature,
    resultsLength: results.length,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    fetchNextPage,
  });

  return {
    searchTerm,
    setSearchTerm,
    isPreSearchMode,
    isLoading,
    isError,
    results,
    displayCount,
    handleEndReached,
  };
};

export const useFoodsScreenRows = (params: {
  isPreSearchMode: boolean;
  evaluatedNow: Date;
  historyRevision: number;
  language: string;
  excludedCategoryIds: number[];
  results: Parameters<typeof buildDisplayedSearchRows>[0]["results"];
  displayCount: number;
  t: TFunction;
}): FoodsListRow[] => {
  const {
    isPreSearchMode,
    evaluatedNow,
    historyRevision,
    language,
    excludedCategoryIds,
    results,
    displayCount,
    t,
  } = params;
  const preSearchRows = useMemo<FoodsListRow[]>(() => {
    void historyRevision;
    return buildPreSearchRows({
      isPreSearchMode,
      evaluatedNow,
      language,
      excludedCategoryIds,
      t,
    });
  }, [
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    isPreSearchMode,
    language,
    t,
  ]);

  const displayedSearchRows = useMemo<FoodsListRow[]>(
    () =>
      buildDisplayedSearchRows({
        isPreSearchMode,
        results,
        displayCount,
        t,
      }),
    [displayCount, isPreSearchMode, results, t],
  );

  return isPreSearchMode ? preSearchRows : displayedSearchRows;
};

export const useFoodsScreenCustomization = (customize?: string) => {
  const layout = useCustomizationStore((state) =>
    state.isEditing && customize === "1"
      ? (state.draftLayouts?.foods ?? state.layouts.foods ?? EMPTY_LAYOUT)
      : (state.layouts.foods ?? EMPTY_LAYOUT),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const handleHideWidget = useCallback(
    (instanceId: string) => {
      removeItem("foods", instanceId);
    },
    [removeItem],
  );
  return { layout, handleHideWidget };
};

export const useFoodsResultsHeight = (params: {
  isCustomizeMode: boolean;
  containerHeight: number;
  searchBarHeight: number;
}) => {
  const { height: windowHeight } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  return useMemo(
    () =>
      resolveFoodsResultsHeight({
        isCustomizeMode: params.isCustomizeMode,
        containerHeight: params.containerHeight,
        searchBarHeight: params.searchBarHeight,
        windowHeight,
        responsiveSize,
      }),
    [
      params.containerHeight,
      params.isCustomizeMode,
      params.searchBarHeight,
      responsiveSize,
      windowHeight,
    ],
  );
};

export const useFoodsListingState = (params: {
  resultsFromCamera?: string;
  customize?: string;
  language: string;
  t: TFunction;
}) => {
  const { resultsFromCamera, customize, language, t } = params;
  const { evaluatedNow, historyRevision, refreshHistory } =
    useFoodsHistoryState();
  const categoryState = useFoodsCategoryState();
  const { setCategories, ...categoryScreenState } = categoryState;
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);

  useFoodsFocusSync({
    refreshHistory,
    setCategories,
    setWidgets,
  });

  const layoutState = useFoodsLayoutState();
  const searchState = useFoodsSearchController({
    resultsFromCamera,
    excludedCategoryIds: categoryState.excludedCategoryIds,
    t,
  });
  const { results, displayCount, ...searchScreenState } = searchState;
  const listData = useFoodsScreenRows({
    isPreSearchMode: searchState.isPreSearchMode,
    evaluatedNow,
    historyRevision,
    language,
    excludedCategoryIds: categoryState.excludedCategoryIds,
    results,
    displayCount,
    t,
  });
  const isCustomizeMode = customize === "1";
  const resultsHeight = useFoodsResultsHeight({
    isCustomizeMode,
    containerHeight: layoutState.containerHeight,
    searchBarHeight: layoutState.searchBarHeight,
  });
  const allCategoriesHidden = resolveAllCategoriesHidden(
    categoryState.categories.length,
    categoryState.excludedCategoryIds.length,
  );
  return {
    categoryScreenState,
    searchScreenState,
    widgets,
    layoutState,
    listData,
    resultsHeight,
    allCategoriesHidden,
    isCustomizeMode,
  };
};
