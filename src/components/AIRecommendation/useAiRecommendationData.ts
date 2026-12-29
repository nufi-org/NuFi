import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { recordTelemetry } from "@/src/components/shared/telemetry";
import {
  adaptRecommendationPayload,
  resolveAiDegradationState,
} from "./recommendationAdapter";
import { useAiRecommendationActions } from "./useAiRecommendationActions";

function isDegradedState(kind: string): boolean {
  if (kind === "ready") return false;
  if (kind === "loading") return false;
  return true;
}

export function useAiRecommendationData(params: { date?: string }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const enabled = getFeatureFlag("aiRecommendationsEnabled");
  const query = useAIRecommendation({ date: params.date });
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
    if (isDegradedState(degradationKind)) {
      recordTelemetry("ai.degraded_state", { state: degradationKind });
    }
  }, [degradationKind]);

  const actions = useAiRecommendationActions({
    effectiveDate,
    systemTier,
    recommendation,
    refetch,
  });

  return {
    t,
    i18n,
    isRtl,
    systemTier,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
    recommendation,
    degradationKind,
    actions,
  };
}
