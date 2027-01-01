import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect } from "expo-router";
import type { TFunction } from "i18next";
import useDebounce from "@/src/hooks/useDebounce";
import { resolveZeroRedundantEntryEnabled } from "@/src/modes/safety";
import { useModeTokens } from "@/src/modes/useModeTokens";
import {
  getSessionDraft,
  setSessionDraft,
} from "@/src/utils/sessionEntryDraft";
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
import { yieldToMain } from "@/src/utils/performance/scheduling";
import { recordZeroResultQuery } from "@/src/utils/foodVisuals";
import {
  buildDisplayedSearchRows,
  buildPreSearchRows,
  parseCameraResults,
  resolveAllCategoriesHidden,
  resolveExcludedCategoryKey,
  resolveFoodsResultsHeight,
  resolvePreSearchMode,
  resolveUpdatedLayoutHeight,
  reuseFoodsListRows,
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
    startTransition(() => {
      setExcludedCategoryIds((prev) =>
        prev.includes(categoryId)
          ? prev.filter((id) => id !== categoryId)
          : [...prev, categoryId],
      );
    });
  }, []);

  const handleSelectAllCategories = useCallback(() => {
    startTransition(() => setExcludedCategoryIds([]));
  }, []);

  const handleClearAllCategories = useCallback(() => {
    startTransition(() =>
      setExcludedCategoryIds(categories.map((category) => category.id)),
    );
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
      if (!isActive()) return;
      setWidgets((previous) =>
        previous.length === loaded.length &&
        previous.every((widget, index) => widget === loaded[index])
          ? previous
          : loaded,
      );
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

interface FoodsPaginationState {
  displayCount: number;
  resultsLength: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPreSearchMode: boolean;
  fetchNextPage: ReturnType<typeof useFoodSearch>["fetchNextPage"];
}

type PaginationStep = "extend" | "fetch" | null;

const useLatestPaginationState = (state: FoodsPaginationState) => {
  const latest = useRef(state);
  const {
    displayCount,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    resultsLength,
  } = state;
  useEffect(() => {
    latest.current = {
      displayCount,
      fetchNextPage,
      hasNextPage,
      isFetchingNextPage,
      isPreSearchMode,
      resultsLength,
    };
  }, [
    displayCount,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    resultsLength,
  ]);
  return latest;
};

const resolvePaginationStep = (state: FoodsPaginationState): PaginationStep => {
  if (state.isPreSearchMode) return null;
  if (state.displayCount < state.resultsLength) return "extend";
  if (!state.hasNextPage) return null;
  if (state.isFetchingNextPage) return null;
  return "fetch";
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
  const latest = useLatestPaginationState({
    displayCount,
    resultsLength,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    fetchNextPage,
  });
  const pendingRef = useRef(false);

  if (filterSignature !== prevFilterSignature) {
    setPrevFilterSignature(filterSignature);
    setDisplayCount(PAGE_SIZE);
  }

  useEffect(() => {
    pendingRef.current = false;
  }, [displayCount, filterSignature, isFetchingNextPage, resultsLength]);

  const handleEndReached = useCallback(() => {
    if (pendingRef.current) return;
    if (!resolvePaginationStep(latest.current)) return;
    pendingRef.current = true;
    void yieldToMain().then(() => {
      const nextState = latest.current;
      const step = resolvePaginationStep(nextState);
      if (!step) {
        pendingRef.current = false;
        return;
      }
      if (step === "extend") {
        startTransition(() => {
          setDisplayCount((prev) =>
            Math.min(prev + PAGE_SIZE, nextState.resultsLength),
          );
        });
        return;
      }
      if (step !== "fetch") return;
      startTransition(() => {
        setDisplayCount((prev) => prev + PAGE_SIZE);
      });
      void nextState.fetchNextPage();
    });
  }, [latest]);

  return { displayCount, handleEndReached };
};

const shouldRecordZeroResult = (params: {
  debouncedSearchTerm: string;
  isPreSearchMode: boolean;
  isLoading: boolean;
  isError: boolean;
  resultsLength: number;
}): boolean => {
  if (params.isPreSearchMode) return false;
  if (params.isLoading) return false;
  if (params.isError) return false;
  if (params.resultsLength !== 0) return false;
  return params.debouncedSearchTerm.trim().length >= 2;
};

const useZeroResultDemandRecorder = (params: {
  debouncedSearchTerm: string;
  excludedKey: string;
  isPreSearchMode: boolean;
  isLoading: boolean;
  isError: boolean;
  resultsLength: number;
}) => {
  const {
    debouncedSearchTerm,
    excludedKey,
    isPreSearchMode,
    isLoading,
    isError,
    resultsLength,
  } = params;
  const lastSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    const trimmed = debouncedSearchTerm.trim();
    if (
      !shouldRecordZeroResult({
        debouncedSearchTerm,
        isPreSearchMode,
        isLoading,
        isError,
        resultsLength,
      })
    ) {
      lastSignatureRef.current = null;
      return;
    }
    const signature = `${trimmed.toLowerCase()}::${excludedKey}`;
    if (lastSignatureRef.current === signature) return;
    lastSignatureRef.current = signature;
    recordZeroResultQuery(trimmed);
  }, [
    debouncedSearchTerm,
    excludedKey,
    isError,
    isLoading,
    isPreSearchMode,
    resultsLength,
  ]);
};

const useFoodSearchTerm = (params: {
  resultsFromCamera?: string;
  t: TFunction;
  zeroRedundantEntry: boolean;
}) => {
  const { resultsFromCamera, t, zeroRedundantEntry } = params;
  const [searchTerm, setSearchTermState] = useState(() =>
    resultsFromCamera
      ? t("foods.cameraDetected")
      : zeroRedundantEntry
        ? getSessionDraft("foods.search")
        : "",
  );
  const setSearchTerm = useCallback(
    (value: string) => {
      setSearchTermState(value);
      if (zeroRedundantEntry) setSessionDraft("foods.search", value);
    },
    [zeroRedundantEntry],
  );
  return { searchTerm, setSearchTerm };
};

export const useFoodsSearchController = (params: {
  resultsFromCamera?: string;
  excludedCategoryIds: number[];
  t: TFunction;
}) => {
  const { resultsFromCamera, excludedCategoryIds, t } = params;
  const tokens = useModeTokens();
  const zeroRedundantEntry = resolveZeroRedundantEntryEnabled(tokens);
  const { searchTerm, setSearchTerm } = useFoodSearchTerm({
    resultsFromCamera,
    t,
    zeroRedundantEntry,
  });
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

  useZeroResultDemandRecorder({
    debouncedSearchTerm,
    excludedKey,
    isPreSearchMode,
    isLoading,
    isError,
    resultsLength: results.length,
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

interface FoodsScreenRowsParams {
  isPreSearchMode: boolean;
  includeReviewDishes: boolean;
  searchTerm: string;
  evaluatedNow: Date;
  historyRevision: number;
  language: string;
  excludedCategoryIds: number[];
  results: Parameters<typeof buildDisplayedSearchRows>[0]["results"];
  displayCount: number;
  t: TFunction;
}

const usePreSearchFoodsRows = (params: FoodsScreenRowsParams): FoodsListRow[] => {
  const {
    isPreSearchMode,
    includeReviewDishes,
    evaluatedNow,
    historyRevision,
    language,
    excludedCategoryIds,
    t,
  } = params;
  return useMemo<FoodsListRow[]>(() => {
    void historyRevision;
    return buildPreSearchRows({
      isPreSearchMode,
      evaluatedNow,
      language,
      excludedCategoryIds,
      includeReviewDishes,
      t,
    });
  }, [
    evaluatedNow,
    excludedCategoryIds,
    includeReviewDishes,
    historyRevision,
    isPreSearchMode,
    language,
    t,
  ]);
};

const useNextSearchFoodsRows = (
  params: FoodsScreenRowsParams,
): FoodsListRow[] => {
  const {
    isPreSearchMode,
    includeReviewDishes,
    searchTerm,
    language,
    results,
    displayCount,
    t,
  } = params;
  return useMemo<FoodsListRow[]>(
    () =>
      buildDisplayedSearchRows({
        isPreSearchMode,
        results,
        displayCount,
        searchTerm,
        language,
        includeReviewDishes,
        t,
      }),
    [
      displayCount,
      includeReviewDishes,
      isPreSearchMode,
      language,
      results,
      searchTerm,
      t,
    ],
  );
};

export const useFoodsScreenRows = (
  params: FoodsScreenRowsParams,
): FoodsListRow[] => {
  const preSearchRows = usePreSearchFoodsRows(params);
  const nextSearchRows = useNextSearchFoodsRows(params);
  const [cachedSearchRows, setCachedSearchRows] = useState<FoodsListRow[]>([]);
  const displayedSearchRows = reuseFoodsListRows(cachedSearchRows, nextSearchRows);
  if (displayedSearchRows !== cachedSearchRows) {
    setCachedSearchRows(displayedSearchRows);
  }
  return params.isPreSearchMode ? preSearchRows : displayedSearchRows;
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

  const deferredExcludedCategoryIds = useDeferredValue(
    categoryState.excludedCategoryIds,
  );
  const layoutState = useFoodsLayoutState();
  const searchState = useFoodsSearchController({
    resultsFromCamera,
    excludedCategoryIds: deferredExcludedCategoryIds,
    t,
  });
  const { results, displayCount, ...searchScreenState } = searchState;
  const listData = useFoodsScreenRows({
    isPreSearchMode: searchState.isPreSearchMode,
    includeReviewDishes: customize !== "1",
    searchTerm: searchScreenState.searchTerm,
    evaluatedNow,
    historyRevision,
    language,
    excludedCategoryIds: deferredExcludedCategoryIds,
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
