import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import { router, type Href } from "expo-router";
import { format } from "date-fns";
import {
  computeWeeklySmoothingSummary,
  formatLocalDateKey,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import {
  resolveHasHistoricalLock,
  resolveMealHistoryDisplayDate,
} from "./mealHistoryModel";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";

const useMealHistoryLabels = ({
  selectedTab,
  startDate,
  currentDate,
  language,
}: {
  selectedTab: "daily" | "weekly" | "monthly";
  startDate: Date;
  currentDate: Date;
  language: string;
}) => {
  const displayDate = resolveMealHistoryDisplayDate(
    selectedTab,
    startDate,
    currentDate,
  );
  return {
    selectedDateKey: format(displayDate, "yyyy-MM-dd"),
    formattedSelectedDay: format(displayDate, "PPP", {
      locale: getDateLocale(language),
    }),
  };
};

const useMealHistorySummaries = ({ selectedDateKey }: { selectedDateKey: string }) => {
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const routingStore = useAddMealRoutingStore();
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    selectedDateKey,
  );
  const weeklySmoothing = computeWeeklySmoothingSummary({
    dailyLogs: readAppUsageSignalsFromStorage().dailyLogs,
    targetDate: selectedDateKey,
    dailyGoalKcal: activeTargets.targetCalories,
    enabled: routingStore.prefs.weeklySmoothingEnabled,
  });
  const hasHistoricalLock = resolveHasHistoricalLock({
    selectedDateKey,
    todayDateKey: formatLocalDateKey(new Date()),
    targetSnapshotsByDate: routingStore.prefs.targetSnapshotsByDate,
  });
  return { weeklySmoothing, hasHistoricalLock };
};

export const useMealHistoryMetrics = ({
  selectedTab,
  startDate,
  endDate,
  currentDate,
  setCurrentDate,
  language,
}: {
  selectedTab: "daily" | "weekly" | "monthly";
  startDate: Date;
  endDate: Date;
  currentDate: Date;
  setCurrentDate: (date: Date) => void;
  language: string;
}) => {
  const { selectedDateKey, formattedSelectedDay } = useMealHistoryLabels({
    selectedTab,
    startDate,
    currentDate,
    language,
  });
  const { weeklySmoothing, hasHistoricalLock } = useMealHistorySummaries({
    selectedDateKey,
  });

  const handleOpenDayMeals = (targetDateKey = selectedDateKey) => {
    registerJumpIntent(
      "/(auth)/(tabs)/(home)/mealHistory",
      "/(auth)/(tabs)/(home)/daySummary",
    );
    router.push({
      pathname: "/(auth)/(tabs)/(home)/daySummary",
      params: {
        startDate: targetDateKey,
        endDate: targetDateKey,
        returnTo: "/(auth)/(tabs)/(home)/mealHistory",
      },
    } as Href);
  };
  const handleSelectDay = (date: Date) => setCurrentDate(date);

  return {
    startDate,
    endDate,
    selectedDateKey,
    formattedSelectedDay,
    weeklySmoothing,
    hasHistoricalLock,
    handleOpenDayMeals,
    handleSelectDay,
  };
};
