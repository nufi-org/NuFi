import { useMemo } from "react";
import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import {
  buildAiPillarRowDefs,
  buildAiStatusModel,
  deriveAiScopeState,
} from "./aiRecommendationStateBuilders";
import { buildTargetTiles } from "./aiRecommendationModels";
import type { AiDegradationKind } from "./aiRecommendationTypes";

export function useAiRecommendationScopeData(params: {
  t: TFunction;
  recommendation: AIRecommendation | undefined;
  degradationKind: AiDegradationKind;
}) {
  const { t, recommendation, degradationKind } = params;
  const scope = useMemo(
    () => deriveAiScopeState(recommendation),
    [recommendation],
  );
  const pillarRows = useMemo(() => buildAiPillarRowDefs(t), [t]);
  const targetsConfigured =
    recommendation?.dailyContext?.targetsConfigured !== false;
  const targetTiles = useMemo(
    () =>
      recommendation
        ? buildTargetTiles(t, recommendation, targetsConfigured)
        : [],
    [recommendation, t, targetsConfigured],
  );
  const statusModel = useMemo(
    () => buildAiStatusModel(t, degradationKind),
    [degradationKind, t],
  );
  return { scope, pillarRows, targetTiles, statusModel };
}
