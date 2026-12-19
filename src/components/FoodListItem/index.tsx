import React, { useMemo } from "react";
import { Datum } from "@/src/query/hooks/useFoodSearch";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import Image from "../Image";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";
import {
  computeMacroCalorieShares,
  formatCalorieValue,
  formatMacroValue,
  MACRO_BAR_COLORS,
} from "./macroVisuals";

export interface FoodListItemProps {
  food: Datum;
  frequency?: number;
  onPress?: (food: Datum) => void;
  onLongPress?: (food: Datum) => void;
  selectedQuantity?: number;
  onIncrementQuantity?: (food: Datum) => void;
  onDecrementQuantity?: (food: Datum) => void;
  quantityDisplay?: string;
}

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
  }: FoodListItemProps) => {
    const { t, i18n } = useTranslation();
    const { colorScheme } = useColorScheme();
    const { responsiveSize } = useProportionalScale();
    const isSelected = typeof selectedQuantity === "number" && selectedQuantity > 0;

    const isDark = colorScheme === "dark";
    const isRTL = i18n.dir() === "rtl";
    const categoryMeta = getUsdaCategoryInfo(food.categoryId, i18n.language);
    const displayName = localizeFoodDisplayName(food, i18n.language);

    const effectiveFrequency =
      typeof frequency === "number" && frequency > 0
        ? frequency
        : typeof food.historyFrequency === "number" && food.historyFrequency > 0
          ? food.historyFrequency
          : undefined;
    const isHistoryEntry = Boolean(food.fromHistory || effectiveFrequency);

    const shares = useMemo(
      () =>
        computeMacroCalorieShares({
          protein: food.protein,
          carbohydrate: food.carbohydrate,
          fat: food.fat,
        }),
      [food.carbohydrate, food.fat, food.protein],
    );

    const calorieValueText = formatCalorieValue(food.energy);
    const calorieUnitText = t("foods.units.cal");
    const unitG = t("foods.units.g");

    const proteinValueText = `${formatMacroValue(food.protein)} ${unitG}`;
    const carbsValueText = `${formatMacroValue(food.carbohydrate)} ${unitG}`;
    const fatValueText = `${formatMacroValue(food.fat)} ${unitG}`;

    const loggedLabel =
      effectiveFrequency !== undefined
        ? t("foods.preSearch.loggedCount", { count: effectiveFrequency })
        : null;
    const per100gLabel = t("foods.per100gShort");
    const dotSeparator = " · ";

    const thumbSize = responsiveSize(46, { min: 42, max: 54 });
    const categoryIconSize = responsiveSize(22, { min: 20, max: 26 });
    const titleFontSize = responsiveSize(15, { min: 14, max: 17 });
    const titleLineHeight = Math.round(titleFontSize * 1.33);
    const calorieFontSize = responsiveSize(18, { min: 17, max: 21 });

    return (
      <Pressable
        testID={`food-list-item-${food.id}`}
        accessibilityRole="button"
        accessibilityState={isSelected ? { selected: true } : undefined}
        accessibilityLabel={`${displayName}, ${calorieValueText} ${calorieUnitText}`}
        onPress={() => {
          if (onPress) {
            onPress(food);
            return;
          }
          router.push({
            pathname: "/foodDetail",
            params: {
              foodId: food.id,
            },
          });
        }}
        onLongPress={onLongPress ? () => onLongPress(food) : undefined}
        className="w-full px-3 py-1.5"
        style={({ pressed }) => ({
          opacity: pressed ? 0.88 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        })}
      >
        <View
          className={`rounded-2xl border px-3.5 py-3 ${
            isSelected
              ? "border-emerald-500 bg-emerald-50/45 dark:border-emerald-500 dark:bg-emerald-950/30"
              : isHistoryEntry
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
          {/* Chunk 1 (Identity + Context) & Chunk 2 (Hero Calorie Anchor) */}
          <View
            className="flex-row items-start"
            style={{
              gap: responsiveSize(12, { min: 10, max: 14 }),
            }}
          >
            {food.image ? (
              <Image
                source={{ uri: food.image }}
                style={{
                  width: thumbSize,
                  height: thumbSize,
                  borderRadius: 12,
                }}
              />
            ) : (
              <View
                className={`items-center justify-center rounded-xl ${
                  isHistoryEntry
                    ? "bg-emerald-50 dark:bg-emerald-950/60"
                    : "bg-slate-100 dark:bg-zinc-800"
                }`}
                style={{ width: thumbSize, height: thumbSize }}
              >
                <Ionicons
                  name={(categoryMeta.icon as any) || "nutrition-outline"}
                  size={categoryIconSize}
                  color={
                    isHistoryEntry
                      ? isDark
                        ? "#34D399"
                        : "#059669"
                      : isDark
                        ? "#94A3B8"
                        : "#475569"
                  }
                />
              </View>
            )}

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
                {displayName}
              </Text>

              <Text
                numberOfLines={1}
                className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                style={{ textAlign: isRTL ? "right" : "left" }}
              >
                {categoryMeta.name ? (
                  <Text className="text-slate-500 dark:text-slate-400">
                    {categoryMeta.name}
                  </Text>
                ) : null}
                {categoryMeta.name && (loggedLabel || per100gLabel) ? (
                  <Text className="text-slate-400 dark:text-zinc-500">
                    {dotSeparator}
                  </Text>
                ) : null}
                {loggedLabel ? (
                  <Text className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {loggedLabel}
                  </Text>
                ) : (
                  <Text className="text-slate-400 dark:text-slate-500">
                    {per100gLabel}
                  </Text>
                )}
              </Text>
            </View>

            {/* Trailing Focal Calorie Anchor */}
            <View className="shrink-0 items-end justify-center pt-0.5">
              <Text
                className="font-bold tracking-tight text-slate-900 dark:text-white"
                style={{
                  fontSize: calorieFontSize,
                  lineHeight: calorieFontSize + 4,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {calorieValueText}
              </Text>
              <Text className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {calorieUnitText}
              </Text>
            </View>
          </View>

          {/* Chunk 3: Pre-attentive Macro Caloric Proportion Bar + Aligned Tabular Values */}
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

            <View className="mt-2 flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.protein,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.protein")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {proteinValueText}
                </Text>
              </View>

              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.carbs,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.carbs")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {carbsValueText}
                </Text>
              </View>

              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 8,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: MACRO_BAR_COLORS.fat,
                  }}
                />
                <Text className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t("foods.macroShort.fat")}
                </Text>
                <Text
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {fatValueText}
                </Text>
              </View>
            </View>
          </View>

          {isSelected && (onIncrementQuantity || onDecrementQuantity) ? (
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
                {onDecrementQuantity ? (
                  <Pressable
                    testID={`food-qty-dec-${food.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t("home.addMeal.DECREASE_QTY")}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      onDecrementQuantity(food);
                    }}
                    className="h-7 w-7 items-center justify-center rounded-lg border border-emerald-300 bg-white dark:border-emerald-700 dark:bg-zinc-900"
                  >
                    <Ionicons
                      name={selectedQuantity <= 0.5 ? "trash-outline" : "remove"}
                      size={15}
                      color={
                        selectedQuantity <= 0.5
                          ? "#EF4444"
                          : isDark
                            ? "#34D399"
                            : "#059669"
                      }
                    />
                  </Pressable>
                ) : null}

                <Text
                  className="min-w-[28px] text-center text-xs font-bold text-slate-900 dark:text-slate-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {selectedQuantity}
                </Text>

                {onIncrementQuantity ? (
                  <Pressable
                    testID={`food-qty-inc-${food.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t("home.addMeal.INCREASE_QTY")}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      onIncrementQuantity(food);
                    }}
                    className="h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500"
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  },
);

FoodListItem.displayName = "FoodListItem";

export default FoodListItem;
