import { isPureMicronutrientSupplement } from "@/src/utils/nutritionSystem/supplementUtils";
import { Food } from "./types";

type MacroBuckets = {
  energy: number;
  carbs: number;
  protein: number;
  fat: number;
  fiber: number;
  saturatedFat: number;
};

const emptyBuckets = (): MacroBuckets => ({
  energy: 0,
  carbs: 0,
  protein: 0,
  fat: 0,
  fiber: 0,
  saturatedFat: 0,
});

const getFoodMultiplier = (food: Partial<Food>): number =>
  typeof food.multiplier === "number" &&
  Number.isFinite(food.multiplier) &&
  food.multiplier > 0
    ? food.multiplier
    : 1;

export const calculateTotalCalories = (
  data: Record<string, Food[] | undefined>,
) => {
  const total = emptyBuckets();
  const breakfast = emptyBuckets();
  const lunch = emptyBuckets();
  const dinner = emptyBuckets();

  if (!data) {
    return { total, breakfast, lunch, dinner };
  }

  Object.keys(data).forEach((key) => {
    if (key === "supplements") return;
    const bucket = data[key];
    if (!Array.isArray(bucket)) return;

    bucket.forEach((food) => {
      if (!food || isPureMicronutrientSupplement(food)) return;
      const mult = getFoodMultiplier(food);
      const energy = (Number(food.energy) || 0) * mult;
      const carbs = (Number(food.carbohydrate) || 0) * mult;
      const protein = (Number(food.protein) || 0) * mult;
      const fat = (Number(food.total_fat ?? (food as { fat?: number }).fat) || 0) * mult;
      const fiber = (Number(food.fiber_total) || 0) * mult;
      const saturatedFat = (Number(food.fatty_acids) || 0) * mult;

      total.energy += energy;
      total.carbs += carbs;
      total.protein += protein;
      total.fat += fat;
      total.fiber += fiber;
      total.saturatedFat += saturatedFat;

      if (key === "breakfast") {
        breakfast.energy += energy;
        breakfast.carbs += carbs;
        breakfast.protein += protein;
        breakfast.fat += fat;
        breakfast.fiber += fiber;
        breakfast.saturatedFat += saturatedFat;
      } else if (key === "lunch") {
        lunch.energy += energy;
        lunch.carbs += carbs;
        lunch.protein += protein;
        lunch.fat += fat;
        lunch.fiber += fiber;
        lunch.saturatedFat += saturatedFat;
      } else if (key === "dinner") {
        dinner.energy += energy;
        dinner.carbs += carbs;
        dinner.protein += protein;
        dinner.fat += fat;
        dinner.fiber += fiber;
        dinner.saturatedFat += saturatedFat;
      }
    });
  });

  return {
    total,
    breakfast,
    lunch,
    dinner,
  };
};
