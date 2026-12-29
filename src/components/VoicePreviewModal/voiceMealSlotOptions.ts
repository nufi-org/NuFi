import {
  getMealTimeMeta,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";

export const VOICE_SELECTABLE_MEAL_SLOTS: readonly FoodMealTime[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "pre_workout",
  "post_workout",
  "drink",
];

export const getMealSlotShortLabel = (
  slotId: string,
  t: (key: string) => string,
): string => {
  if (VOICE_SELECTABLE_MEAL_SLOTS.includes(slotId as FoodMealTime)) {
    return t(getMealTimeMeta(slotId as FoodMealTime).shortNameKey);
  }
  return slotId;
};
