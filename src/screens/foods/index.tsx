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

const FoodsScreen = () => {
  const {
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
  } = useFoodsScreenState();

  const renderWidget = (item: LayoutItem) => {
    const descriptor = widgets.find((widget) => widget.id === item.widgetId);
    if (descriptor?.integration?.component === "foods.search") {
      return (
        <FoodsHeader
          value={searchTerm}
          onChangeText={setSearchTerm}
          categories={categories}
          excludedCategoryIds={excludedCategoryIds}
          onToggleCategory={handleToggleCategory}
          onSelectAllCategories={handleSelectAllCategories}
          onClearAllCategories={handleClearAllCategories}
          disabled={isCustomizeMode}
          onLayout={handleSearchBarLayout}
        />
      );
    }
    if (descriptor?.integration?.component === "foods.results") {
      return (
        <FoodsListSection
          flashListRef={flashListRef}
          data={listData}
          height={resultsHeight}
          isRTL={isRTL}
          isPreSearchMode={isPreSearchMode}
          isError={isError}
          isLoading={isLoading}
          allCategoriesHidden={allCategoriesHidden}
          onEndReached={handleEndReached}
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
          handleHideWidget(item.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-white dark:bg-black"
    >
      <View className="flex-1" onLayout={handleContainerLayout}>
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
