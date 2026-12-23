import DailyChart from "@/src/components/DailyChart";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import Heatmap from "@/src/components/Heatmap";
import OptionSelector from "@/src/components/OptionSelector";
import TabSelector from "@/src/components/TabSelector";
import WeeklyChart from "@/src/components/WeeklyChart";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  getFirstParam,
  isValidIsoDateParam,
  resolveMealHistoryFocusSection,
  type MealHistoryFocusSectionId,
} from "@/src/utils/navigation/focusTarget";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useColorScheme } from "nativewind";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import {
  computeWeeklySmoothingSummary,
  formatLocalDateKey,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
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
  const params = useLocalSearchParams<{
    date?: string | string[];
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();

  const dateParam = isValidIsoDateParam(params.date);
  const focusSectionParam = resolveMealHistoryFocusSection(params.focusSection);
  const focusTsParam = getFirstParam(params.focusTs);
  const focusSignature =
    dateParam || focusSectionParam
      ? (focusTsParam ?? `${dateParam ?? ""}:${focusSectionParam ?? ""}`)
      : null;

  const parsedDateParam = useMemo(() => {
    if (!dateParam) return null;
    const [y, m, d] = dateParam.split("-").map(Number);
    return new Date(y, m - 1, d);
  }, [dateParam]);

  const [tabOverride, setTabOverride] = useState<{
    key: string | null;
    tab: selectedTabType["mode"];
  }>({ key: null, tab: "weekly" });

  const selectedTab: selectedTabType["mode"] =
    dateParam && focusSignature && tabOverride.key !== focusSignature
      ? "daily"
      : tabOverride.tab;

  const setSelectedTab = (tab: selectedTabType["mode"]) => {
    setTabOverride({ key: focusSignature, tab });
  };

  const activeFocus: {
    id: MealHistoryFocusSectionId;
    nonce: string;
  } | null =
    focusSectionParam && focusSignature
      ? { id: focusSectionParam, nonce: focusSignature }
      : null;

  const { currentDate, setCurrentDate, startDate, endDate, next, prev } =
    useDateRange(selectedTab, {
      key: focusSignature,
      date: parsedDateParam,
    });

  const selectedDateKey = format(
    selectedTab === "daily" ? startDate : currentDate,
    "yyyy-MM-dd",
  );
  const formattedSelectedDay = format(
    selectedTab === "daily" ? startDate : currentDate,
    "PPP",
    { locale: getDateLocale(i18n.language) },
  );
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const routingStore = useAddMealRoutingStore();
  const todayDateKey = formatLocalDateKey(new Date());
  const appSignals = readAppUsageSignalsFromStorage();
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    selectedDateKey,
  );
  const weeklySmoothing = computeWeeklySmoothingSummary({
    dailyLogs: appSignals.dailyLogs,
    targetDate: selectedDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    enabled: routingStore.prefs.weeklySmoothingEnabled,
  });
  const hasHistoricalLock =
    selectedDateKey < todayDateKey &&
    Boolean(routingStore.prefs.targetSnapshotsByDate[selectedDateKey]);

  const handleOpenDayMeals = (targetDateKey = selectedDateKey) => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/daySummary",
      params: {
        startDate: targetDateKey,
        endDate: targetDateKey,
        returnTo: "/(auth)/(tabs)/(home)/mealHistory",
      },
    } as Href);
  };

  const handleSelectDay = (date: Date) => {
    setCurrentDate(date);
  };

  return (
    <FocusHighlightProvider
      targetId={activeFocus?.id ?? null}
      targetNonce={activeFocus?.nonce ?? null}
    >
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
          <FocusHighlight id="edit_meals" borderRadius={12}>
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
          </FocusHighlight>
          <Text className="px-1 text-[11px] text-gray-500 dark:text-gray-400">
            {t("mealHistory.editMealsHint")}
          </Text>
          {weeklySmoothing.evaluatedDays > 0 || hasHistoricalLock ? (
            <View
              testID="meal-history-smoothing-row"
              className="mt-1 flex-row flex-wrap items-center gap-1.5 px-1"
            >
              {weeklySmoothing.evaluatedDays > 0 ? (
                <View className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-zinc-800">
                  <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {[
                      t("mealHistory.weeklyAvgChip", {
                        avg: weeklySmoothing.rollingAverageKcal,
                        goal: weeklySmoothing.rollingGoalKcal,
                      }),
                      weeklySmoothing.trendStatus === "multi_day_overage"
                        ? t("mealHistory.trendMultiDayOverage", {
                            days: weeklySmoothing.overageStreakDays,
                          })
                        : weeklySmoothing.trendStatus === "mild_overage"
                          ? t("mealHistory.trendMildOverage")
                          : t("mealHistory.trendBalanced"),
                    ].join(" · ")}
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
          ) : null}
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
    </FocusHighlightProvider>
  );
};

export default MealHistory;
