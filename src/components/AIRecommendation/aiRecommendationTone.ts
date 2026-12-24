import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import type { NonMealKey, ScoreToneContext } from "./aiRecommendationTypes";

const NON_MEAL_SCENARIO_MAP: { id: string; key: NonMealKey }[] = [
  { id: "water_only_day", key: "waterOnly" },
  { id: "supplements_only_day", key: "supplementsOnly" },
  { id: "recovery_only_day", key: "recoveryOnly" },
  { id: "non_meal_partial_day", key: "nonMealPartial" },
];

export const resolveNonMealScenarioKey = (
  recommendation: AIRecommendation | null | undefined,
): NonMealKey | null => {
  if (!recommendation) return null;
  const match = NON_MEAL_SCENARIO_MAP.find((entry) =>
    recommendation.activeScenarios.some((badge) => badge.id === entry.id),
  );
  return match?.key ?? null;
};

export const resolveCompactBadgeStyle = (ctx: ScoreToneContext) => {
  if (ctx.hasScore) {
    return {
      bgClass: "bg-emerald-600 dark:bg-emerald-500",
      textClass: "text-sm text-white",
    };
  }
  if (ctx.hasNonMealState) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-[10px] text-sky-800 dark:text-sky-200",
    };
  }
  if (ctx.isDayPlan) {
    return {
      bgClass: "bg-emerald-100 dark:bg-emerald-950/70",
      textClass: "px-1 text-[10px] text-emerald-800 dark:text-emerald-200",
    };
  }
  return {
    bgClass: "bg-sky-100 dark:bg-sky-950/70",
    textClass: "px-1 text-[10px] text-sky-800 dark:text-sky-200",
  };
};

export const resolveHeaderBadgeStyle = (ctx: ScoreToneContext) => {
  if (ctx.hasScore) {
    return {
      bgClass: "bg-emerald-600 dark:bg-emerald-500",
      textClass: "text-lg font-black text-white",
    };
  }
  if (ctx.hasNonMealState) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200",
    };
  }
  if (ctx.isDayPlan) {
    return {
      bgClass: "bg-emerald-100 dark:bg-emerald-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-emerald-800 dark:text-emerald-200",
    };
  }
  if (ctx.isEarlyDayFocus) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200",
    };
  }
  return {
    bgClass: "bg-gray-200 dark:bg-zinc-700",
    textClass: "text-lg font-black text-gray-600 dark:text-gray-300",
  };
};

export const resolveNonScoreShortText = (
  t: TFunction,
  ctx: ScoreToneContext,
): string => {
  if (ctx.hasNonMealState) {
    return t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Short`);
  }
  if (ctx.isDayPlan) return t("aiRecommendation.ui.dayPlanScoreShort");
  if (ctx.isEarlyDayFocus) return t("aiRecommendation.ui.earlyDayScoreShort");
  return t("aiRecommendation.ui.noScoreShort");
};

export const resolveHeaderCopy = (
  t: TFunction,
  recommendation: AIRecommendation,
  ctx: ScoreToneContext,
) => {
  const localTime =
    recommendation.dailyContext.localTime ??
    t("aiRecommendation.ui.timeUnverifiedBadge");

  if (ctx.hasScore) {
    return {
      eyebrowText: t("aiRecommendation.ui.healthScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.scoreOutOfTen", {
        score: ctx.scoreValue,
      }),
      subtitleText: t("aiRecommendation.ui.inputsTracked", {
        count: recommendation.inputsActiveCount,
      }),
    };
  }
  if (ctx.hasNonMealState) {
    return {
      eyebrowText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Label`),
      heroTitleText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Title`),
      subtitleText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Subtitle`),
    };
  }
  if (ctx.isDayPlan) {
    return {
      eyebrowText: t("aiRecommendation.ui.dayPlanScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.dayPlanScoreTitle"),
      subtitleText: t("aiRecommendation.ui.dayPlanScoreSubtitle", {
        time: localTime,
      }),
    };
  }
  if (ctx.isEarlyDayFocus) {
    return {
      eyebrowText: t("aiRecommendation.ui.earlyDayScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.earlyDayScoreTitle"),
      subtitleText: t("aiRecommendation.ui.earlyDayScoreSubtitle", {
        time: localTime,
        count: recommendation.dailyContext.loggedMealsCount,
      }),
    };
  }
  return {
    eyebrowText: t("aiRecommendation.ui.healthScoreLabel"),
    heroTitleText: t("aiRecommendation.ui.noScoreTitle"),
    subtitleText: t("aiRecommendation.ui.noScoreSubtitle"),
  };
};
