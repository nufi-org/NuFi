import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import Storage from "@/src/storage";
import {
  type FoodHabitSignal,
  type FoodSearchIndex,
  matchHistoryFoodItem,
} from "@/src/utils/foodSearchEngine";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";

export const FOOD_LOG_HISTORY_STORAGE_KEY = "FOOD_LOG_HISTORY";
export const PRE_SEARCH_TIME_WINDOW_HOURS = 3;
export const PRE_SEARCH_TIME_WINDOW_MINUTES = PRE_SEARCH_TIME_WINDOW_HOURS * 60;

export interface FoodLogHistoryEntry {
  foodId: string;
  name: string;
  name_en: string;
  name_ar: string;
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  image: string;
  categoryId?: number;
  timestamp: string;
  day: string;
  mealOrder: number;
  mealTime?: string;
}

export interface PreSearchFoodItem {
  food: Datum;
  frequency: number;
  lastLoggedAt: string;
}

export interface PreSearchFoodGroups {
  mode: "history" | "fallback";
  currentMealOrder: number;
  evaluatedAt: string;
  group1: PreSearchFoodItem[];
  group2: PreSearchFoodItem[];
  fallback: Datum[];
}

export type MinimalMealRecord = {
  id?: string;
  mealTime?: string;
  createdAt: string;
  loggedAt?: string;
  day?: string;
  mealOrder?: number;
  food: {
    id: string;
    name?: string;
    name_en?: string;
    name_ar?: string;
    energy?: number;
    protein?: number;
    carbohydrate?: number;
    fat?: number;
    image?: string;
    category_id?: number;
    wweia_category_number?: number;
  }[];
};

export interface CuratedPopularFoodSeed {
  id: string;
  name_en: string;
  name_ar: string;
  categoryId: number;
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
}

export const CURATED_POPULAR_FOODS: CuratedPopularFoodSeed[] = [
  {
    id: "local-egg",
    name_en: "Egg, boiled",
    name_ar: "بيض مسلوق",
    categoryId: 1,
    energy: 155,
    protein: 12.6,
    carbohydrate: 1.1,
    fat: 10.6,
  },
  {
    id: "local-oats",
    name_en: "Oats, cooked",
    name_ar: "شوفان مطبوخ",
    categoryId: 8,
    energy: 71,
    protein: 2.5,
    carbohydrate: 12,
    fat: 1.5,
  },
  {
    id: "local-banana",
    name_en: "Banana",
    name_ar: "موز",
    categoryId: 9,
    energy: 89,
    protein: 1.1,
    carbohydrate: 22.8,
    fat: 0.3,
  },
  {
    id: "local-apple",
    name_en: "Apple",
    name_ar: "تفاح",
    categoryId: 9,
    energy: 52,
    protein: 0.3,
    carbohydrate: 13.8,
    fat: 0.2,
  },
  {
    id: "usda-330137",
    name_en: "Yogurt, Greek, plain, nonfat",
    name_ar: "زبادي، يوناني، سادة، خالي الدسم",
    categoryId: 1,
    energy: 61,
    protein: 10.3,
    carbohydrate: 3.64,
    fat: 0.37,
  },
  {
    id: "local-chicken",
    name_en: "Chicken breast, cooked",
    name_ar: "صدر دجاج مطبوخ",
    categoryId: 5,
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.6,
  },
  {
    id: "local-brown-rice",
    name_en: "Brown rice, cooked",
    name_ar: "أرز بني مطبوخ",
    categoryId: 20,
    energy: 123,
    protein: 2.7,
    carbohydrate: 25.6,
    fat: 1,
  },
  {
    id: "usda-171998",
    name_en: "Fish, salmon, Atlantic, wild, cooked",
    name_ar: "سمك، سلمون، أطلسي، بري، مطبوخ",
    categoryId: 15,
    energy: 182,
    protein: 25.44,
    carbohydrate: 0,
    fat: 8.13,
  },
  {
    id: "usda-171705",
    name_en: "Avocados, raw",
    name_ar: "أفوكادو، نيء",
    categoryId: 9,
    energy: 160,
    protein: 2,
    carbohydrate: 8.53,
    fat: 14.66,
  },
  {
    id: "usda-168596",
    name_en: "Nuts, almonds, dry roasted",
    name_ar: "مكسرات، لوز، محمص جاف",
    categoryId: 12,
    energy: 620,
    protein: 20.4,
    carbohydrate: 16.2,
    fat: 57.8,
  },
];

export function formatLocalDateKey(date: string | Date): string {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.slice(0, 10);
  }
  const parsed = typeof date === "string" ? new Date(date) : date;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Resolves the real logging timestamp for a food log entry.
 * UI date pickers pass midnight Date objects (local 00:00:00 or UTC 00:00:00Z)
 * that only carry calendar day intent; in those cases we capture the device's
 * current local time so time-window recommendations remain accurate.
 */
export function resolveLogTimestamp(
  mealDate: Date,
  explicitNow?: Date,
): Date {
  if (explicitNow) {
    return explicitNow;
  }
  const isLocalMidnight =
    mealDate.getHours() === 0 &&
    mealDate.getMinutes() === 0 &&
    mealDate.getSeconds() === 0 &&
    mealDate.getMilliseconds() === 0;
  const isUtcMidnight =
    mealDate.getUTCHours() === 0 &&
    mealDate.getUTCMinutes() === 0 &&
    mealDate.getUTCSeconds() === 0 &&
    mealDate.getUTCMilliseconds() === 0;

  if (isLocalMidnight || isUtcMidnight) {
    return new Date();
  }
  return mealDate;
}

export function getLocalMinutesOfDay(dateInput: string | Date): number | null {
  const date =
    typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/**
 * Checks whether `entryTimestamp` occurred within ±`windowHours` of `now`
 * in local device clock time (handling midnight wrap-around).
 */
export function isWithinLocalTimeWindow(
  entryTimestamp: string | Date,
  now: Date,
  windowHours = PRE_SEARCH_TIME_WINDOW_HOURS,
): boolean {
  const entryMinutes = getLocalMinutesOfDay(entryTimestamp);
  const nowMinutes = getLocalMinutesOfDay(now);
  if (entryMinutes === null || nowMinutes === null) {
    return false;
  }
  const maxDiffMinutes = windowHours * 60;
  const rawDiff = Math.abs(nowMinutes - entryMinutes);
  const circularDiff = Math.min(rawDiff, 1440 - rawDiff);
  return circularDiff <= maxDiffMinutes;
}

export function readFoodLogHistory(): FoodLogHistoryEntry[] {
  const raw = Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY);
  if (raw === undefined) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FoodLogHistoryEntry[]) : [];
  } catch {
    Storage.removeItem(FOOD_LOG_HISTORY_STORAGE_KEY);
    return [];
  }
}

const foodHistoryListeners = new Set<() => void>();

export function subscribeFoodLogHistory(listener: () => void): () => void {
  foodHistoryListeners.add(listener);
  return () => {
    foodHistoryListeners.delete(listener);
  };
}

export function writeFoodLogHistory(entries: FoodLogHistoryEntry[]): void {
  Storage.setItem(FOOD_LOG_HISTORY_STORAGE_KEY, JSON.stringify(entries));
  foodHistoryListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function computeMealOrderForDay(
  meals: Pick<MinimalMealRecord, "day" | "createdAt">[],
  day: string,
): number {
  const mealsForDay = meals.filter(
    (meal) => (meal.day ?? formatLocalDateKey(meal.createdAt)) === day,
  );
  return mealsForDay.length + 1;
}

export function deriveHistoryFromMeals(
  meals: MinimalMealRecord[],
): FoodLogHistoryEntry[] {
  if (!meals.length) {
    return [];
  }

  const perDayCounters = new Map<string, number>();
  const entries: FoodLogHistoryEntry[] = [];

  for (const meal of meals) {
    const day = meal.day ?? formatLocalDateKey(meal.createdAt);
    const nextOrder = (perDayCounters.get(day) ?? 0) + 1;
    const mealOrder =
      typeof meal.mealOrder === "number" && meal.mealOrder > 0
        ? meal.mealOrder
        : nextOrder;
    perDayCounters.set(day, Math.max(nextOrder, mealOrder));

    const timestamp = meal.loggedAt ?? meal.createdAt;
    for (const item of meal.food ?? []) {
      const catalogMatch = FOOD_CATALOG.find((c) => c.id === item.id);
      const nameEn =
        item.name_en ?? catalogMatch?.name_en ?? item.name ?? item.id;
      const nameAr =
        item.name_ar ?? catalogMatch?.name_ar ?? item.name ?? nameEn;
      entries.push({
        foodId: item.id,
        name: item.name ?? nameEn,
        name_en: nameEn,
        name_ar: nameAr,
        energy: item.energy ?? catalogMatch?.energy ?? 0,
        protein: item.protein ?? catalogMatch?.protein ?? 0,
        carbohydrate: item.carbohydrate ?? catalogMatch?.carbohydrate ?? 0,
        fat: item.fat ?? catalogMatch?.fat ?? 0,
        image: item.image ?? catalogMatch?.image ?? "",
        categoryId:
          item.category_id ??
          item.wweia_category_number ??
          catalogMatch?.category_id,
        timestamp,
        day,
        mealOrder,
        mealTime: meal.mealTime,
      });
    }
  }

  return entries;
}

export function getEffectiveFoodLogHistory(
  mealsFallback?: MinimalMealRecord[],
): FoodLogHistoryEntry[] {
  const storedRaw = Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY);
  if (storedRaw !== undefined) {
    return readFoodLogHistory();
  }
  if (mealsFallback && mealsFallback.length > 0) {
    return deriveHistoryFromMeals(mealsFallback);
  }
  const mealsRaw = Storage.getItem("MEALS");
  if (!mealsRaw) {
    return [];
  }
  try {
    const parsed = JSON.parse(mealsRaw);
    return Array.isArray(parsed)
      ? deriveHistoryFromMeals(parsed as MinimalMealRecord[])
      : [];
  } catch {
    return [];
  }
}

export function appendFoodLogHistoryEntries(
  newEntries: FoodLogHistoryEntry[],
): FoodLogHistoryEntry[] {
  const existing = readFoodLogHistory();
  const updated = [...existing, ...newEntries];
  writeFoodLogHistory(updated);
  return updated;
}

export function computeCurrentMealOrder(
  now: Date,
  history: FoodLogHistoryEntry[],
  meals?: MinimalMealRecord[],
  allowStorageLookup = true,
): number {
  const today = formatLocalDateKey(now);

  if (meals && meals.length > 0) {
    return computeMealOrderForDay(meals, today);
  }

  if (meals === undefined && allowStorageLookup) {
    const mealsRaw = Storage.getItem("MEALS");
    if (mealsRaw) {
      try {
        const parsed = JSON.parse(mealsRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return computeMealOrderForDay(parsed as MinimalMealRecord[], today);
        }
      } catch {
        // Fallback to history below
      }
    }
  }

  // Fallback: count distinct meal sessions logged today in history
  const distinctOrdersToday = new Set<string>();
  for (const entry of history) {
    if (entry.day === today) {
      distinctOrdersToday.add(`${entry.mealOrder}`);
    }
  }
  return distinctOrdersToday.size + 1;
}

function toLocalizedDatum(
  source: {
    id: string;
    name?: string;
    name_en?: string;
    name_ar?: string;
    energy: number;
    protein: number;
    carbohydrate: number;
    fat: number;
    image?: string;
    categoryId?: number;
  },
  language?: string,
): Datum {
  const catInfo = getUsdaCategoryInfo(source.categoryId, language);
  return {
    id: source.id,
    name: localizeFoodDisplayName(source, language),
    name_en: source.name_en ?? source.name,
    name_ar: source.name_ar ?? source.name,
    energy: source.energy,
    protein: source.protein,
    carbohydrate: source.carbohydrate,
    fat: source.fat,
    image: source.image ?? "",
    categoryId: source.categoryId,
    category: catInfo.name,
    category_ar: catInfo.name_ar,
  };
}

export function buildCuratedPopularFoods(
  language?: string,
  excludedCategoryIds?: number[],
): Datum[] {
  const excludedSet =
    excludedCategoryIds && excludedCategoryIds.length > 0
      ? new Set(excludedCategoryIds)
      : null;

  return CURATED_POPULAR_FOODS.filter(
    (item) => !excludedSet || !excludedSet.has(item.categoryId),
  ).map((item) =>
    toLocalizedDatum(
      {
        id: item.id,
        name: item.name_en,
        name_en: item.name_en,
        name_ar: item.name_ar,
        energy: item.energy,
        protein: item.protein,
        carbohydrate: item.carbohydrate,
        fat: item.fat,
        image: "",
        categoryId: item.categoryId,
      },
      language,
    ),
  );
}

type AggregatedFood = {
  latestEntry: FoodLogHistoryEntry;
  contextualCount: number;
  latestContextualMs: number;
  totalCount: number;
  latestMs: number;
};

export function getPreSearchFoodGroups({
  now = new Date(),
  history,
  meals,
  language,
  excludedCategoryIds,
  timeWindowHours = PRE_SEARCH_TIME_WINDOW_HOURS,
}: {
  now?: Date;
  history?: FoodLogHistoryEntry[];
  meals?: MinimalMealRecord[];
  language?: string;
  excludedCategoryIds?: number[];
  timeWindowHours?: number;
} = {}): PreSearchFoodGroups {
  const effectiveHistory = history ?? getEffectiveFoodLogHistory(meals);
  const currentMealOrder = computeCurrentMealOrder(
    now,
    effectiveHistory,
    meals,
    history === undefined,
  );

  if (effectiveHistory.length === 0) {
    return {
      mode: "fallback",
      currentMealOrder,
      evaluatedAt: now.toISOString(),
      group1: [],
      group2: [],
      fallback: buildCuratedPopularFoods(language, excludedCategoryIds),
    };
  }

  const excludedSet =
    excludedCategoryIds && excludedCategoryIds.length > 0
      ? new Set(excludedCategoryIds)
      : null;

  const aggregated = new Map<string, AggregatedFood>();

  for (const entry of effectiveHistory) {
    const entryMs = new Date(entry.timestamp).getTime();
    const safeMs = Number.isFinite(entryMs) ? entryMs : 0;
    const matchesContext =
      entry.mealOrder === currentMealOrder &&
      isWithinLocalTimeWindow(entry.timestamp, now, timeWindowHours);

    const existing = aggregated.get(entry.foodId);
    if (!existing) {
      aggregated.set(entry.foodId, {
        latestEntry: entry,
        contextualCount: matchesContext ? 1 : 0,
        latestContextualMs: matchesContext ? safeMs : -1,
        totalCount: 1,
        latestMs: safeMs,
      });
    } else {
      existing.totalCount += 1;
      if (safeMs >= existing.latestMs) {
        existing.latestMs = safeMs;
        existing.latestEntry = entry;
      }
      if (matchesContext) {
        existing.contextualCount += 1;
        if (safeMs >= existing.latestContextualMs) {
          existing.latestContextualMs = safeMs;
        }
      }
    }
  }

  const group1Records: AggregatedFood[] = [];
  const group2Records: AggregatedFood[] = [];

  for (const record of aggregated.values()) {
    if (
      excludedSet &&
      record.latestEntry.categoryId !== undefined &&
      excludedSet.has(record.latestEntry.categoryId)
    ) {
      continue;
    }

    if (record.contextualCount > 0) {
      group1Records.push(record);
    } else {
      group2Records.push(record);
    }
  }

  // Group 1: sort from most frequently eaten to least frequently eaten in this context
  group1Records.sort((a, b) => {
    if (b.contextualCount !== a.contextualCount) {
      return b.contextualCount - a.contextualCount;
    }
    if (b.latestContextualMs !== a.latestContextualMs) {
      return b.latestContextualMs - a.latestContextualMs;
    }
    return b.latestMs - a.latestMs;
  });

  // Group 2: remaining previously eaten foods sorted by recency then frequency
  group2Records.sort((a, b) => {
    if (b.latestMs !== a.latestMs) {
      return b.latestMs - a.latestMs;
    }
    return b.totalCount - a.totalCount;
  });

  const mapRecordToItem = (
    record: AggregatedFood,
    frequency: number,
  ): PreSearchFoodItem => ({
    food: toLocalizedDatum(
      {
        id: record.latestEntry.foodId,
        name: record.latestEntry.name,
        name_en: record.latestEntry.name_en,
        name_ar: record.latestEntry.name_ar,
        energy: record.latestEntry.energy,
        protein: record.latestEntry.protein,
        carbohydrate: record.latestEntry.carbohydrate,
        fat: record.latestEntry.fat,
        image: record.latestEntry.image,
        categoryId: record.latestEntry.categoryId,
      },
      language,
    ),
    frequency,
    lastLoggedAt: record.latestEntry.timestamp,
  });

  return {
    mode: "history",
    currentMealOrder,
    evaluatedAt: now.toISOString(),
    group1: group1Records.map((r) => mapRecordToItem(r, r.contextualCount)),
    group2: group2Records.map((r) => mapRecordToItem(r, r.totalCount)),
    fallback: [],
  };
}

export function buildFoodHabitSignals({
  now = new Date(),
  history,
  meals,
  timeWindowHours = PRE_SEARCH_TIME_WINDOW_HOURS,
}: {
  now?: Date;
  history?: FoodLogHistoryEntry[];
  meals?: MinimalMealRecord[];
  timeWindowHours?: number;
} = {}): Map<string, FoodHabitSignal> {
  const effectiveHistory = history ?? getEffectiveFoodLogHistory(meals);
  const signals = new Map<string, FoodHabitSignal>();
  if (effectiveHistory.length === 0) {
    return signals;
  }

  const currentMealOrder = computeCurrentMealOrder(
    now,
    effectiveHistory,
    meals,
    history === undefined,
  );

  for (const entry of effectiveHistory) {
    const entryMs = new Date(entry.timestamp).getTime();
    const safeMs = Number.isFinite(entryMs) ? entryMs : 0;
    const inTimeWindow = isWithinLocalTimeWindow(
      entry.timestamp,
      now,
      timeWindowHours,
    );
    const sameMealOrder = entry.mealOrder === currentMealOrder;

    const existing = signals.get(entry.foodId);
    if (!existing) {
      signals.set(entry.foodId, {
        totalCount: 1,
        withinTimeWindowCount: inTimeWindow ? 1 : 0,
        sameMealOrderCount: sameMealOrder ? 1 : 0,
        exactContextCount: inTimeWindow && sameMealOrder ? 1 : 0,
        lastLoggedAtMs: safeMs,
      });
    } else {
      existing.totalCount += 1;
      if (inTimeWindow) existing.withinTimeWindowCount += 1;
      if (sameMealOrder) existing.sameMealOrderCount += 1;
      if (inTimeWindow && sameMealOrder) existing.exactContextCount += 1;
      if (safeMs > (existing.lastLoggedAtMs ?? 0)) {
        existing.lastLoggedAtMs = safeMs;
      }
    }
  }

  return signals;
}

export type HistorySearchTier = 1 | 2 | 3;

export interface HistorySearchResultItem {
  food: Datum;
  tier: HistorySearchTier;
  frequency: number;
  tierFrequency: number;
  score: number;
  lastLoggedAt: string;
}

type HistorySearchAggregatedRecord = {
  latestEntry: FoodLogHistoryEntry;
  tier1Count: number;
  tier2Count: number;
  withinTimeWindowCount: number;
  sameMealContextCount: number;
  totalCount: number;
  latestTier1Ms: number;
  latestTier2Ms: number;
  latestMs: number;
};

export function searchFoodHistory({
  searchTerm,
  now = new Date(),
  history,
  meals,
  mealTime,
  language,
  categoryId,
  excludedCategoryIds,
  timeWindowHours = PRE_SEARCH_TIME_WINDOW_HOURS,
  catalogIndex,
}: {
  searchTerm: string;
  now?: Date;
  history?: FoodLogHistoryEntry[];
  meals?: MinimalMealRecord[];
  mealTime?: string;
  language?: string;
  categoryId?: number;
  excludedCategoryIds?: number[];
  timeWindowHours?: number;
  catalogIndex?: FoodSearchIndex;
}): HistorySearchResultItem[] {
  if (!searchTerm || !searchTerm.trim()) {
    return [];
  }

  const effectiveHistory = history ?? getEffectiveFoodLogHistory(meals);
  if (effectiveHistory.length === 0) {
    return [];
  }

  const currentMealOrder = computeCurrentMealOrder(
    now,
    effectiveHistory,
    meals,
    history === undefined,
  );
  const normalizedMealTime = mealTime?.trim().toLowerCase() ?? "";
  const hasCurrentMealTime = normalizedMealTime.length > 0;

  const aggregated = new Map<string, HistorySearchAggregatedRecord>();

  for (const entry of effectiveHistory) {
    const entryMs = new Date(entry.timestamp).getTime();
    const safeMs = Number.isFinite(entryMs) ? entryMs : 0;
    const inTimeWindow = isWithinLocalTimeWindow(
      entry.timestamp,
      now,
      timeWindowHours,
    );
    const sameMealOrder = entry.mealOrder === currentMealOrder;
    const sameMealType =
      hasCurrentMealTime &&
      Boolean(
        entry.mealTime &&
          entry.mealTime.trim().toLowerCase() === normalizedMealTime,
      );
    const matchesMealContext = hasCurrentMealTime
      ? entry.mealTime
        ? sameMealType
        : sameMealOrder
      : sameMealOrder;

    const isTier1 = inTimeWindow && matchesMealContext;
    const isTier2 = !isTier1 && (inTimeWindow || matchesMealContext);

    const existing = aggregated.get(entry.foodId);
    if (!existing) {
      aggregated.set(entry.foodId, {
        latestEntry: entry,
        tier1Count: isTier1 ? 1 : 0,
        tier2Count: isTier2 ? 1 : 0,
        withinTimeWindowCount: inTimeWindow ? 1 : 0,
        sameMealContextCount: matchesMealContext ? 1 : 0,
        totalCount: 1,
        latestTier1Ms: isTier1 ? safeMs : -1,
        latestTier2Ms: isTier2 ? safeMs : -1,
        latestMs: safeMs,
      });
    } else {
      existing.totalCount += 1;
      if (safeMs >= existing.latestMs) {
        existing.latestMs = safeMs;
        existing.latestEntry = entry;
      }
      if (inTimeWindow) {
        existing.withinTimeWindowCount += 1;
      }
      if (matchesMealContext) {
        existing.sameMealContextCount += 1;
      }
      if (isTier1) {
        existing.tier1Count += 1;
        if (safeMs >= existing.latestTier1Ms) {
          existing.latestTier1Ms = safeMs;
        }
      } else if (isTier2) {
        existing.tier2Count += 1;
        if (safeMs >= existing.latestTier2Ms) {
          existing.latestTier2Ms = safeMs;
        }
      }
    }
  }

  const excludedSet =
    excludedCategoryIds && excludedCategoryIds.length > 0
      ? new Set(excludedCategoryIds)
      : null;

  const localCatalogById = catalogIndex
    ? null
    : new Map(FOOD_CATALOG.map((item) => [item.id, item]));

  const ranked: (HistorySearchResultItem & {
    tierLatestMs: number;
    latestMs: number;
  })[] = [];

  for (const record of aggregated.values()) {
    const entry = record.latestEntry;
    const indexEntry = catalogIndex?.idToEntry.get(entry.foodId)?.raw;
    const localFallback = localCatalogById?.get(entry.foodId);

    const resolvedCategoryId =
      entry.categoryId ?? indexEntry?.categoryId ?? localFallback?.category_id;

    if (categoryId !== undefined && resolvedCategoryId !== categoryId) {
      continue;
    }
    if (
      excludedSet &&
      resolvedCategoryId !== undefined &&
      excludedSet.has(resolvedCategoryId)
    ) {
      continue;
    }

    const nameEn =
      indexEntry?.name_en ??
      localFallback?.name_en ??
      entry.name_en ??
      entry.name;
    const nameAr =
      indexEntry?.name_ar ??
      localFallback?.name_ar ??
      entry.name_ar ??
      entry.name;
    const aliases = indexEntry?.aliases ?? localFallback?.aliases ?? [];

    const match = matchHistoryFoodItem(
      {
        name: entry.name,
        name_en: nameEn,
        name_ar: nameAr,
        aliases,
      },
      searchTerm,
    );

    if (!match) {
      continue;
    }

    let tier: HistorySearchTier = 3;
    let tierFrequency = record.totalCount;
    let tierLatestMs = record.latestMs;
    let freqScore = Math.min(record.totalCount, 25) * 35;

    if (record.tier1Count > 0) {
      tier = 1;
      tierFrequency = record.tier1Count;
      tierLatestMs = record.latestTier1Ms;
      freqScore =
        Math.min(record.tier1Count, 25) * 45 +
        Math.min(record.totalCount, 25) * 4;
    } else if (
      record.withinTimeWindowCount > 0 ||
      record.sameMealContextCount > 0
    ) {
      tier = 2;
      tierFrequency = record.tier2Count;
      tierLatestMs = record.latestTier2Ms;
      freqScore =
        (record.withinTimeWindowCount > 0 ? 60 : 0) +
        Math.min(record.withinTimeWindowCount, 25) * 35 +
        Math.min(record.sameMealContextCount, 25) * 25 +
        Math.min(record.totalCount, 25) * 4;
    }

    const food = toLocalizedDatum(
      {
        id: entry.foodId,
        name: entry.name,
        name_en: nameEn,
        name_ar: nameAr,
        energy: entry.energy ?? indexEntry?.energy ?? 0,
        protein: entry.protein ?? indexEntry?.protein ?? 0,
        carbohydrate: entry.carbohydrate ?? indexEntry?.carbohydrate ?? 0,
        fat: entry.fat ?? indexEntry?.fat ?? 0,
        image: entry.image || indexEntry?.image || localFallback?.image || "",
        categoryId: resolvedCategoryId,
      },
      language,
    );

    ranked.push({
      food,
      tier,
      frequency: record.totalCount,
      tierFrequency,
      score: match.relevanceScore + freqScore,
      lastLoggedAt: entry.timestamp,
      tierLatestMs,
      latestMs: record.latestMs,
    });
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) {
      return a.tier - b.tier;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (b.tierLatestMs !== a.tierLatestMs) {
      return b.tierLatestMs - a.tierLatestMs;
    }
    return b.latestMs - a.latestMs;
  });

  return ranked.map(({ tierLatestMs: _t, latestMs: _l, ...rest }) => rest);
}

