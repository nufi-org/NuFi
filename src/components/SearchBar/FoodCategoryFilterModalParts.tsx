import React, { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";

interface FilterHeaderProps {
  selectedCount: number;
  totalCount: number;
  isRTL: boolean;
  onClose: () => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}

export const FoodCategoryFilterHeader = ({
  selectedCount,
  totalCount,
  isRTL,
  onClose,
  onSelectAll,
  onClearAll,
}: FilterHeaderProps) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const isDark = colorScheme === "dark";
  const closeSize = Math.max(44, tokens.surfaces.modal.closeSize);
  const actionMinHeight = Math.max(36, tokens.surfaces.modal.minTargetSize);
  const iconBoxSize = responsiveSize(36, { min: 32, max: 42 });
  const textAlign = isRTL ? "right" : "left";

  return (
    <View
      className="border-b border-gray-100 dark:border-gray-800"
      style={{
        paddingHorizontal: Math.max(16, tokens.surfaces.modal.padding),
        paddingTop: tokens.surfaces.modal.padding,
        paddingBottom: tokens.surfaces.modal.gap,
      }}
    >
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1 flex-row items-center gap-2.5">
          <View
            className="items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950"
            style={{ width: iconBoxSize, height: iconBoxSize }}
          >
            <Ionicons
              name="options-outline"
              size={responsiveSize(20, { min: 18, max: 22 })}
              color="#10B981"
            />
          </View>
          <View className="min-w-0 flex-1">
            <Text
              className="text-base font-bold text-gray-900 dark:text-white"
              style={{ textAlign }}
            >
              {t("foods.search.filterTitle")}
            </Text>
            <Text
              className="mt-0.5 text-xs text-gray-500 dark:text-gray-400"
              style={{ textAlign }}
            >
              {t("foods.search.filterSubtitle")}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={onClose}
          testID="foods-category-filter-close-btn"
          accessibilityRole="button"
          accessibilityLabel={t("foods.search.done")}
          className="shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
          style={{ width: closeSize, height: closeSize }}
        >
          <Ionicons
            name="close"
            size={responsiveSize(18, { min: 16, max: 22 })}
            color={isDark ? "#D1D5DB" : "#4B5563"}
          />
        </Pressable>
      </View>

      <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
        <View className="min-w-0 rounded-lg bg-emerald-50 px-2.5 py-1 dark:bg-emerald-950/70">
          <Text
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            style={{ flexShrink: 1 }}
          >
            {t("foods.search.activeCount", {
              selected: selectedCount,
              total: totalCount,
            })}
          </Text>
        </View>

        <View className="min-w-0 flex-row flex-wrap items-center gap-2">
          <Pressable
            onPress={onSelectAll}
            testID="foods-category-select-all-btn"
            accessibilityRole="button"
            className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50"
            style={{
              minHeight: actionMinHeight,
              justifyContent: "center",
              paddingHorizontal: tokens.spacing.sm,
            }}
          >
            <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {t("foods.search.selectAll")}
            </Text>
          </Pressable>
          <Pressable
            onPress={onClearAll}
            testID="foods-category-clear-all-btn"
            accessibilityRole="button"
            className="rounded-lg border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800"
            style={{
              minHeight: actionMinHeight,
              justifyContent: "center",
              paddingHorizontal: tokens.spacing.sm,
            }}
          >
            <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              {t("foods.search.deselectAll")}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const CategoryIconBadge = ({
  category,
  isChecked,
  isDark,
  size,
  iconSize,
}: {
  category: FoodCategoryFilterOption;
  isChecked: boolean;
  isDark: boolean;
  size: number;
  iconSize: number;
}) => {
  let iconColor = isDark ? "#6B7280" : "#9CA3AF";
  if (isChecked) iconColor = "#10B981";
  const iconName = (category.icon as any) || "nutrition-outline";
  const badgeClass = isChecked
    ? "bg-emerald-100 dark:bg-emerald-900/70"
    : "bg-gray-200/80 dark:bg-gray-800";
  return (
    <View
      className={`items-center justify-center rounded-xl ${badgeClass}`}
      style={{ width: size, height: size }}
    >
      <Ionicons name={iconName} size={iconSize} color={iconColor} />
    </View>
  );
};

const CategoryLabelBlock = ({
  label,
  countLabel,
  isChecked,
  isRTL,
  labelSize,
  lineHeight,
}: {
  label: string;
  countLabel: string | null;
  isChecked: boolean;
  isRTL: boolean;
  labelSize: number;
  lineHeight: number;
}) => {
  const textAlign = isRTL ? "right" : "left";
  const textClass = isChecked
    ? "text-gray-900 dark:text-white"
    : "text-gray-500 dark:text-gray-400";
  return (
    <View className="flex-1">
      <Text
        numberOfLines={2}
        className={`font-semibold ${textClass}`}
        style={{
          textAlign,
          fontSize: labelSize,
          lineHeight,
        }}
      >
        {label}
      </Text>
      {countLabel ? (
        <Text
          className="mt-0.5 text-xs text-gray-500 dark:text-gray-400"
          style={{ textAlign }}
        >
          {countLabel}
        </Text>
      ) : null}
    </View>
  );
};

const CategoryCheckBadge = ({
  isChecked,
  size,
  checkSize,
  testID,
}: {
  isChecked: boolean;
  size: number;
  checkSize: number;
  testID: string;
}) => {
  const checkClass = isChecked
    ? "border-emerald-500 bg-emerald-500"
    : "border-gray-300 bg-transparent dark:border-gray-600";
  return (
    <View
      testID={testID}
      className={`items-center justify-center rounded-lg border ${checkClass}`}
      style={{
        width: size,
        height: size,
        marginStart: 10,
      }}
    >
      {isChecked ? (
        <Ionicons name="checkmark" size={checkSize} color="#FFFFFF" />
      ) : null}
    </View>
  );
};

interface FilterOptionProps {
  category: FoodCategoryFilterOption;
  isChecked: boolean;
  isRTL: boolean;
  isArabic: boolean;
  isDark: boolean;
  iconBoxSize: number;
  checkBoxSize: number;
  iconSize?: number;
  checkSize?: number;
  onToggleCategory: (categoryId: number) => void;
}

export const FoodCategoryFilterOptionRow = memo(function FoodCategoryFilterOptionRow({
  category,
  isChecked,
  isRTL,
  isArabic,
  isDark,
  iconBoxSize,
  checkBoxSize,
  iconSize = 19,
  checkSize = 15,
  onToggleCategory,
}: FilterOptionProps) {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const label = isArabic ? category.ar : category.en;
  const labelSize = Math.round(14 * tokens.fontScale);
  const countLabel =
    category.count > 0
      ? t("foods.search.itemsCount", { count: category.count })
      : null;
  const rowClass = isChecked
    ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/80 dark:bg-emerald-950/30"
    : "border-gray-200 bg-gray-50/70 opacity-75 dark:border-gray-800 dark:bg-gray-800/40";
  return (
    <Pressable
      onPress={() => onToggleCategory(category.id)}
      testID={`food-category-option-${category.id}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isChecked }}
      accessibilityLabel={label}
      className={`flex-row items-center justify-between rounded-2xl border ${rowClass}`}
      style={{
        minHeight: Math.max(48, tokens.surfaces.modal.minTargetSize + 12),
        paddingHorizontal: Math.max(12, tokens.surfaces.modal.padding),
        paddingVertical: Math.max(8, tokens.spacing.sm),
      }}
    >
      <View className="flex-1 flex-row items-center gap-3">
        <CategoryIconBadge
          category={category}
          isChecked={isChecked}
          isDark={isDark}
          size={iconBoxSize}
          iconSize={iconSize}
        />
        <CategoryLabelBlock
          label={label}
          countLabel={countLabel}
          isChecked={isChecked}
          isRTL={isRTL}
          labelSize={labelSize}
          lineHeight={Math.round(labelSize * tokens.lineHeightScale)}
        />
      </View>
      <CategoryCheckBadge
        testID={`food-category-check-${category.id}`}
        isChecked={isChecked}
        size={checkBoxSize}
        checkSize={checkSize}
      />
    </Pressable>
  );
});
FoodCategoryFilterOptionRow.displayName = "FoodCategoryFilterOptionRow";

interface FilterFooterProps {
  onClose: () => void;
}

export const FoodCategoryFilterFooter = ({ onClose }: FilterFooterProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  return (
    <View
      className="border-t border-gray-100 dark:border-gray-800"
      style={{
        paddingHorizontal: Math.max(16, tokens.surfaces.modal.padding),
        paddingVertical: tokens.surfaces.modal.gap,
      }}
    >
      <Pressable
        onPress={onClose}
        testID="foods-category-filter-done-btn"
        accessibilityRole="button"
        className="items-center justify-center rounded-2xl bg-emerald-600 py-3 active:bg-emerald-700"
        style={{
          minHeight: Math.max(44, tokens.surfaces.modal.minTargetSize),
          justifyContent: "center",
        }}
      >
        <Text className="text-sm font-bold text-white">
          {t("foods.search.done")}
        </Text>
      </Pressable>
    </View>
  );
};
