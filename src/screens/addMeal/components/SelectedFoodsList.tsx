import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInUp } from "react-native-reanimated";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import Image from "@/src/components/Image";
import {
  formatCalorieValue,
  formatMacroValue,
  MACRO_BAR_COLORS,
} from "@/src/components/FoodListItem/macroVisuals";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  computeSelectedMealTotals,
  formatQuantityValue,
  type MealTimeMeta,
  type SelectedMealFood,
} from "../selectionUtils";

interface SelectedFoodsListProps {
  selectedItems: SelectedMealFood[];
  mealMeta: MealTimeMeta;
  mealLabelOverride?: string;
  shortLabelOverride?: string;
  dateLabel: string;
  isSaving?: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
  onRemoveFood: (foodId: string) => void;
  onClearAll: () => void;
  onSave: () => void;
}

export const SelectedFoodsList = ({
  selectedItems,
  mealMeta,
  mealLabelOverride,
  shortLabelOverride,
  dateLabel,
  isSaving = false,
  onIncrementQuantity,
  onDecrementQuantity,
  onRemoveFood,
  onClearAll,
  onSave,
}: SelectedFoodsListProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);

  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";

  const totals = useMemo(
    () => computeSelectedMealTotals(selectedItems),
    [selectedItems],
  );

  const effectiveModalOpen = isSummaryOpen && selectedItems.length > 0;

  if (selectedItems.length === 0) {
    return null;
  }

  const mealLabelEmoji = mealLabelOverride ?? t(mealMeta.mealEmojiNameKey);
  const mealShortName = shortLabelOverride ?? t(mealMeta.shortNameKey);
  const countLabel =
    totals.count === 1
      ? t("home.addMeal.ITEM_COUNT_ONE", { count: totals.count })
      : t("home.addMeal.ITEM_COUNT_OTHER", { count: totals.count });

  const miniThumbSize = responsiveSize(28, { min: 26, max: 34 });
  const quickSaveSize = responsiveSize(46, { min: 44, max: 54 });
  const calUnit = t("foods.units.cal");
  const gUnit = t("foods.units.g");
  const pillSummaryText = `${countLabel} · ${totals.totalCalories} ${calUnit}`;
  const totalMetaText = `${t("home.addMeal.TOTAL_LABEL")} · ${totals.totalGrams} ${gUnit}`;
  const totalCaloriesText = `${totals.totalCalories} ${calUnit}`;
  const totalProteinText = `${formatMacroValue(totals.totalProtein)} ${gUnit}`;
  const totalCarbsText = `${formatMacroValue(totals.totalCarbs)} ${gUnit}`;
  const totalFatText = `${formatMacroValue(totals.totalFat)} ${gUnit}`;

  return (
    <>
      {/* Compact floating summary button + quick save action */}
      <Animated.View
        entering={FadeInUp.duration(220)}
        pointerEvents="box-none"
        style={{
          position: "absolute",
          bottom: 12,
          left: 12,
          right: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          direction: isRTL ? "rtl" : "ltr",
        }}
      >
        <Pressable
          testID="add-meal-summary-btn"
          accessibilityRole="button"
          accessibilityLabel={t("home.addMeal.SUMMARY_TITLE", {
            meal: mealShortName,
          })}
          onPress={() => setIsSummaryOpen(true)}
          className="flex-row items-center gap-2.5 rounded-full border border-slate-200/90 bg-white/95 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900/95"
          style={{
            flexShrink: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            shadowColor: "#0F172A",
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: isDark ? 0.45 : 0.16,
            shadowRadius: 14,
            elevation: 8,
            ...(Platform.OS === "web"
              ? ({ backdropFilter: "blur(10px)" } as object)
              : {}),
          }}
        >
          {/* Stacked mini thumbnails echoing the original SelectedFoodsList */}
          <View className="flex-row items-center">
            {selectedItems.slice(0, 3).map((entry, idx) => (
              <View
                key={entry.food.id}
                className="overflow-hidden rounded-full border-2 border-white bg-emerald-100 dark:border-zinc-900 dark:bg-emerald-950"
                style={{
                  width: miniThumbSize,
                  height: miniThumbSize,
                  marginStart: idx === 0 ? 0 : -10,
                  zIndex: 10 - idx,
                }}
              >
                {entry.food.image ? (
                  <Image
                    source={{ uri: entry.food.image }}
                    style={{ width: miniThumbSize, height: miniThumbSize }}
                  />
                ) : (
                  <View className="flex-1 items-center justify-center">
                    <Ionicons
                      name="nutrition"
                      size={14}
                      color={isDark ? "#34D399" : "#059669"}
                    />
                  </View>
                )}
              </View>
            ))}
          </View>

          <View className="min-w-0 shrink">
            <View className="flex-row items-center gap-1.5">
              <Text
                numberOfLines={1}
                className="text-xs font-bold text-slate-900 dark:text-slate-50"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {pillSummaryText}
              </Text>
              <Ionicons
                name="chevron-up"
                size={14}
                color={isDark ? "#94A3B8" : "#64748B"}
              />
            </View>
            <Text
              numberOfLines={1}
              className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
              style={{ textAlign: isRTL ? "right" : "left" }}
            >
              {t("home.addMeal.ADDING_TO_MEAL", { meal: mealLabelEmoji })}
            </Text>
          </View>
        </Pressable>

        <Pressable
          testID="add-meal-quick-save-btn"
          accessibilityRole="button"
          accessibilityLabel={t("home.addMeal.SAVE_TO_MEAL", {
            meal: mealShortName,
          })}
          disabled={isSaving}
          onPress={onSave}
          className={`items-center justify-center rounded-full ${mealMeta.saveButtonClass}`}
          style={{
            width: quickSaveSize,
            height: quickSaveSize,
            flexShrink: 0,
            shadowColor: "#0F172A",
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: isDark ? 0.45 : 0.2,
            shadowRadius: 12,
            elevation: 8,
            opacity: isSaving ? 0.7 : 1,
          }}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="checkmark" size={24} color="#FFFFFF" />
          )}
        </Pressable>
      </Animated.View>

      {/* Expandable Selected Foods & Quantities Modal */}
      <Modal
        visible={effectiveModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsSummaryOpen(false)}
      >
        <View
          testID="add-meal-summary-modal"
          className="flex-1 justify-end bg-black/45"
        >
          <Pressable
            className="flex-1"
            onPress={() => setIsSummaryOpen(false)}
            accessibilityLabel={t("home.addMeal.CLOSE_SUMMARY")}
          />

          <View
            className="max-h-[84%] rounded-t-3xl bg-white pb-6 pt-3 dark:bg-zinc-900"
            style={{ direction: isRTL ? "rtl" : "ltr" }}
          >
            {/* Sheet grab handle */}
            <View className="mb-3 items-center">
              <View className="h-1 w-10 rounded-full bg-slate-300 dark:bg-zinc-700" />
            </View>

            {/* Sheet Header with clear meal & date target */}
            <View className="flex-row items-start justify-between border-b border-slate-200/80 px-4 pb-3 dark:border-zinc-800">
              <View className="min-w-0 flex-1">
                <Text
                  className="text-base font-bold text-slate-900 dark:text-slate-50"
                  style={{ textAlign: isRTL ? "right" : "left" }}
                >
                  {t("home.addMeal.SUMMARY_TITLE", { meal: mealLabelEmoji })}
                </Text>
                <Text
                  className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400"
                  style={{ textAlign: isRTL ? "right" : "left" }}
                >
                  {t("home.addMeal.SUMMARY_SUBTITLE", {
                    meal: mealShortName,
                    date: dateLabel,
                  })}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("home.addMeal.CLOSE_SUMMARY")}
                hitSlop={6}
                onPress={() => setIsSummaryOpen(false)}
                className="ms-2 h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800"
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={isDark ? "#E2E8F0" : "#334155"}
                />
              </Pressable>
            </View>

            {/* Selected Items with live quantity steppers */}
            <ScrollView
              className="px-4"
              contentContainerStyle={{ gap: 10, paddingTop: 12, paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
            >
              {selectedItems.map(({ food, quantity }) => {
                const name = localizeFoodDisplayName(food, i18n.language);
                const scaledCal = formatCalorieValue(
                  (Number(food.energy) || 0) * quantity,
                );
                const scaledProtein = formatMacroValue(
                  (Number(food.protein) || 0) * quantity,
                );
                const scaledCarbs = formatMacroValue(
                  (Number(food.carbohydrate) || 0) * quantity,
                );
                const scaledFat = formatMacroValue(
                  (Number(food.fat) || 0) * quantity,
                );
                const grams = Math.round(quantity * 100);
                const qtyFormatted = formatQuantityValue(quantity);
                const itemMacroLine = `${scaledCal} ${calUnit} · ${t("foods.macroShort.protein")} ${scaledProtein}${gUnit} · ${t("foods.macroShort.carbs")} ${scaledCarbs}${gUnit} · ${t("foods.macroShort.fat")} ${scaledFat}${gUnit}`;

                return (
                  <View
                    key={food.id}
                    testID={`selected-meal-item-${food.id}`}
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-800/60"
                  >
                    <View className="flex-row items-center gap-3">
                      {food.image ? (
                        <Image
                          source={{ uri: food.image }}
                          style={{ width: 44, height: 44, borderRadius: 10 }}
                        />
                      ) : (
                        <View className="h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60">
                          <Ionicons
                            name="nutrition"
                            size={20}
                            color={isDark ? "#34D399" : "#059669"}
                          />
                        </View>
                      )}

                      <View className="min-w-0 flex-1">
                        <Text
                          numberOfLines={2}
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                          style={{ textAlign: isRTL ? "right" : "left" }}
                        >
                          {name}
                        </Text>
                        <Text
                          className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
                          style={{
                            textAlign: isRTL ? "right" : "left",
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {itemMacroLine}
                        </Text>
                      </View>

                      <Pressable
                        testID={`selected-meal-remove-${food.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={t("home.addMeal.REMOVE_ITEM")}
                        hitSlop={6}
                        onPress={() => onRemoveFood(food.id)}
                        className="h-8 w-8 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/50"
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color={isDark ? "#F87171" : "#DC2626"}
                        />
                      </Pressable>
                    </View>

                    {/* Quantity Stepper Row */}
                    <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-200/70 pt-2.5 dark:border-zinc-700/70">
                      <Text
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("home.addMeal.SERVING_MULTIPLIER", {
                          qty: qtyFormatted,
                          grams,
                        })}
                      </Text>

                      <View className="flex-row items-center gap-2">
                        <Pressable
                          testID={`summary-qty-dec-${food.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={t("home.addMeal.DECREASE_QTY")}
                          onPress={() => onDecrementQuantity(food.id)}
                          className="h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
                        >
                          <Ionicons
                            name="remove"
                            size={16}
                            color={isDark ? "#E2E8F0" : "#334155"}
                          />
                        </Pressable>

                        <Text
                          className="min-w-[32px] text-center text-sm font-bold text-slate-900 dark:text-slate-50"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {qtyFormatted}
                        </Text>

                        <Pressable
                          testID={`summary-qty-inc-${food.id}`}
                          accessibilityRole="button"
                          accessibilityLabel={t("home.addMeal.INCREASE_QTY")}
                          onPress={() => onIncrementQuantity(food.id)}
                          className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500"
                        >
                          <Ionicons name="add" size={18} color="#FFFFFF" />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}

              <Text
                className="pt-1 text-center text-[11px] text-slate-400 dark:text-slate-500"
              >
                {t("home.addMeal.LONG_PRESS_TIP")}
              </Text>
            </ScrollView>

            {/* Totals Footer + Actions */}
            <View className="border-t border-slate-200/80 px-4 pt-3 dark:border-zinc-800">
              <View className="mb-3 flex-row items-center justify-between">
                <View>
                  <Text
                    className="text-xs font-medium text-slate-500 dark:text-slate-400"
                    style={{ textAlign: isRTL ? "right" : "left" }}
                  >
                    {totalMetaText}
                  </Text>
                  <Text
                    className="text-lg font-extrabold text-slate-900 dark:text-white"
                    style={{
                      textAlign: isRTL ? "right" : "left",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {totalCaloriesText}
                  </Text>
                </View>

                <View className="flex-row items-center gap-3">
                  <View className="items-center">
                    <Text
                      className="text-[11px] font-medium"
                      style={{ color: MACRO_BAR_COLORS.protein }}
                    >
                      {t("foods.macroShort.protein")}
                    </Text>
                    <Text
                      className="text-xs font-bold text-slate-800 dark:text-slate-100"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {totalProteinText}
                    </Text>
                  </View>
                  <View className="items-center">
                    <Text
                      className="text-[11px] font-medium"
                      style={{ color: MACRO_BAR_COLORS.carbs }}
                    >
                      {t("foods.macroShort.carbs")}
                    </Text>
                    <Text
                      className="text-xs font-bold text-slate-800 dark:text-slate-100"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {totalCarbsText}
                    </Text>
                  </View>
                  <View className="items-center">
                    <Text
                      className="text-[11px] font-medium"
                      style={{ color: MACRO_BAR_COLORS.fat }}
                    >
                      {t("foods.macroShort.fat")}
                    </Text>
                    <Text
                      className="text-xs font-bold text-slate-800 dark:text-slate-100"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {totalFatText}
                    </Text>
                  </View>
                </View>
              </View>

              <View className="flex-row items-center gap-2.5">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onClearAll();
                    setIsSummaryOpen(false);
                  }}
                  className="items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <Text className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    {t("home.addMeal.CLEAR_ALL")}
                  </Text>
                </Pressable>

                <Pressable
                  testID="add-meal-modal-save-btn"
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={() => {
                    setIsSummaryOpen(false);
                    onSave();
                  }}
                  className={`flex-1 flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3.5 ${mealMeta.saveButtonClass}`}
                  style={{ opacity: isSaving ? 0.7 : 1 }}
                >
                  {isSaving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="checkmark-circle" size={19} color="#FFFFFF" />
                  )}
                  <Text className="text-sm font-bold text-white">
                    {t("home.addMeal.SAVE_TO_MEAL", { meal: mealLabelEmoji })}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};
