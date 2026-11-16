import { fetchAiRecommendation } from "@/src/utils/services";
import { useQuery } from "@tanstack/react-query";

type AIRecommendation = {
  comments: string;
  "healthiness-point": number;
  suggestions: string;
};

const useAIRecommendation = ({ date }: { date: string }) => {
  const { data, isLoading, isError } = useQuery<AIRecommendation, Error>({
    queryKey: ["aiRecommendation", date],
    queryFn: () => fetchAiRecommendation(date),
    staleTime: 1000 * 60 * 60 * 24,
  });

  return {
    recommendation: data,
    isLoading,
    isError,
  };
};

export default useAIRecommendation;
