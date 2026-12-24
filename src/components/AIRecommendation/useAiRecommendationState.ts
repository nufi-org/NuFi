import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { useProportionalScale, type WidgetGridSize } from "@/src/utils/scaling";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { recordTelemetry } from "@/src/components/shared/telemetry";
import {
  adaptRecommendationPayload,
  resolveAiDegradationState,
} from "./recommendationAdapter";
import {
  buildCompactModel,
  buildFoodQualityModel,
  buildHeaderModel,
  buildLiveSyncModel,
  buildTargetTiles,
} from "./aiRecommendationModels";
import {
  buildAiPillarRowDefs,
  buildAiPillarsModel,
  buildAiStatusModel,
  deriveAiScopeState,
} from "./aiRecommendationStateBuilders";
import { useAiRecommendationActions } from "./useAiRecommendationActions";
import type {
  AiHistoryModel,
  AiOverviewModel,
  AiRecommendationsModel,
  AiTargetsModel,
} from "./aiRecommendationTypes";

export * from "./aiRecommendationTypes";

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
  const enabled = getFeatureFlag("aiRecommendationsEnabled");

  const query = useAIRecommendation({ date });
  const { effectiveDate, isLoading, isFetching, isError, refetch } = query;
  const queryError = (query as { error?: unknown }).error;

  const adapted = useMemo(
    () => adaptRecommendationPayload(query.recommendation),
    [query.recommendation],
  );
  const recommendation = adapted.data ?? undefined;

  const degradationKind = useMemo(
    () =>
      resolveAiDegradationState({
        enabled,
        isLoading,
        isError,
        error: queryError,
        adapted,
      }),
    [adapted, enabled, isError, isLoading, queryError],
  );

  useEffect(() => {
    if (degradationKind !== "ready" && degradationKind !== "loading") {
      recordTelemetry("ai.degraded_state", { state: degradationKind });
    }
  }, [degradationKind]);

  const {
    actionsModel,
    handleOpenContextBadgeSource,
    handleRefetch,
    lastCorrelationId,
  } = useAiRecommendationActions({
    effectiveDate,
    systemTier,
    recommendation,
    refetch,
  });

  const chevronName: "chevron-back" | "chevron-forward" = isRtl
    ? "chevron-back"
    : "chevron-forward";
  const heroScoreSize = Math.round(
    gridDefaultSize(compact ? 42 : 56, size, { min: 36, max: 64 }),
  );
  const heroTitleSize = Math.round(
    responsiveSize(compact ? 15 : 18, { min: 14, max: 22 }),
  );

  const scope = useMemo(
    () => deriveAiScopeState(recommendation),
    [recommendation],
  );

  const pillarRows = useMemo(() => buildAiPillarRowDefs(t), [t]);
  const targetsConfigured = recommendation?.dailyContext?.targetsConfigured !== false;
  const targetTiles = useMemo(
    () => (recommendation ? buildTargetTiles(t, recommendation, targetsConfigured) : []),
    [recommendation, t, targetsConfigured],
  );

  const statusModel = useMemo(
    () => buildAiStatusModel(t, degradationKind),
    [degradationKind, t],
  );

  const compactModel = useMemo(
    () =>
      recommendation
        ? buildCompactModel({
            t,
            heroScoreSize,
            heroTitleSize,
            chevronName,
            recommendation,
            ctx: scope.toneContext,
          })
        : null,
    [chevronName, heroScoreSize, heroTitleSize, recommendation, scope.toneContext, t],
  );

  const headerModel = useMemo(
    () =>
      recommendation
        ? buildHeaderModel({
            t,
            isRtl,
            isFetching,
            heroScoreSize,
            heroTitleSize,
            chevronName,
            recommendation,
            ctx: scope.toneContext,
          })
        : null,
    [chevronName, heroScoreSize, heroTitleSize, isFetching, isRtl, recommendation, scope.toneContext, t],
  );

  const overviewModel = useMemo<AiOverviewModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.overviewSummaryTitle"),
            comments: recommendation.comments,
            topPriorityLabel: t("aiRecommendation.ui.topPriorityLabel"),
            suggestions: recommendation.suggestions,
          }
        : null,
    [recommendation, t],
  );

  const pillarsModel = useMemo(
    () =>
      buildAiPillarsModel({
        t,
        recommendation,
        pillarRows,
        hasNonMealState: scope.hasNonMealState,
      }),
    [pillarRows, recommendation, scope.hasNonMealState, t],
  );

  const targetsModel = useMemo<AiTargetsModel>(
    () => ({ title: t("aiRecommendation.ui.targetsOverviewTitle"), tiles: targetTiles }),
    [t, targetTiles],
  );

  const recommendationsModel = useMemo<AiRecommendationsModel | null>(
    () =>
      recommendation
        ? { title: t("aiRecommendation.ui.recommendationsTitle"), items: recommendation.recommendations }
        : null,
    [recommendation, t],
  );

  const foodQualityModel = useMemo(
    () => (recommendation ? buildFoodQualityModel(t, recommendation, scope.toneContext) : null),
    [recommendation, scope.toneContext, t],
  );

  const liveSyncModel = useMemo(
    () => (recommendation ? buildLiveSyncModel(t, recommendation) : null),
    [recommendation, t],
  );

  const historyModel = useMemo<AiHistoryModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.historyTitle"),
            summary: recommendation.historySummary,
            repeatedLabel: t("aiRecommendation.ui.historyRepeatedLabel"),
            repeatedFoods: recommendation.historyInsights.repeatedFoods,
          }
        : null,
    [recommendation, t],
  );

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
    handleRefetch,
    lastCorrelationId,
    handleOpenContextBadgeSource,
    chevronName,
    heroScoreSize,
    heroTitleSize,
    scoreValue: scope.scoreValue,
    hasScore: scope.hasScore,
    isDayPlan: scope.isDayPlan,
    isEarlyDayFocus: scope.isEarlyDayFocus,
    nonMealScenarioKey: scope.nonMealScenarioKey,
    hasNonMealState: scope.hasNonMealState,
    pillarRows,
    targetTiles,
    statusModel,
    compactModel,
    headerModel,
    overviewModel,
    pillarsModel,
    targetsModel,
    recommendationsModel,
    foodQualityModel,
    liveSyncModel,
    historyModel,
    actionsModel,
  };
}
