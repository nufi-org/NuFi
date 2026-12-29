import { useMemo } from "react";
import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import { buildCompactModel, buildHeaderModel } from "./aiRecommendationModels";
import type { DerivedAiScopeState } from "./aiRecommendationStateBuilders";
import type { AiRecommendationLayout } from "./useAiRecommendationLayout";

export function useAiRecommendationPresentationModels(params: {
  t: TFunction;
  isRtl: boolean;
  isFetching: boolean;
  layout: AiRecommendationLayout;
  recommendation: AIRecommendation | undefined;
  scope: DerivedAiScopeState;
}) {
  const { t, layout, recommendation, scope } = params;
  const compactModel = useMemo(
    () =>
      recommendation
        ? buildCompactModel({
            t,
            heroScoreSize: layout.heroScoreSize,
            heroTitleSize: layout.heroTitleSize,
            chevronName: layout.chevronName,
            recommendation,
            ctx: scope.toneContext,
          })
        : null,
    [
      layout.chevronName,
      layout.heroScoreSize,
      layout.heroTitleSize,
      recommendation,
      scope.toneContext,
      t,
    ],
  );
  const headerModel = useMemo(
    () =>
      recommendation
        ? buildHeaderModel({
            t,
            isRtl: params.isRtl,
            isFetching: params.isFetching,
            heroScoreSize: layout.heroScoreSize,
            heroTitleSize: layout.heroTitleSize,
            chevronName: layout.chevronName,
            recommendation,
            ctx: scope.toneContext,
          })
        : null,
    [
      layout.chevronName,
      layout.heroScoreSize,
      layout.heroTitleSize,
      params.isFetching,
      params.isRtl,
      recommendation,
      scope.toneContext,
      t,
    ],
  );
  return { compactModel, headerModel };
}
