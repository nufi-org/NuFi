import { useMutation } from "@tanstack/react-query";
import { addWater } from "@/src/utils/services";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import { _queryClient } from "../QueryProvider";

export type DailyIntake = {
  createdAt: Date;
  ml?: number;
};

export type ResponseType = {
  date: Date | string;
  daily_intakes: DailyIntake[];
  daily_total: number;
};

const useAddWater = () => {
  const { data, error, mutate, isPending, isSuccess } = useMutation<
    ResponseType,
    Error,
    number
  >({
    mutationFn: (amount) => addWater({ amount, date: new Date() }),
    onSuccess: (result) => {
      _queryClient.setQueryData(["water", formatLocalDateKey(new Date())], result);
      _queryClient.invalidateQueries({ queryKey: ["water"] });
      _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
      useNutritionSystemStore.getState().syncUsageSignals();
    },
  });

  return { data, error, mutate, isPending, isSuccess };
};

export default useAddWater;
