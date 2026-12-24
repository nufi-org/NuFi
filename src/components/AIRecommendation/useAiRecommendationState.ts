import { useCallback, useMemo } from "react";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { ScoreBreakdown } from "@/src/utils/aiRecommendations";
import { resolveAdvisorContextNavigationTarget } from "@/src/utils/navigation/advisorContextTarget";
import { useProportionalScale, type WidgetGridSize } from "@/src/utils/scaling";

interface UseAiRecommendationStateProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

export function useAiRecommendationState({
  date,
  compact = false,
  size = "full",
}: UseAiRecommendationStateProps) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const { responsiveSize, gridDefaultSize } = useProportionalScale();
  const {
    recommendation,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAIRecommendation({ date });

  const handleOpenContextBadgeSource = useCallback(
    (badgeId: string) => {
      const target = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier,
        caffeineMg: recommendation?.targetsSnapshot.caffeineMg,
        caffeineLimitMg: recommendation?.targetsSnapshot.caffeineLimitMg,
      });
      router.push({
        pathname: target.pathname,
        params: target.params,
      } as Href);
    },
    [
      effectiveDate,
      recommendation?.targetsSnapshot.caffeineLimitMg,
      recommendation?.targetsSnapshot.caffeineMg,
      systemTier,
    ],
  );

  const chevronName = (isRtl ? "chevron-back" : "chevron-forward") as
    | "chevron-back"
    | "chevron-forward";

  const heroScoreSize = Math.round(
    gridDefaultSize(compact ? 42 : 56, size, { min: 36, max: 64 }),
  );
  const heroTitleSize = Math.round(
    responsiveSize(compact ? 15 : 18, { min: 14, max: 22 }),
  );

  const scoreValue = recommendation?.scoreBreakdown.overall ?? null;
  const hasScore = typeof scoreValue === "number";

  const evaluationScope =
    recommendation?.evaluationScope ??
    recommendation?.dailyContext?.evaluationScope ??
    (recommendation?.dailyContext?.loggedMealsCount === 0
      ? "day_plan"
      : "partial_day");
  const isDayPlan = evaluationScope === "day_plan";
  const isEarlyDayFocus = Boolean(
    recommendation?.dailyContext?.suppressDayVerdict ||
      evaluationScope === "partial_day",
  );

  const nonMealScenarioKey = useMemo(() => {
    if (!recommendation) return null;
    if (recommendation.activeScenarios.some((s) => s.id === "water_only_day")) {
      return "waterOnly";
    }
    if (
      recommendation.activeScenarios.some((s) => s.id === "supplements_only_day")
    ) {
      return "supplementsOnly";
    }
    if (
      recommendation.activeScenarios.some((s) => s.id === "recovery_only_day")
    ) {
      return "recoveryOnly";
    }
    if (
      recommendation.activeScenarios.some((s) => s.id === "non_meal_partial_day")
    ) {
      return "nonMealPartial";
    }
    return null;
  }, [recommendation]);

  const hasNonMealState = !hasScore && nonMealScenarioKey !== null;

  const pillarRows: { key: keyof Omit<ScoreBreakdown, "overall">; label: string }[] =
    useMemo(
      () => [
        {
          key: "macroAlignment",
          label: t("aiRecommendation.pillars.macroAlignment"),
        },
        { key: "foodQuality", label: t("aiRecommendation.pillars.foodQuality") },
        { key: "hydration", label: t("aiRecommendation.pillars.hydration") },
        {
          key: "micronutrients",
          label: t("aiRecommendation.pillars.micronutrients"),
        },
        {
          key: "recoveryAndTiming",
          label: t("aiRecommendation.pillars.recoveryAndTiming"),
        },
      ],
      [t],
    );

  const targetsConfigured =
    recommendation?.dailyContext?.targetsConfigured !== false;

  const targetTiles = useMemo(() => {
    if (!recommendation) return [];
    const ts = recommendation.targetsSnapshot;
    return [
      {
        id: "calories",
        label: t("aiRecommendation.ui.caloriesLabel"),
        value: targetsConfigured
          ? `${ts.caloriesConsumed} / ${ts.caloriesTarget} ${t("aiRecommendation.ui.kcalUnit")}`
          : `${ts.caloriesConsumed} ${t("aiRecommendation.ui.kcalUnit")}`,
      },
      {
        id: "protein",
        label: t("aiRecommendation.ui.proteinLabel"),
        value: targetsConfigured
          ? `${ts.proteinConsumed} / ${ts.proteinTarget} ${t("aiRecommendation.ui.gramsUnit")}`
          : `${ts.proteinConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
      },
      {
        id: "carbs",
        label: t("aiRecommendation.ui.carbsLabel"),
        value: targetsConfigured
          ? `${ts.carbsConsumed} / ${ts.carbsTarget} ${t("aiRecommendation.ui.gramsUnit")}`
          : `${ts.carbsConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
      },
      {
        id: "fat",
        label: t("aiRecommendation.ui.fatLabel"),
        value: targetsConfigured
          ? `${ts.fatConsumed} / ${ts.fatTarget} ${t("aiRecommendation.ui.gramsUnit")}`
          : `${ts.fatConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
      },
      {
        id: "fiber",
        label: t("aiRecommendation.ui.fiberLabel"),
        value: targetsConfigured
          ? `${ts.fiberConsumed} / ${ts.fiberTarget} ${t("aiRecommendation.ui.gramsUnit")}`
          : `${ts.fiberConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
      },
      {
        id: "water",
        label: t("aiRecommendation.ui.waterLabel"),
        value: targetsConfigured
          ? `${ts.waterConsumedMl} / ${ts.waterTargetMl} ${t("aiRecommendation.ui.mlUnit")}`
          : `${ts.waterConsumedMl} ${t("aiRecommendation.ui.mlUnit")}`,
      },
      {
        id: "caffeine",
        label: t("aiRecommendation.ui.caffeineLabel"),
        value: `${ts.caffeineMg} / ${ts.caffeineLimitMg} ${t("aiRecommendation.ui.mgUnit")}`,
      },
    ];
  }, [recommendation, t, targetsConfigured]);

  return {
    t,
    i18n,
    isRtl,
    systemTier,
    recommendation,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
    handleOpenContextBadgeSource,
    chevronName,
    heroScoreSize,
    heroTitleSize,
    scoreValue,
    hasScore,
    isDayPlan,
    isEarlyDayFocus,
    nonMealScenarioKey,
    hasNonMealState,
    pillarRows,
    targetTiles,
  };
}
