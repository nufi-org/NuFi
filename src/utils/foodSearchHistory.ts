import { findFood, FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import Storage from "@/src/storage";
import {
  damerauLevenshtein,
  foldSimilarLetters,
  normalizeSearchText,
  type FoodHabitSignal,
  type FoodSearchIndex,
} from "./foodSearchEngine";
import { isFoodAllowedForDrinkSearch } from "./nutritionSystem/drinkFoodFilter";
import {
  getCachedUsdaSearchEntry,
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
} from "./usdaDatabase";
import {
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "./consumedAt";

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

const DEFAULT_TIME_WINDOW_MINUTES = 180;

// Curated popular starter foods shown only when the user has zero history (eggs first per starter order)
export const CURATED_POPULAR_FOODS = (() => {
  const byId = new Map(FOOD_CATALOG.map((item) => [item.id, item]));
  const preferredOrder = [
    "local-egg",
    "local-oats",
    "local-chicken",
    "local-brown-rice",
    "local-banana",
    "local-apple",
  ];
  const ordered = preferredOrder
    .map((id) => byId.get(id))
    .filter((item): item is (typeof FOOD_CATALOG)[number] => Boolean(item));
  for (const item of FOOD_CATALOG) {
    if (!preferredOrder.includes(item.id)) {
      ordered.push(item);
    }
  }
  return ordered;
})();

const historySubscribers = new Set<() => void>();

export const subscribeFoodLogHistory = (listener: () => void): (() => void) => {
  historySubscribers.add(listener);
  return () => {
    historySubscribers.delete(listener);
  };
};

export const isWithinLocalTimeWindow = (
  entryTimestamp: string | Date,
  now: Date,
  windowHours = 3,
): boolean => {
  const entryDate =
    entryTimestamp instanceof Date ? entryTimestamp : new Date(entryTimestamp);
  if (!Number.isFinite(entryDate.getTime()) || !Number.isFinite(now.getTime())) {
    return false;
  }
  const entryMinutes = entryDate.getHours() * 60 + entryDate.getMinutes();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const diffMinutes = Math.abs(nowMinutes - entryMinutes);
  const circularDiff = Math.min(diffMinutes, 1440 - diffMinutes);
  return circularDiff <= Math.round(windowHours * 60);
};

export const resolveLogTimestamp = (date: Date, loggedAt?: Date): Date => {
  if (loggedAt instanceof Date && Number.isFinite(loggedAt.getTime())) {
    return loggedAt;
  }
  const isLocalMidnight =
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;
  const isUtcMidnight =
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;

  if (!isLocalMidnight && !isUtcMidnight) {
    return date;
  }

  const now = new Date();
  const resolved = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
  return resolved;
};

const localDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const computeMealOrderForDay = (
  meals: {
    day?: string;
    createdAt?: string;
    loggedAt?: string;
    consumedAt?: string;
    timezone?: string;
    utcOffsetMinutes?: number;
    mealTime?: string;
  }[],
  day: string,
): number => {
  const countOnDay = meals.filter((meal) => {
    if (meal.mealTime === "supplements") return false;
    return resolveRecordConsumedDay(meal) === day;
  }).length;
  return countOnDay + 1;
};

export const getEffectiveFoodLogHistory = (
  mealsFallback?: {
    day?: string;
    createdAt?: string;
    loggedAt?: string;
    consumedAt?: string;
    timezone?: string;
    utcOffsetMinutes?: number;
    mealTime?: string;
    mealOrder?: number;
    food?: (Record<string, unknown> | object)[];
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
    if (meal.mealTime === "supplements") continue;
    const day = resolveRecordConsumedDay(meal);
    const timestamp =
      resolveRecordConsumedAtIso(meal) ?? new Date().toISOString();
    const mealOrder = meal.mealOrder ?? 1;
    for (const rawFood of meal.food ?? []) {
      if (!rawFood || typeof rawFood !== "object") continue;
      const food = rawFood as Record<string, unknown>;
      if (!food.id) continue;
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

const normalizeExplicitMealTime = (mealTime?: string): string | undefined => {
  if (
    mealTime &&
    mealTime !== "supplements" &&
    [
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
    ].includes(mealTime)
  ) {
    return mealTime;
  }
  return undefined;
};

const computeCurrentMealOrder = (
  entries: FoodLogHistoryEntry[],
  now: Date,
  explicitMealTime?: string,
): number => {
  const todayKey = localDateKey(now);
  let maxOrderToday = 0;
  const distinctTimestamps = new Set<string>();

  for (const entry of entries) {
    if (entry.day !== todayKey) continue;
    if (typeof entry.mealOrder === "number" && entry.mealOrder > maxOrderToday) {
      maxOrderToday = entry.mealOrder;
    }
    distinctTimestamps.add(entry.timestamp);
  }

  if (maxOrderToday > 0 || distinctTimestamps.size > 0) {
    return Math.max(maxOrderToday, distinctTimestamps.size) + 1;
  }

  if (explicitMealTime === "breakfast") return 1;
  if (explicitMealTime === "lunch") return 2;
  if (explicitMealTime === "dinner") return 3;
  if (explicitMealTime === "meal_4") return 4;
  if (explicitMealTime === "meal_5") return 5;
  if (explicitMealTime === "meal_6") return 6;

  return 1;
};

const matchesMealContext = ({
  entry,
  explicitMealTime,
  currentMealOrder,
}: {
  entry: FoodLogHistoryEntry;
  explicitMealTime?: string;
  currentMealOrder: number;
}): boolean => {
  if (explicitMealTime) {
    if (entry.mealTime) {
      return entry.mealTime === explicitMealTime;
    }
    return entry.mealOrder === currentMealOrder;
  }
  return entry.mealOrder === currentMealOrder;
};

const toFoodDatum = (
  entry: FoodLogHistoryEntry,
  language?: string,
  catalogIndex?: FoodSearchIndex,
  frequency?: number,
  tier?: 1 | 2 | 3,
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

const isOrderedSubsequence = (needle: string, haystack: string): boolean => {
  if (!needle || needle.length > haystack.length) return false;
  if (needle.length >= 3 && needle[0] !== haystack[0]) return false;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (needle[ni] === haystack[hi]) ni++;
  }
  return ni === needle.length;
};

const matchesHistoryQuery = (
  entry: FoodLogHistoryEntry,
  normQuery: string,
): boolean => {
  const searchable = normalizeSearchText(
    `${entry.name} ${entry.name_en ?? ""} ${entry.name_ar ?? ""}`,
  );
  if (!searchable) return false;
  if (searchable.includes(normQuery)) return true;

  const queryTokens = normQuery.split(" ").filter(Boolean);
  const targetTokens = searchable.split(" ").filter(Boolean);
  if (queryTokens.length === 0 || targetTokens.length === 0) return false;

  const foldedTargets = targetTokens.map((t) => foldSimilarLetters(t));

  return queryTokens.every((qToken) => {
    const qFold = foldSimilarLetters(qToken);
    if (!qFold) return false;

    for (let i = 0; i < targetTokens.length; i++) {
      const tNorm = targetTokens[i];
      const tFold = foldedTargets[i];
      if (tNorm.includes(qToken) || (tNorm.length >= 3 && qToken.includes(tNorm))) {
        return true;
      }
      if (tFold.includes(qFold) || (tFold.length >= 3 && qFold.includes(tFold))) {
        return true;
      }
      if (qFold.length >= 3 && isOrderedSubsequence(qFold, tFold)) {
        return true;
      }
      const maxLen = Math.max(qFold.length, tFold.length);
      const maxDist = qFold.length <= 4 ? 1 : maxLen <= 7 ? 2 : 3;
      if (damerauLevenshtein(qFold, tFold, maxDist) <= maxDist) {
        return true;
      }
    }
    return false;
  });
};

export const buildFoodHabitSignals = ({
  now = new Date(),
  mealTime,
  history,
}: {
  now?: Date;
  mealTime?: string;
  history?: FoodLogHistoryEntry[];
} = {}): Map<string, FoodHabitSignal> => {
  const entries = history ?? getEffectiveFoodLogHistory();
  const signals = new Map<string, FoodHabitSignal>();
  if (entries.length === 0) return signals;

  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    entries,
    now,
    explicitMealTime,
  );

  for (const entry of entries) {
    const withinWindow = isWithinLocalTimeWindow(
      entry.timestamp,
      now,
      DEFAULT_TIME_WINDOW_MINUTES / 60,
    );
    const sameMeal = matchesMealContext({
      entry,
      explicitMealTime,
      currentMealOrder,
    });
    const parsedMs = Date.parse(entry.timestamp);
    const existing = signals.get(entry.foodId);

    if (!existing) {
      signals.set(entry.foodId, {
        totalCount: 1,
        withinTimeWindowCount: withinWindow ? 1 : 0,
        sameMealOrderCount: sameMeal ? 1 : 0,
        exactContextCount: withinWindow && sameMeal ? 1 : 0,
        lastLoggedAtMs: Number.isFinite(parsedMs) ? parsedMs : undefined,
      });
    } else {
      existing.totalCount += 1;
      if (withinWindow) existing.withinTimeWindowCount += 1;
      if (sameMeal) existing.sameMealOrderCount += 1;
      if (withinWindow && sameMeal) existing.exactContextCount += 1;
      if (
        Number.isFinite(parsedMs) &&
        (existing.lastLoggedAtMs === undefined ||
          parsedMs > existing.lastLoggedAtMs)
      ) {
        existing.lastLoggedAtMs = parsedMs;
      }
    }
  }

  return signals;
};

export const searchFoodHistory = ({
  searchTerm,
  now,
  mealTime,
  language,
  excludedCategoryIds,
  catalogIndex,
  history,
}: {
  searchTerm: string;
  now: Date;
  mealTime?: string;
  language?: string;
  excludedCategoryIds?: number[];
  catalogIndex?: FoodSearchIndex;
  history?: FoodLogHistoryEntry[];
}): { food: Datum; tier: 1 | 2 | 3; frequency: number }[] => {
  const normQuery = normalizeSearchText(searchTerm);
  if (!normQuery) return [];
  const excludedSet = new Set(excludedCategoryIds ?? []);
  const entries = history ?? getEffectiveFoodLogHistory();
  if (entries.length === 0) return [];

  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    entries,
    now,
    explicitMealTime,
  );
  const isDrinkMode = mealTime === "drink";

  const grouped = new Map<
    string,
    {
      latest: FoodLogHistoryEntry;
      totalCount: number;
      tier1Count: number;
      timeWindowCount: number;
      sameMealCount: number;
    }
  >();

  for (const entry of entries) {
    if (entry.categoryId !== undefined && excludedSet.has(entry.categoryId)) {
      continue;
    }
    if (isDrinkMode && !isFoodAllowedForDrinkSearch(entry)) {
      continue;
    }
    if (!matchesHistoryQuery(entry, normQuery)) continue;

    const withinWindow = isWithinLocalTimeWindow(entry.timestamp, now, 3);
    const sameMeal = matchesMealContext({
      entry,
      explicitMealTime,
      currentMealOrder,
    });
    const isTier1 = withinWindow && sameMeal;

    const existing = grouped.get(entry.foodId);
    if (!existing) {
      grouped.set(entry.foodId, {
        latest: entry,
        totalCount: 1,
        tier1Count: isTier1 ? 1 : 0,
        timeWindowCount: withinWindow ? 1 : 0,
        sameMealCount: sameMeal ? 1 : 0,
      });
    } else {
      existing.totalCount += 1;
      if (isTier1) existing.tier1Count += 1;
      if (withinWindow) existing.timeWindowCount += 1;
      if (sameMeal) existing.sameMealCount += 1;
      if (entry.timestamp > existing.latest.timestamp) {
        existing.latest = entry;
      }
    }
  }

  return Array.from(grouped.values())
    .map((group) => {
      const tier: 1 | 2 | 3 =
        group.tier1Count > 0
          ? 1
          : group.timeWindowCount > 0 || group.sameMealCount > 0
            ? 2
            : 3;
      const tier2SubRank =
        group.timeWindowCount > 0 ? 2 : group.sameMealCount > 0 ? 1 : 0;
      const sortFrequency =
        tier === 1 ? group.tier1Count : group.totalCount;
      return { group, tier, tier2SubRank, sortFrequency };
    })
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        b.tier2SubRank - a.tier2SubRank ||
        b.sortFrequency - a.sortFrequency ||
        b.group.totalCount - a.group.totalCount ||
        b.group.latest.timestamp.localeCompare(a.group.latest.timestamp),
    )
    .map(({ group, tier }) => ({
      food: toFoodDatum(
        group.latest,
        language,
        catalogIndex,
        group.totalCount,
        tier,
      ),
      tier,
      frequency: group.totalCount,
    }));
};

export const getPreSearchFoodGroups = ({
  now,
  language,
  excludedCategoryIds,
  mealTime,
  history,
}: {
  now: Date;
  language?: string;
  excludedCategoryIds?: number[];
  mealTime?: string;
  history?: FoodLogHistoryEntry[];
}):
  | {
      mode: "fallback";
      currentMealOrder: number;
      group1: { food: Datum; frequency: number }[];
      group2: { food: Datum; frequency: number }[];
      fallback: Datum[];
    }
  | {
      mode: "history";
      currentMealOrder: number;
      group1: { food: Datum; frequency: number }[];
      group2: { food: Datum; frequency: number }[];
      fallback: Datum[];
    } => {
  const excludedSet = new Set(excludedCategoryIds ?? []);
  const isDrinkMode = mealTime === "drink";
  const allEntries = history ?? getEffectiveFoodLogHistory();
  const entries = allEntries.filter(
    (e) =>
      (e.categoryId === undefined || !excludedSet.has(e.categoryId)) &&
      (!isDrinkMode || isFoodAllowedForDrinkSearch(e)),
  );

  if (entries.length === 0) {
    const fallback: Datum[] = CURATED_POPULAR_FOODS.filter(
      (item) =>
        (item.category_id === undefined || !excludedSet.has(item.category_id)) &&
        (!isDrinkMode || isFoodAllowedForDrinkSearch(item)),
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
    return {
      mode: "fallback",
      currentMealOrder: computeCurrentMealOrder(
        allEntries,
        now,
        normalizeExplicitMealTime(mealTime),
      ),
      group1: [],
      group2: [],
      fallback,
    };
  }

  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    allEntries,
    now,
    explicitMealTime,
  );

  const grouped = new Map<
    string,
    {
      latest: FoodLogHistoryEntry;
      totalFrequency: number;
      inContextFrequency: number;
    }
  >();

  for (const entry of entries) {
    const withinWindow = isWithinLocalTimeWindow(entry.timestamp, now, 3);
    const sameMeal = matchesMealContext({
      entry,
      explicitMealTime,
      currentMealOrder,
    });
    const inContext = explicitMealTime
      ? (withinWindow && sameMeal) || entry.mealTime === explicitMealTime
      : withinWindow && sameMeal;

    const existing = grouped.get(entry.foodId);
    if (!existing) {
      grouped.set(entry.foodId, {
        latest: entry,
        totalFrequency: 1,
        inContextFrequency: inContext ? 1 : 0,
      });
    } else {
      existing.totalFrequency += 1;
      if (inContext) existing.inContextFrequency += 1;
      if (entry.timestamp > existing.latest.timestamp) {
        existing.latest = entry;
      }
    }
  }

  const group1Items = Array.from(grouped.values())
    .filter((item) => item.inContextFrequency > 0)
    .sort(
      (a, b) =>
        b.inContextFrequency - a.inContextFrequency ||
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 8);

  const group1Ids = new Set(group1Items.map((item) => item.latest.foodId));

  const group2Items = Array.from(grouped.values())
    .filter((item) => !group1Ids.has(item.latest.foodId))
    .sort(
      (a, b) =>
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 15);

  const group1 = group1Items.map((item) => ({
    food: toFoodDatum(
      item.latest,
      language,
      undefined,
      item.inContextFrequency,
      1,
    ),
    frequency: item.inContextFrequency,
  }));

  const group2 = group2Items.map((item) => ({
    food: toFoodDatum(
      item.latest,
      language,
      undefined,
      item.totalFrequency,
      2,
    ),
    frequency: item.totalFrequency,
  }));

  return {
    mode: "history",
    currentMealOrder,
    group1,
    group2,
    fallback: [],
  };
};
