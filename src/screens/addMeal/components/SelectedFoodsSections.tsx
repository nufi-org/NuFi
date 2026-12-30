import React from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated, { FadeInUp } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Image from "@/src/components/Image";
import {
  formatCalorieValue,
  formatMacroValue,
  MACRO_BAR_COLORS,
} from "@/src/components/FoodListItem/macroVisuals";
import {
  computeScaledMacroAmount,
  PORTION_QUANTITY_BOUNDS,
  roundWeightGrams,
} from "@/src/utils/portionQuantity";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import { resolveFoodVisualAsset } from "@/src/utils/foodVisuals";
import {
  formatQuantityValue,
  type MealTimeMeta,
  type SelectedMealFood,
} from "../selectionUtils";

export interface SelectedFoodsTotals {
  count: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalGrams: number;
}

interface SelectedFoodsPillBarProps {
  selectedItems: SelectedMealFood[];
  mealMeta: MealTimeMeta;
  mealLabelEmoji: string;
  mealShortName: string;
  pillSummaryText: string;
  miniThumbSize: number;
  quickSaveSize: number;
  isDark: boolean;
  isRTL: boolean;
  isSaving: boolean;
  onOpenSummary: () => void;
  onSave: () => void;
}

function SelectedFoodsPillThumbnails(props: {
  selectedItems: SelectedMealFood[];
  miniThumbSize: number;
  isDark: boolean;
}) {
  const { selectedItems, miniThumbSize, isDark } = props;
  return (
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
  );
}

function SelectedFoodsPillSummaryContent(props: {
  pillSummaryText: string;
  mealLabelEmoji: string;
  isDark: boolean;
  isRTL: boolean;
}) {
  const { t } = useTranslation();
  const { pillSummaryText, mealLabelEmoji, isDark, isRTL } = props;
  return (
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
  );
}

function SelectedFoodsPillSummaryButton(props: SelectedFoodsPillBarProps) {
  const { t } = useTranslation();
  const { isDark, isRTL, mealShortName, miniThumbSize } = props;
  return (
    <Pressable
      testID="add-meal-summary-btn"
      accessibilityRole="button"
      accessibilityLabel={t("home.addMeal.SUMMARY_TITLE", {
        meal: mealShortName,
      })}
      onPress={props.onOpenSummary}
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
      <SelectedFoodsPillThumbnails
        selectedItems={props.selectedItems}
        miniThumbSize={miniThumbSize}
        isDark={isDark}
      />
      <SelectedFoodsPillSummaryContent
        pillSummaryText={props.pillSummaryText}
        mealLabelEmoji={props.mealLabelEmoji}
        isDark={isDark}
        isRTL={isRTL}
      />
    </Pressable>
  );
}

function SelectedFoodsQuickSaveButton(props: SelectedFoodsPillBarProps) {
  const { t } = useTranslation();
  const { mealMeta, mealShortName, quickSaveSize, isDark, isSaving } = props;
  return (
    <Pressable
      testID="add-meal-quick-save-btn"
      accessibilityRole="button"
      accessibilityLabel={t("home.addMeal.SAVE_TO_MEAL", {
        meal: mealShortName,
      })}
      disabled={isSaving}
      onPress={props.onSave}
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
  );
}

export const SelectedFoodsPillBar: React.FC<SelectedFoodsPillBarProps> = (props) => {
  const { isRTL } = props;
  return (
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
      <SelectedFoodsPillSummaryButton {...props} />
      <SelectedFoodsQuickSaveButton {...props} />
    </Animated.View>
  );
};

interface SelectedFoodItemRowProps {
  entry: SelectedMealFood;
  calUnit: string;
  gUnit: string;
  language: string;
  isDark: boolean;
  isRTL: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
  onRemoveFood: (foodId: string) => void;
}

function SelectedFoodQuantityControls({
  foodId,
  qtyFormatted,
  grams,
  isDark,
  onIncrementQuantity,
  onDecrementQuantity,
}: {
  foodId: string;
  qtyFormatted: string;
  grams: number;
  isDark: boolean;
  onIncrementQuantity: (foodId: string) => void;
  onDecrementQuantity: (foodId: string) => void;
}) {
  const { t } = useTranslation();
  return (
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
          testID={`summary-qty-dec-${foodId}`}
          accessibilityRole="button"
          accessibilityLabel={t("home.addMeal.DECREASE_QTY")}
          onPress={() => onDecrementQuantity(foodId)}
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
          testID={`summary-qty-inc-${foodId}`}
          accessibilityRole="button"
          accessibilityLabel={t("home.addMeal.INCREASE_QTY")}
          onPress={() => onIncrementQuantity(foodId)}
          className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500"
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

export const SelectedFoodItemRow: React.FC<SelectedFoodItemRowProps> = ({
  entry: { food, quantity },
  calUnit,
  gUnit,
  language,
  isDark,
  isRTL,
  onIncrementQuantity,
  onDecrementQuantity,
  onRemoveFood,
}) => {
  const { t } = useTranslation();
  const name = localizeFoodDisplayName(food, language);
  const scaledCal = formatCalorieValue(computeScaledMacroAmount(food.energy, quantity));
  const scaledProtein = formatMacroValue(computeScaledMacroAmount(food.protein, quantity));
  const scaledCarbs = formatMacroValue(computeScaledMacroAmount(food.carbohydrate, quantity));
  const scaledFat = formatMacroValue(computeScaledMacroAmount(food.fat, quantity));
  const grams = Math.round(
    roundWeightGrams(quantity * PORTION_QUANTITY_BOUNDS.defaultGramsPerServing, 0),
  );
  const qtyFormatted = formatQuantityValue(quantity);
  const itemMacroLine = `${scaledCal} ${calUnit} · ${t("foods.macroShort.protein")} ${scaledProtein}${gUnit} · ${t("foods.macroShort.carbs")} ${scaledCarbs}${gUnit} · ${t("foods.macroShort.fat")} ${scaledFat}${gUnit}`;
  const visual = resolveFoodVisualAsset(food, { isDark });

  return (
    <View
      testID={`selected-meal-item-${food.id}`}
      className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-800/60"
    >
      <View className="flex-row items-center gap-3">
        {visual.source ? (
          <Image
            testID={`food-visual-${visual.tier}`}
            source={visual.source}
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

      <SelectedFoodQuantityControls
        foodId={food.id}
        qtyFormatted={qtyFormatted}
        grams={grams}
        isDark={isDark}
        onIncrementQuantity={onIncrementQuantity}
        onDecrementQuantity={onDecrementQuantity}
      />
    </View>
  );
};

interface SelectedFoodsTotalsFooterProps {
  totals: SelectedFoodsTotals;
  mealMeta: MealTimeMeta;
  mealLabelEmoji: string;
  calUnit: string;
  gUnit: string;
  isRTL: boolean;
  isSaving: boolean;
  onClearAll: () => void;
  onSave: () => void;
}

export const SelectedFoodsTotalsFooter: React.FC<
  SelectedFoodsTotalsFooterProps
> = ({
  totals,
  mealMeta,
  mealLabelEmoji,
  calUnit,
  gUnit,
  isRTL,
  isSaving,
  onClearAll,
  onSave,
}) => {
  const { t } = useTranslation();
  const macroItems = [
    {
      key: "protein",
      labelKey: "foods.macroShort.protein",
      color: MACRO_BAR_COLORS.protein,
      value: `${formatMacroValue(totals.totalProtein)} ${gUnit}`,
    },
    {
      key: "carbs",
      labelKey: "foods.macroShort.carbs",
      color: MACRO_BAR_COLORS.carbs,
      value: `${formatMacroValue(totals.totalCarbs)} ${gUnit}`,
    },
    {
      key: "fat",
      labelKey: "foods.macroShort.fat",
      color: MACRO_BAR_COLORS.fat,
      value: `${formatMacroValue(totals.totalFat)} ${gUnit}`,
    },
  ];

  const totalSummaryLabel = `${t("home.addMeal.TOTAL_LABEL")} · ${totals.totalGrams} ${gUnit}`;
  const totalCaloriesLabel = `${totals.totalCalories} ${calUnit}`;

  return (
    <View className="border-t border-slate-200/80 px-4 pt-3 dark:border-zinc-800">
      <View className="mb-3 flex-row items-center justify-between">
        <View>
          <Text
            className="text-xs font-medium text-slate-500 dark:text-slate-400"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {totalSummaryLabel}
          </Text>
          <Text
            className="text-lg font-extrabold text-slate-900 dark:text-white"
            style={{
              textAlign: isRTL ? "right" : "left",
              fontVariant: ["tabular-nums"],
            }}
          >
            {totalCaloriesLabel}
          </Text>
        </View>

        <View className="flex-row items-center gap-3">
          {macroItems.map((macro) => (
            <View key={macro.key} className="items-center">
              <Text
                className="text-[11px] font-medium"
                style={{ color: macro.color }}
              >
                {t(macro.labelKey)}
              </Text>
              <Text
                className="text-xs font-bold text-slate-800 dark:text-slate-100"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {macro.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View className="flex-row items-center gap-2.5">
        <Pressable
          accessibilityRole="button"
          onPress={onClearAll}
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
          onPress={onSave}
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
  );
};
