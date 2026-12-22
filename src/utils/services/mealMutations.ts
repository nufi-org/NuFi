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

export function locateStoredMealItem(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
): LocatedMealItem | null {
  if (ref.storedMealId) {
    const mealIndex = meals.findIndex((m) => m.id === ref.storedMealId);
    if (mealIndex !== -1) {
      const foodList = meals[mealIndex].food;
      if (
        typeof ref.storedFoodIndex === "number" &&
        ref.storedFoodIndex >= 0 &&
        ref.storedFoodIndex < foodList.length &&
        foodList[ref.storedFoodIndex]?.id === ref.foodId
      ) {
        return { mealIndex, foodIndex: ref.storedFoodIndex };
      }
      const fallbackFoodIndex = foodList.findIndex(
        (item) => item.id === ref.foodId,
      );
      if (fallbackFoodIndex !== -1) {
        return { mealIndex, foodIndex: fallbackFoodIndex };
      }
    }
  }

  for (let mIdx = 0; mIdx < meals.length; mIdx += 1) {
    const meal = meals[mIdx];
    if (ref.day && resolveStoredMealDay(meal) !== ref.day) continue;
    if (ref.mealTime && meal.mealTime !== ref.mealTime) continue;
    const fIdx = meal.food.findIndex((item) => item.id === ref.foodId);
    if (fIdx !== -1) {
      return { mealIndex: mIdx, foodIndex: fIdx };
    }
  }

  return null;
}

export function applyUpdateMealItemQuantity(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  nextMultiplier: number,
): StoredMealRecord[] {
  const safeMultiplier = normalizeMealMultiplier(nextMultiplier);
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  return meals.map((meal, mIdx) => {
    if (mIdx !== located.mealIndex) return meal;
    return {
      ...meal,
      food: meal.food.map((item, fIdx) =>
        fIdx === located.foodIndex
          ? { ...item, multiplier: safeMultiplier }
          : item,
      ),
    };
  });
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

  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  const sourceMeal = meals[located.mealIndex];
  if (sourceMeal.mealTime === targetMealTime) {
    return meals;
  }

  if (sourceMeal.food.length === 1) {
    return meals.map((meal, mIdx) =>
      mIdx === located.mealIndex
        ? { ...meal, mealTime: targetMealTime }
        : meal,
    );
  }

  const movedFood = sourceMeal.food[located.foodIndex];
  const updatedMeals = meals.map((meal, mIdx) => {
    if (mIdx !== located.mealIndex) return meal;
    return {
      ...meal,
      food: meal.food.filter((_, fIdx) => fIdx !== located.foodIndex),
    };
  });

  updatedMeals.push({
    ...sourceMeal,
    id: createId(),
    mealTime: targetMealTime,
    food: [movedFood],
  });

  return updatedMeals;
}

export function applyReplaceMealItem(
  meals: StoredMealRecord[],
  ref: LoggedMealItemRef,
  replacementFood: MealFood,
): StoredMealRecord[] {
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  return meals.map((meal, mIdx) => {
    if (mIdx !== located.mealIndex) return meal;
    return {
      ...meal,
      food: meal.food.map((item, fIdx) =>
        fIdx === located.foodIndex ? replacementFood : item,
      ),
    };
  });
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

