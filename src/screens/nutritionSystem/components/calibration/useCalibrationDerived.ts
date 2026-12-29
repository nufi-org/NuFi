import { useMemo, useState } from "react";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { summarizeWeeklyScheduleState } from "@/src/utils/nutritionSystem";
import type { DailyStateTag } from "@/src/types/nutritionSystem";

export const DEFAULT_VISIBLE_CHECKINS = 5;

export const useCalibrationDerived = () => {
  const sex = useNutritionSystemStore((s) => s.state.profile.sex);
  const weeklySchedule = useNutritionSystemStore(
    (s) => s.state.weeklySchedule,
  );
  const checkIns = useNutritionSystemStore((s) => s.state.checkIns);
  const [showAllCheckIns, setShowAllCheckIns] = useState(false);

  const weeklySummary = useMemo(
    () => summarizeWeeklyScheduleState(weeklySchedule),
    [weeklySchedule],
  );
  const activeSummaryTags = useMemo(
    () =>
      (
        Object.entries(weeklySummary.tagCounts) as [DailyStateTag, number][]
      ).filter(([tag]) => tag !== "menstrual_shift" || sex === "female"),
    [sex, weeklySummary.tagCounts],
  );
  const visibleCheckIns = useMemo(() => {
    const reversed = [...checkIns].reverse();
    return showAllCheckIns
      ? reversed
      : reversed.slice(0, DEFAULT_VISIBLE_CHECKINS);
  }, [checkIns, showAllCheckIns]);

  return {
    checkIns,
    weeklySummary,
    activeSummaryTags,
    visibleCheckIns,
    showAllCheckIns,
    setShowAllCheckIns,
  };
};
