import { useCallback } from "react";
import { router } from "expo-router";
import type { ScaledMicronutrient } from "@/src/utils/micronutrients";
import {
  PORTION_QUANTITY_BOUNDS,
  stepMultiplier,
} from "@/src/utils/portionQuantity";
import type { MacroCardModel } from "./foodDetailTypes";

export const useFoodDetailNavigation = (options: {
  foodId: string | undefined;
  selectedWeightGrams: number;
}) => {
  const { foodId, selectedWeightGrams } = options;
  const handleOpenMacroDetail = useCallback(
    (card: MacroCardModel) => {
      router.push({
        pathname: "/nutritionDetail",
        params: {
          foodId: foodId ?? "",
          nutrientId: card.id,
          amount: String(card.value),
          unitEn: card.unit,
          unitAr: card.unit,
          weightGrams: String(selectedWeightGrams),
        },
      });
    },
    [foodId, selectedWeightGrams],
  );
  const handleOpenNutrientDetail = useCallback(
    (item: ScaledMicronutrient) => {
      router.push({
        pathname: "/nutritionDetail",
        params: {
          foodId: foodId ?? "",
          nutrientId: item.nutritionInfoKey ?? String(item.id),
          usdaNutrientId: String(item.id),
          nameEn: item.name_en,
          nameAr: item.name_ar,
          amount: String(item.amount),
          unitEn: item.unit_en,
          unitAr: item.unit_ar,
          group: item.group,
          weightGrams: String(selectedWeightGrams),
        },
      });
    },
    [foodId, selectedWeightGrams],
  );
  const handleOpenMeasurement = useCallback(() => {
    router.push({
      pathname: "/measurement",
      params: { food: foodId ?? "" },
    });
  }, [foodId]);
  return {
    handleOpenMacroDetail,
    handleOpenNutrientDetail,
    handleOpenMeasurement,
  };
};

export const useFoodServingActions = (options: {
  foodId: string | undefined;
  quantity: number;
  selectedPortionId: string;
  setServingState: React.Dispatch<
    React.SetStateAction<{
      foodId?: string;
      portionId: string;
      quantity: number;
    }>
  >;
}) => {
  const { foodId, quantity, selectedPortionId, setServingState } = options;
  const handleSelectPortion = useCallback(
    (portionId: string) => {
      setServingState({ foodId, portionId, quantity });
    },
    [foodId, quantity, setServingState],
  );
  const updateQuantityBy = useCallback(
    (delta: number) => {
      const nextQty = stepMultiplier(quantity, delta, {
        min: PORTION_QUANTITY_BOUNDS.minServing,
        max: PORTION_QUANTITY_BOUNDS.maxServing,
        precision: 10,
      });
      setServingState({ foodId, portionId: selectedPortionId, quantity: nextQty });
    },
    [foodId, quantity, selectedPortionId, setServingState],
  );
  const handleDecreaseQuantity = useCallback(() => {
    updateQuantityBy(-PORTION_QUANTITY_BOUNDS.defaultStep);
  }, [updateQuantityBy]);
  const handleIncreaseQuantity = useCallback(() => {
    updateQuantityBy(PORTION_QUANTITY_BOUNDS.defaultStep);
  }, [updateQuantityBy]);
  return {
    handleSelectPortion,
    handleDecreaseQuantity,
    handleIncreaseQuantity,
  };
};
