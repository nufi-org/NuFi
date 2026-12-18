import { useMutation } from "@tanstack/react-query";
import { MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  deleteLoggedMealItem,
  FoodToInsert,
  LoggedMealItemRef,
  moveLoggedMealItemType,
  replaceLoggedMealItem,
  updateLoggedMealItemQuantity,
} from "@/src/utils/services";
import { _queryClient } from "../QueryProvider";

const invalidateMealQueries = () => {
  _queryClient.invalidateQueries({ queryKey: ["meals"] });
  _queryClient.invalidateQueries({ queryKey: ["summary"] });
  _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
  _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] });
  _queryClient.invalidateQueries({ queryKey: ["food", "search"] });
  useNutritionSystemStore.getState().syncUsageSignals();
};

const useMealMutations = () => {
  const updateQuantityMutation = useMutation({
    mutationFn: ({
      ref,
      multiplier,
    }: {
      ref: LoggedMealItemRef;
      multiplier: number;
    }) => updateLoggedMealItemQuantity({ ref, multiplier }),
    onSettled: invalidateMealQueries,
  });

  const moveMealTypeMutation = useMutation({
    mutationFn: ({
      ref,
      targetMealTime,
    }: {
      ref: LoggedMealItemRef;
      targetMealTime: MealTime;
    }) => moveLoggedMealItemType({ ref, targetMealTime }),
    onSettled: invalidateMealQueries,
  });

  const replaceFoodMutation = useMutation({
    mutationFn: ({
      ref,
      replacementFood,
      targetMealTime,
    }: {
      ref: LoggedMealItemRef;
      replacementFood: FoodToInsert;
      targetMealTime?: MealTime;
    }) =>
      replaceLoggedMealItem({
        ref,
        replacementFood,
        targetMealTime,
      }),
    onSettled: invalidateMealQueries,
  });

  const deleteMealItemMutation = useMutation({
    mutationFn: ({ ref }: { ref: LoggedMealItemRef }) =>
      deleteLoggedMealItem({ ref }),
    onSettled: invalidateMealQueries,
  });

  const isPending =
    updateQuantityMutation.isPending ||
    moveMealTypeMutation.isPending ||
    replaceFoodMutation.isPending ||
    deleteMealItemMutation.isPending;

  return {
    updateQuantity: updateQuantityMutation.mutateAsync,
    moveMealType: moveMealTypeMutation.mutateAsync,
    replaceFood: replaceFoodMutation.mutateAsync,
    deleteMealItem: deleteMealItemMutation.mutateAsync,
    isPending,
  };
};

export default useMealMutations;
