import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import Image from "../Image";
import { MACRO_BAR_COLORS, type MacroCalorieShares } from "./macroVisuals";
import type { FoodMacroItemModel } from "./foodItemViewModel";

export const FoodThumbnail = ({
  image,
  thumbSize,
  isHistoryEntry,
  categoryIcon,
  categoryIconSize,
  isDark,
  visualSource,
  visualTier,
}: {
  image?: string;
  thumbSize: number;
  isHistoryEntry: boolean;
  categoryIcon: string;
  categoryIconSize: number;
  isDark: boolean;
  visualSource?: React.ComponentProps<typeof Image>["source"];
  visualTier?: string;
}) => {
  if (visualSource) {
    return (
      <Image
        testID={visualTier ? `food-visual-${visualTier}` : undefined}
        source={visualSource}
        style={{ width: thumbSize, height: thumbSize, borderRadius: 12 }}
      />
    );
  }
  if (image) {
    return (
      <Image
        source={{ uri: image }}
        style={{ width: thumbSize, height: thumbSize, borderRadius: 12 }}
      />
    );
  }
  const iconColor = isHistoryEntry
    ? isDark
      ? "#34D399"
      : "#059669"
    : isDark
      ? "#94A3B8"
      : "#475569";

  return (
    <View
      className={`items-center justify-center rounded-xl ${
        isHistoryEntry
          ? "bg-emerald-50 dark:bg-emerald-950/60"
          : "bg-slate-100 dark:bg-zinc-800"
      }`}
      style={{ width: thumbSize, height: thumbSize }}
    >
      <Ionicons
        name={categoryIcon as keyof typeof Ionicons.glyphMap}
        size={categoryIconSize}
        color={iconColor}
      />
    </View>
  );
};

export const MacroProportionBar = ({
  shares,
  macroItems,
  macroGap = 6,
}: {
  shares: MacroCalorieShares;
  macroItems: FoodMacroItemModel[];
  macroGap?: number;
}) => (
  <View className="mt-3">
    <View
      className="w-full flex-row overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800"
      style={{ height: 4 }}
    >
      {shares.hasMacros ? (
        <>
          {shares.proteinPct > 0 ? (
            <View
              style={{
                width: `${shares.proteinPct}%`,
                height: 4,
                backgroundColor: MACRO_BAR_COLORS.protein,
              }}
            />
          ) : null}
          {shares.carbsPct > 0 ? (
            <View
              style={{
                width: `${shares.carbsPct}%`,
                height: 4,
                backgroundColor: MACRO_BAR_COLORS.carbs,
              }}
            />
          ) : null}
          {shares.fatPct > 0 ? (
            <View
              style={{
                width: `${shares.fatPct}%`,
                height: 4,
                backgroundColor: MACRO_BAR_COLORS.fat,
              }}
            />
          ) : null}
        </>
      ) : null}
    </View>

    <View
      className="mt-2 flex-row items-center justify-between"
      style={{ gap: macroGap }}
    >
      {macroItems.map((macro) => (
        <View key={macro.id} className="flex-row items-center gap-1.5">
          <View
            style={{
              width: 8,
              height: 3,
              borderRadius: 2,
              backgroundColor: macro.color,
            }}
          />
          <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {macro.label}
          </Text>
          <Text
            className="text-xs font-semibold text-slate-800 dark:text-slate-100"
            style={{ fontVariant: ["tabular-nums"], writingDirection: "ltr" }}
          >
            {macro.valueText}
          </Text>
        </View>
      ))}
    </View>
  </View>
);

function createStopPropagationPressHandler(handler: () => void) {
  return (event: { stopPropagation?: () => void }) => {
    event.stopPropagation?.();
    handler();
  };
}

function resolveDecrementColor(selectedQuantity: number, isDark: boolean): string {
  if (selectedQuantity <= 0.5) return "#EF4444";
  return isDark ? "#34D399" : "#059669";
}

export const QuantityStepper = ({
  foodId,
  selectedQuantity,
  quantityDisplay,
  isDark,
  isRTL,
  stepperSize = 28,
  onIncrement,
  onDecrement,
}: {
  foodId: string;
  selectedQuantity: number;
  quantityDisplay?: string;
  isDark: boolean;
  isRTL: boolean;
  stepperSize?: number;
  onIncrement?: () => void;
  onDecrement?: () => void;
}) => {
  const { t } = useTranslation();
  const iconSize = Math.max(14, Math.round(stepperSize * 0.55));

  return (
    <View
      className="mt-2.5 flex-row items-center justify-between border-t border-emerald-200/70 pt-2.5 dark:border-emerald-800/60"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      <View className="flex-row items-center gap-1.5">
        <Ionicons
          name="checkmark-circle"
          size={16}
          color={isDark ? "#34D399" : "#059669"}
        />
        <Text
          className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {quantityDisplay ?? String(selectedQuantity)}
        </Text>
      </View>

      <View className="flex-row items-center gap-2">
        {onDecrement ? (
          <Pressable
            testID={`food-qty-dec-${foodId}`}
            accessibilityRole="button"
            accessibilityLabel={t("home.addMeal.DECREASE_QTY")}
            onPress={createStopPropagationPressHandler(onDecrement)}
            className="items-center justify-center rounded-lg border border-emerald-300 bg-white dark:border-emerald-700 dark:bg-zinc-900"
            style={{ width: stepperSize, height: stepperSize }}
          >
            <Ionicons
              name={selectedQuantity <= 0.5 ? "trash-outline" : "remove"}
              size={iconSize}
              color={resolveDecrementColor(selectedQuantity, isDark)}
            />
          </Pressable>
        ) : null}

        <Text
          className="min-w-[28px] text-center text-xs font-bold text-slate-900 dark:text-slate-100"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {selectedQuantity}
        </Text>

        {onIncrement ? (
          <Pressable
            testID={`food-qty-inc-${foodId}`}
            accessibilityRole="button"
            accessibilityLabel={t("home.addMeal.INCREASE_QTY")}
            onPress={createStopPropagationPressHandler(onIncrement)}
            className="items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500"
            style={{ width: stepperSize, height: stepperSize }}
          >
            <Ionicons name="add" size={iconSize} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};
