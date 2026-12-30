import { useCallback } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import type { LayoutItem } from "@/src/store/customizationStore";
import { FoodsHeader } from "./components/FoodsHeader";
import { FoodsListSection } from "./components/FoodsListSection";
import { useFoodsScreenState } from "./useFoodsScreenState";

type FoodsScreenState = ReturnType<typeof useFoodsScreenState>;

const renderFoodsWidget = (item: LayoutItem, state: FoodsScreenState) => {
  const descriptor = state.widgets.find((widget) => widget.id === item.widgetId);
  if (descriptor?.integration?.component === "foods.search") {
    return (
      <FoodsHeader
        value={state.searchTerm}
        onChangeText={state.setSearchTerm}
        categories={state.categories}
        excludedCategoryIds={state.excludedCategoryIds}
        onToggleCategory={state.handleToggleCategory}
        onSelectAllCategories={state.handleSelectAllCategories}
        onClearAllCategories={state.handleClearAllCategories}
        disabled={state.isCustomizeMode}
        onLayout={state.handleSearchBarLayout}
      />
    );
  }
  if (descriptor?.integration?.component === "foods.results") {
    return (
      <FoodsListSection
        flashListRef={state.flashListRef}
        data={state.listData}
        height={state.resultsHeight}
        isRTL={state.isRTL}
        isPreSearchMode={state.isPreSearchMode}
        isError={state.isError}
        isLoading={state.isLoading}
        allCategoriesHidden={state.allCategoriesHidden}
        onEndReached={state.handleEndReached}
      />
    );
  }
  const widget = descriptor?.installedWidget;
  if (!widget) return null;
  return (
    <DynamicAddonRenderer
      widget={widget}
      screenId="foods"
      size={item.size}
      onHide={() => {
        state.handleHideWidget(item.instanceId);
      }}
    />
  );
};

const FoodsRegistryError = ({ visible, message }: { visible: boolean; message: string }) =>
  visible ? (
    <Text className="p-4 text-gray-500 dark:text-gray-400">{message}</Text>
  ) : null;

const FoodsScreen = () => {
  const state = useFoodsScreenState();
  const renderWidget = useCallback(
    (item: LayoutItem) => renderFoodsWidget(item, state),
    [state],
  );
  const showRegistryError = state.layout.length === 0 && !state.isCustomizeMode;

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <View className="flex-1" onLayout={state.handleContainerLayout}>
        <ScreenView scrollable={state.isCustomizeMode}>
          <InstalledAddonPlacements screenId="foods" />
          <CustomizableScreenLayout
            screenId="foods"
            items={state.layout}
            widgets={state.widgets}
            renderItem={renderWidget}
          />
          <FoodsRegistryError
            visible={showRegistryError}
            message={state.t("customization.registryError")}
          />
        </ScreenView>
      </View>
    </SafeAreaView>
  );
};

export default FoodsScreen;
