import { useMutation } from "@tanstack/react-query";
import { addWater } from "@/src/utils/services";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import { _queryClient } from "../QueryProvider";

export type DailyIntake = {
  createdAt: Date;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  ml?: number;
};

export type ResponseType = {
  date: Date | string;
  daily_intakes: DailyIntake[];
  daily_total: number;
};

export type AddWaterVariables =
  | number
  | {
      amount: number;
      date?: Date;
      consumedAt?: Date | string;
      timezone?: string;
      utcOffsetMinutes?: number;
    };

const useAddWater = () => {
  const { data, error, mutate, mutateAsync, isPending, isSuccess } =
    useMutation<ResponseType, Error, AddWaterVariables>({
      mutationFn: (input) => {
        if (typeof input === "number") {
          return addWater({ amount: input, date: new Date() });
        }
        return addWater({
          amount: input.amount,
          date: input.date,
          consumedAt: input.consumedAt,
          timezone: input.timezone,
          utcOffsetMinutes: input.utcOffsetMinutes,
        });
      },
      onSuccess: (result) => {
        const targetDay =
          typeof result.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(result.date)
            ? result.date.slice(0, 10)
            : formatLocalDateKey(new Date());
        _queryClient.setQueryData(["water", targetDay], result);
        void _queryClient.invalidateQueries({ queryKey: ["water", targetDay] });
        void _queryClient.invalidateQueries({ queryKey: ["water"] });
        void _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
        useNutritionSystemStore.getState().syncUsageSignals();
      },
    });

  return { data, error, mutate, mutateAsync, isPending, isSuccess };
};

export default useAddWater;
