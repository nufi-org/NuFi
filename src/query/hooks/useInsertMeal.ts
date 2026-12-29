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

const useInsertMeal = (variables?: InsertMealVariables) => {
  const {
    foods,
    mealTime,
    date,
    consumedAt,
    timezone,
    utcOffsetMinutes,
  } = variables ?? ({} as InsertMealVariables);
  const { mutate, mutateAsync, isPending, isSuccess, isError, error } = useMutation<
    Awaited<ReturnType<typeof insertMeal>>,
    Error,
    InsertMealVariables
  >({
    mutationFn: insertMeal,
    onSettled: (data) => {
      clearLiveMealSnapshotCache();
      const targetDay = data?.payload?.day;
      if (targetDay) {
        void _queryClient.invalidateQueries({
          queryKey: ["meals", "date", targetDay, targetDay],
        });
        void _queryClient.invalidateQueries({
          queryKey: ["summary", targetDay, targetDay],
        });
      }
      void _queryClient.invalidateQueries({ queryKey: ["meals"] });
      void _queryClient.invalidateQueries({ queryKey: ["summary"] });
      void _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
      void _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] });
      void _queryClient.invalidateQueries({ queryKey: ["food", "search"] });
      useNutritionSystemStore.getState().syncUsageSignals();
    },
  });

  const buildVariables = (override?: InsertMealVariables) =>
    override ?? {
      foods,
      mealTime,
      date,
      consumedAt,
      timezone,
      utcOffsetMinutes,
    };

  return {
    insertMeal: (override?: InsertMealVariables) => mutate(buildVariables(override)),
    insertMealAsync: (override?: InsertMealVariables) =>
      mutateAsync(buildVariables(override)),
    isPending,
    isSuccess,
    isError,
    error,
  };
};

export default useInsertMeal;
