import { translateText } from "@/src/i18n";
import EmptyLottieGreen from "@/src/assets/animations/empty-green.json";
import FoodListItem from "@/src/components/FoodListItem";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import SearchBar from "@/src/components/SearchBar";
import useDebounce from "@/src/hooks/useDebounce";
import { useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { FlashList } from "@shopify/flash-list";
import { useLocalSearchParams, useScrollToTop } from "expo-router";
import LottieView from "lottie-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { useCustomizationStore } from "@/src/store/customizationStore";

const FoodsScreen = () => {
  const { t } = useTranslation();
  const flashListRef = useRef(null);
  const layout = useCustomizationStore(
    (state) => state.layouts.foods ?? [],
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const { resultsFromCamera } = useLocalSearchParams();
  const [searchTerm, setSearchTerm] = useState(() =>
    resultsFromCamera ? translateText("Foods detected from camera") : "",
  );

  const debouncedSearchTerm = useDebounce(searchTerm, 500);

  useEffect(() => {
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
  }, []);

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

  useScrollToTop(flashListRef);

  const renderWidget = (widgetId: string) => {
    const descriptor = widgets.find((widget) => widget.id === widgetId);
    if (descriptor?.integration?.component === "foods.search") {
      return <SearchBar onChangeText={setSearchTerm} />;
    }
    if (descriptor?.integration?.component === "foods.results") {
      return (
        <FlashList
          ref={flashListRef}
          data={results}
          keyExtractor={(food) => food.id}
          renderItem={({ item }) => <FoodListItem food={item} />}
          onEndReachedThreshold={1.8}
          onEndReached={() => {
            if (hasNextPage) fetchNextPage();
          }}
          ListEmptyComponent={() => (
            <View className="flex-1 items-center justify-center">
              <LottieView
                source={EmptyLottieGreen}
                autoPlay
                loop
                style={{ width: 300, height: 300 }}
              />
              <Text className="text-lg font-semibold text-gray-500 dark:text-gray-400">
                {isError
                  ? translateText("An error occurred while fetching data.")
                  : isLoading
                    ? translateText("Loading...")
                    : translateText("No results found.")}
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
        size={layout.find((item) => item.widgetId === widgetId)?.size}
        onHide={() => {
          const layoutItem = layout.find(
            (item) => item.widgetId === widgetId,
          );
          if (layoutItem) removeItem("foods", layoutItem.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <ScreenView>
        <InstalledAddonPlacements screenId="foods" />
        {layout
          .filter((item) => item.visible)
          .sort((left, right) => left.order - right.order)
          .map((item) => (
            <View
              key={item.instanceId}
              className={item.size === "compact" ? "h-20" : "flex-1"}
            >
              {renderWidget(item.widgetId)}
            </View>
          ))}
        {layout.length === 0 ? (
          <Text className="p-4 text-gray-500 dark:text-gray-400">
            {t("customization.registryError")}
          </Text>
        ) : null}
      </ScreenView>
    </SafeAreaView>
  );
};

export default FoodsScreen;
