import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import SearchBar from "@/src/components/SearchBar";
import useDebounce from "@/src/hooks/useDebounce";
import {
  Datum,
  FOOD_SEARCH_PAGE_SIZE,
  useFoodSearch,
} from "@/src/query/hooks/useFoodSearch";
import { FlashList } from "@shopify/flash-list";
import {
  useFocusEffect,
  useLocalSearchParams,
  useScrollToTop,
} from "expo-router";
import LottieView from "lottie-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
} from "@/src/utils/usdaDatabase";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;
const SEARCH_HEADER_ESTIMATE = 72;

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

const FoodsScreen = () => {
  const { t, i18n } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  const { resultsFromCamera, customize } = useLocalSearchParams<{
    resultsFromCamera?: string;
    customize?: string;
  }>();
  const flashListRef = useRef(null);
  const layout = useCustomizationStore(
    (state) =>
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
        if (active && loaded.length > 0) {
          setCategories(loaded);
        }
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

  // 250ms input debouncing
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

  // Track search term & category filter changes to reset display count during render
  const [prevFilterSignature, setPrevFilterSignature] =
    useState(filterSignature);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (filterSignature !== prevFilterSignature) {
    setPrevFilterSignature(filterSignature);
    setDisplayCount(PAGE_SIZE);
  }

  useFocusEffect(
    useCallback(() => {
      // Evaluate current local device time whenever opening/returning to Food Search
      setEvaluatedNow(new Date());
      setHistoryRevision((prev) => prev + 1);

      let active = true;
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
    // Touch historyRevision so memo recomputes immediately after new meal logs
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

  // Memoize filtered/sorted results and slice for incremental rendering (15-item pagination)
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
  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);
  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => {
      if (item.type === "section") {
        const iconName =
          item.variant === "contextual"
            ? "time-outline"
            : item.variant === "history"
              ? "restaurant-outline"
              : item.variant === "catalog"
                ? "library-outline"
                : "flame-outline";
        const iconColor =
          item.variant === "contextual"
            ? "#10B981"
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

      return <FoodListItem food={item.food} frequency={item.frequency} />;
    },
    [isRTL],
  );

  const emptyListComponent = useMemo(
    () => (
      <View className="flex-1 items-center justify-center px-6 py-6">
        <LottieView
          source={EmptyLottieGreen}
          autoPlay
          loop
          style={{ width: 220, height: 220 }}
          webStyle={{ width: 220, height: 220 }}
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
    [allCategoriesHidden, isError, isLoading, isPreSearchMode, t],
  );

  const renderWidget = (item: LayoutItem) => {
    const descriptor = widgets.find((widget) => widget.id === item.widgetId);
    if (descriptor?.integration?.component === "foods.search") {
      return (
        <View
          onLayout={(event) => {
            const nextH = Math.round(event.nativeEvent.layout.height);
            if (nextH > 0 && Math.abs(nextH - searchBarHeight) >= 2) {
              setSearchBarHeight(nextH);
            }
          }}
        >
          <SearchBar
            value={searchTerm}
            onChangeText={setSearchTerm}
            categories={categories}
            excludedCategoryIds={excludedCategoryIds}
            onToggleCategory={handleToggleCategory}
            onSelectAllCategories={handleSelectAllCategories}
            onClearAllCategories={handleClearAllCategories}
            disabled={isCustomizeMode}
            // Keep manual-search fallback on this screen and focus the search input
            showVoiceButton
            focusSearchOnVoiceManual
          />
        </View>
      );
    }
    if (descriptor?.integration?.component === "foods.results") {
      return (
        <View
          className="bg-slate-50/70 dark:bg-black"
          style={{ height: resultsHeight, overflow: "hidden" }}
        >
          <FlashList
            ref={flashListRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 }}
            data={listData}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            renderItem={renderListRow}
            onEndReachedThreshold={0.4}
            onEndReached={handleEndReached}
            ListEmptyComponent={emptyListComponent}
          />
        </View>
      );
    }
    const widget = descriptor?.installedWidget;
    return widget ? (
      <DynamicAddonRenderer
        widget={widget}
        screenId="foods"
        size={item.size}
        onHide={() => {
          removeItem("foods", item.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <View
        className="flex-1"
        onLayout={(event) => {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          if (nextHeight > 0 && Math.abs(nextHeight - containerHeight) >= 2) {
            setContainerHeight(nextHeight);
          }
        }}
      >
        <ScreenView scrollable={isCustomizeMode}>
          <InstalledAddonPlacements screenId="foods" />
          <CustomizableScreenLayout
            screenId="foods"
            items={layout}
            widgets={widgets}
            renderItem={renderWidget}
          />
          {layout.length === 0 && !isCustomizeMode ? (
            <Text className="p-4 text-gray-500 dark:text-gray-400">
              {t("customization.registryError")}
            </Text>
          ) : null}
        </ScreenView>
      </View>
    </SafeAreaView>
  );
};

export default FoodsScreen;
