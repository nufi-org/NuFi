import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import FavoriteToggle from "@/src/components/FavoriteToggle";
import { orderItems } from "@/src/modes/ordering";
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
  const { vm, isSelected, isDark, isRTL, tokens } = view;
  const cardClass = resolveFoodCardClass({
    isSelected,
    isHistoryEntry: vm.isHistoryEntry,
  });
  const cardStyle = resolveFoodCardStyle({ isSelected, isDark, isRTL });
  const cardTokens = tokens.surfaces.itemCard;
  const actionNodes: Record<string, React.ReactNode> = {
    secondary: <FoodListItemSecondaryAction key="secondary" view={view} />,
    favorite: (
      <FavoriteToggle key="favorite" food={view.favoriteFood} compact />
    ),
  };
  const actionOrder = orderItems(tokens.context.actionPriority, [
    "secondary",
    "favorite",
  ] as const);
  const cardNodes: Record<string, React.ReactNode> = {
    primary: (
      <View
        key="primary"
        testID="food-card-primary"
        className="flex-row items-start"
        style={{ gap: cardTokens.macroGap }}
      >
        <FoodListItemMainButton view={view} />
        {actionOrder.map((actionId) => actionNodes[actionId] ?? null)}
      </View>
    ),
    macro: tokens.showMacros ? (
      <View key="macro" testID="food-card-macro">
        <MacroProportionBar
          shares={vm.shares}
          macroItems={vm.macroItems}
          macroGap={cardTokens.macroGap}
        />
      </View>
    ) : null,
    stepper: (
      <View key="stepper" testID="food-card-stepper">
        <FoodListItemQuantityStepper view={view} />
      </View>
    ),
  };
  const cardOrder = orderItems(tokens.context.cardOrder, [
    "primary",
    "macro",
    "stepper",
  ] as const);
  return (
    <View
      className="w-full"
      style={{
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.xs,
      }}
    >
      <View
        className={`rounded-2xl border ${cardClass}`}
        style={{
          ...cardStyle,
          paddingHorizontal: cardTokens.cardPaddingInline,
          paddingVertical: cardTokens.cardPaddingBlock,
        }}
      >
        {cardOrder.map((cardId) => cardNodes[cardId] ?? null)}
      </View>
    </View>
  );
};

const FoodListItemSecondaryAction = ({ view }: FoodListItemCardProps) => {
  const { secondaryAction, tokens, isDark } = view;
  if (!secondaryAction) return null;
  const size = Math.max(36, tokens.targetSize);
  return (
    <Pressable
      testID={secondaryAction.testID}
      accessibilityRole="button"
      accessibilityLabel={secondaryAction.label}
      onPress={secondaryAction.onPress}
      className="items-center justify-center rounded-xl border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-800"
      style={{ width: size, height: size, marginStart: tokens.spacing.xs }}
    >
      <Ionicons
        name={secondaryAction.icon}
        size={Math.round(size * 0.46)}
        color={isDark ? "#A7F3D0" : "#047857"}
      />
    </Pressable>
  );
};

const FoodListItemMainButton = ({ view }: FoodListItemCardProps) => {
  const { food, vm, isSelected, isDark, tokens, handlePress, handleLongPress } =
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
        transform:
          pressed && !tokens.reducedMotion
            ? [{ scale: 0.99 }]
            : [{ scale: 1 }],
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
  const { vm, isRTL, titleFontSize, titleLineHeight, tokens } = view;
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
      {tokens.showSecondaryInfo ? (
        <FoodListItemMetaLine vm={vm} textAlign={textAlign} />
      ) : null}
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
    tokens,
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
      stepperSize={tokens.surfaces.itemCard.stepperSize}
      onIncrement={handleIncrement}
      onDecrement={handleDecrement}
    />
  );
};
