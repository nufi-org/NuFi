import type { TFunction } from "i18next";
import {
  type OverviewLiveBadge,
  type OverviewMacroBar,
  buildOverviewLiveBadges,
  buildOverviewMacroBars,
  computeOverviewCalories,
  readOverviewMacroTotals,
} from "./overviewMetricsParts";

export type { OverviewLiveBadge, OverviewMacroBar } from "./overviewMetricsParts";

export interface OverviewMetricsData {
  total: number;
  consumedCalories: number;
  remainingAbs: number;
  isOverGoal: boolean;
  progressPct: number;
  macroBars: OverviewMacroBar[];
  fiberSummary: string;
  satFatSummary: string;
  isSatFatOverCap: boolean;
  liveBadges: OverviewLiveBadge[];
}

type OverviewMetricsParams = {
  t: TFunction;
  hideNumbers: boolean;
  targetCalories: number;
  fallbackCalories: number;
  consumed: {
    energy?: number;
    carbs?: number;
    protein?: number;
    fat?: number;
    fiber?: number;
    saturatedFat?: number;
  };
  targets: {
    carbsGrams?: number;
    proteinGrams?: number;
    fatGrams?: number;
    fiberGrams?: number;
    saturatedFatCapGrams?: number;
  };
  fallbackTargets: {
    carbs?: number;
    protein?: number;
    fat?: number;
  };
  liveSnapshot: {
    offDayMode: boolean;
    beverageCalories: number;
    beverageCalorieSharePct: number;
    isOverDailyGoal: boolean;
    realOverageKcal: number;
  };
};

export const buildOverviewMetrics = (
  params: OverviewMetricsParams,
): OverviewMetricsData => {
  const { t, hideNumbers, targetCalories, fallbackCalories, consumed, targets, fallbackTargets, liveSnapshot } = params;
  const calories = computeOverviewCalories({
    targetCalories,
    fallbackCalories,
    consumedEnergy: consumed.energy,
  });
  const macros = readOverviewMacroTotals({ consumed, targets, fallbackTargets });
  const gramsUnit = t("General.GR");

  return {
    ...calories,
    macroBars: buildOverviewMacroBars({ t, hideNumbers, macros }),
    fiberSummary: `${t("nutritionSystem.dashboard.fiberLabel")}: ${Math.round(macros.fiber)} / ${macros.fiberTarget} ${gramsUnit}`,
    satFatSummary: `${t("nutritionSystem.dashboard.satFatCapLabel")}: ${Math.round(macros.saturatedFat)} / ≤${macros.satFatCap} ${gramsUnit}`,
    isSatFatOverCap: macros.saturatedFat > macros.satFatCap,
    liveBadges: buildOverviewLiveBadges(t, liveSnapshot),
  };
};
