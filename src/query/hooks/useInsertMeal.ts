import { useMutation } from "@tanstack/react-query";

import { FoodToInsert, insertMeal } from "@/src/utils/services";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { _queryClient } from "../QueryProvider";

const useInsertMeal = ({
  foods,
  mealTime,
  date,
}: {
  foods: FoodToInsert[];
  mealTime: string;
  date: Date;
}) => {
  const { mutate, isPending, isSuccess, isError, error } = useMutation<
    Awaited<ReturnType<typeof insertMeal>>,
    Error,
    {
      foods: FoodToInsert[];
      mealTime: string;
      date: Date;
    }
  >({
    mutationFn: insertMeal,
    onSettled: () => {
      _queryClient.invalidateQueries({ queryKey: ["meals"] });
      _queryClient.invalidateQueries({ queryKey: ["summary"] });
      _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
      _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] });
      _queryClient.invalidateQueries({ queryKey: ["food", "search"] });
      useNutritionSystemStore.getState().syncUsageSignals();
    },
  });

  return {
    insertMeal: (
      override?: {
        foods: FoodToInsert[];
        mealTime: string;
        date: Date;
      },
    ) => mutate(override ?? { foods, mealTime, date }),
    isPending,
    isSuccess,
    isError,
    error,
  };
};

export default useInsertMeal;
