import {
  DailyTip,
  fetchDailyTips,
} from "@/src/utils/services";
import { useQuery } from "@tanstack/react-query";

const useDailyTips = () => {
  const { data, isLoading, isError, error } = useQuery<DailyTip[], Error>({
    queryKey: ["dailyTips"],
    queryFn: fetchDailyTips,
    staleTime: 1000 * 60 * 60 * 24,
  });

  return {
    tips: data ?? [],
    isLoading,
    isError,
    error,
  };
};

export default useDailyTips;
