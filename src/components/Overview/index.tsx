import React, { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import {
  OverviewCalorieRingRow,
  OverviewMacroRow,
  OverviewQuietSummary,
  OverviewStatusRows,
} from "./OverviewMetrics";
import { useOverviewController } from "./useOverviewController";

export type OverviewProps = {
  startDate: string;
  endDate: string;
};

const Overview = memo(function Overview({ startDate, endDate }: OverviewProps) {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { hideNumbers, toggleHideNumbers, showPrecisionSecondaryRow, metrics } =
    useOverviewController(startDate, endDate);

  const toggleLabel = hideNumbers
    ? t("Overview.SHOW_NUMBERS")
    : t("Overview.HIDE_NUMBERS");

  return (
    <View
      testID="overview-card"
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-center justify-end px-3 pt-2">
        <Pressable
          testID="overview-quiet-toggle"
          accessibilityRole="button"
          accessibilityLabel={toggleLabel}
          accessibilityState={{ selected: hideNumbers }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={toggleHideNumbers}
          className="flex-row items-center gap-1 rounded-lg px-2 py-1 active:opacity-70"
        >
          <Ionicons
            name={hideNumbers ? "eye-off-outline" : "eye-outline"}
            size={15}
            color={isDark ? "#9CA3AF" : "#64748B"}
          />
          <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
            {toggleLabel}
          </Text>
        </Pressable>
      </View>

      {hideNumbers ? (
        <OverviewQuietSummary
          progressPct={metrics.progressPct}
          isOverGoal={metrics.isOverGoal}
        />
      ) : (
        <OverviewCalorieRingRow
          total={metrics.total}
          consumedCalories={metrics.consumedCalories}
          remainingAbs={metrics.remainingAbs}
          isOverGoal={metrics.isOverGoal}
        />
      )}

      <OverviewMacroRow macroBars={metrics.macroBars} />

      <OverviewStatusRows
        metrics={metrics}
        showPrecisionSecondaryRow={showPrecisionSecondaryRow}
        hideNumbers={hideNumbers}
      />
    </View>
  );
});

export default Overview;
