import { useMemo } from "react";
import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import {
  buildAiPillarsModel,
  type DerivedAiScopeState,
  type PillarRowDef,
} from "./aiRecommendationStateBuilders";
import type {
  AiOverviewModel,
  AiRecommendationsModel,
  AiTargetTile,
  AiTargetsModel,
} from "./aiRecommendationTypes";

export function useAiRecommendationContentModels(params: {
  t: TFunction;
  recommendation: AIRecommendation | undefined;
  scope: DerivedAiScopeState;
  pillarRows: PillarRowDef[];
  targetTiles: AiTargetTile[];
}) {
  const { t, recommendation, scope } = params;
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
        pillarRows: params.pillarRows,
        hasNonMealState: scope.hasNonMealState,
      }),
    [params.pillarRows, recommendation, scope.hasNonMealState, t],
  );
  const targetsModel = useMemo<AiTargetsModel>(
    () => ({
      title: t("aiRecommendation.ui.targetsOverviewTitle"),
      tiles: params.targetTiles,
    }),
    [params.targetTiles, t],
  );
  const recommendationsModel = useMemo<AiRecommendationsModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.recommendationsTitle"),
            items: recommendation.recommendations,
          }
        : null,
    [recommendation, t],
  );
  return { overviewModel, pillarsModel, targetsModel, recommendationsModel };
}
