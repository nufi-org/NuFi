import {
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import { useColorScheme } from "nativewind";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useMealHistoryMetrics } from "./useMealHistoryMetrics";
import { useMealHistoryState } from "./useMealHistoryState";
import {
  MealHistoryCharts,
  MealHistoryControls,
  MealHistoryEditSection,
} from "./MealHistorySections";

const MealHistory = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRTL = i18n.dir() === "rtl";
  const history = useMealHistoryState();
  const metrics = useMealHistoryMetrics({
    selectedTab: history.selectedTab,
    startDate: history.startDate,
    endDate: history.endDate,
    currentDate: history.currentDate,
    setCurrentDate: history.setCurrentDate,
    language: i18n.language,
  });

  return (
    <FocusHighlightProvider
      targetId={history.activeFocus?.id ?? null}
      targetNonce={history.activeFocus?.nonce ?? null}
    >
      <View className="flex-1 bg-white p-4 dark:bg-black">
        <MealHistoryControls
          t={t}
          language={i18n.language}
          selectedTab={history.selectedTab}
          onSelectTab={history.setSelectedTab}
          startDate={metrics.startDate}
          endDate={metrics.endDate}
          selectedDateKey={metrics.selectedDateKey}
          onPressBack={history.prev}
          onPressForward={history.next}
        />
        <MealHistoryEditSection
          t={t}
          isDark={isDark}
          isRTL={isRTL}
          selectedDateKey={metrics.selectedDateKey}
          formattedSelectedDay={metrics.formattedSelectedDay}
          onOpenDayMeals={metrics.handleOpenDayMeals}
          weeklySmoothing={metrics.weeklySmoothing}
          hasHistoricalLock={metrics.hasHistoricalLock}
        />
        <MealHistoryCharts
          selectedTab={history.selectedTab}
          startDate={metrics.startDate}
          endDate={metrics.endDate}
          selectedDateKey={metrics.selectedDateKey}
          onSelectDay={metrics.handleSelectDay}
        />
      </View>
    </FocusHighlightProvider>
  );
};

export default MealHistory;
