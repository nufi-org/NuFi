import { useQuery } from "@tanstack/react-query";
import { fetchFoodDetails as getFoodDetails } from "@/src/utils/services";

import { LocalFoodDetails } from "@/src/mocks/foodCatalog";

export type FoodDetailsType = LocalFoodDetails;

const useFoodDetails = (foodId: string | undefined) => {
  const { data, error, isLoading } = useQuery<
    FoodDetailsType,
    Error,
    FoodDetailsType
  >({
    queryKey: ["foodDetails", foodId],
    queryFn: () => {
      if (!foodId) {
        throw new Error("No foodId provided");
      }
      return getFoodDetails(foodId);
    },
    enabled: Boolean(foodId),
  });

  return {
    foodDetails: data,
    error,
    isLoading,
  };
};

export default useFoodDetails;
