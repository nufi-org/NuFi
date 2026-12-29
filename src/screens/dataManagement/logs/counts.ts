import type { User } from "@/src/query/hooks/userStorage";
import { readLocalUserList, readUser } from "@/src/query/hooks/userStorage";
import {
  FOOD_LOG_HISTORY_STORAGE_KEY,
  type FoodLogHistoryEntry,
} from "@/src/utils/foodSearchHistory";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import { readJsonArray } from "./shared";
import { collectWeightGroups } from "./weightLog";

export const getLocalLogCounts = () => {
  const meals = readJsonArray<StoredMeal>("MEALS");
  const history = readJsonArray<FoodLogHistoryEntry>(FOOD_LOG_HISTORY_STORAGE_KEY);
  let user: User | undefined;
  let localUsers: User[] = [];
  try {
    user = readUser();
    localUsers = readLocalUserList();
  } catch {
    // Counts are best-effort for status labels.
  }
  const weightIds = new Set<string>();
  for (const group of collectWeightGroups(user, localUsers).values()) {
    for (const id of group.keys()) weightIds.add(id);
  }
  return {
    meals: meals.items.length,
    history: history.items.length,
    weights: weightIds.size,
  };
};
