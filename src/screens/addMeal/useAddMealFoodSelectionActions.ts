import { useCallback, useMemo, useState } from "react";
import { Alert } from "react-native";
import type { TFunction } from "i18next";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import { buildSelectedQuantityMap } from "./addMealDraftMachine";
import {
  addOrToggleMealFood,
  QUANTITY_STEP,
  removeMealFood,
  SelectedMealFood,
  updateMealFoodQuantity,
} from "./selectionUtils";

export const useAddMealFoodSelectionActions = (t: TFunction) => {
  const [selectedItems, setSelectedItems] = useState<SelectedMealFood[]>([]);
  const selectedQuantityMap = useMemo(
    () => buildSelectedQuantityMap(selectedItems),
    [selectedItems],
  );

  const handleFoodPress = useCallback(
    (food: FoodType) => {
      setSelectedItems((prev) => {
        const result = addOrToggleMealFood(prev, food);
        if (result.status === "limit") {
          Alert.alert(
            t("home.addMeal.FOOD_LIMIT_TITLE"),
            t("home.addMeal.FOOD_LIMIT_MESSAGE"),
          );
        }
        return result.items;
      });
    },
    [t],
  );
  const handleIncrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, QUANTITY_STEP),
    );
  }, []);
  const handleDecrementById = useCallback((foodId: string) => {
    setSelectedItems((prev) =>
      updateMealFoodQuantity(prev, foodId, -QUANTITY_STEP),
    );
  }, []);
  const handleIncrementFood = useCallback(
    (food: FoodType) => handleIncrementById(food.id),
    [handleIncrementById],
  );
  const handleDecrementFood = useCallback(
    (food: FoodType) => handleDecrementById(food.id),
    [handleDecrementById],
  );
  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedItems((prev) => removeMealFood(prev, foodId));
  }, []);
  const handleClearAll = useCallback(() => setSelectedItems([]), []);

  return {
    selectedItems,
    selectedQuantityMap,
    handleFoodPress,
    handleIncrementById,
    handleDecrementById,
    handleIncrementFood,
    handleDecrementFood,
    handleRemoveFood,
    handleClearAll,
  };
};
