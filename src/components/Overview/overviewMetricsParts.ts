import type { TFunction } from "i18next";
import { IconColors } from "@/src/constants/Colors";
import { translateText } from "@/src/i18n";
import { formatNumber, toFiniteNumber } from "@/src/components/shared/formatters";
export interface OverviewMacroBar {
  id: "carbs" | "protein" | "fat";
  label: string;
  color: string;
  text: string;
  ratio: number;
}

export interface OverviewLiveBadge {
  id: "off-day" | "beverage" | "overage";
  containerClass: string;
  textClass: string;
  text: string;
  tabular?: boolean;
}

type OverviewConsumedInput = {
  energy?: number;
  carbs?: number;
  protein?: number;
  fat?: number;
  fiber?: number;
  saturatedFat?: number;
};

type OverviewTargetsInput = {
  carbsGrams?: number;
  proteinGrams?: number;
  fatGrams?: number;
  fiberGrams?: number;
  saturatedFatCapGrams?: number;
};

type OverviewFallbackTargetsInput = {
  carbs?: number;
  protein?: number;
  fat?: number;
};

type OverviewLiveSnapshotInput = {
  offDayMode: boolean;
  beverageCalories: number;
  beverageCalorieSharePct: number;
  isOverDailyGoal: boolean;
  realOverageKcal: number;
};

export function computeOverviewCalories(params: {
  targetCalories: number;
  fallbackCalories: number;
  consumedEnergy?: number;
}) {
  const total =
    params.targetCalories > 0
      ? Math.round(params.targetCalories)
      : Math.max(0, Math.round(toFiniteNumber(params.fallbackCalories, 2400)));
  const consumedCalories = Math.round(
    Math.max(0, toFiniteNumber(params.consumedEnergy, 0)),
  );
  const isOverGoal = total < consumedCalories;
  const remainingAbs = Math.abs(Math.round(total - consumedCalories));
  const progressPct =
    total > 0
      ? Math.min(100, Math.round((consumedCalories / total) * 100))
      : 0;
  return { total, consumedCalories, isOverGoal, remainingAbs, progressPct };
}

export function readOverviewMacroTotals(params: {
  consumed: OverviewConsumedInput;
  targets: OverviewTargetsInput;
  fallbackTargets: OverviewFallbackTargetsInput;
}) {
  const { consumed, targets, fallbackTargets } = params;
  const carbs = Math.max(0, toFiniteNumber(consumed.carbs, 0));
  const protein = Math.max(0, toFiniteNumber(consumed.protein, 0));
  const fat = Math.max(0, toFiniteNumber(consumed.fat, 0));
  const fiber = Math.max(0, toFiniteNumber(consumed.fiber, 0));
  const saturatedFat = Math.max(0, toFiniteNumber(consumed.saturatedFat, 0));
  const maxCarbs = Math.max(
    1,
    toFiniteNumber(targets.carbsGrams, 0) ||
      toFiniteNumber(fallbackTargets.carbs, 300),
  );
  const maxProtein = Math.max(
    1,
    toFiniteNumber(targets.proteinGrams, 0) ||
      toFiniteNumber(fallbackTargets.protein, 100),
  );
  const maxFat = Math.max(
    1,
    toFiniteNumber(targets.fatGrams, 0) ||
      toFiniteNumber(fallbackTargets.fat, 70),
  );
  const fiberTarget = Math.max(0, toFiniteNumber(targets.fiberGrams, 0));
  const satFatCap = Math.max(0, toFiniteNumber(targets.saturatedFatCapGrams, 0));
  return {
    carbs,
    protein,
    fat,
    fiber,
    saturatedFat,
    maxCarbs,
    maxProtein,
    maxFat,
    fiberTarget,
    satFatCap,
  };
}

export function buildOverviewMacroBars(params: {
  t: TFunction;
  hideNumbers: boolean;
  macros: ReturnType<typeof readOverviewMacroTotals>;
}): OverviewMacroBar[] {
  const { t, hideNumbers, macros } = params;
  const hiddenToken = t("Overview.NUMBERS_HIDDEN_VALUE");
  const separator = translateText(" / ");
  const space = translateText(" ");
  const gramsUnit = t("General.GR");
  const formatMacro = (value: number, max: number) =>
    hideNumbers
      ? hiddenToken
      : `${formatNumber(value, { maxFractionDigits: 0 })}${separator}${max}${space}${gramsUnit}`;
  return [
    {
      id: "carbs",
      label: t("General.CARBS"),
      color: IconColors.carbohydrate,
      text: formatMacro(macros.carbs, macros.maxCarbs),
      ratio: macros.carbs / macros.maxCarbs,
    },
    {
      id: "protein",
      label: t("General.PROTEIN"),
      color: IconColors.protein,
      text: formatMacro(macros.protein, macros.maxProtein),
      ratio: macros.protein / macros.maxProtein,
    },
    {
      id: "fat",
      label: t("General.FAT"),
      color: IconColors.fat,
      text: formatMacro(macros.fat, macros.maxFat),
      ratio: macros.fat / macros.maxFat,
    },
  ];
}

export function buildOverviewLiveBadges(
  t: TFunction,
  liveSnapshot: OverviewLiveSnapshotInput,
): OverviewLiveBadge[] {
  const badges: OverviewLiveBadge[] = [];
  if (liveSnapshot.offDayMode) {
    badges.push({
      id: "off-day",
      containerClass: "rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60",
      textClass: "text-[10px] font-bold text-indigo-800 dark:text-indigo-200",
      text: t("Overview.OFF_DAY_BADGE"),
    });
  }
  if (liveSnapshot.beverageCalories > 0) {
    badges.push({
      id: "beverage",
      containerClass: "rounded-full bg-sky-100 px-2 py-0.5 dark:bg-sky-950/60",
      textClass: "text-[10px] font-semibold text-sky-800 dark:text-sky-200",
      text: t("Overview.BEVERAGE_SHARE", {
        kcal: liveSnapshot.beverageCalories,
        pct: liveSnapshot.beverageCalorieSharePct,
      }),
      tabular: true,
    });
  }
  if (liveSnapshot.isOverDailyGoal && !liveSnapshot.offDayMode) {
    badges.push({
      id: "overage",
      containerClass: "rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-950/60",
      textClass: "text-[10px] font-semibold text-amber-800 dark:text-amber-200",
      text: t("Overview.OVERAGE_BADGE", {
        kcal: liveSnapshot.realOverageKcal,
      }),
      tabular: true,
    });
  }
  return badges;
}
