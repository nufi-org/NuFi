import type { TFunction } from "i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type {
  AIRecommendation,
  UnifiedAdvisorSelection,
} from "@/src/utils/aiRecommendations";
import type { DailyTrackedNutritionTotals } from "@/src/utils/nutritionSystem";

export type AdvisorBadgeTone = "emerald" | "emerald_soft" | "slate" | "sky";

export interface AdvisorStatusBadgeModel {
  testID?: string;
  tone: AdvisorBadgeTone;
  label: string;
  tabular?: boolean;
}

export interface UnderloggedBannerModel {
  calories: number;
  target: number;
}

export interface InsightsCardViewModel {
  chevronName: "chevron-back" | "chevron-forward";
  underloggedBanner: UnderloggedBannerModel | null;
  advisorBadge: AdvisorStatusBadgeModel | null;
  advisorSubtitle: string;
  aiSignalsCount: number;
  adherenceText: string;
  unlockedText: string;
  onPressAiRecommendation: () => void;
  onPressMicronutrients: () => void;
  onPressNutritionSystem: () => void;
}

interface NonMealScenarioBadgeSpec {
  scenarioId: string;
  labelKey: string;
}

const NON_MEAL_SCENARIO_BADGES: readonly NonMealScenarioBadgeSpec[] = [
  {
    scenarioId: "water_only_day",
    labelKey: "aiRecommendation.homeCard.waterOnlyBadge",
  },
  {
    scenarioId: "supplements_only_day",
    labelKey: "aiRecommendation.homeCard.supplementsOnlyBadge",
  },
  {
    scenarioId: "recovery_only_day",
    labelKey: "aiRecommendation.homeCard.recoveryOnlyBadge",
  },
  {
    scenarioId: "non_meal_partial_day",
    labelKey: "aiRecommendation.homeCard.nonMealPartialBadge",
  },
];

export const ADVISOR_BADGE_STYLES: Record<
  AdvisorBadgeTone,
  { container: string; text: string }
> = {
  emerald: {
    container: "rounded-md bg-emerald-600 px-1.5 py-0.5 dark:bg-emerald-500",
    text: "text-[10px] font-black text-white",
  },
  emerald_soft: {
    container: "rounded-md bg-emerald-100 px-1.5 py-0.5 dark:bg-emerald-950/70",
    text: "text-[10px] font-bold text-emerald-800 dark:text-emerald-200",
  },
  slate: {
    container: "rounded-md bg-slate-200 px-1.5 py-0.5 dark:bg-zinc-800",
    text: "text-[10px] font-bold text-slate-700 dark:text-slate-300",
  },
  sky: {
    container: "rounded-md bg-sky-100 px-1.5 py-0.5 dark:bg-sky-950/70",
    text: "text-[10px] font-bold text-sky-800 dark:text-sky-200",
  },
};

export function resolveAdvisorStatusBadge(params: {
  recommendation: AIRecommendation | null | undefined;
  unifiedAdvisorState: UnifiedAdvisorSelection;
  t: TFunction;
  language?: string;
}): AdvisorStatusBadgeModel | null {
  const { recommendation, unifiedAdvisorState, t, language } = params;
  const aiScore = recommendation?.scoreBreakdown.overall;

  if (typeof aiScore === "number") {
    return {
      tone: "emerald",
      label: t("aiRecommendation.homeCard.scoreLabel", { score: aiScore }),
      tabular: true,
    };
  }

  if (!recommendation) {
    return null;
  }

  if (unifiedAdvisorState.downgradedToUnverified) {
    return {
      testID: "home-ai-unverified-badge",
      tone: "slate",
      label: safeTranslate(
        t,
        "aiRecommendation.ui.fallbackNeutralLabel",
        undefined,
        { language },
      ),
    };
  }

  if (!unifiedAdvisorState.timeBindingApplied) {
    return {
      testID: "home-ai-time-unverified-badge",
      tone: "slate",
      label: safeTranslate(
        t,
        "aiRecommendation.ui.timeUnverifiedBadge",
        undefined,
        { language },
      ),
    };
  }

  const matchedScenario = NON_MEAL_SCENARIO_BADGES.find((spec) =>
    recommendation.activeScenarios.some((s) => s.id === spec.scenarioId),
  );
  if (matchedScenario) {
    return {
      testID: "home-ai-non-meal-badge",
      tone: "sky",
      label: safeTranslate(t, matchedScenario.labelKey, undefined, {
        language,
      }),
    };
  }

  const planKey =
    unifiedAdvisorState.evaluationScope === "partial_day"
      ? "aiRecommendation.homeCard.partialDayBadge"
      : "aiRecommendation.homeCard.dayPlanBadge";

  return {
    tone: "emerald_soft",
    label: safeTranslate(t, planKey, undefined, { language }),
  };
}

export function buildUnderloggedBannerModel(params: {
  dayLog: DailyTrackedNutritionTotals | undefined;
  targetCalories: number;
  flagged: boolean;
  suppressCapBanner: boolean;
}): UnderloggedBannerModel | null {
  if (!params.dayLog) return null;
  if (!params.flagged) return null;
  if (params.suppressCapBanner) return null;
  const rawCalories = params.dayLog.calories;
  const safeCalories =
    typeof rawCalories === "number" && Number.isFinite(rawCalories)
      ? Math.max(0, rawCalories)
      : 0;
  return {
    calories: Math.round(safeCalories),
    target: Math.round(params.targetCalories),
  };
}
