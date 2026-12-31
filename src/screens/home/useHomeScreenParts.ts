import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { format } from "date-fns";
import { useFocusEffect } from "expo-router";
import {
  getBuiltInWidgets,
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  evaluateNutritionCapabilities,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import type { HomeDailyTargetsSummary } from "./HomeWidgetRenderer";

type DateRange = {
  startDate: string;
  endDate: string;
};

export function useHomeWidgetsRegistry() {
  const [widgets, setWidgets] = useState<CustomizableWidget[]>(() =>
    getBuiltInWidgets("home"),
  );
  const nutritionState = useNutritionSystemStore((state) => state.state);
  const nutritionPlan = useNutritionSystemStore((state) => state.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (state) => state.usageSignalsRevision,
  );
  const hydrateNutrition = useNutritionSystemStore((state) => state.hydrate);
  const syncUsageSignals = useNutritionSystemStore(
    (state) => state.syncUsageSignals,
  );
  useEffect(() => {
    hydrateNutrition();
  }, [hydrateNutrition]);
  useFocusEffect(
    useCallback(() => {
      hydrateNutrition();
      syncUsageSignals();
      let active = true;
      void getUnifiedWidgetRegistry("home").then(
        (loaded) => {
          if (active) {
            setWidgets((previous) =>
              previous.length === loaded.length &&
              previous.every((widget, index) => widget === loaded[index])
                ? previous
                : loaded,
            );
          }
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, [hydrateNutrition, syncUsageSignals]),
  );
  return {
    widgets,
    nutritionState,
    nutritionPlan,
    usageSignalsRevision,
  };
}

export function useHomeDateRange(initializeForDay: (day: string) => void) {
  const [selectedDateRange, setSelectedDateRange] = useState<DateRange>(() => {
    const initialDay = format(new Date(), "yyyy-MM-dd");
    return { startDate: initialDay, endDate: initialDay };
  });
  const handleDateChange = useCallback(
    (date: Date) => {
      if (!(date instanceof Date) || Number.isNaN(date.getTime())) return;
      const selectedDay = format(date, "yyyy-MM-dd");
      setSelectedDateRange((current) =>
        current.startDate === selectedDay && current.endDate === selectedDay
          ? current
          : { startDate: selectedDay, endDate: selectedDay },
      );
      initializeForDay(selectedDay);
    },
    [initializeForDay],
  );
  return { selectedDateRange, handleDateChange };
}

const buildHomeDailyTargets = (
  activeTargets: ReturnType<typeof resolveActiveDailyTargets>,
): HomeDailyTargetsSummary => ({
  tier: activeTargets.tier,
  tdeeKcal: activeTargets.tdeeKcal,
  bmrKcal: activeTargets.bmrKcal,
  isDayAdjusted: activeTargets.isDayAdjusted,
  dayOfWeek: activeTargets.dayOfWeek,
  hydrationTargetMl: activeTargets.hydrationTargetMl,
});

export function useHomeTargetsModel(params: {
  nutritionState: ReturnType<
    typeof useNutritionSystemStore.getState
  >["state"];
  nutritionPlan: ReturnType<typeof useNutritionSystemStore.getState>["plan"];
  startDate: string;
  usageSignalsRevision: number;
}) {
  const { nutritionState, nutritionPlan, startDate, usageSignalsRevision } =
    params;
  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );
  const nutritionEvaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        startDate,
        appSignals,
      ),
    [nutritionState, nutritionPlan, startDate, appSignals],
  );
  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(
        nutritionState,
        nutritionPlan,
        startDate,
        nutritionEvaluation,
      ),
    [nutritionState, nutritionPlan, startDate, nutritionEvaluation],
  );
  const dailyTargets = useMemo(
    () => buildHomeDailyTargets(activeTargets),
    [activeTargets],
  );
  return { dailyTargets };
}
