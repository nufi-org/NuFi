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
import { Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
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

const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;
const SEARCH_HEADER_ESTIMATE = 72;

const FoodsScreen = () => {
  const { t } = useTranslation();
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
  });

  // Memoize filtered/sorted results and slice for incremental rendering (15-item pagination)
  const displayedResults = useMemo(() => {
    return results.slice(0, displayCount);
  }, [results, displayCount]);

  const handleEndReached = useCallback(() => {
    if (displayCount < results.length) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, results.length));
    } else if (hasNextPage && !isFetchingNextPage) {
      setDisplayCount((prev) => prev + PAGE_SIZE);
      void fetchNextPage();
    }
  }, [
    displayCount,
    results.length,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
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
  }, [containerHeight, isCustomizeMode, responsiveSize, searchBarHeight, windowHeight]);

  const allCategoriesHidden =
    categories.length > 0 && excludedCategoryIds.length >= categories.length;

  const keyExtractor = useCallback((food: Datum) => food.id, []);
  const renderFoodItem = useCallback(
    ({ item }: { item: Datum }) => <FoodListItem food={item} />,
    [],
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
          {isError
            ? t("foods.fetchError")
            : isLoading
              ? t("foods.loading")
              : allCategoriesHidden
                ? t("foods.search.allHiddenHint")
                : t("foods.noResults")}
        </Text>
      </View>
    ),
    [allCategoriesHidden, isError, isLoading, t],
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
          />
        </View>
      );
    }
    if (descriptor?.integration?.component === "foods.results") {
      return (
        <View style={{ height: resultsHeight, overflow: "hidden" }}>
          <FlashList
            ref={flashListRef}
            style={{ flex: 1 }}
            data={displayedResults}
            keyExtractor={keyExtractor}
            renderItem={renderFoodItem}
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
