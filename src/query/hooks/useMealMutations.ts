import { useMutation } from "@tanstack/react-query";
import { MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";
import {
  deleteLoggedMealItem,
  FoodToInsert,
  LoggedMealItemRef,
  moveLoggedMealItemType,
  replaceLoggedMealItem,
  updateLoggedMealConsumedAt,
  updateLoggedMealItemQuantity,
} from "@/src/utils/services";
import { _queryClient } from "../QueryProvider";

const invalidateMealQueries = (affectedDays?: string[]) => {
  clearLiveMealSnapshotCache();
  if (affectedDays && affectedDays.length > 0) {
    affectedDays.forEach((day) => {
      void _queryClient.invalidateQueries({ queryKey: ["meals", "date", day, day] });
      void _queryClient.invalidateQueries({ queryKey: ["summary", day, day] });
    });
  }
  void _queryClient.invalidateQueries({ queryKey: ["meals"] });
  void _queryClient.invalidateQueries({ queryKey: ["summary"] });
  void _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] });
  void _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] });
  void _queryClient.invalidateQueries({ queryKey: ["food", "search"] });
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
    onSettled: () => invalidateMealQueries(),
  });

  const moveMealTypeMutation = useMutation({
    mutationFn: ({
      ref,
      targetMealTime,
    }: {
      ref: LoggedMealItemRef;
      targetMealTime: MealTime;
    }) => moveLoggedMealItemType({ ref, targetMealTime }),
    onSettled: () => invalidateMealQueries(),
  });

  const updateConsumedAtMutation = useMutation({
    mutationFn: ({
      ref,
      consumedAt,
      timezone,
      utcOffsetMinutes,
    }: {
      ref: LoggedMealItemRef;
      consumedAt: Date | string;
      timezone?: string;
      utcOffsetMinutes?: number;
    }) =>
      updateLoggedMealConsumedAt({
        ref,
        consumedAt,
        timezone,
        utcOffsetMinutes,
      }),
    onSettled: (data) => invalidateMealQueries(data?.affectedDays),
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
    onSettled: () => invalidateMealQueries(),
  });

  const deleteMealItemMutation = useMutation({
    mutationFn: ({ ref }: { ref: LoggedMealItemRef }) =>
      deleteLoggedMealItem({ ref }),
    onSettled: () => invalidateMealQueries(),
  });

  const isPending =
    updateQuantityMutation.isPending ||
    moveMealTypeMutation.isPending ||
    updateConsumedAtMutation.isPending ||
    replaceFoodMutation.isPending ||
    deleteMealItemMutation.isPending;

  return {
    updateQuantity: updateQuantityMutation.mutateAsync,
    moveMealType: moveMealTypeMutation.mutateAsync,
    updateConsumedAt: updateConsumedAtMutation.mutateAsync,
    replaceFood: replaceFoodMutation.mutateAsync,
    deleteMealItem: deleteMealItemMutation.mutateAsync,
    isPending,
  };
};

export default useMealMutations;
