import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ChartCircle from "../ChartCircle";
import ChartLine from "../ChartLine";
import { FIELD_ORDER_IDS, orderItems } from "@/src/modes/ordering";
import type { OverviewMetricsData } from "./overviewViewModel";

export const OverviewQuietSummary = ({
  progressPct,
  isOverGoal,
}: {
  progressPct: number;
  isOverGoal: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <View
      testID="overview-quiet-summary"
      className="items-center justify-center px-4 pb-4 pt-1"
    >
      <View className="h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-gray-100 dark:bg-zinc-800">
        <View
          style={{ width: `${progressPct}%` }}
          className={`h-full rounded-full ${
            isOverGoal
              ? "bg-amber-500 dark:bg-amber-400"
              : "bg-emerald-500 dark:bg-emerald-400"
          }`}
        />
      </View>
      <Text className="mt-2.5 text-sm font-semibold text-gray-700 dark:text-gray-200">
        {isOverGoal
          ? t("Overview.QUIET_SUMMARY_OVER_GOAL")
          : t("Overview.QUIET_SUMMARY_ON_TRACK")}
      </Text>
    </View>
  );
};

export const OverviewCalorieRingRow = ({
  total,
  consumedCalories,
  remainingAbs,
  isOverGoal,
}: {
  total: number;
  consumedCalories: number;
  remainingAbs: number;
  isOverGoal: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <View className="flex-row items-center justify-between px-3 pb-3 pt-1">
      <View className="flex-1 items-center justify-center">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xl font-black text-gray-900 dark:text-gray-100"
        >
          {total}
        </Text>
        <Text className="mt-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
          {t("Overview.TOTAL")}
        </Text>
      </View>

      <ChartCircle calorie={consumedCalories} total={total} />

      <View className="flex-1 items-center justify-center">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className={
            isOverGoal
              ? "text-xl font-black text-amber-600 dark:text-amber-400"
              : "text-xl font-black text-gray-900 dark:text-gray-100"
          }
        >
          {remainingAbs}
        </Text>
        <Text
          className={`mt-0.5 text-xs font-medium ${
            isOverGoal
              ? "text-amber-600 dark:text-amber-400"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {!isOverGoal ? t("Overview.REMAINING") : t("Overview.EXCEEDED")}
        </Text>
      </View>
    </View>
  );
};

export const OverviewMacroRow = ({
  macroBars,
}: {
  macroBars: OverviewMetricsData["macroBars"];
}) => (
  <View className="flex-row items-center justify-around border-t border-gray-100 bg-gray-50/70 px-2 py-2.5 dark:border-zinc-800 dark:bg-zinc-800/80">
    {macroBars.map((bar) => (
      <View key={bar.id} className="flex-1 items-center px-1">
        <View className="mb-1 flex-row items-center gap-1.5">
          <View
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: bar.color }}
          />
          <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
            {bar.label}
          </Text>
        </View>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200"
        >
          {bar.text}
        </Text>
        <ChartLine value={bar.ratio} />
      </View>
    ))}
  </View>
);

export const OverviewStatusRows = ({
  metrics,
  showPrecisionSecondaryRow,
  hideNumbers,
  fieldOrder = FIELD_ORDER_IDS,
}: {
  metrics: OverviewMetricsData;
  showPrecisionSecondaryRow: boolean;
  hideNumbers: boolean;
  fieldOrder?: readonly string[];
}) => {
  const nutrientFields = orderItems(fieldOrder, FIELD_ORDER_IDS);
  const nutrientNodes: Record<string, React.ReactNode> = {
    fiber: (
      <Text
        key="fiber"
        testID="overview-status-fiber"
        style={{ fontVariant: ["tabular-nums"] }}
        className="text-[11px] font-semibold text-gray-600 dark:text-gray-300"
      >
        {metrics.fiberSummary}
      </Text>
    ),
    satFat: (
      <Text
        key="satFat"
        testID="overview-status-satFat"
        style={{ fontVariant: ["tabular-nums"] }}
        className={`text-[11px] font-semibold ${
          metrics.isSatFatOverCap
            ? "text-amber-600 dark:text-amber-400"
            : "text-gray-600 dark:text-gray-300"
        }`}
      >
        {metrics.satFatSummary}
      </Text>
    ),
  };
  return (
  <>
    {showPrecisionSecondaryRow && !hideNumbers ? (
      <View
        testID="overview-precision-secondary-row"
        className="flex-row items-center justify-between border-t border-gray-100 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {nutrientFields.map((fieldId) => nutrientNodes[fieldId] ?? null)}
      </View>
    ) : null}

    {metrics.liveBadges.length > 0 ? (
      <View
        testID="overview-live-meal-sync-row"
        className="flex-row flex-wrap items-center gap-1.5 border-t border-gray-100 bg-gray-50/50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {metrics.liveBadges.map((badge) => (
          <View key={badge.id} className={badge.containerClass}>
            <Text
              style={badge.tabular ? { fontVariant: ["tabular-nums"] } : undefined}
              className={badge.textClass}
            >
              {badge.text}
            </Text>
          </View>
        ))}
      </View>
    ) : null}
  </>
  );
};
