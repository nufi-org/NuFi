import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useMeals from "@/src/query/hooks/useMeals";
import useMe from "@/src/query/hooks/useMe";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import type { Food } from "@/src/screens/home/types";
import {
  useOverviewLiveSnapshot,
  useOverviewMetricsModel,
  useOverviewNutritionSignals,
} from "./useOverviewControllerParts";

export function useOverviewController(startDate: string, endDate: string) {
  const { t } = useTranslation();
  const [hideNumbers, setHideNumbers] = useState(false);
  const { meals } = useMeals({ startDate, endDate });
  const { me } = useMe();
  const signals = useOverviewNutritionSignals(startDate);
  const totalCalories = useMemo(
    () => calculateTotalCalories(meals as Record<string, Food[]>),
    [meals],
  );
  const liveSnapshot = useOverviewLiveSnapshot({
    startDate,
    signals,
    meals,
    fallbackTargetCalories: me?.nutritionalNeed?.calories,
  });
  const showPrecisionSecondaryRow =
    signals.nutritionState.systemTier !== "standard" ||
    signals.evaluation.unlockedCapabilities.some(
      (cap) => cap.id === "precision_macros_and_fiber",
    );
  const metrics = useOverviewMetricsModel({
    t,
    hideNumbers,
    signals,
    totalCalories,
    liveSnapshot,
    nutritionalNeed: me?.nutritionalNeed,
  });
  const toggleHideNumbers = useCallback(() => {
    setHideNumbers((prev) => !prev);
  }, []);
  return {
    hideNumbers,
    toggleHideNumbers,
    showPrecisionSecondaryRow,
    metrics,
  };
}
