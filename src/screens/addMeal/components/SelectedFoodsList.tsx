import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  computeSelectedMealTotals,
  type MealTimeMeta,
  type SelectedMealFood,
} from "../selectionUtils";
import {
  SelectedFoodItemRow,
  SelectedFoodsPillBar,
  SelectedFoodsTotalsFooter,
} from "./SelectedFoodsSections";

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

  if (selectedItems.length === 0) {
    return null;
  }

  const effectiveModalOpen = isSummaryOpen && selectedItems.length > 0;
  const mealLabelEmoji = mealLabelOverride ?? t(mealMeta.mealEmojiNameKey);
  const mealShortName = shortLabelOverride ?? t(mealMeta.shortNameKey);
  const countLabel =
    totals.count === 1
      ? t("home.addMeal.ITEM_COUNT_ONE", { count: totals.count })
      : t("home.addMeal.ITEM_COUNT_OTHER", { count: totals.count });

  const calUnit = t("foods.units.cal");
  const gUnit = t("foods.units.g");
  const pillSummaryText = `${countLabel} · ${totals.totalCalories} ${calUnit}`;

  const handleClose = () => setIsSummaryOpen(false);
  const handleClear = () => {
    onClearAll();
    setIsSummaryOpen(false);
  };
  const handleSaveFromModal = () => {
    setIsSummaryOpen(false);
    onSave();
  };

  return (
    <>
      <SelectedFoodsPillBar
        selectedItems={selectedItems}
        mealMeta={mealMeta}
        mealLabelEmoji={mealLabelEmoji}
        mealShortName={mealShortName}
        pillSummaryText={pillSummaryText}
        miniThumbSize={responsiveSize(28, { min: 26, max: 34 })}
        quickSaveSize={responsiveSize(46, { min: 44, max: 54 })}
        isDark={isDark}
        isRTL={isRTL}
        isSaving={isSaving}
        onOpenSummary={() => setIsSummaryOpen(true)}
        onSave={onSave}
      />

      <Modal
        visible={effectiveModalOpen}
        transparent
        animationType="slide"
        onRequestClose={handleClose}
      >
        <View
          testID="add-meal-summary-modal"
          className="flex-1 justify-end bg-black/45"
        >
          <Pressable
            className="flex-1"
            onPress={handleClose}
            accessibilityLabel={t("home.addMeal.CLOSE_SUMMARY")}
          />

          <View
            className="max-h-[84%] rounded-t-3xl bg-white pb-6 pt-3 dark:bg-zinc-900"
            style={{ direction: isRTL ? "rtl" : "ltr" }}
          >
            <View className="mb-3 items-center">
              <View className="h-1 w-10 rounded-full bg-slate-300 dark:bg-zinc-700" />
            </View>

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
                onPress={handleClose}
                className="ms-2 h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800"
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={isDark ? "#E2E8F0" : "#334155"}
                />
              </Pressable>
            </View>

            <ScrollView
              className="px-4"
              contentContainerStyle={{ gap: 10, paddingTop: 12, paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
            >
              {selectedItems.map((entry) => (
                <SelectedFoodItemRow
                  key={entry.food.id}
                  entry={entry}
                  calUnit={calUnit}
                  gUnit={gUnit}
                  language={i18n.language}
                  isDark={isDark}
                  isRTL={isRTL}
                  onIncrementQuantity={onIncrementQuantity}
                  onDecrementQuantity={onDecrementQuantity}
                  onRemoveFood={onRemoveFood}
                />
              ))}

              <Text className="pt-1 text-center text-[11px] text-slate-400 dark:text-slate-500">
                {t("home.addMeal.LONG_PRESS_TIP")}
              </Text>
            </ScrollView>

            <SelectedFoodsTotalsFooter
              totals={totals}
              mealMeta={mealMeta}
              mealLabelEmoji={mealLabelEmoji}
              calUnit={calUnit}
              gUnit={gUnit}
              isRTL={isRTL}
              isSaving={isSaving}
              onClearAll={handleClear}
              onSave={handleSaveFromModal}
            />
          </View>
        </View>
      </Modal>
    </>
  );
};
