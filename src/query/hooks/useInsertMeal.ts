import { useMutation } from "@tanstack/react-query";

import { FoodToInsert, insertMeal } from "@/src/utils/services";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";
import { _queryClient } from "../QueryProvider";

export type InsertMealVariables = {
  foods: FoodToInsert[];
  mealTime: string;
  date: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
};

const useInsertMeal = ({
  foods,
  mealTime,
  date,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: InsertMealVariables) => {
  const { mutate, isPending, isSuccess, isError, error } = useMutation<
    Awaited<ReturnType<typeof insertMeal>>,
    Error,
    InsertMealVariables
  >({
    mutationFn: insertMeal,
    onSettled: (data) => {
      clearLiveMealSnapshotCache();
      const targetDay = data?.payload?.day;
      if (targetDay) {
        _queryClient.invalidateQueries({
          queryKey: ["meals", "date", targetDay, targetDay],
        });
        _queryClient.invalidateQueries({
          queryKey: ["summary", targetDay, targetDay],
        });
      }
      _queryClient.invalidateQueries({ queryKey: ["meals"] });
      _queryClient.invalidateQueries({ queryKey: ["summary"] });
      _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
      _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] });
      _queryClient.invalidateQueries({ queryKey: ["food", "search"] });
      useNutritionSystemStore.getState().syncUsageSignals();
    },
  });

  return {
    insertMeal: (override?: InsertMealVariables) =>
      mutate(
        override ?? {
          foods,
          mealTime,
          date,
          consumedAt,
          timezone,
          utcOffsetMinutes,
        },
      ),
    isPending,
    isSuccess,
    isError,
    error,
  };
};

export default useInsertMeal;
