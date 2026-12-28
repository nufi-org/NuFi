import { findFood, FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import {
  getCachedAddonFoodDetails,
  getCachedAddonFoodEntries,
  getCachedAddonFoodSearchEntry,
} from "../addonManager/foodAddonAdapter";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import Storage from "@/src/storage";
import {
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "../consumedAt";
import {
  normalizeSearchText,
  type FoodHabitSignal,
  type FoodSearchIndex,
} from "../foodSearchEngine";
import { isFoodAllowedForDrinkSearch } from "../nutritionSystem/drinkFoodFilter";
import { getCachedUsdaSearchEntry } from "../usda/usdaAssetAndChunkLoader";
import {
  getUsdaCategoryInfo,
  localizeFoodDisplayName,
  type FoodCandidate,
} from "../usda/usdaSearchAndHydration";
import {
  computeCurrentMealOrder,
  DEFAULT_TIME_WINDOW_MINUTES,
  isWithinLocalTimeWindow,
  matchesHistoryQuery,
  matchesMealContext,
  normalizeExplicitMealTime,
  rankHistoryBuckets,
  type FoodTimeReference,
  type RankedHistoryBucket,
} from "./foodSearchRankingAndTiming";

export type { FoodCandidate };
export const FOOD_LOG_HISTORY_STORAGE_KEY = "FOOD_LOG_HISTORY" as const;
const MAX_FOOD_LOG_HISTORY_ENTRIES = 400;

export interface FoodLogHistoryEntry {
  foodId: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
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

export interface FallbackMealInput {
  day?: string;
  createdAt?: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  mealTime?: string;
  mealOrder?: number;
  food?: (Record<string, unknown> | object)[];
}

export interface FoodDatumMappingContext {
  entry: FoodLogHistoryEntry;
  language?: string;
  catalogIndex?: FoodSearchIndex;
  frequency?: number;
  tier?: 1 | 2 | 3;
}

const PREFERRED_STARTER_IDS = [
  "local-egg",
  "local-oats",
  "local-chicken",
  "local-brown-rice",
  "local-banana",
  "local-apple",
];

// Curated popular starter foods shown only when the user has zero history (eggs first per starter order)
export const CURATED_POPULAR_FOODS = (() => {
  const byId = new Map(FOOD_CATALOG.map((item) => [item.id, item]));
  const ordered = PREFERRED_STARTER_IDS.map((id) => byId.get(id)).filter(
    (item): item is (typeof FOOD_CATALOG)[number] => Boolean(item),
  );
  for (const item of FOOD_CATALOG) {
    if (!PREFERRED_STARTER_IDS.includes(item.id)) {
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const cleanAliases = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const aliases = Array.from(
    new Set(
      value
        .filter((alias): alias is string => typeof alias === "string")
        .map((alias) => alias.trim())
        .filter(Boolean),
    ),
  );
  return aliases.length > 0 ? aliases : undefined;
};

const normalizeStoredHistoryEntry = (
  value: unknown,
): FoodLogHistoryEntry | null => {
  if (!isRecord(value)) return null;
  const foodId = typeof value.foodId === "string" ? value.foodId.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const timestamp =
    typeof value.timestamp === "string" ? value.timestamp.trim() : "";
  if (!foodId || !name || !timestamp || !Number.isFinite(Date.parse(timestamp))) {
    return null;
  }
  const numeric = (field: unknown): number =>
    typeof field === "number" && Number.isFinite(field) ? field : 0;
  const optionalString = (field: unknown): string | undefined =>
    typeof field === "string" && field.trim() ? field.trim() : undefined;
  const mealOrder = numeric(value.mealOrder);
  const categoryId =
    typeof value.categoryId === "number" && Number.isFinite(value.categoryId)
      ? value.categoryId
      : undefined;
  return {
    foodId,
    name,
    name_en: optionalString(value.name_en) ?? name,
    name_ar: optionalString(value.name_ar) ?? name,
    aliases: cleanAliases(value.aliases),
    energy: numeric(value.energy),
    protein: numeric(value.protein),
    carbohydrate: numeric(value.carbohydrate),
    fat: numeric(value.fat),
    image: optionalString(value.image),
    categoryId,
    timestamp,
    day: optionalString(value.day) ?? timestamp.slice(0, 10),
    mealOrder: mealOrder > 0 ? mealOrder : 1,
    mealTime: optionalString(value.mealTime),
  };
};

function readStoredHistoryEntries(): FoodLogHistoryEntry[] | null {
  try {
    const raw = Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .slice(-MAX_FOOD_LOG_HISTORY_ENTRIES)
      .map(normalizeStoredHistoryEntry)
      .filter((entry): entry is FoodLogHistoryEntry => entry !== null);
  } catch {
    return null;
  }
}

function mapRawMealFoodToHistoryEntry(
  rawFood: Record<string, unknown> | object,
  context: { day: string; timestamp: string; mealOrder: number; mealTime?: string },
): FoodLogHistoryEntry | null {
  if (!rawFood || typeof rawFood !== "object") return null;
  const food = rawFood as Record<string, unknown>;
  if (!food.id) return null;
  const name = String(food.name ?? food.foodName ?? "");
  const categoryId =
    typeof food.category_id === "number"
      ? food.category_id
      : typeof food.wweia_category_number === "number"
        ? food.wweia_category_number
        : undefined;
  return {
    foodId: String(food.id),
    name,
    name_en: typeof food.name_en === "string" ? food.name_en : name,
    name_ar: typeof food.name_ar === "string" ? food.name_ar : name,
    aliases: cleanAliases(food.aliases),
    energy: Number(food.energy) || 0,
    protein: Number(food.protein) || 0,
    carbohydrate: Number(food.carbohydrate) || 0,
    fat: Number(food.fat ?? food.total_fat) || 0,
    image: typeof food.image === "string" ? food.image : "",
    categoryId,
    timestamp: context.timestamp,
    day: context.day,
    mealOrder: context.mealOrder,
    mealTime: context.mealTime,
  };
}

export const getEffectiveFoodLogHistory = (
  mealsFallback?: FallbackMealInput[],
): FoodLogHistoryEntry[] => {
  const stored = readStoredHistoryEntries();
  if (stored) return stored;
  if (!Array.isArray(mealsFallback) || mealsFallback.length === 0) return [];

  const derived: FoodLogHistoryEntry[] = [];
  for (const meal of mealsFallback) {
    if (meal.mealTime === "supplements") continue;
    const context = {
      day: resolveRecordConsumedDay(meal),
      timestamp: resolveRecordConsumedAtIso(meal) ?? new Date().toISOString(),
      mealOrder: meal.mealOrder ?? 1,
      mealTime: meal.mealTime,
    };
    for (const rawFood of meal.food ?? []) {
      const mapped = mapRawMealFoodToHistoryEntry(rawFood, context);
      if (mapped) derived.push(mapped);
    }
  }
  return derived;
};

export const writeFoodLogHistory = (entries: FoodLogHistoryEntry[]): void => {
  const trimmed = entries.slice(-MAX_FOOD_LOG_HISTORY_ENTRIES);
  Storage.setItem(FOOD_LOG_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  historySubscribers.forEach((listener) => listener());
};

export function toFoodDatum({
  entry,
  language,
  catalogIndex,
  frequency,
  tier,
}: FoodDatumMappingContext): Datum {
  const indexed =
    catalogIndex?.idToEntry.get(entry.foodId)?.raw ??
    getCachedUsdaSearchEntry(entry.foodId) ??
    getCachedAddonFoodSearchEntry(entry.foodId);
  const addonDetails = getCachedAddonFoodDetails(entry.foodId);
  const localCatalog = findFood(entry.foodId) ?? addonDetails ?? undefined;
  const catId =
    entry.categoryId ?? indexed?.categoryId ?? localCatalog?.category_id;
  const catInfo = getUsdaCategoryInfo(catId, language);
  const name = indexed
    ? localizeFoodDisplayName(indexed, language)
    : localCatalog
      ? localizeFoodDisplayName(localCatalog, language)
      : localizeFoodDisplayName(entry, language);

  return {
    id: entry.foodId,
    name,
    name_en:
      indexed?.name_en ?? localCatalog?.name_en ?? entry.name_en ?? entry.name,
    name_ar:
      indexed?.name_ar ?? localCatalog?.name_ar ?? entry.name_ar ?? entry.name,
    aliases: Array.from(
      new Set([
        ...(indexed?.aliases ?? []),
        ...(localCatalog?.aliases ?? []),
        ...(entry.aliases ?? []),
      ]),
    ),
    searchMetadata: {
      fromHistory: true,
      historyTier: tier,
      historyFrequency: frequency,
    },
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
}

function accumulateHabitSignal(
  signals: Map<string, FoodHabitSignal>,
  entry: FoodLogHistoryEntry,
  flags: { withinWindow: boolean; sameMeal: boolean },
): void {
  const parsedMs = Date.parse(entry.timestamp);
  const validMs = Number.isFinite(parsedMs) ? parsedMs : undefined;
  const exact = flags.withinWindow && flags.sameMeal;
  const existing = signals.get(entry.foodId);

  if (!existing) {
    signals.set(entry.foodId, {
      totalCount: 1,
      withinTimeWindowCount: flags.withinWindow ? 1 : 0,
      sameMealOrderCount: flags.sameMeal ? 1 : 0,
      exactContextCount: exact ? 1 : 0,
      lastLoggedAtMs: validMs,
    });
    return;
  }

  existing.totalCount += 1;
  if (flags.withinWindow) existing.withinTimeWindowCount += 1;
  if (flags.sameMeal) existing.sameMealOrderCount += 1;
  if (exact) existing.exactContextCount += 1;
  if (
    validMs !== undefined &&
    (existing.lastLoggedAtMs === undefined || validMs > existing.lastLoggedAtMs)
  ) {
    existing.lastLoggedAtMs = validMs;
  }
}

export const buildFoodHabitSignals = ({
  now = new Date(),
  mealTime,
  history,
  timeZoneKey,
}: {
  now?: Date;
  mealTime?: string;
  history?: FoodLogHistoryEntry[];
  timeZoneKey?: string;
} = {}): Map<string, FoodHabitSignal> => {
  const entries = history ?? getEffectiveFoodLogHistory();
  const signals = new Map<string, FoodHabitSignal>();
  if (entries.length === 0) return signals;

  const timeRef: FoodTimeReference = { referenceDate: now, timeZoneKey };
  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    entries,
    timeRef,
    explicitMealTime,
  );
  const windowHours = DEFAULT_TIME_WINDOW_MINUTES / 60;

  for (const entry of entries) {
    const withinWindow = isWithinLocalTimeWindow(
      entry.timestamp,
      now,
      windowHours,
    );
    const sameMeal = matchesMealContext({
      entry,
      explicitMealTime,
      currentMealOrder,
    });
    accumulateHabitSignal(signals, entry, { withinWindow, sameMeal });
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
  timeZoneKey,
}: {
  searchTerm: string;
  now: Date;
  mealTime?: string;
  language?: string;
  excludedCategoryIds?: number[];
  catalogIndex?: FoodSearchIndex;
  history?: FoodLogHistoryEntry[];
  timeZoneKey?: string;
}): { food: Datum; tier: 1 | 2 | 3; frequency: number }[] => {
  const normQuery = normalizeSearchText(searchTerm);
  if (!normQuery) return [];
  const entries = history ?? getEffectiveFoodLogHistory();
  if (entries.length === 0) return [];

  const excludedSet = new Set(excludedCategoryIds ?? []);
  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    entries,
    { referenceDate: now, timeZoneKey },
    explicitMealTime,
  );
  const isDrinkMode = mealTime === "drink";
  const grouped = new Map<string, RankedHistoryBucket<FoodLogHistoryEntry>>();

  for (const entry of entries) {
    if (entry.categoryId !== undefined && excludedSet.has(entry.categoryId)) {
      continue;
    }
    if (isDrinkMode && !isFoodAllowedForDrinkSearch(entry)) continue;
    if (isDrinkMode && entry.foodId.startsWith("custom-meal-")) continue;
    if (!isDrinkMode && entry.foodId.startsWith("custom-drink-")) continue;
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

  return rankHistoryBuckets(grouped.values()).map(({ group, tier }) => ({
    food: toFoodDatum({
      entry: group.latest,
      language,
      catalogIndex,
      frequency: group.totalCount,
      tier,
    }),
    tier,
    frequency: group.totalCount,
  }));
};

function buildFallbackCuratedFoods(
  excludedSet: Set<number>,
  isDrinkMode: boolean,
  language?: string,
): Datum[] {
  const isAr = language?.startsWith("ar");
  const curated = CURATED_POPULAR_FOODS.filter(
    (item) =>
      (item.category_id === undefined || !excludedSet.has(item.category_id)) &&
      (!isDrinkMode || isFoodAllowedForDrinkSearch(item)),
  ).map((item) => {
    const catInfo = getUsdaCategoryInfo(item.category_id, language);
    return {
      id: item.id,
      name: localizeFoodDisplayName(item, language),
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
  const addonItems = getCachedAddonFoodEntries()
    .filter(
      (entry) =>
        !excludedSet.has(entry.record.categoryId) &&
        (!isDrinkMode ||
          isFoodAllowedForDrinkSearch({
            ...entry.searchInput,
            id: entry.record.id,
            name: entry.record.name_en,
            name_en: entry.record.name_en,
            name_ar: entry.record.name_ar,
          })),
    )
    .slice(0, 12)
    .map((entry) => {
      const details = entry.details;
      const catInfo = getUsdaCategoryInfo(details.category_id, language);
      return {
        id: entry.record.id,
        name: localizeFoodDisplayName(details, language),
        name_en: entry.record.name_en,
        name_ar: entry.record.name_ar,
        energy: entry.record.energy,
        protein: entry.record.protein,
        carbohydrate: entry.record.carbohydrate,
        fat: entry.record.fat,
        image: entry.record.image ?? "",
        categoryId: details.category_id,
        category: isAr
          ? details.category_ar || details.category_description || catInfo.name
          : details.category_description || catInfo.name,
        category_ar: details.category_ar || catInfo.name_ar,
      };
    });
  return [...curated, ...addonItems];
}

function groupPreSearchHistoryEntries(
  entries: FoodLogHistoryEntry[],
  now: Date,
  explicitMealTime: string | undefined,
  currentMealOrder: number,
) {
  const grouped = new Map<
    string,
    { latest: FoodLogHistoryEntry; totalFrequency: number; inContextFrequency: number }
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
  return grouped;
}

export const getPreSearchFoodGroups = ({
  now,
  language,
  excludedCategoryIds,
  mealTime,
  history,
  timeZoneKey,
}: {
  now: Date;
  language?: string;
  excludedCategoryIds?: number[];
  mealTime?: string;
  history?: FoodLogHistoryEntry[];
  timeZoneKey?: string;
}): {
  mode: "fallback" | "history";
  currentMealOrder: number;
  group1: { food: Datum; frequency: number }[];
  group2: { food: Datum; frequency: number }[];
  fallback: Datum[];
} => {
  const excludedSet = new Set(excludedCategoryIds ?? []);
  const isDrinkMode = mealTime === "drink";
  const allEntries = history ?? getEffectiveFoodLogHistory();
  const entries = allEntries.filter(
    (entry) =>
      (entry.categoryId === undefined || !excludedSet.has(entry.categoryId)) &&
      (!isDrinkMode || isFoodAllowedForDrinkSearch(entry)) &&
      (!isDrinkMode || !entry.foodId.startsWith("custom-meal-")) &&
      (isDrinkMode || !entry.foodId.startsWith("custom-drink-")),
  );
  const explicitMealTime = normalizeExplicitMealTime(mealTime);
  const currentMealOrder = computeCurrentMealOrder(
    allEntries,
    { referenceDate: now, timeZoneKey },
    explicitMealTime,
  );

  if (entries.length === 0) {
    return {
      mode: "fallback",
      currentMealOrder,
      group1: [],
      group2: [],
      fallback: buildFallbackCuratedFoods(excludedSet, isDrinkMode, language),
    };
  }

  const grouped = groupPreSearchHistoryEntries(
    entries,
    now,
    explicitMealTime,
    currentMealOrder,
  );
  const values = Array.from(grouped.values());

  const group1Items = values
    .filter((item) => item.inContextFrequency > 0)
    .sort(
      (a, b) =>
        b.inContextFrequency - a.inContextFrequency ||
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 8);
  const group1Ids = new Set(group1Items.map((item) => item.latest.foodId));
  const group2Items = values
    .filter((item) => !group1Ids.has(item.latest.foodId))
    .sort(
      (a, b) =>
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 15);

  return {
    mode: "history",
    currentMealOrder,
    group1: group1Items.map((item) => ({
      food: toFoodDatum({
        entry: item.latest,
        language,
        frequency: item.inContextFrequency,
        tier: 1,
      }),
      frequency: item.inContextFrequency,
    })),
    group2: group2Items.map((item) => ({
      food: toFoodDatum({
        entry: item.latest,
        language,
        frequency: item.totalFrequency,
        tier: 2,
      }),
      frequency: item.totalFrequency,
    })),
    fallback: [],
  };
};
