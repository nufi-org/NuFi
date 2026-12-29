import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import { fetchAiRecommendation } from "@/src/utils/services";
import {
  buildAdvisorQueryKey,
  resolveAdvisorCacheTtlMs,
  type AIRecommendation,
  type SurfaceConsumerScope,
} from "@/src/utils/aiRecommendations";

export type { AIRecommendation };

function resolveEffectiveDate(date?: string): string {
  const hasDate = Boolean(date && /^\d{4}-\d{2}-\d{2}/.test(date));
  return hasDate && date ? date.slice(0, 10) : formatLocalDateKey(new Date());
}

function resolveTimeBucket(effectiveDate: string): string {
  const nowBucketDate = new Date();
  if (effectiveDate !== formatLocalDateKey(nowBucketDate)) return "past_day";
  return `h${String(nowBucketDate.getHours()).padStart(2, "0")}`;
}

const useAIRecommendation = ({
  date,
  surfaceScope = "primary_advisor",
  mealSnapshotHash,
}: {
  date?: string;
  surfaceScope?: SurfaceConsumerScope;
  mealSnapshotHash?: string | null;
}) => {
  const { i18n } = useTranslation();
  const stateUpdatedAt = useNutritionSystemStore((s) => s.state.updatedAt);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );

  const effectiveDate = resolveEffectiveDate(date);
  // Hour-granularity bucket prevents morning cache from masking evening states
  const timeBucket = resolveTimeBucket(effectiveDate);

  const { data, isLoading, isFetching, isError, refetch } = useQuery<
    AIRecommendation,
    Error
  >({
    queryKey: buildAdvisorQueryKey({
      date: effectiveDate,
      language: i18n.language,
      stateUpdatedAt,
      usageSignalsRevision,
      surfaceScope,
      mealSnapshotHash: mealSnapshotHash ?? undefined,
      timeBucket,
    }),
    queryFn: () => fetchAiRecommendation(effectiveDate, { surfaceScope }),
    staleTime: (query) =>
      resolveAdvisorCacheTtlMs(
        query.state.data?.evaluationScope,
        query.state.data?.dailyContext?.timeBindingApplied,
        query.state.data?.dailyContext?.timeBasis,
      ),
  });

  return {
    recommendation: data,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
  };
};

export default useAIRecommendation;
