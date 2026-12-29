import type { WidgetGridSize } from "@/src/utils/scaling";
import { useAiRecommendationContentModels } from "./useAiRecommendationContentModels";
import { useAiRecommendationData } from "./useAiRecommendationData";
import { useAiRecommendationInsightModels } from "./useAiRecommendationInsightModels";
import { useAiRecommendationLayout } from "./useAiRecommendationLayout";
import { useAiRecommendationPresentationModels } from "./useAiRecommendationPresentationModels";
import { useAiRecommendationScopeData } from "./useAiRecommendationScopeData";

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
  const base = useAiRecommendationData({ date });
  const layout = useAiRecommendationLayout({
    compact,
    size,
    isRtl: base.isRtl,
  });
  const scopeData = useAiRecommendationScopeData({
    t: base.t,
    recommendation: base.recommendation,
    degradationKind: base.degradationKind,
  });
  const presentation = useAiRecommendationPresentationModels({
    t: base.t,
    isRtl: base.isRtl,
    isFetching: base.isFetching,
    layout,
    recommendation: base.recommendation,
    scope: scopeData.scope,
  });
  const content = useAiRecommendationContentModels({
    t: base.t,
    recommendation: base.recommendation,
    scope: scopeData.scope,
    pillarRows: scopeData.pillarRows,
    targetTiles: scopeData.targetTiles,
  });
  const insight = useAiRecommendationInsightModels({
    t: base.t,
    recommendation: base.recommendation,
    scope: scopeData.scope,
  });

  return {
    t: base.t,
    i18n: base.i18n,
    isRtl: base.isRtl,
    systemTier: base.systemTier,
    recommendation: base.recommendation,
    effectiveDate: base.effectiveDate,
    isLoading: base.isLoading,
    isFetching: base.isFetching,
    isError: base.isError,
    refetch: base.refetch,
    handleRefetch: base.actions.handleRefetch,
    lastCorrelationId: base.actions.lastCorrelationId,
    handleOpenContextBadgeSource: base.actions.handleOpenContextBadgeSource,
    ...layout,
    scoreValue: scopeData.scope.scoreValue,
    hasScore: scopeData.scope.hasScore,
    isDayPlan: scopeData.scope.isDayPlan,
    isEarlyDayFocus: scopeData.scope.isEarlyDayFocus,
    nonMealScenarioKey: scopeData.scope.nonMealScenarioKey,
    hasNonMealState: scopeData.scope.hasNonMealState,
    pillarRows: scopeData.pillarRows,
    targetTiles: scopeData.targetTiles,
    statusModel: scopeData.statusModel,
    ...presentation,
    ...content,
    ...insight,
    actionsModel: base.actions.actionsModel,
  };
}
