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
    | "fast-food-outline"
    | "nutrition-outline"
    | "pizza-outline"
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

const VALID_FOOD_MEAL_TIMES: readonly string[] = [
  "breakfast",
  "lunch",
  "dinner",
  "meal_4",
  "meal_5",
  "meal_6",
  "snack",
  "quick_meal",
  "pre_workout",
  "post_workout",
  "drink",
];

export const normalizeFoodMealTime = (value?: string): FoodMealTime => {
  if (value && VALID_FOOD_MEAL_TIMES.includes(value)) {
    return value as FoodMealTime;
  }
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

type BadgeTone = "amber" | "teal" | "indigo" | "emerald" | "sky";
type MealTimeMetaFields = Omit<MealTimeMeta, "mealTime">;

const BADGE_CLASSES: Record<
  BadgeTone,
  Pick<MealTimeMeta, "badgeBgClass" | "badgeBorderClass" | "badgeTextClass">
> = {
  amber: {
    badgeBgClass: "bg-amber-50 dark:bg-amber-950/50",
    badgeBorderClass: "border-amber-200 dark:border-amber-800/70",
    badgeTextClass: "text-amber-800 dark:text-amber-200",
  },
  teal: {
    badgeBgClass: "bg-teal-50 dark:bg-teal-950/50",
    badgeBorderClass: "border-teal-200 dark:border-teal-800/70",
    badgeTextClass: "text-teal-800 dark:text-teal-200",
  },
  indigo: {
    badgeBgClass: "bg-indigo-50 dark:bg-indigo-950/50",
    badgeBorderClass: "border-indigo-200 dark:border-indigo-800/70",
    badgeTextClass: "text-indigo-800 dark:text-indigo-200",
  },
  emerald: {
    badgeBgClass: "bg-emerald-50 dark:bg-emerald-950/50",
    badgeBorderClass: "border-emerald-200 dark:border-emerald-800/70",
    badgeTextClass: "text-emerald-800 dark:text-emerald-200",
  },
  sky: {
    badgeBgClass: "bg-sky-50 dark:bg-sky-950/50",
    badgeBorderClass: "border-sky-200 dark:border-sky-800/70",
    badgeTextClass: "text-sky-800 dark:text-sky-200",
  },
};

const SAVE_BUTTON_CLASSES: Record<BadgeTone, string> = {
  amber: "bg-amber-600 dark:bg-amber-500",
  teal: "bg-teal-600 dark:bg-teal-500",
  indigo: "bg-indigo-600 dark:bg-indigo-500",
  emerald: "bg-emerald-600 dark:bg-emerald-500",
  sky: "bg-sky-600 dark:bg-sky-500",
};

interface MealMetaConfig {
  mealOrder: number;
  emojiKey: string;
  shortSuffix: string;
  preSearchPrefix: string;
  accentColor: string;
  badgeTone: BadgeTone;
  saveTone: BadgeTone;
  iconName: MealTimeMeta["iconName"];
}

const createMealMeta = ({
  mealOrder,
  emojiKey,
  shortSuffix,
  preSearchPrefix,
  accentColor,
  badgeTone,
  saveTone,
  iconName,
}: MealMetaConfig): MealTimeMetaFields => ({
  mealOrder,
  mealEmojiNameKey: `Meals.${emojiKey}`,
  shortNameKey: `home.addMeal.MEAL_NAMES_SHORT.${shortSuffix}`,
  preSearchTitleKey: `home.addMeal.MEAL_PRE_SEARCH.${preSearchPrefix}_TITLE`,
  preSearchSubtitleKey: `home.addMeal.MEAL_PRE_SEARCH.${preSearchPrefix}_SUBTITLE`,
  accentColor,
  ...BADGE_CLASSES[badgeTone],
  saveButtonClass: SAVE_BUTTON_CLASSES[saveTone],
  iconName,
});

const MEAL_TIME_META: Record<FoodMealTime, MealTimeMetaFields> = {
  breakfast: createMealMeta({ mealOrder: 1, emojiKey: "BREAKFAST", shortSuffix: "BREAKFAST", preSearchPrefix: "BREAKFAST", accentColor: "#D97706", badgeTone: "amber", saveTone: "emerald", iconName: "sunny-outline" }),
  lunch: createMealMeta({ mealOrder: 2, emojiKey: "LUNCH", shortSuffix: "LUNCH", preSearchPrefix: "LUNCH", accentColor: "#0D9488", badgeTone: "teal", saveTone: "teal", iconName: "partly-sunny-outline" }),
  dinner: createMealMeta({ mealOrder: 3, emojiKey: "DINNER", shortSuffix: "DINNER", preSearchPrefix: "DINNER", accentColor: "#4F46E5", badgeTone: "indigo", saveTone: "indigo", iconName: "moon-outline" }),
  meal_4: createMealMeta({ mealOrder: 4, emojiKey: "MEAL_4", shortSuffix: "MEAL_4", preSearchPrefix: "EXTRA_MEAL", accentColor: "#059669", badgeTone: "emerald", saveTone: "emerald", iconName: "restaurant-outline" }),
  meal_5: createMealMeta({ mealOrder: 5, emojiKey: "MEAL_5", shortSuffix: "MEAL_5", preSearchPrefix: "EXTRA_MEAL", accentColor: "#059669", badgeTone: "emerald", saveTone: "emerald", iconName: "fast-food-outline" }),
  meal_6: createMealMeta({ mealOrder: 6, emojiKey: "MEAL_6", shortSuffix: "MEAL_6", preSearchPrefix: "EXTRA_MEAL", accentColor: "#059669", badgeTone: "emerald", saveTone: "emerald", iconName: "nutrition-outline" }),
  snack: createMealMeta({ mealOrder: 7, emojiKey: "SNACK", shortSuffix: "SNACK", preSearchPrefix: "SNACK", accentColor: "#B45309", badgeTone: "amber", saveTone: "amber", iconName: "cafe-outline" }),
  quick_meal: createMealMeta({ mealOrder: 8, emojiKey: "QUICK_MEAL", shortSuffix: "QUICK_MEAL", preSearchPrefix: "QUICK_MEAL", accentColor: "#0369A1", badgeTone: "sky", saveTone: "sky", iconName: "flash-outline" }),
  pre_workout: createMealMeta({ mealOrder: 9, emojiKey: "PRE_WORKOUT", shortSuffix: "PRE_WORKOUT", preSearchPrefix: "PRE_WORKOUT", accentColor: "#047857", badgeTone: "emerald", saveTone: "emerald", iconName: "barbell-outline" }),
  post_workout: createMealMeta({ mealOrder: 10, emojiKey: "POST_WORKOUT", shortSuffix: "POST_WORKOUT", preSearchPrefix: "POST_WORKOUT", accentColor: "#0F766E", badgeTone: "teal", saveTone: "teal", iconName: "fitness-outline" }),
  drink: createMealMeta({ mealOrder: 11, emojiKey: "DRINK", shortSuffix: "DRINK", preSearchPrefix: "DRINK", accentColor: "#0369A1", badgeTone: "sky", saveTone: "sky", iconName: "water-outline" }),
};

export const getMealTimeMeta = (value?: string): MealTimeMeta => {
  const mealTime = normalizeFoodMealTime(value);
  return { mealTime, ...MEAL_TIME_META[mealTime] };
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
