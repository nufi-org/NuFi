import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import SearchBar from "@/src/components/SearchBar";
import useDebounce from "@/src/hooks/useDebounce";
import { useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { FlashList } from "@shopify/flash-list";
import {
  useFocusEffect,
  useLocalSearchParams,
  useScrollToTop,
} from "expo-router";
import LottieView from "lottie-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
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

const PAGE_SIZE = 15;

const FoodsScreen = () => {
  const { t } = useTranslation();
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
  const [searchTerm, setSearchTerm] = useState(() =>
    resultsFromCamera ? t("foods.cameraDetected") : "",
  );

  // 250ms input debouncing
  const debouncedSearchTerm = useDebounce(searchTerm, 250);

  // Track search term change to reset display count during render (React recommended pattern)
  const [prevSearchTerm, setPrevSearchTerm] = useState(debouncedSearchTerm);
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE);

  if (debouncedSearchTerm !== prevSearchTerm) {
    setPrevSearchTerm(debouncedSearchTerm);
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

  const { results, isLoading, fetchNextPage, hasNextPage, isError } =
    useFoodSearch({
      searchTerm: debouncedSearchTerm,
      initialData: parsedCameraResults as any,
    });

  // Memoize filtered/sorted results and slice for incremental rendering (infinite scroll / pagination)
  const displayedResults = useMemo(() => {
    return results.slice(0, displayCount);
  }, [results, displayCount]);

  const handleEndReached = useCallback(() => {
    if (displayCount < results.length) {
      setDisplayCount((prev) => Math.min(prev + PAGE_SIZE, results.length));
    } else if (hasNextPage) {
      fetchNextPage();
    }
  }, [displayCount, results.length, hasNextPage, fetchNextPage]);

  useScrollToTop(flashListRef);

  const renderWidget = (item: LayoutItem) => {
    const descriptor = widgets.find((widget) => widget.id === item.widgetId);
    if (descriptor?.integration?.component === "foods.search") {
      return <SearchBar onChangeText={setSearchTerm} />;
    }
    if (descriptor?.integration?.component === "foods.results") {
      return (
        <FlashList
          ref={flashListRef}
          data={displayedResults}
          keyExtractor={(food) => food.id}
          renderItem={({ item }) => <FoodListItem food={item} />}
          estimatedItemSize={80}
          onEndReachedThreshold={1.5}
          onEndReached={handleEndReached}
          ListEmptyComponent={() => (
            <View className="flex-1 items-center justify-center">
              <LottieView
                source={EmptyLottieGreen}
                autoPlay
                loop
                style={{ width: 300, height: 300 }}
                webStyle={{ width: 300, height: 300 }}
              />
              <Text className="text-lg font-semibold text-gray-500 dark:text-gray-400">
                {isError
                  ? t("foods.fetchError")
                  : isLoading
                    ? t("foods.loading")
                    : t("foods.noResults")}
              </Text>
            </View>
          )}
        />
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
      <ScreenView scrollable={customize === "1"}>
        <InstalledAddonPlacements screenId="foods" />
        <CustomizableScreenLayout
          screenId="foods"
          items={layout}
          widgets={widgets}
          renderItem={renderWidget}
        />
        {layout.length === 0 && customize !== "1" ? (
          <Text className="p-4 text-gray-500 dark:text-gray-400">
            {t("customization.registryError")}
          </Text>
        ) : null}
      </ScreenView>
    </SafeAreaView>
  );
};

export default FoodsScreen;
