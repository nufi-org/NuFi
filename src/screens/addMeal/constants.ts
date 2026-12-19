export type MealTime =
  | "breakfast"
  | "lunch"
  | "dinner"
  | "meal_4"
  | "meal_5"
  | "meal_6"
  | "snack"
  | "quick_meal"
  | "pre_workout"
  | "post_workout"
  | "drink"
  | "supplements";

export const MEAL_TIMES: Record<MealTime, { title: string }> = {
  breakfast: {
    title: "Breakfast 🍳",
  },
  lunch: {
    title: "Lunch 🍱",
  },
  dinner: {
    title: "Dinner 🍲",
  },
  meal_4: {
    title: "Meal 4 🍽️",
  },
  meal_5: {
    title: "Meal 5 🥗",
  },
  meal_6: {
    title: "Meal 6 🥣",
  },
  snack: {
    title: "Snack 🍎",
  },
  quick_meal: {
    title: "Quick Meal ⚡",
  },
  pre_workout: {
    title: "Pre-Workout 🏋️",
  },
  post_workout: {
    title: "Post-Workout 💪",
  },
  drink: {
    title: "Drink 🥤",
  },
  supplements: {
    title: "Supplements 💊",
  },
};
