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

const toNumberOrZero = (value: unknown): number => Number(value) || 0;

function readFoodBuckets(food: Partial<Food>, mult: number): MacroBuckets {
  const fatValue = food.total_fat ?? (food as { fat?: number }).fat;
  return {
    energy: toNumberOrZero(food.energy) * mult,
    carbs: toNumberOrZero(food.carbohydrate) * mult,
    protein: toNumberOrZero(food.protein) * mult,
    fat: toNumberOrZero(fatValue) * mult,
    fiber: toNumberOrZero(food.fiber_total) * mult,
    saturatedFat: toNumberOrZero(food.fatty_acids) * mult,
  };
}

function addBuckets(target: MacroBuckets, source: MacroBuckets): void {
  target.energy += source.energy;
  target.carbs += source.carbs;
  target.protein += source.protein;
  target.fat += source.fat;
  target.fiber += source.fiber;
  target.saturatedFat += source.saturatedFat;
}

function accumulateFoods(params: {
  foods: Food[];
  total: MacroBuckets;
  mealBucket?: MacroBuckets;
}): void {
  const { foods, total, mealBucket } = params;
  for (const food of foods) {
    if (!food || isPureMicronutrientSupplement(food)) continue;
    const values = readFoodBuckets(food, getFoodMultiplier(food));
    addBuckets(total, values);
    if (mealBucket) addBuckets(mealBucket, values);
  }
}

export const calculateTotalCalories = (
  data: Record<string, Food[] | undefined>,
) => {
  const total = emptyBuckets();
  const breakfast = emptyBuckets();
  const lunch = emptyBuckets();
  const dinner = emptyBuckets();
  if (!data) return { total, breakfast, lunch, dinner };
  const mealBuckets: Record<string, MacroBuckets> = { breakfast, lunch, dinner };
  for (const key of Object.keys(data)) {
    if (key === "supplements") continue;
    const foods = data[key];
    if (!Array.isArray(foods)) continue;
    accumulateFoods({ foods, total, mealBucket: mealBuckets[key] });
  }
  return { total, breakfast, lunch, dinner };
};