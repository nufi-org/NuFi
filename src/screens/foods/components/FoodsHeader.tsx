import { memo } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import SearchBar from "@/src/components/SearchBar";
import CustomBuilderEntry from "@/src/components/CustomBuilderEntry";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";

type FoodsHeaderProps = {
  value: string;
  onChangeText: (text: string) => void;
  categories: FoodCategoryFilterOption[];
  excludedCategoryIds: number[];
  onToggleCategory: (categoryId: number) => void;
  onSelectAllCategories: () => void;
  onClearAllCategories: () => void;
  disabled: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
};

const FoodsHeaderComponent = ({
  value,
  onChangeText,
  categories,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAllCategories,
  onClearAllCategories,
  disabled,
  onLayout,
}: FoodsHeaderProps) => (
  <View onLayout={onLayout}>
    <SearchBar
      value={value}
      onChangeText={onChangeText}
      categories={categories}
      excludedCategoryIds={excludedCategoryIds}
      onToggleCategory={onToggleCategory}
      onSelectAllCategories={onSelectAllCategories}
      onClearAllCategories={onClearAllCategories}
      disabled={disabled}
      // Keep manual-search fallback on this screen and focus the search input
      showVoiceButton
      focusSearchOnVoiceManual
    />
    <CustomBuilderEntry />
  </View>
);

export const FoodsHeader = memo(FoodsHeaderComponent);
FoodsHeader.displayName = "FoodsHeader";
