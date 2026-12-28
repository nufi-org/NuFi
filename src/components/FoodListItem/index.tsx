import React, { useCallback, useMemo } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { useProportionalScale } from "@/src/utils/scaling";
import FavoriteToggle from "@/src/components/FavoriteToggle";
import { favoriteInputFromFood, inferFoodItemType, type FavoriteItemType } from "@/src/utils/favorites";
import { buildFoodItemViewModel } from "./foodItemViewModel";
import {
  FoodThumbnail,
  MacroProportionBar,
  QuantityStepper,
} from "./FoodItemParts";

export interface FoodListItemProps {
  food: Datum;
  frequency?: number;
  onPress?: (food: Datum) => void;
  onLongPress?: (food: Datum) => void;
  selectedQuantity?: number;
  onIncrementQuantity?: (food: Datum) => void;
  onDecrementQuantity?: (food: Datum) => void;
  quantityDisplay?: string;
  favoriteType?: FavoriteItemType;
}

const DOT_SEPARATOR = " · ";

const FoodListItem = React.memo(
  ({
    food,
    frequency,
    onPress,
    onLongPress,
    selectedQuantity,
    onIncrementQuantity,
    onDecrementQuantity,
    quantityDisplay,
    favoriteType,
  }: FoodListItemProps) => {
    const { t, i18n } = useTranslation();
    const { colorScheme } = useColorScheme();
    const { responsiveSize } = useProportionalScale();

    const isSelected = typeof selectedQuantity === "number" && selectedQuantity > 0;
    const isDark = colorScheme === "dark";
    const isRTL = i18n.dir() === "rtl";

    const vm = useMemo(
      () =>
        buildFoodItemViewModel({
          food,
          frequency,
          language: i18n.language,
          t,
        }),
      [food, frequency, i18n.language, t],
    );

    const handlePress = useCallback(() => {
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

    const thumbSize = responsiveSize(46, { min: 42, max: 54 });
    const categoryIconSize = responsiveSize(22, { min: 20, max: 26 });
    const titleFontSize = responsiveSize(15, { min: 14, max: 17 });
    const titleLineHeight = Math.round(titleFontSize * 1.33);
    const calorieFontSize = responsiveSize(18, { min: 17, max: 21 });
    const rowGap = responsiveSize(12, { min: 10, max: 14 });

    return (
      <View className="w-full px-3 py-1.5">
        <View
          className={`rounded-2xl border px-3.5 py-3 ${
            isSelected
              ? "border-emerald-500 bg-emerald-50/45 dark:border-emerald-500 dark:bg-emerald-950/30"
              : vm.isHistoryEntry
                ? "border-emerald-200/90 bg-white dark:border-emerald-900/70 dark:bg-zinc-900"
                : "border-slate-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          }`}
          style={{
            direction: isRTL ? "rtl" : "ltr",
            shadowColor: isSelected ? "#10B981" : "#0F172A",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: isDark ? 0.2 : isSelected ? 0.1 : 0.04,
            shadowRadius: isSelected ? 10 : 8,
            elevation: isSelected ? 2 : 1,
          }}
        >
          <View className="flex-row items-start" style={{ gap: 6 }}>
            <Pressable
              testID={`food-list-item-${food.id}`}
              accessibilityRole="button"
              accessibilityState={isSelected ? { selected: true } : undefined}
              accessibilityLabel={vm.accessibilityLabel}
              onPress={handlePress}
              onLongPress={handleLongPress}
              className="min-w-0 flex-1"
              style={({ pressed }) => ({
                opacity: pressed ? 0.88 : 1,
                transform: [{ scale: pressed ? 0.99 : 1 }],
              })}
            >
              <View className="flex-row items-start" style={{ gap: rowGap }}>
                <FoodThumbnail
                  image={food.image}
                  thumbSize={thumbSize}
                  isHistoryEntry={vm.isHistoryEntry}
                  categoryIcon={vm.categoryIcon}
                  categoryIconSize={categoryIconSize}
                  isDark={isDark}
                />

                <View className="min-w-0 flex-1">
                  <Text
                    numberOfLines={2}
                    className="font-semibold text-slate-900 dark:text-slate-50"
                    style={{
                      fontSize: titleFontSize,
                      lineHeight: titleLineHeight,
                      textAlign: isRTL ? "right" : "left",
                    }}
                  >
                    {vm.displayName}
                  </Text>

                  <Text
                    numberOfLines={1}
                    className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                    style={{ textAlign: isRTL ? "right" : "left" }}
                  >
                    {vm.categoryName ? (
                      <Text className="text-slate-500 dark:text-slate-400">
                        {vm.categoryName}
                      </Text>
                    ) : null}
                    {vm.categoryName && (vm.loggedLabel || vm.per100gLabel) ? (
                      <Text className="text-slate-400 dark:text-zinc-500">
                        {DOT_SEPARATOR}
                      </Text>
                    ) : null}
                    {vm.loggedLabel ? (
                      <Text className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {vm.loggedLabel}
                      </Text>
                    ) : (
                      <Text className="text-slate-400 dark:text-slate-500">
                        {vm.per100gLabel}
                      </Text>
                    )}
                  </Text>
                </View>

                <View className="shrink-0 items-end justify-center pt-0.5">
                  <Text
                    className="font-bold tracking-tight text-slate-900 dark:text-white"
                    style={{
                      fontSize: calorieFontSize,
                      lineHeight: calorieFontSize + 4,
                      fontVariant: ["tabular-nums"],
                      writingDirection: "ltr",
                    }}
                  >
                    {vm.calorieValueText}
                  </Text>
                  <Text className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {vm.calorieUnitText}
                  </Text>
                </View>
              </View>
            </Pressable>

            <FavoriteToggle
              food={{
                ...favoriteInputFromFood(food, vm.displayName),
                itemType: favoriteType ?? inferFoodItemType(food),
              }}
              compact
            />
          </View>

          <MacroProportionBar shares={vm.shares} macroItems={vm.macroItems} />

          {isSelected && (handleIncrement || handleDecrement) ? (
            <QuantityStepper
              foodId={food.id}
              selectedQuantity={selectedQuantity}
              quantityDisplay={quantityDisplay}
              isDark={isDark}
              isRTL={isRTL}
              onIncrement={handleIncrement}
              onDecrement={handleDecrement}
            />
          ) : null}
        </View>
      </View>
    );
  },
);

FoodListItem.displayName = "FoodListItem";

export default FoodListItem;
