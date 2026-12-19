import { Food, MealTime } from "@/src/screens/home/types";
import { createEmptyMealsByTime } from "@/src/utils/nutritionSystem";
import { fetchMeals } from "@/src/utils/services";
import { useQuery } from "@tanstack/react-query";

type MealList = Record<MealTime, Food[]>;

const useMeals = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { data, isError, isLoading } = useQuery<
    MealList,
    Error,
    MealList,
    [string, string, string, string]
  >({
    queryKey: ["meals", "date", startDate, endDate],
    initialData: createEmptyMealsByTime<Food>(),
    queryFn: async () => fetchMeals({ startDate, endDate }),
  });

  return {
    meals: data,
    isError,
    isLoading,
  };
};

export default useMeals;
