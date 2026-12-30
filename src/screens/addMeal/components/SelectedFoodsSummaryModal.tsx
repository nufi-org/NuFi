import React from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  type MealTimeMeta,
  type SelectedMealFood,
} from "../selectionUtils";
import {
  SelectedFoodItemRow,
  SelectedFoodsTotalsFooter,
  type SelectedFoodsTotals,
} from "./SelectedFoodsSections";

interface SelectedFoodsSummaryModalProps {
  visible: boolean;
  selectedItems: SelectedMealFood[];
  totals: SelectedFoodsTotals;
  mealMeta: MealTimeMeta;
  mealLabelEmoji: string;
  mealShortName: string;
  dateLabel: string;
  calUnit: string;
  gUnit: string;
  language: string;
  isDark: boolean;
  isRTL: boolean;
  isSaving: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
  onRemoveFood: (foodId: string) => void;
  onClose: () => void;
  onClearAll: () => void;
  onSave: () => void;
}

interface SummaryHeaderProps {
  mealLabelEmoji: string;
  mealShortName: string;
  dateLabel: string;
  isDark: boolean;
  isRTL: boolean;
  onClose: () => void;
}

function SummaryHeader({
  mealLabelEmoji,
  mealShortName,
  dateLabel,
  isDark,
  isRTL,
  onClose,
}: SummaryHeaderProps) {
  const { t } = useTranslation();
  const alignStyle = { textAlign: isRTL ? ("right" as const) : ("left" as const) };
  return (
    <View className="flex-row items-start justify-between border-b border-slate-200/80 px-4 pb-3 dark:border-zinc-800">
      <View className="min-w-0 flex-1">
        <Text
          className="text-base font-bold text-slate-900 dark:text-slate-50"
          style={alignStyle}
        >
          {t("home.addMeal.SUMMARY_TITLE", { meal: mealLabelEmoji })}
        </Text>
        <Text
          className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400"
          style={alignStyle}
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
        onPress={onClose}
        className="ms-2 h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800"
      >
        <Ionicons name="close" size={18} color={isDark ? "#E2E8F0" : "#334155"} />
      </Pressable>
    </View>
  );
}

interface SummaryItemsListProps {
  selectedItems: SelectedMealFood[];
  calUnit: string;
  gUnit: string;
  language: string;
  isDark: boolean;
  isRTL: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
  onRemoveFood: (foodId: string) => void;
}

function SummaryItemsList(props: SummaryItemsListProps) {
  const { t } = useTranslation();
  const { selectedItems, calUnit, gUnit, language, isDark, isRTL } = props;
  return (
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
          language={language}
          isDark={isDark}
          isRTL={isRTL}
          onIncrementQuantity={props.onIncrementQuantity}
          onDecrementQuantity={props.onDecrementQuantity}
          onRemoveFood={props.onRemoveFood}
        />
      ))}
      <Text className="pt-1 text-center text-[11px] text-slate-400 dark:text-slate-500">
        {t("home.addMeal.LONG_PRESS_TIP")}
      </Text>
    </ScrollView>
  );
}

export function SelectedFoodsSummaryModal(props: SelectedFoodsSummaryModalProps) {
  const {
    visible,
    totals,
    mealMeta,
    mealLabelEmoji,
    mealShortName,
    dateLabel,
    calUnit,
    gUnit,
    language,
    isDark,
    isRTL,
    isSaving,
  } = props;
  const { t } = useTranslation();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={props.onClose}
    >
      <View
        testID="add-meal-summary-modal"
        className="flex-1 justify-end bg-black/45"
      >
        <Pressable
          className="flex-1"
          onPress={props.onClose}
          accessibilityLabel={t("home.addMeal.CLOSE_SUMMARY")}
        />
        <View
          className="max-h-[84%] rounded-t-3xl bg-white pb-6 pt-3 dark:bg-zinc-900"
          style={{ direction: isRTL ? "rtl" : "ltr" }}
        >
          <View className="mb-3 items-center">
            <View className="h-1 w-10 rounded-full bg-slate-300 dark:bg-zinc-700" />
          </View>
          <SummaryHeader
            mealLabelEmoji={mealLabelEmoji}
            mealShortName={mealShortName}
            dateLabel={dateLabel}
            isDark={isDark}
            isRTL={isRTL}
            onClose={props.onClose}
          />
          <SummaryItemsList
            selectedItems={props.selectedItems}
            calUnit={calUnit}
            gUnit={gUnit}
            language={language}
            isDark={isDark}
            isRTL={isRTL}
            onIncrementQuantity={props.onIncrementQuantity}
            onDecrementQuantity={props.onDecrementQuantity}
            onRemoveFood={props.onRemoveFood}
          />
          <SelectedFoodsTotalsFooter
            totals={totals}
            mealMeta={mealMeta}
            mealLabelEmoji={mealLabelEmoji}
            calUnit={calUnit}
            gUnit={gUnit}
            isRTL={isRTL}
            isSaving={isSaving}
            onClearAll={props.onClearAll}
            onSave={props.onSave}
          />
        </View>
      </View>
    </Modal>
  );
}
