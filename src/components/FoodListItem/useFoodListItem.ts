import { useCallback, useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useModeTokens } from "@/src/modes/useModeTokens";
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

function useFoodListItemSizes(
  tokens: ReturnType<typeof useModeTokens>,
  responsiveSize: ReturnType<typeof useProportionalScale>["responsiveSize"],
) {
  const cardTokens = tokens.surfaces.itemCard;
  const titleFontSize = responsiveSize(15 * cardTokens.titleFontScale, {
    min: 13,
    max: 21,
  });
  return {
    titleFontSize,
    titleLineHeight: Math.round(titleFontSize * tokens.lineHeightScale),
    calorieFontSize: responsiveSize(18 * cardTokens.calorieFontScale, {
      min: 16,
      max: 24,
    }),
    thumbSize: responsiveSize(46 * cardTokens.thumbScale, {
      min: 38,
      max: 60,
    }),
    categoryIconSize: responsiveSize(22 * cardTokens.thumbScale, {
      min: 18,
      max: 30,
    }),
    rowGap: responsiveSize(cardTokens.rowGap, { min: 6, max: 18 }),
  };
}

export function useFoodListItem(props: FoodListItemProps) {
  const { food, frequency, onPress, onLongPress, favoriteType } = props;
  const { onIncrementQuantity, onDecrementQuantity } = props;
  const { selectedQuantity, quantityDisplay, secondaryAction } = props;
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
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
  const sizes = useFoodListItemSizes(tokens, responsiveSize);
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
    secondaryAction,
    tokens,
    ...sizes,
  };
}

export type FoodListItemViewModel = ReturnType<typeof useFoodListItem>;
