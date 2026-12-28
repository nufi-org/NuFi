import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type LayoutChangeEvent } from "react-native";
import { useWindowDimensions } from "react-native";
import {
  useFocusEffect,
  useLocalSearchParams,
  useScrollToTop,
} from "expo-router";
import { useTranslation } from "react-i18next";
import useDebounce from "@/src/hooks/useDebounce";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
} from "@/src/utils/usdaDatabase";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;
const SEARCH_HEADER_ESTIMATE = 72;

export type FoodsListRow =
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

export const useFoodsScreenState = () => {
  const { t, i18n } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  const { resultsFromCamera, customize } = useLocalSearchParams<{
    resultsFromCamera?: string;
    customize?: string;
  }>();
  const flashListRef = useRef(null);
  const layout = useCustomizationStore((state) =>
    state.isEditing && customize === "1"
      ? (state.draftLayouts?.foods ?? state.layouts.foods ?? [])
      : (state.layouts.foods ?? []),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const [containerHeight, setContainerHeight] = useState(0);
  const [searchBarHeight, setSearchBarHeight] = useState(
    SEARCH_HEADER_ESTIMATE,
  );
  const [searchTerm, setSearchTerm] = useState(() =>
    resultsFromCamera ? t("foods.cameraDetected") : "",
  );
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(() =>
    getStaticFoodCategories(),
  );
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);
  const [evaluatedNow, setEvaluatedNow] = useState<Date>(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void getAvailableFoodCategories().then(
      (loaded) => {
        if (!active) return;
        if (loaded.length > 0) {
          setCategories(loaded);
        }
        setHistoryRevision((prev) => prev + 1);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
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
  }, []);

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
    setExcludedCategoryIds(categories.map((c) => c.id));
  }, [categories]);

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = Math.round(event.nativeEvent.layout.height);
      if (nextHeight > 0 && Math.abs(nextHeight - containerHeight) >= 2) {
        setContainerHeight(nextHeight);
      }
    },
    [containerHeight],
  );

  const handleSearchBarLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextH = Math.round(event.nativeEvent.layout.height);
      if (nextH > 0 && Math.abs(nextH - searchBarHeight) >= 2) {
        setSearchBarHeight(nextH);
      }
    },
    [searchBarHeight],
  );

  const handleHideWidget = useCallback(
    (instanceId: string) => {
      removeItem("foods", instanceId);
    },
    [removeItem],
  );

  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const excludedKey = useMemo(
    () =>
      excludedCategoryIds
        .slice()
        .sort((a, b) => a - b)
        .join(","),
    [excludedCategoryIds],
  );
  const filterSignature = `${debouncedSearchTerm}::${excludedKey}`;

  const [prevFilterSignature, setPrevFilterSignature] =
    useState(filterSignature);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (filterSignature !== prevFilterSignature) {
    setPrevFilterSignature(filterSignature);
    setDisplayCount(PAGE_SIZE);
  }

  useFocusEffect(
    useCallback(() => {
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);

      let active = true;
      void getAvailableFoodCategories().then(
        (loaded) => {
          if (!active) return;
          if (loaded.length > 0) setCategories(loaded);
          setHistoryRevision((prev) => prev + 1);
        },
        () => undefined,
      );
      void getUnifiedWidgetRegistry("foods").then(
        (loaded) => {
          if (active) setWidgets(loaded);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, []),
  );

  let parsedCameraResults: unknown;
  if (typeof resultsFromCamera === "string" && resultsFromCamera.length > 0) {
    try {
      parsedCameraResults = JSON.parse(resultsFromCamera);
    } catch {
      parsedCameraResults = undefined;
    }
  }

  const hasCameraResults = Array.isArray(parsedCameraResults);
  const isPreSearchMode =
    !hasCameraResults &&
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
    initialData: parsedCameraResults as any,
    enabled: !isPreSearchMode,
  });

  const preSearchRows = useMemo<FoodsListRow[]>(() => {
    if (!isPreSearchMode) {
      return [];
    }
    void historyRevision;
    const groups = getPreSearchFoodGroups({
      now: evaluatedNow,
      language: i18n.language,
      excludedCategoryIds,
    });

    const rows: FoodsListRow[] = [];

    if (groups.mode === "fallback") {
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
        id: `section-contextual-${groups.currentMealOrder}`,
        title: t("foods.preSearch.contextualTitle", {
          mealOrder: groups.currentMealOrder,
        }),
        subtitle: t("foods.preSearch.contextualSubtitle"),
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
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    i18n.language,
    isPreSearchMode,
    t,
  ]);

  const displayedSearchRows = useMemo<FoodsListRow[]>(() => {
    if (isPreSearchMode) {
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
  }, [displayCount, isPreSearchMode, results, t]);

  const listData = isPreSearchMode ? preSearchRows : displayedSearchRows;

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) {
      return;
    }
    if (displayCount < results.length) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, results.length));
    } else if (hasNextPage && !isFetchingNextPage) {
      setDisplayCount((prev) => prev + PAGE_SIZE);
      void fetchNextPage();
    }
  }, [
    displayCount,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    results.length,
  ]);

  useScrollToTop(flashListRef);

  const isCustomizeMode = customize === "1";
  const resultsHeight = useMemo(() => {
    if (isCustomizeMode) {
      return responsiveSize(300, { min: 240, max: 380 });
    }
    const effectiveContainer =
      containerHeight > 0
        ? containerHeight
        : Math.max(360, Math.round(windowHeight * 0.78));
    return Math.max(260, effectiveContainer - searchBarHeight);
  }, [
    containerHeight,
    isCustomizeMode,
    responsiveSize,
    searchBarHeight,
    windowHeight,
  ]);

  const allCategoriesHidden =
    categories.length > 0 && excludedCategoryIds.length >= categories.length;
  const isRTL = i18n.dir() === "rtl";

  return {
    t,
    flashListRef,
    layout,
    widgets,
    searchTerm,
    setSearchTerm,
    categories,
    excludedCategoryIds,
    isCustomizeMode,
    isPreSearchMode,
    isLoading,
    isError,
    allCategoriesHidden,
    isRTL,
    listData,
    resultsHeight,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    handleContainerLayout,
    handleSearchBarLayout,
    handleEndReached,
    handleHideWidget,
  };
};
