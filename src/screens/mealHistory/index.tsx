import DailyChart from "@/src/components/DailyChart";
import Heatmap from "@/src/components/Heatmap";
import OptionSelector from "@/src/components/OptionSelector";
import TabSelector from "@/src/components/TabSelector";
import WeeklyChart from "@/src/components/WeeklyChart";
import { getDateLocale } from "@/src/i18n/dateLocale";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import useDateRange from "./utils/DateNavigator";
import formatDate from "./utils/formatDate";

type selectedTabType = {
  mode: "daily" | "weekly" | "monthly";
  dates: {
    start: Date;
    end: Date;
  };
};

const MealHistory = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const [selectedTab, setSelectedTab] =
    useState<selectedTabType["mode"]>("weekly");

  const { currentDate, setCurrentDate, startDate, endDate, next, prev } =
    useDateRange(selectedTab);

  const selectedDateKey = format(
    selectedTab === "daily" ? startDate : currentDate,
    "yyyy-MM-dd",
  );
  const formattedSelectedDay = format(
    selectedTab === "daily" ? startDate : currentDate,
    "PPP",
    { locale: getDateLocale(i18n.language) },
  );

  const handleOpenDayMeals = (targetDateKey = selectedDateKey) => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/daySummary",
      params: {
        startDate: targetDateKey,
        endDate: targetDateKey,
        returnTo: "/(auth)/(tabs)/(home)/mealHistory",
      },
    } as any);
  };

  const handleSelectDay = (date: Date) => {
    setCurrentDate(date);
  };

  return (
    <View className="flex-1 bg-white p-4 dark:bg-black">
      <TabSelector
        onChange={(tab) => {
          setSelectedTab(tab);
        }}
        selectedTab={selectedTab}
      />
      <OptionSelector
        value={{
          label: formatDate({
            startDate: startDate,
            endDate: endDate,
            mode: selectedTab,
            languageCode: i18n.language,
          }),
          value: selectedDateKey,
        }}
        onPressBack={() => {
          prev();
        }}
        onPressForward={() => {
          next();
        }}
      />

      <View className="mb-3 gap-1">
        <Pressable
          testID="meal-history-edit-meals-btn"
          accessibilityRole="button"
          accessibilityLabel={t("mealHistory.editMealsForDate", {
            date: formattedSelectedDay,
          })}
          onPress={() => handleOpenDayMeals(selectedDateKey)}
          className="flex-row items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-800/60 dark:bg-emerald-950/40"
        >
          <View className="flex-1 flex-row items-center gap-2.5">
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/15 dark:bg-emerald-400/20">
              <Ionicons
                name="create-outline"
                size={18}
                color={isDark ? "#34D399" : "#059669"}
              />
            </View>
            <Text
              numberOfLines={1}
              className="flex-1 text-sm font-bold text-emerald-950 dark:text-emerald-100"
            >
              {t("mealHistory.editMealsForDate", {
                date: formattedSelectedDay,
              })}
            </Text>
          </View>
          <Ionicons
            name={isRTL ? "chevron-back" : "chevron-forward"}
            size={18}
            color={isDark ? "#34D399" : "#059669"}
          />
        </Pressable>
        <Text className="px-1 text-[11px] text-gray-500 dark:text-gray-400">
          {t("mealHistory.editMealsHint")}
        </Text>
      </View>

      {selectedTab === "monthly" && (
        <Heatmap
          month={startDate.getMonth() + 1}
          year={startDate.getFullYear()}
          selectedDateKey={selectedDateKey}
          onPressDate={handleSelectDay}
        />
      )}
      {selectedTab === "weekly" && (
        <WeeklyChart
          dateRange={{
            start: startDate,
            end: endDate,
          }}
          selectedDateKey={selectedDateKey}
          onPressDate={handleSelectDay}
        />
      )}
      {selectedTab === "daily" && (
        <DailyChart
          dateRange={{
            start: startDate,
            end: endDate,
          }}
        />
      )}
    </View>
  );
};

export default MealHistory;
