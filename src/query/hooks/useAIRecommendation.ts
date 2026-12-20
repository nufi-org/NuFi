import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import { fetchAiRecommendation } from "@/src/utils/services";
import {
  buildAdvisorQueryKey,
  type AIRecommendation,
} from "@/src/utils/aiRecommendations";

export type { AIRecommendation };

const useAIRecommendation = ({ date }: { date?: string }) => {
  const { i18n } = useTranslation();
  const stateUpdatedAt = useNutritionSystemStore((s) => s.state.updatedAt);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );

  const effectiveDate =
    date && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : formatLocalDateKey(new Date());

  const { data, isLoading, isFetching, isError, refetch } = useQuery<
    AIRecommendation,
    Error
  >({
    queryKey: buildAdvisorQueryKey({
      date: effectiveDate,
      language: i18n.language,
      stateUpdatedAt,
      usageSignalsRevision,
    }),
    queryFn: () => fetchAiRecommendation(effectiveDate),
    staleTime: 1000 * 60 * 5,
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
