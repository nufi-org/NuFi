import React from "react";
import { Pressable, Text, View } from "react-native";
import FavoriteToggle from "@/src/components/FavoriteToggle";
import {
  FoodThumbnail,
  MacroProportionBar,
  QuantityStepper,
} from "./FoodItemParts";
import {
  resolveFoodCardClass,
  resolveFoodCardStyle,
} from "./styles";
import type { FoodItemViewModel } from "./foodItemViewModel";
import type { FoodListItemViewModel } from "./useFoodListItem";

const DOT_SEPARATOR = " · ";

interface FoodListItemCardProps {
  view: FoodListItemViewModel;
}

export const FoodListItemCard = ({ view }: FoodListItemCardProps) => {
  const { vm, isSelected, isDark, isRTL } = view;
  const cardClass = resolveFoodCardClass({
    isSelected,
    isHistoryEntry: vm.isHistoryEntry,
  });
  const cardStyle = resolveFoodCardStyle({ isSelected, isDark, isRTL });
  return (
    <View className="w-full px-3 py-1.5">
      <View
        className={`rounded-2xl border px-3.5 py-3 ${cardClass}`}
        style={cardStyle}
      >
        <View className="flex-row items-start" style={{ gap: 6 }}>
          <FoodListItemMainButton view={view} />
          <FavoriteToggle food={view.favoriteFood} compact />
        </View>
        <MacroProportionBar shares={vm.shares} macroItems={vm.macroItems} />
        <FoodListItemQuantityStepper view={view} />
      </View>
    </View>
  );
};

const FoodListItemMainButton = ({ view }: FoodListItemCardProps) => {
  const { food, vm, isSelected, isDark, handlePress, handleLongPress } =
    view;
  return (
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
      <View className="flex-row items-start" style={{ gap: view.rowGap }}>
        <FoodThumbnail
          image={food.image}
          thumbSize={view.thumbSize}
          isHistoryEntry={vm.isHistoryEntry}
          categoryIcon={vm.categoryIcon}
          categoryIconSize={view.categoryIconSize}
          isDark={isDark}
          visualSource={view.visual.source ?? undefined}
          visualTier={view.visual.tier}
        />
        <FoodListItemInfo view={view} />
        <FoodListItemCalorieColumn view={view} />
      </View>
    </Pressable>
  );
};

const FoodListItemInfo = ({ view }: FoodListItemCardProps) => {
  const { vm, isRTL, titleFontSize, titleLineHeight } = view;
  const textAlign = isRTL ? "right" : "left";
  return (
    <View className="min-w-0 flex-1">
      <Text
        numberOfLines={2}
        className="font-semibold text-slate-900 dark:text-slate-50"
        style={{
          fontSize: titleFontSize,
          lineHeight: titleLineHeight,
          textAlign,
        }}
      >
        {vm.displayName}
      </Text>
      <FoodListItemMetaLine vm={vm} textAlign={textAlign} />
    </View>
  );
};

const FoodListItemMetaLine = ({
  vm,
  textAlign,
}: {
  vm: FoodItemViewModel;
  textAlign: "left" | "right";
}) => {
  const showSeparator = Boolean(vm.categoryName) &&
    Boolean(vm.loggedLabel || vm.per100gLabel);
  return (
    <Text
      numberOfLines={1}
      className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400"
      style={{ textAlign }}
    >
      {vm.categoryName ? (
        <Text className="text-slate-500 dark:text-slate-400">
          {vm.categoryName}
        </Text>
      ) : null}
      {showSeparator ? (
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
  );
};

const FoodListItemCalorieColumn = ({ view }: FoodListItemCardProps) => {
  const { vm, calorieFontSize } = view;
  return (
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
  );
};

const FoodListItemQuantityStepper = ({ view }: FoodListItemCardProps) => {
  const {
    food,
    isSelected,
    isDark,
    isRTL,
    selectedQuantity,
    quantityDisplay,
    handleIncrement,
    handleDecrement,
  } = view;
  if (!isSelected) return null;
  if (typeof selectedQuantity !== "number") return null;
  if (!handleIncrement && !handleDecrement) return null;
  return (
    <QuantityStepper
      foodId={food.id}
      selectedQuantity={selectedQuantity}
      quantityDisplay={quantityDisplay}
      isDark={isDark}
      isRTL={isRTL}
      onIncrement={handleIncrement}
      onDecrement={handleDecrement}
    />
  );
};
