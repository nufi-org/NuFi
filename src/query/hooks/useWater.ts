import { useQuery } from "@tanstack/react-query";
import { fetchWater } from "@/src/utils/services";
import { ResponseType } from "./useAddWater";

const useWater = ({ date }: { date: string; amount?: number }) => {
  const { data, isLoading, isError } = useQuery<ResponseType, Error>({
    queryKey: ["water", date],
    queryFn: () => fetchWater(date),
  });

  return { water: data, isLoading, isError };
};

export default useWater;
