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
    };
  }

  const categorizedMeals = {
    breakfast: [],
    lunch: [],
    dinner: [],
  } as Record<string, Food[]>;

  meals.forEach((meal) => {
    const { mealTime, food } = meal;

    categorizedMeals[mealTime] = categorizedMeals[mealTime].concat(food);
  });

  return categorizedMeals as Record<string, Food[]>;
};
