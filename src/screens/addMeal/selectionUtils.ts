import {
  clampMultiplier,
  computeScaledMacroAmount,
  PORTION_QUANTITY_BOUNDS,
} from "@/src/utils/portionQuantity";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import type { MealTime } from "./constants";

export type FoodMealTime = Exclude<MealTime, "supplements">;

export interface SelectedMealFood {
  food: FoodType;
  quantity: number;
}

export interface MealTimeMeta {
  mealTime: FoodMealTime;
  mealOrder: number;
  mealEmojiNameKey: string;
  shortNameKey: string;
  preSearchTitleKey: string;
  preSearchSubtitleKey: string;
  accentColor: string;
  badgeBgClass: string;
  badgeBorderClass: string;
  badgeTextClass: string;
  saveButtonClass: string;
  iconName:
    | "sunny-outline"
    | "partly-sunny-outline"
    | "moon-outline"
    | "restaurant-outline"
    | "cafe-outline"
    | "flash-outline"
    | "barbell-outline"
    | "fitness-outline"
    | "water-outline";
}

export const MAX_SELECTED_MEAL_FOODS = 3;
export const QUANTITY_STEP = PORTION_QUANTITY_BOUNDS.defaultStep;
export const MIN_QUANTITY = PORTION_QUANTITY_BOUNDS.minServing;
export const MAX_QUANTITY = PORTION_QUANTITY_BOUNDS.maxServing;

const roundQuantity = (value: number): number =>
  Math.round(value * 10) / 10;

export const normalizeFoodMealTime = (value?: string): FoodMealTime => {
  if (value === "lunch") return "lunch";
  if (value === "dinner") return "dinner";
  if (value === "meal_4") return "meal_4";
  if (value === "meal_5") return "meal_5";
  if (value === "meal_6") return "meal_6";
  if (value === "snack") return "snack";
  if (value === "quick_meal") return "quick_meal";
  if (value === "pre_workout") return "pre_workout";
  if (value === "post_workout") return "post_workout";
  if (value === "drink") return "drink";
  return "breakfast";
};

/** Infer a default main meal slot from the local hour of consumption. */
export const inferMealTimeFromDate = (consumedDate: Date): FoodMealTime => {
  const hour = consumedDate.getHours();
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  return "dinner";
};

/** Resolve the target meal slot for voice logging, ignoring "supplements". */
export const resolveVoiceMealTime = (
  targetMealTime: MealTime | undefined,
  consumedDate: Date,
): FoodMealTime => {
  if (targetMealTime && targetMealTime !== "supplements") {
    return normalizeFoodMealTime(targetMealTime);
  }
  return inferMealTimeFromDate(consumedDate);
};

export const getMealTimeMeta = (value?: string): MealTimeMeta => {
  const mealTime = normalizeFoodMealTime(value);

  if (mealTime === "lunch") {
    return {
      mealTime: "lunch",
      mealOrder: 2,
      mealEmojiNameKey: "Meals.LUNCH",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.LUNCH",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.LUNCH_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.LUNCH_SUBTITLE",
      accentColor: "#0D9488",
      badgeBgClass: "bg-teal-50 dark:bg-teal-950/50",
      badgeBorderClass: "border-teal-200 dark:border-teal-800/70",
      badgeTextClass: "text-teal-800 dark:text-teal-200",
      saveButtonClass: "bg-teal-600 dark:bg-teal-500",
      iconName: "partly-sunny-outline",
    };
  }

  if (mealTime === "dinner") {
    return {
      mealTime: "dinner",
      mealOrder: 3,
      mealEmojiNameKey: "Meals.DINNER",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.DINNER",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.DINNER_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.DINNER_SUBTITLE",
      accentColor: "#4F46E5",
      badgeBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
      badgeBorderClass: "border-indigo-200 dark:border-indigo-800/70",
      badgeTextClass: "text-indigo-800 dark:text-indigo-200",
      saveButtonClass: "bg-indigo-600 dark:bg-indigo-500",
      iconName: "moon-outline",
    };
  }

  if (mealTime === "meal_4" || mealTime === "meal_5" || mealTime === "meal_6") {
    const order = mealTime === "meal_4" ? 4 : mealTime === "meal_5" ? 5 : 6;
    const upper = mealTime.toUpperCase();
    return {
      mealTime,
      mealOrder: order,
      mealEmojiNameKey: `Meals.${upper}`,
      shortNameKey: `home.addMeal.MEAL_NAMES_SHORT.${upper}`,
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.EXTRA_MEAL_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.EXTRA_MEAL_SUBTITLE",
      accentColor: "#059669",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
      badgeBorderClass: "border-emerald-200 dark:border-emerald-800/70",
      badgeTextClass: "text-emerald-800 dark:text-emerald-200",
      saveButtonClass: "bg-emerald-600 dark:bg-emerald-500",
      iconName: "restaurant-outline",
    };
  }

  if (mealTime === "snack") {
    return {
      mealTime: "snack",
      mealOrder: 7,
      mealEmojiNameKey: "Meals.SNACK",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.SNACK",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.SNACK_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.SNACK_SUBTITLE",
      accentColor: "#B45309",
      badgeBgClass: "bg-amber-50 dark:bg-amber-950/50",
      badgeBorderClass: "border-amber-200 dark:border-amber-800/70",
      badgeTextClass: "text-amber-800 dark:text-amber-200",
      saveButtonClass: "bg-amber-600 dark:bg-amber-500",
      iconName: "cafe-outline",
    };
  }

  if (mealTime === "quick_meal") {
    return {
      mealTime: "quick_meal",
      mealOrder: 8,
      mealEmojiNameKey: "Meals.QUICK_MEAL",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.QUICK_MEAL",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.QUICK_MEAL_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.QUICK_MEAL_SUBTITLE",
      accentColor: "#0369A1",
      badgeBgClass: "bg-sky-50 dark:bg-sky-950/50",
      badgeBorderClass: "border-sky-200 dark:border-sky-800/70",
      badgeTextClass: "text-sky-800 dark:text-sky-200",
      saveButtonClass: "bg-sky-600 dark:bg-sky-500",
      iconName: "flash-outline",
    };
  }

  if (mealTime === "pre_workout") {
    return {
      mealTime: "pre_workout",
      mealOrder: 9,
      mealEmojiNameKey: "Meals.PRE_WORKOUT",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.PRE_WORKOUT",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.PRE_WORKOUT_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.PRE_WORKOUT_SUBTITLE",
      accentColor: "#047857",
      badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
      badgeBorderClass: "border-emerald-200 dark:border-emerald-800/70",
      badgeTextClass: "text-emerald-800 dark:text-emerald-200",
      saveButtonClass: "bg-emerald-600 dark:bg-emerald-500",
      iconName: "barbell-outline",
    };
  }

  if (mealTime === "post_workout") {
    return {
      mealTime: "post_workout",
      mealOrder: 10,
      mealEmojiNameKey: "Meals.POST_WORKOUT",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.POST_WORKOUT",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.POST_WORKOUT_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.POST_WORKOUT_SUBTITLE",
      accentColor: "#0F766E",
      badgeBgClass: "bg-teal-50 dark:bg-teal-950/50",
      badgeBorderClass: "border-teal-200 dark:border-teal-800/70",
      badgeTextClass: "text-teal-800 dark:text-teal-200",
      saveButtonClass: "bg-teal-600 dark:bg-teal-500",
      iconName: "fitness-outline",
    };
  }

  if (mealTime === "drink") {
    return {
      mealTime: "drink",
      mealOrder: 11,
      mealEmojiNameKey: "Meals.DRINK",
      shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.DRINK",
      preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.DRINK_TITLE",
      preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.DRINK_SUBTITLE",
      accentColor: "#0369A1",
      badgeBgClass: "bg-sky-50 dark:bg-sky-950/50",
      badgeBorderClass: "border-sky-200 dark:border-sky-800/70",
      badgeTextClass: "text-sky-800 dark:text-sky-200",
      saveButtonClass: "bg-sky-600 dark:bg-sky-500",
      iconName: "water-outline",
    };
  }

  return {
    mealTime: "breakfast",
    mealOrder: 1,
    mealEmojiNameKey: "Meals.BREAKFAST",
    shortNameKey: "home.addMeal.MEAL_NAMES_SHORT.BREAKFAST",
    preSearchTitleKey: "home.addMeal.MEAL_PRE_SEARCH.BREAKFAST_TITLE",
    preSearchSubtitleKey: "home.addMeal.MEAL_PRE_SEARCH.BREAKFAST_SUBTITLE",
    accentColor: "#D97706",
    badgeBgClass: "bg-amber-50 dark:bg-amber-950/50",
    badgeBorderClass: "border-amber-200 dark:border-amber-800/70",
    badgeTextClass: "text-amber-800 dark:text-amber-200",
    saveButtonClass: "bg-emerald-600 dark:bg-emerald-500",
    iconName: "sunny-outline",
  };
};

export const addOrToggleMealFood = (
  items: SelectedMealFood[],
  food: FoodType,
  maxItems: number = MAX_SELECTED_MEAL_FOODS,
): {
  items: SelectedMealFood[];
  status: "added" | "removed" | "limit";
} => {
  const existingIndex = items.findIndex((entry) => entry.food.id === food.id);
  if (existingIndex >= 0) {
    return {
      items: items.filter((entry) => entry.food.id !== food.id),
      status: "removed",
    };
  }
  if (items.length >= maxItems) {
    return {
      items,
      status: "limit",
    };
  }
  return {
    items: [...items, { food, quantity: 1 }],
    status: "added",
  };
};

export const updateMealFoodQuantity = (
  items: SelectedMealFood[],
  foodId: string,
  delta: number,
): SelectedMealFood[] => {
  return items.flatMap((entry) => {
    if (entry.food.id !== foodId) return [entry];
    const nextQty = roundQuantity(entry.quantity + delta);
    if (nextQty <= 0) return [];
    const clamped = Math.min(MAX_QUANTITY, nextQty);
    return [{ ...entry, quantity: clamped }];
  });
};

export const setMealFoodQuantity = (
  items: SelectedMealFood[],
  foodId: string,
  quantity: number,
): SelectedMealFood[] => {
  if (!Number.isFinite(quantity)) return items;
  if (quantity <= 0) {
    return items.filter((entry) => entry.food.id !== foodId);
  }
  const clamped = clampMultiplier(quantity, MIN_QUANTITY, MAX_QUANTITY, 10);
  return items.map((entry) =>
    entry.food.id === foodId ? { ...entry, quantity: clamped } : entry,
  );
};

export const removeMealFood = (
  items: SelectedMealFood[],
  foodId: string,
): SelectedMealFood[] => items.filter((entry) => entry.food.id !== foodId);

export const formatQuantityValue = (quantity: number): string => {
  const rounded = roundQuantity(Math.max(0, quantity));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};

export const computeSelectedMealTotals = (items: SelectedMealFood[]) => {
  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let totalGrams = 0;

  for (const { food, quantity } of items) {
    totalCalories += computeScaledMacroAmount(food.energy, quantity);
    totalProtein += computeScaledMacroAmount(food.protein, quantity);
    totalCarbs += computeScaledMacroAmount(food.carbohydrate, quantity);
    totalFat += computeScaledMacroAmount(food.fat, quantity);
    totalGrams += computeScaledMacroAmount(
      PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
      quantity,
    );
  }

  return {
    count: items.length,
    totalCalories: Math.round(totalCalories),
    totalProtein: Math.round(totalProtein * 10) / 10,
    totalCarbs: Math.round(totalCarbs * 10) / 10,
    totalFat: Math.round(totalFat * 10) / 10,
    totalGrams: Math.round(totalGrams),
  };
};
