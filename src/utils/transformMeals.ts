import { Food } from "../screens/home/types";

type MealEntry = {
  mealTime: string;
  food: Food[];
};

export const transformMeals = (meals: MealEntry[] | undefined) => {
  if (!meals) {
    return {
      breakfast: [],
      lunch: [],
      dinner: [],
      supplements: [],
    };
  }

  const categorizedMeals = {
    breakfast: [],
    lunch: [],
    dinner: [],
    supplements: [],
  } as Record<string, Food[]>;

  meals.forEach((meal) => {
    const { mealTime, food } = meal;
    const existing = categorizedMeals[mealTime] ?? [];
    categorizedMeals[mealTime] = existing.concat(food ?? []);
  });

  return categorizedMeals as Record<string, Food[]>;
};
