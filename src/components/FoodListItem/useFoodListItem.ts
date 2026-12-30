import { useCallback, useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  favoriteInputFromFood,
  inferFoodItemType,
} from "@/src/utils/favorites";
import type { FoodListItemProps } from "./types";
import { buildFoodItemViewModel } from "./foodItemViewModel";
import {
  recordFoodSelection,
  resolveFoodVisualAsset,
} from "@/src/utils/foodVisuals";

function useFavoriteFoodInput(
  food: FoodListItemProps["food"],
  displayName: string,
  favoriteType: FoodListItemProps["favoriteType"],
) {
  return useMemo(
    () => ({
      ...favoriteInputFromFood(food, displayName),
      itemType: favoriteType ?? inferFoodItemType(food),
    }),
    [favoriteType, food, displayName],
  );
}

export function useFoodListItem(props: FoodListItemProps) {
  const { food, frequency, onPress, onLongPress, favoriteType } = props;
  const { onIncrementQuantity, onDecrementQuantity } = props;
  const { selectedQuantity, quantityDisplay } = props;
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const isSelected = typeof selectedQuantity === "number" && selectedQuantity > 0;
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const vm = useMemo(
    () =>
      buildFoodItemViewModel({ food, frequency, language: i18n.language, t }),
    [food, frequency, i18n.language, t],
  );
  const visual = useMemo(
    () => resolveFoodVisualAsset(food, { isDark }),
    [food, isDark],
  );
  const handlePress = useCallback(() => {
    recordFoodSelection(food);
    if (onPress) {
      onPress(food);
      return;
    }
    router.push({ pathname: "/foodDetail", params: { foodId: food.id } });
  }, [food, onPress]);
  const handleLongPress = useMemo(
    () => (onLongPress ? () => onLongPress(food) : undefined),
    [food, onLongPress],
  );
  const handleIncrement = useMemo(
    () => (onIncrementQuantity ? () => onIncrementQuantity(food) : undefined),
    [food, onIncrementQuantity],
  );
  const handleDecrement = useMemo(
    () => (onDecrementQuantity ? () => onDecrementQuantity(food) : undefined),
    [food, onDecrementQuantity],
  );
  const titleFontSize = responsiveSize(15, { min: 14, max: 17 });
  const calorieFontSize = responsiveSize(18, { min: 17, max: 21 });
  const favoriteFood = useFavoriteFoodInput(food, vm.displayName, favoriteType);
  return {
    food,
    vm,
    visual,
    isSelected,
    isDark,
    isRTL,
    selectedQuantity,
    quantityDisplay,
    handlePress,
    handleLongPress,
    handleIncrement,
    handleDecrement,
    favoriteFood,
    thumbSize: responsiveSize(46, { min: 42, max: 54 }),
    categoryIconSize: responsiveSize(22, { min: 20, max: 26 }),
    titleFontSize,
    titleLineHeight: Math.round(titleFontSize * 1.33),
    calorieFontSize,
    rowGap: responsiveSize(12, { min: 10, max: 14 }),
  };
}

export type FoodListItemViewModel = ReturnType<typeof useFoodListItem>;
