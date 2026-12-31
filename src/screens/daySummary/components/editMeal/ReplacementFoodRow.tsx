import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { computeScaledMacroAmount } from "@/src/utils/portionQuantity";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { formatCaloriesWithUnit } from "./formatting";

const resolveCategoryLabel = (food: Datum, isRTL: boolean): string | undefined =>
  isRTL
    ? food.category_ar || food.category
    : food.category || food.category_ar;

export const ReplacementFoodRow: React.FC<{
  food: Datum;
  effectiveQty: number;
  language: string;
  isRTL: boolean;
  t: EditMealItemDraftController["t"];
  onSelect: (food: Datum) => void;
  minHeight?: number;
}> = ({ food, effectiveQty, language, isRTL, t, onSelect, minHeight = 44 }) => {
  const displayTitle = localizeFoodDisplayName(food, language);
  const categoryLabel = resolveCategoryLabel(food, isRTL);
  const optionCalories = Math.round(
    computeScaledMacroAmount(food.energy, effectiveQty),
  );

  return (
    <Pressable
      testID={`edit-meal-replace-option-${food.id}`}
      accessibilityRole="button"
      onPress={() => onSelect(food)}
      style={{ minHeight, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8 }}
      className="flex-row items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 active:opacity-80 dark:border-gray-700 dark:bg-gray-800/80"
    >
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={1}
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-sm font-bold text-gray-900 dark:text-white"
        >
          {displayTitle}
        </Text>
        {!!categoryLabel && (
          <Text
            numberOfLines={1}
            style={{ textAlign: isRTL ? "right" : "left" }}
            className="text-[11px] text-gray-500 dark:text-gray-400"
          >
            {categoryLabel}
          </Text>
        )}
        <Text
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="mt-0.5 text-[11px] text-gray-600 dark:text-gray-300"
        >
          {t("daySummary.macrosLine", {
            protein: Math.round(
              computeScaledMacroAmount(food.protein, effectiveQty),
            ),
            carbs: Math.round(
              computeScaledMacroAmount(food.carbohydrate, effectiveQty),
            ),
            fat: Math.round(computeScaledMacroAmount(food.fat, effectiveQty)),
          })}
        </Text>
      </View>
      <View className="shrink-0 items-end">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-emerald-700 dark:text-emerald-400"
        >
          {formatCaloriesWithUnit(optionCalories, t)}
        </Text>
      </View>
    </Pressable>
  );
};
