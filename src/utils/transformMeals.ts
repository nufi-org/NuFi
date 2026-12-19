import { Food } from "../screens/home/types";

type MealEntry = {
  mealTime: string;
  food: Food[];
};

export const transformMeals = (meals: MealEntry[] | undefined) => {
  const categorizedMeals: Record<string, Food[]> = {
    breakfast: [],
    lunch: [],
    dinner: [],
    meal_4: [],
    meal_5: [],
    meal_6: [],
    snack: [],
    quick_meal: [],
    pre_workout: [],
    post_workout: [],
    drink: [],
    supplements: [],
  };

  if (!meals) {
    return categorizedMeals;
  }

  meals.forEach((meal) => {
    const { mealTime, food } = meal;
    const existing = categorizedMeals[mealTime] ?? [];
    categorizedMeals[mealTime] = existing.concat(food ?? []);
  });

  return categorizedMeals as Record<string, Food[]>;
};
