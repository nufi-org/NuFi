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
import { useModeTokens } from "@/src/modes/useModeTokens";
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
  const tokens = useModeTokens();
  const { isDark, isRTL, mealShortName, miniThumbSize } = props;
  const minHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <Pressable
      testID="add-meal-summary-btn"
      accessibilityRole="button"
      accessibilityLabel={t("home.addMeal.SUMMARY_TITLE", {
        meal: mealShortName,
      })}
      onPress={props.onOpenSummary}
      className="flex-row items-center rounded-full border border-slate-200/90 bg-white/95 dark:border-zinc-700 dark:bg-zinc-900/95"
      style={{
        flexShrink: 1,
        flexDirection: "row",
        alignItems: "center",
        minHeight,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.xs,
        gap: tokens.spacing.sm,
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
  const tokens = useModeTokens();
  const { mealMeta, mealShortName, quickSaveSize, isDark, isSaving } = props;
  const size = Math.max(quickSaveSize, 44, tokens.surfaces.modal.minTargetSize);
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
        width: size,
        height: size,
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
  const tokens = useModeTokens();
  return (
    <Animated.View
      entering={tokens.reducedMotion ? undefined : FadeInUp.duration(220)}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        bottom: tokens.spacing.md,
        left: tokens.spacing.md,
        right: tokens.spacing.md,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: tokens.spacing.sm,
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
  const tokens = useModeTokens();
  const controlSize = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <View
      className="flex-row items-center justify-between border-t border-slate-200/70 dark:border-zinc-700/70"
      style={{ marginTop: tokens.spacing.sm, paddingTop: tokens.spacing.sm }}
    >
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
          className="items-center justify-center rounded-lg border border-slate-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
          style={{ width: controlSize, height: controlSize }}
        >
          <Ionicons
            name="remove"
            size={Math.round(controlSize * 0.45)}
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
          className="items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500"
          style={{ width: controlSize, height: controlSize }}
        >
          <Ionicons name="add" size={Math.round(controlSize * 0.5)} color="#FFFFFF" />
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
  const tokens = useModeTokens();
  const removeSize = Math.max(44, tokens.surfaces.modal.minTargetSize);
  const thumbSize = Math.max(38, Math.round(44 * tokens.surfaces.itemCard.thumbScale));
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
      className="rounded-2xl border border-slate-200/80 bg-slate-50/70 dark:border-zinc-800 dark:bg-zinc-800/60"
      style={{
        padding: tokens.spacing.md,
        direction: isRTL ? "rtl" : "ltr",
      }}
    >
      <View className="flex-row items-center" style={{ gap: tokens.spacing.md }}>
        {visual.source ? (
          <Image
            testID={`food-visual-${visual.tier}`}
            source={visual.source}
            style={{ width: thumbSize, height: thumbSize, borderRadius: 10 }}
          />
        ) : (
          <View
            className="items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60"
            style={{ width: thumbSize, height: thumbSize }}
          >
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
          className="items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/50"
          style={{ width: removeSize, height: removeSize }}
        >
          <Ionicons
            name="trash-outline"
            size={Math.round(removeSize * 0.42)}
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

function buildTotalsMacroItems(totals: SelectedFoodsTotals, gUnit: string) {
  return [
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
}

function SelectedFoodsTotalsSummary({
  totals,
  calUnit,
  gUnit,
  isRTL,
  tokens,
}: {
  totals: SelectedFoodsTotals;
  calUnit: string;
  gUnit: string;
  isRTL: boolean;
  tokens: ReturnType<typeof useModeTokens>;
}) {
  const { t } = useTranslation();
  const macroItems = buildTotalsMacroItems(totals, gUnit);
  const totalSummaryLabel = `${t("home.addMeal.TOTAL_LABEL")} · ${totals.totalGrams} ${gUnit}`;
  const totalCaloriesLabel = `${totals.totalCalories} ${calUnit}`;
  const align = isRTL ? "right" : "left";

  return (
    <View
      className="flex-row items-center justify-between"
      style={{ marginBottom: tokens.spacing.md }}
    >
      <View>
        <Text
          className="text-xs font-medium text-slate-500 dark:text-slate-400"
          style={{ textAlign: align }}
        >
          {totalSummaryLabel}
        </Text>
        <Text
          className="text-lg font-extrabold text-slate-900 dark:text-white"
          style={{ textAlign: align, fontVariant: ["tabular-nums"] }}
        >
          {totalCaloriesLabel}
        </Text>
      </View>
      <View className="flex-row items-center gap-3">
        {macroItems.map((macro) => (
          <View key={macro.key} className="items-center">
            <Text className="text-[11px] font-medium" style={{ color: macro.color }}>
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
  );
}

function SelectedFoodsTotalsActions({
  tokens,
  mealMeta,
  mealLabelEmoji,
  isSaving,
  actionMinHeight,
  onClearAll,
  onSave,
}: {
  tokens: ReturnType<typeof useModeTokens>;
  mealMeta: MealTimeMeta;
  mealLabelEmoji: string;
  isSaving: boolean;
  actionMinHeight: number;
  onClearAll: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center" style={{ gap: tokens.spacing.sm }}>
      <Pressable
        accessibilityRole="button"
        onPress={onClearAll}
        className="items-center justify-center rounded-2xl border border-slate-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
        style={{
          minHeight: actionMinHeight,
          paddingHorizontal: tokens.spacing.lg,
          paddingVertical: tokens.spacing.md,
        }}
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
        className={`flex-1 flex-row items-center justify-center rounded-2xl ${mealMeta.saveButtonClass}`}
        style={{
          opacity: isSaving ? 0.7 : 1,
          minHeight: actionMinHeight,
          gap: tokens.spacing.sm,
          paddingHorizontal: tokens.spacing.lg,
          paddingVertical: tokens.spacing.md,
        }}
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
  );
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
  const tokens = useModeTokens();
  const actionMinHeight = Math.max(44, tokens.surfaces.modal.minTargetSize);
  return (
    <View
      className="border-t border-slate-200/80 dark:border-zinc-800"
      style={{
        paddingHorizontal: tokens.spacing.lg,
        paddingTop: tokens.spacing.md,
      }}
    >
      <SelectedFoodsTotalsSummary
        totals={totals}
        calUnit={calUnit}
        gUnit={gUnit}
        isRTL={isRTL}
        tokens={tokens}
      />
      <SelectedFoodsTotalsActions
        tokens={tokens}
        mealMeta={mealMeta}
        mealLabelEmoji={mealLabelEmoji}
        isSaving={isSaving}
        actionMinHeight={actionMinHeight}
        onClearAll={onClearAll}
        onSave={onSave}
      />
    </View>
  );
};
