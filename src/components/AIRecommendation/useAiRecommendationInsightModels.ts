import { useMemo } from "react";
import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import { buildFoodQualityModel, buildLiveSyncModel } from "./aiRecommendationModels";
import type { AiHistoryModel } from "./aiRecommendationTypes";
import type { DerivedAiScopeState } from "./aiRecommendationStateBuilders";

export function useAiRecommendationInsightModels(params: {
  t: TFunction;
  recommendation: AIRecommendation | undefined;
  scope: DerivedAiScopeState;
}) {
  const { t, recommendation, scope } = params;
  const foodQualityModel = useMemo(
    () =>
      recommendation
        ? buildFoodQualityModel(t, recommendation, scope.toneContext)
        : null,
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
  return { foodQualityModel, liveSyncModel, historyModel };
}
