import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import {
  resolveRecordConsumedDay,
  type ConsumedAtMetadata,
} from "@/src/utils/consumedAt";

export type StoredMealRecord = {
  id: string;
  mealTime: MealTime;
  createdAt: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  mealOrder?: number;
  food: MealFood[];
};

export type LoggedMealItemRef = {
  storedMealId?: string;
  storedFoodIndex?: number;
  foodId: string;
  day?: string;
  mealTime?: MealTime;
};

export type LocatedMealItem = {
  mealIndex: number;
  foodIndex: number;
};

const VALID_MEAL_TIMES = new Set<string>(Object.values(MealTime));

export const isValidMealTime = (value: unknown): value is MealTime =>
  typeof value === "string" && VALID_MEAL_TIMES.has(value);

export const normalizeMealMultiplier = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Quantity multiplier must be greater than zero.");
  }
  const clamped = Math.min(100, Math.max(0.05, value));
  return Math.round(clamped * 100) / 100;
};

const resolveStoredMealDay = (meal: StoredMealRecord): string =>
  resolveRecordConsumedDay(meal);

const isValidStoredFoodIndex = ({
  foodList,
  index,
  foodId,
}: {
  foodList: MealFood[];
  index: unknown;
  foodId: string;
}): boolean => {
  if (typeof index !== "number") return false;
  if (index < 0) return false;
  if (index >= foodList.length) return false;
  return foodList[index]?.id === foodId;
};

const locateInReferencedMeal = (
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): LocatedMealItem | null => {
  if (!ref.storedMealId) return null;
  const mealIndex = meals.findIndex((meal) => meal.id === ref.storedMealId);
  if (mealIndex === -1) return null;
  const foodList = meals[mealIndex].food;
  if (
    isValidStoredFoodIndex({
      foodList,
      index: ref.storedFoodIndex,
      foodId: ref.foodId,
    })
  ) {
    return { mealIndex, foodIndex: ref.storedFoodIndex as number };
  }
  const fallbackFoodIndex = foodList.findIndex(
    (item) => item.id === ref.foodId,
  );
  return fallbackFoodIndex === -1
    ? null
    : { mealIndex, foodIndex: fallbackFoodIndex };
};

const matchesMealLocationFilters = (
  meal: StoredMealRecord,
  ref: LoggedMealItemRef,
): boolean => {
  if (ref.day && resolveStoredMealDay(meal) !== ref.day) return false;
  if (ref.mealTime && meal.mealTime !== ref.mealTime) return false;
  return true;
};

const locateByLocationFilters = (
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): LocatedMealItem | null => {
  for (let mIdx = 0; mIdx < meals.length; mIdx += 1) {
    const meal = meals[mIdx];
    if (!matchesMealLocationFilters(meal, ref)) continue;
    const foodIndex = meal.food.findIndex((item) => item.id === ref.foodId);
    if (foodIndex !== -1) return { mealIndex: mIdx, foodIndex };
  }
  return null;
};

export function locateStoredMealItem(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): LocatedMealItem | null {
  const referenced = locateInReferencedMeal(meals, ref);
  if (referenced) return referenced;
  return locateByLocationFilters(meals, ref);
}

const requireLocatedMealItem = (
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): LocatedMealItem => {
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }
  return located;
};

const updateLocatedFood = (
  meals: StoredMealRecord[],
  located: LocatedMealItem,
  updateFood: (food: MealFood) => MealFood,
): StoredMealRecord[] =>
  meals.map((meal, mealIndex) => {
    if (mealIndex !== located.mealIndex) return meal;
    return {
      ...meal,
      food: meal.food.map((item, foodIndex) =>
        foodIndex === located.foodIndex ? updateFood(item) : item,
      ),
    };
  });

export function applyUpdateMealItemQuantity(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  nextMultiplier: number,
): StoredMealRecord[] {
  const safeMultiplier = normalizeMealMultiplier(nextMultiplier);
  const located = requireLocatedMealItem(meals, ref);
  return updateLocatedFood(meals, located, (item) => ({
    ...item,
    multiplier: safeMultiplier,
  }));
}

export function applyDeleteMealItem(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): StoredMealRecord[] {
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  const nextMeals: StoredMealRecord[] = [];
  meals.forEach((meal, mIdx) => {
    if (mIdx !== located.mealIndex) {
      nextMeals.push(meal);
      return;
    }
    const remainingFood = meal.food.filter(
      (_, fIdx) => fIdx !== located.foodIndex,
    );
    if (remainingFood.length > 0) {
      nextMeals.push({ ...meal, food: remainingFood });
    }
  });

  return nextMeals;
}

const updateMealTimeAt = (
  meals: StoredMealRecord[],
  mealIndexToUpdate: number,
  targetMealTime: MealTime,
): StoredMealRecord[] =>
  meals.map((meal, mealIndex) =>
    mealIndex === mealIndexToUpdate
      ? { ...meal, mealTime: targetMealTime }
      : meal,
  );

const removeFoodFromMeal = (
  meal: StoredMealRecord,
  foodIndexToRemove: number,
): StoredMealRecord => ({
  ...meal,
  food: meal.food.filter((_, foodIndex) => foodIndex !== foodIndexToRemove),
});

const moveSingleFoodToNewMeal = ({
  meals,
  located,
  targetMealTime,
  createId,
}: {
  meals: StoredMealRecord[];
  located: LocatedMealItem;
  targetMealTime: MealTime;
  createId: () => string;
}): StoredMealRecord[] => {
  const sourceMeal = meals[located.mealIndex];
  const movedFood = sourceMeal.food[located.foodIndex];
  const updatedMeals = meals.map((meal, mealIndex) =>
    mealIndex === located.mealIndex
      ? removeFoodFromMeal(meal, located.foodIndex)
      : meal,
  );
  updatedMeals.push({
    ...sourceMeal,
    id: createId(),
    mealTime: targetMealTime,
    food: [movedFood],
  });
  return updatedMeals;
};

export function applyMoveMealItemType(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  targetMealTime: MealTime,
  createId: () => string = () =>
    `meal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
): StoredMealRecord[] {
  if (!isValidMealTime(targetMealTime)) {
    throw new Error(`Invalid meal time: ${String(targetMealTime)}`);
  }
  const located = requireLocatedMealItem(meals, ref);
  const sourceMeal = meals[located.mealIndex];
  if (sourceMeal.mealTime === targetMealTime) return meals;
  if (sourceMeal.food.length === 1) {
    return updateMealTimeAt(meals, located.mealIndex, targetMealTime);
  }
  return moveSingleFoodToNewMeal({
    meals,
    located,
    targetMealTime,
    createId,
  });
}

export function applyReplaceMealItem(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  replacementFood: MealFood,
): StoredMealRecord[] {
  const located = requireLocatedMealItem(meals, ref);
  return updateLocatedFood(meals, located, () => replacementFood);
}

export function applyUpdateMealConsumedAt(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  nextMeta: ConsumedAtMetadata & { day: string },
  createId: () => string = () =>
    `meal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
): {
  meals: StoredMealRecord[];
  previousDay: string;
  nextDay: string;
  targetMealId: string;
} {
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  const sourceMeal = meals[located.mealIndex];
  const previousDay = resolveStoredMealDay(sourceMeal);
  const nextDay = nextMeta.day;

  const patch: Pick<
    StoredMealRecord,
    "consumedAt" | "loggedAt" | "timezone" | "utcOffsetMinutes" | "day"
  > = {
    consumedAt: nextMeta.consumedAt,
    loggedAt: nextMeta.consumedAt,
    timezone: nextMeta.timezone,
    utcOffsetMinutes: nextMeta.utcOffsetMinutes,
    day: nextDay,
  };

  if (sourceMeal.food.length === 1) {
    const updatedMeals = meals.map((meal, mIdx) =>
      mIdx === located.mealIndex ? { ...meal, ...patch } : meal,
    );
    return {
      meals: updatedMeals,
      previousDay,
      nextDay,
      targetMealId: sourceMeal.id,
    };
  }

  const movedFood = sourceMeal.food[located.foodIndex];
  const targetMealId = createId();
  const updatedMeals = meals.map((meal, mIdx) => {
    if (mIdx !== located.mealIndex) return meal;
    return {
      ...meal,
      food: meal.food.filter((_, fIdx) => fIdx !== located.foodIndex),
    };
  });

  updatedMeals.push({
    ...sourceMeal,
    ...patch,
    id: targetMealId,
    food: [movedFood],
  });

  return {
    meals: updatedMeals,
    previousDay,
    nextDay,
    targetMealId,
  };
}

