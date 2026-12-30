import DailyChart from "@/src/components/DailyChart";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import Heatmap from "@/src/components/Heatmap";
import OptionSelector from "@/src/components/OptionSelector";
import TabSelector from "@/src/components/TabSelector";
import WeeklyChart from "@/src/components/WeeklyChart";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import React from "react";
import { Pressable, Text, View } from "react-native";
import formatDate from "./utils/formatDate";
import {
  resolveMealHistoryTrendText,
  shouldShowMealHistorySmoothingRow,
} from "./mealHistoryModel";

export const MealHistoryControls = ({
  t,
  language,
  selectedTab,
  onSelectTab,
  startDate,
  endDate,
  selectedDateKey,
  onPressBack,
  onPressForward,
}: {
  t: TFunction;
  language: string;
  selectedTab: "daily" | "weekly" | "monthly";
  onSelectTab: (tab: "daily" | "weekly" | "monthly") => void;
  startDate: Date;
  endDate: Date;
  selectedDateKey: string;
  onPressBack: () => void;
  onPressForward: () => void;
}) => (
  <>
    <TabSelector
      onChange={(tab) => onSelectTab(tab)}
      selectedTab={selectedTab}
    />
    <OptionSelector
      value={{
        label: formatDate({
          startDate,
          endDate,
          mode: selectedTab,
          languageCode: language,
        }),
        value: selectedDateKey,
      }}
      onPressBack={() => onPressBack()}
      onPressForward={() => onPressForward()}
    />
  </>
);

const MealHistoryEditCard = ({
  t,
  isDark,
  isRTL,
  selectedDateKey,
  formattedSelectedDay,
  onOpenDayMeals,
}: {
  t: TFunction;
  isDark: boolean;
  isRTL: boolean;
  selectedDateKey: string;
  formattedSelectedDay: string;
  onOpenDayMeals: (targetDateKey?: string) => void;
}) => {
  const label = t("mealHistory.editMealsForDate", { date: formattedSelectedDay });
  const iconColor = isDark ? "#34D399" : "#059669";
  return (
    <FocusHighlight id="edit_meals" borderRadius={12}>
      <Pressable
        testID="meal-history-edit-meals-btn"
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => onOpenDayMeals(selectedDateKey)}
        className="flex-row items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-800/60 dark:bg-emerald-950/40"
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/15 dark:bg-emerald-400/20">
            <Ionicons name="create-outline" size={18} color={iconColor} />
          </View>
          <Text
            numberOfLines={1}
            className="flex-1 text-sm font-bold text-emerald-950 dark:text-emerald-100"
          >
            {label}
          </Text>
        </View>
        <Ionicons
          name={isRTL ? "chevron-back" : "chevron-forward"}
          size={18}
          color={iconColor}
        />
      </Pressable>
    </FocusHighlight>
  );
};

const MealHistorySmoothingRow = ({
  t,
  evaluatedDays,
  rollingAverageKcal,
  rollingGoalKcal,
  trendStatus,
  overageStreakDays,
  hasHistoricalLock,
}: {
  t: TFunction;
  evaluatedDays: number;
  rollingAverageKcal: number;
  rollingGoalKcal: number;
  trendStatus: string;
  overageStreakDays: number;
  hasHistoricalLock: boolean;
}) => {
  const trendText = resolveMealHistoryTrendText({
    t,
    trendStatus,
    overageStreakDays,
  });
  const avgText = [
    t("mealHistory.weeklyAvgChip", {
      avg: rollingAverageKcal,
      goal: rollingGoalKcal,
    }),
    trendText,
  ].join(" · ");
  return (
    <View
      testID="meal-history-smoothing-row"
      className="mt-1 flex-row flex-wrap items-center gap-1.5 px-1"
    >
      {evaluatedDays > 0 ? (
        <View className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-zinc-800">
          <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            {avgText}
          </Text>
        </View>
      ) : null}
      {hasHistoricalLock ? (
        <View className="rounded-full bg-emerald-100 px-2.5 py-0.5 dark:bg-emerald-950/60">
          <Text className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
            {t("mealHistory.historicalTargetBadge")}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

export const MealHistoryEditSection = ({
  t,
  isDark,
  isRTL,
  selectedDateKey,
  formattedSelectedDay,
  onOpenDayMeals,
  weeklySmoothing,
  hasHistoricalLock,
}: {
  t: TFunction;
  isDark: boolean;
  isRTL: boolean;
  selectedDateKey: string;
  formattedSelectedDay: string;
  onOpenDayMeals: (targetDateKey?: string) => void;
  weeklySmoothing: {
    evaluatedDays: number;
    rollingAverageKcal: number;
    rollingGoalKcal: number;
    trendStatus: string;
    overageStreakDays: number;
  };
  hasHistoricalLock: boolean;
}) => {
  const showSmoothing = shouldShowMealHistorySmoothingRow(
    weeklySmoothing.evaluatedDays,
    hasHistoricalLock,
  );
  return (
    <View className="mb-3 gap-1">
      <MealHistoryEditCard
        t={t}
        isDark={isDark}
        isRTL={isRTL}
        selectedDateKey={selectedDateKey}
        formattedSelectedDay={formattedSelectedDay}
        onOpenDayMeals={onOpenDayMeals}
      />
      <Text className="px-1 text-[11px] text-gray-500 dark:text-gray-400">
        {t("mealHistory.editMealsHint")}
      </Text>
      {showSmoothing ? (
        <MealHistorySmoothingRow
          t={t}
          evaluatedDays={weeklySmoothing.evaluatedDays}
          rollingAverageKcal={weeklySmoothing.rollingAverageKcal}
          rollingGoalKcal={weeklySmoothing.rollingGoalKcal}
          trendStatus={weeklySmoothing.trendStatus}
          overageStreakDays={weeklySmoothing.overageStreakDays}
          hasHistoricalLock={hasHistoricalLock}
        />
      ) : null}
    </View>
  );
};

export const MealHistoryCharts = ({
  selectedTab,
  startDate,
  endDate,
  selectedDateKey,
  onSelectDay,
}: {
  selectedTab: "daily" | "weekly" | "monthly";
  startDate: Date;
  endDate: Date;
  selectedDateKey: string;
  onSelectDay: (date: Date) => void;
}) => {
  if (selectedTab === "monthly") {
    return (
      <Heatmap
        month={startDate.getMonth() + 1}
        year={startDate.getFullYear()}
        selectedDateKey={selectedDateKey}
        onPressDate={onSelectDay}
      />
    );
  }
  if (selectedTab === "weekly") {
    return (
      <WeeklyChart
        dateRange={{ start: startDate, end: endDate }}
        selectedDateKey={selectedDateKey}
        onPressDate={onSelectDay}
      />
    );
  }
  if (selectedTab === "daily") {
    return <DailyChart dateRange={{ start: startDate, end: endDate }} />;
  }
  return null;
};
