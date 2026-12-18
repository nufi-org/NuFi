import { findFood, FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import Storage from "@/src/storage";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { normalizeSearchText, type FoodSearchIndex } from "./foodSearchEngine";
import {
  getCachedUsdaSearchEntry,
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "./usdaDatabase";

export const FOOD_LOG_HISTORY_STORAGE_KEY = "FOOD_LOG_HISTORY" as const;

export interface FoodLogHistoryEntry {
  foodId: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  image?: string;
  categoryId?: number;
  timestamp: string;
  day: string;
  mealOrder: number;
  mealTime?: string;
}

const historySubscribers = new Set<() => void>();

export const subscribeFoodLogHistory = (listener: () => void): (() => void) => {
  historySubscribers.add(listener);
  return () => {
    historySubscribers.delete(listener);
  };
};

export const resolveLogTimestamp = (date: Date, loggedAt?: Date): Date => {
  if (loggedAt instanceof Date && Number.isFinite(loggedAt.getTime())) {
    return loggedAt;
  }
  const now = new Date();
  const resolved = new Date(date.getTime());
  resolved.setHours(
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
  return resolved;
};

export const computeMealOrderForDay = (
  meals: { day?: string; createdAt?: string }[],
  day: string,
): number => {
  const countOnDay = meals.filter((meal) => {
    const mealDay =
      meal.day ??
      (typeof meal.createdAt === "string" ? meal.createdAt.slice(0, 10) : "");
    return mealDay === day;
  }).length;
  return countOnDay + 1;
};

export const getEffectiveFoodLogHistory = (
  mealsFallback?: {
    day?: string;
    createdAt?: string;
    loggedAt?: string;
    mealTime?: string;
    mealOrder?: number;
    food?: Record<string, unknown>[];
  }[],
): FoodLogHistoryEntry[] => {
  try {
    const raw = Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FoodLogHistoryEntry[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback below
  }

  if (!Array.isArray(mealsFallback) || mealsFallback.length === 0) {
    return [];
  }

  const derived: FoodLogHistoryEntry[] = [];
  for (const meal of mealsFallback) {
    const day =
      meal.day ??
      (typeof meal.createdAt === "string" ? meal.createdAt.slice(0, 10) : "");
    const timestamp = meal.loggedAt ?? meal.createdAt ?? new Date().toISOString();
    const mealOrder = meal.mealOrder ?? 1;
    for (const food of meal.food ?? []) {
      if (!food || typeof food !== "object" || !food.id) continue;
      const name = String(food.name ?? food.foodName ?? "");
      derived.push({
        foodId: String(food.id),
        name,
        name_en: typeof food.name_en === "string" ? food.name_en : name,
        name_ar: typeof food.name_ar === "string" ? food.name_ar : name,
        energy: Number(food.energy) || 0,
        protein: Number(food.protein) || 0,
        carbohydrate: Number(food.carbohydrate) || 0,
        fat: Number(food.fat ?? food.total_fat) || 0,
        image: typeof food.image === "string" ? food.image : "",
        categoryId:
          typeof food.category_id === "number"
            ? food.category_id
            : typeof food.wweia_category_number === "number"
              ? food.wweia_category_number
              : undefined,
        timestamp,
        day,
        mealOrder,
        mealTime: meal.mealTime,
      });
    }
  }
  return derived;
};

export const writeFoodLogHistory = (entries: FoodLogHistoryEntry[]): void => {
  const trimmed = entries.slice(-400);
  Storage.setItem(FOOD_LOG_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  historySubscribers.forEach((listener) => listener());
};

const toFoodDatum = (
  entry: FoodLogHistoryEntry,
  language?: string,
  catalogIndex?: FoodSearchIndex,
  frequency?: number,
  tier: 1 | 2 | 3 = 2,
): Datum => {
  const indexed =
    catalogIndex?.idToEntry.get(entry.foodId)?.raw ??
    getCachedUsdaSearchEntry(entry.foodId);
  const localCatalog = findFood(entry.foodId);
  const catId =
    entry.categoryId ?? indexed?.categoryId ?? localCatalog?.category_id;
  const catInfo = getUsdaCategoryInfo(catId, language);
  const name = indexed
    ? localizeFoodDisplayName(indexed, language)
    : localCatalog
      ? localizeFoodDisplayName(localCatalog, language)
      : language?.startsWith("ar")
        ? entry.name_ar || entry.name
        : entry.name_en || entry.name;

  return {
    id: entry.foodId,
    name,
    name_en:
      indexed?.name_en ?? localCatalog?.name_en ?? entry.name_en ?? entry.name,
    name_ar:
      indexed?.name_ar ?? localCatalog?.name_ar ?? entry.name_ar ?? entry.name,
    energy: indexed?.energy ?? localCatalog?.energy ?? entry.energy,
    protein: indexed?.protein ?? localCatalog?.protein ?? entry.protein,
    carbohydrate:
      indexed?.carbohydrate ?? localCatalog?.carbohydrate ?? entry.carbohydrate,
    fat: indexed?.fat ?? localCatalog?.fat ?? entry.fat,
    image: indexed?.image ?? localCatalog?.image ?? entry.image ?? "",
    categoryId: catId,
    category: catInfo.name,
    category_ar: catInfo.name_ar,
    fromHistory: true,
    historyTier: tier,
    historyFrequency: frequency,
  };
};

export const searchFoodHistory = ({
  searchTerm,
  now,
  mealTime,
  language,
  excludedCategoryIds,
  catalogIndex,
}: {
  searchTerm: string;
  now: Date;
  mealTime?: string;
  language?: string;
  excludedCategoryIds?: number[];
  catalogIndex?: FoodSearchIndex;
}): { food: Datum; tier: 1 | 2 | 3; frequency: number }[] => {
  const normQuery = normalizeSearchText(searchTerm);
  if (!normQuery) return [];
  const excludedSet = new Set(excludedCategoryIds ?? []);
  const entries = getEffectiveFoodLogHistory();
  if (entries.length === 0) return [];

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const grouped = new Map<
    string,
    {
      latest: FoodLogHistoryEntry;
      count: number;
      timeWindowMatches: number;
    }
  >();

  for (const entry of entries) {
    if (entry.categoryId !== undefined && excludedSet.has(entry.categoryId)) {
      continue;
    }
    const searchable = normalizeSearchText(
      `${entry.name} ${entry.name_en ?? ""} ${entry.name_ar ?? ""}`,
    );
    if (!searchable.includes(normQuery)) continue;

    const entryDate = new Date(entry.timestamp);
    const entryMinutes = Number.isFinite(entryDate.getTime())
      ? entryDate.getHours() * 60 + entryDate.getMinutes()
      : nowMinutes;
    const diffMin = Math.abs(nowMinutes - entryMinutes);
    const circularDiff = Math.min(diffMin, 1440 - diffMin);
    const withinWindow = circularDiff <= 180 || (mealTime && entry.mealTime === mealTime);

    const existing = grouped.get(entry.foodId);
    if (!existing) {
      grouped.set(entry.foodId, {
        latest: entry,
        count: 1,
        timeWindowMatches: withinWindow ? 1 : 0,
      });
    } else {
      existing.count += 1;
      if (withinWindow) existing.timeWindowMatches += 1;
      if (entry.timestamp > existing.latest.timestamp) {
        existing.latest = entry;
      }
    }
  }

  return Array.from(grouped.values())
    .sort(
      (a, b) =>
        b.timeWindowMatches - a.timeWindowMatches ||
        b.count - a.count ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .map((group) => {
      const tier: 1 | 2 | 3 =
        group.timeWindowMatches > 0 ? 1 : group.count >= 2 ? 2 : 3;
      return {
        food: toFoodDatum(group.latest, language, catalogIndex, group.count, tier),
        tier,
        frequency: group.count,
      };
    });
};

export const getPreSearchFoodGroups = ({
  now,
  language,
  excludedCategoryIds,
}: {
  now: Date;
  language?: string;
  excludedCategoryIds?: number[];
}):
  | { mode: "fallback"; fallback: Datum[] }
  | {
      mode: "history";
      currentMealOrder: number;
      group1: { food: Datum; frequency: number }[];
      group2: { food: Datum; frequency: number }[];
    } => {
  const excludedSet = new Set(excludedCategoryIds ?? []);
  const entries = getEffectiveFoodLogHistory().filter(
    (e) => e.categoryId === undefined || !excludedSet.has(e.categoryId),
  );

  if (entries.length === 0) {
    const fallback: Datum[] = FOOD_CATALOG.filter(
      (item) =>
        item.category_id === undefined || !excludedSet.has(item.category_id),
    ).map((item) => {
      const isAr = language?.startsWith("ar");
      const catInfo = getUsdaCategoryInfo(item.category_id, language);
      return {
        id: item.id,
        name: isAr ? item.name_ar || item.name : item.name_en || item.name,
        name_en: item.name_en ?? item.name,
        name_ar: item.name_ar ?? item.name,
        energy: item.energy,
        protein: item.protein,
        carbohydrate: item.carbohydrate,
        fat: item.fat,
        image: item.image ?? "",
        categoryId: item.category_id,
        category: isAr
          ? item.category_ar || catInfo.name || item.category_description
          : item.category_description || catInfo.name || item.category_ar,
        category_ar: item.category_ar || catInfo.name_ar,
      };
    });
    return { mode: "fallback", fallback };
  }

  const hour = now.getHours();
  const currentMealOrder = hour < 11 ? 1 : hour < 17 ? 2 : 3;
  const nowMinutes = hour * 60 + now.getMinutes();

  const grouped = new Map<
    string,
    { latest: FoodLogHistoryEntry; frequency: number; contextual: boolean }
  >();

  for (const entry of entries) {
    const d = new Date(entry.timestamp);
    const entryMin = Number.isFinite(d.getTime())
      ? d.getHours() * 60 + d.getMinutes()
      : nowMinutes;
    const diff = Math.abs(nowMinutes - entryMin);
    const circularDiff = Math.min(diff, 1440 - diff);
    const contextual = circularDiff <= 180 || entry.mealOrder === currentMealOrder;

    const existing = grouped.get(entry.foodId);
    if (!existing) {
      grouped.set(entry.foodId, {
        latest: entry,
        frequency: 1,
        contextual,
      });
    } else {
      existing.frequency += 1;
      if (contextual) existing.contextual = true;
      if (entry.timestamp > existing.latest.timestamp) {
        existing.latest = entry;
      }
    }
  }

  const group1: { food: Datum; frequency: number }[] = [];
  const group2: { food: Datum; frequency: number }[] = [];

  const sorted = Array.from(grouped.values()).sort(
    (a, b) =>
      b.frequency - a.frequency ||
      b.latest.timestamp.localeCompare(a.latest.timestamp),
  );

  for (const item of sorted) {
    const formatted = {
      food: toFoodDatum(
        item.latest,
        language,
        undefined,
        item.frequency,
        item.contextual ? 1 : 2,
      ),
      frequency: item.frequency,
    };
    if (item.contextual && group1.length < 8) {
      group1.push(formatted);
    } else if (group2.length < 15) {
      group2.push(formatted);
    }
  }

  return {
    mode: "history",
    currentMealOrder,
    group1,
    group2,
  };
};
