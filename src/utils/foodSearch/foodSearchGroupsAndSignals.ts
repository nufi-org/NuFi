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

const numericOrZero = (field: unknown): number =>
  typeof field === "number" && Number.isFinite(field) ? field : 0;

const optionalTrimmedString = (field: unknown): string | undefined =>
  typeof field === "string" && field.trim() ? field.trim() : undefined;

const isValidHistoryEntryCore = ({
  foodId,
  name,
  timestamp,
}: {
  foodId: string;
  name: string;
  timestamp: string;
}): boolean => {
  if (!foodId) return false;
  if (!name) return false;
  if (!timestamp) return false;
  return Number.isFinite(Date.parse(timestamp));
};

const normalizeOptionalCategoryId = (value: unknown): number | undefined => {
  if (typeof value !== "number") return undefined;
  if (!Number.isFinite(value)) return undefined;
  return value;
};

const normalizeHistoryMealOrder = (mealOrder: number): number => {
  if (mealOrder > 0) return mealOrder;
  return 1;
};

const normalizeStoredHistoryEntry = (
  value: unknown,
): FoodLogHistoryEntry | null => {
  if (!isRecord(value)) return null;
  const foodId = typeof value.foodId === "string" ? value.foodId.trim() : "";
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const timestamp =
    typeof value.timestamp === "string" ? value.timestamp.trim() : "";
  if (!isValidHistoryEntryCore({ foodId, name, timestamp })) return null;
  const mealOrder = numericOrZero(value.mealOrder);
  return {
    foodId,
    name,
    name_en: optionalTrimmedString(value.name_en) ?? name,
    name_ar: optionalTrimmedString(value.name_ar) ?? name,
    aliases: cleanAliases(value.aliases),
    energy: numericOrZero(value.energy),
    protein: numericOrZero(value.protein),
    carbohydrate: numericOrZero(value.carbohydrate),
    fat: numericOrZero(value.fat),
    image: optionalTrimmedString(value.image),
    categoryId: normalizeOptionalCategoryId(value.categoryId),
    timestamp,
    day: optionalTrimmedString(value.day) ?? timestamp.slice(0, 10),
    mealOrder: normalizeHistoryMealOrder(mealOrder),
    mealTime: optionalTrimmedString(value.mealTime),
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

const resolveRawFoodCategoryId = (
  food: Record<string, unknown>,
): number | undefined => {
  if (typeof food.category_id === "number") return food.category_id;
  if (typeof food.wweia_category_number === "number") {
    return food.wweia_category_number;
  }
  return undefined;
};

const resolveRawFoodString = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: string;
}): string => {
  if (typeof value === "string") return value;
  return fallback;
};

const toNumericField = (value: unknown): number => Number(value) || 0;

function mapRawMealFoodToHistoryEntry(
  rawFood: Record<string, unknown> | object,
  context: { day: string; timestamp: string; mealOrder: number; mealTime?: string },
): FoodLogHistoryEntry | null {
  if (!rawFood || typeof rawFood !== "object") return null;
  const food = rawFood as Record<string, unknown>;
  if (!food.id) return null;
  const name = String(food.name ?? food.foodName ?? "");
  return {
    foodId: String(food.id),
    name,
    name_en: resolveRawFoodString({ value: food.name_en, fallback: name }),
    name_ar: resolveRawFoodString({ value: food.name_ar, fallback: name }),
    aliases: cleanAliases(food.aliases),
    energy: toNumericField(food.energy),
    protein: toNumericField(food.protein),
    carbohydrate: toNumericField(food.carbohydrate),
    fat: toNumericField(food.fat ?? food.total_fat),
    image: resolveRawFoodString({ value: food.image, fallback: "" }),
    categoryId: resolveRawFoodCategoryId(food),
    timestamp: context.timestamp,
    day: context.day,
    mealOrder: context.mealOrder,
    mealTime: context.mealTime,
  };
}

const buildFallbackHistoryContext = (meal: FallbackMealInput) => ({
  day: resolveRecordConsumedDay(meal),
  timestamp: resolveRecordConsumedAtIso(meal) ?? new Date().toISOString(),
  mealOrder: meal.mealOrder ?? 1,
  mealTime: meal.mealTime,
});

const mapMealFoodsToHistoryEntries = ({
  meal,
  context,
}: {
  meal: FallbackMealInput;
  context: ReturnType<typeof buildFallbackHistoryContext>;
}): FoodLogHistoryEntry[] => {
  const entries: FoodLogHistoryEntry[] = [];
  for (const rawFood of meal.food ?? []) {
    const mapped = mapRawMealFoodToHistoryEntry(rawFood, context);
    if (mapped) entries.push(mapped);
  }
  return entries;
};

export const getEffectiveFoodLogHistory = (
  mealsFallback?: FallbackMealInput[],
): FoodLogHistoryEntry[] => {
  const stored = readStoredHistoryEntries();
  if (stored) return stored;
  if (!Array.isArray(mealsFallback)) return [];
  if (mealsFallback.length === 0) return [];

  const derived: FoodLogHistoryEntry[] = [];
  for (const meal of mealsFallback) {
    if (meal.mealTime === "supplements") continue;
    const context = buildFallbackHistoryContext(meal);
    derived.push(...mapMealFoodsToHistoryEntries({ meal, context }));
  }
  return derived;
};
export const writeFoodLogHistory = (entries: FoodLogHistoryEntry[]): void => {
  const trimmed = entries.slice(-MAX_FOOD_LOG_HISTORY_ENTRIES);
  Storage.setItem(FOOD_LOG_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  historySubscribers.forEach((listener) => listener());
};

const readFieldValue = ({
  source,
  key,
}: {
  source: unknown;
  key: string;
}): unknown => {
  if (!source) return undefined;
  if (typeof source !== "object") return undefined;
  return (source as Record<string, unknown>)[key];
};

const findDefinedField = ({
  sources,
  key,
}: {
  sources: unknown[];
  key: string;
}): unknown => {
  for (const source of sources) {
    const value = readFieldValue({ source, key });
    if (value === undefined) continue;
    if (value === null) continue;
    return value;
  }
  return undefined;
};

const pickTextField = ({
  sources,
  key,
  fallback,
}: {
  sources: unknown[];
  key: string;
  fallback: string;
}): string => {
  const value = findDefinedField({ sources, key });
  if (typeof value === "string") return value;
  return fallback;
};

const pickNumberField = ({
  sources,
  key,
  fallback,
}: {
  sources: unknown[];
  key: string;
  fallback: number;
}): number => {
  const value = findDefinedField({ sources, key });
  if (typeof value === "number") return value;
  return fallback;
};

const resolveDatumIndexedEntry = ({
  entry,
  catalogIndex,
}: {
  entry: FoodLogHistoryEntry;
  catalogIndex?: FoodSearchIndex;
}) => {
  if (catalogIndex) {
    const raw = catalogIndex.idToEntry.get(entry.foodId)?.raw;
    if (raw !== undefined && raw !== null) return raw;
  }
  const usdaEntry = getCachedUsdaSearchEntry(entry.foodId);
  if (usdaEntry !== undefined && usdaEntry !== null) return usdaEntry;
  return getCachedAddonFoodSearchEntry(entry.foodId);
};

const resolveLocalCatalogEntry = ({
  entry,
  addonDetails,
}: {
  entry: FoodLogHistoryEntry;
  addonDetails: ReturnType<typeof getCachedAddonFoodDetails>;
}) => {
  const localFood = findFood(entry.foodId);
  if (localFood !== undefined && localFood !== null) return localFood;
  return addonDetails ?? undefined;
};

const resolveDatumName = ({
  indexed,
  localCatalog,
  entry,
  language,
}: {
  indexed: ReturnType<typeof resolveDatumIndexedEntry>;
  localCatalog: ReturnType<typeof resolveLocalCatalogEntry>;
  entry: FoodLogHistoryEntry;
  language?: string;
}): string => {
  if (indexed) return localizeFoodDisplayName(indexed, language);
  if (localCatalog) return localizeFoodDisplayName(localCatalog, language);
  return localizeFoodDisplayName(entry, language);
};

const resolveDatumCategoryId = ({
  entry,
  indexed,
  localCatalog,
}: {
  entry: FoodLogHistoryEntry;
  indexed: ReturnType<typeof resolveDatumIndexedEntry>;
  localCatalog: ReturnType<typeof resolveLocalCatalogEntry>;
}): number | undefined => {
  if (entry.categoryId !== undefined) return entry.categoryId;
  const indexedCategoryId = readFieldValue({ source: indexed, key: "categoryId" });
  if (typeof indexedCategoryId === "number") return indexedCategoryId;
  const localCategoryId = readFieldValue({
    source: localCatalog,
    key: "category_id",
  });
  if (typeof localCategoryId === "number") return localCategoryId;
  return undefined;
};

const appendAliasValues = ({
  target,
  value,
}: {
  target: string[];
  value: unknown;
}): void => {
  if (!Array.isArray(value)) return;
  target.push(...value);
};

const collectDatumAliases = ({
  indexed,
  localCatalog,
  entry,
}: {
  indexed: ReturnType<typeof resolveDatumIndexedEntry>;
  localCatalog: ReturnType<typeof resolveLocalCatalogEntry>;
  entry: FoodLogHistoryEntry;
}): string[] => {
  const aliases: string[] = [];
  appendAliasValues({
    target: aliases,
    value: readFieldValue({ source: indexed, key: "aliases" }),
  });
  appendAliasValues({
    target: aliases,
    value: readFieldValue({ source: localCatalog, key: "aliases" }),
  });
  appendAliasValues({ target: aliases, value: entry.aliases });
  return Array.from(new Set(aliases));
};

export function toFoodDatum({
  entry,
  language,
  catalogIndex,
  frequency,
  tier,
}: FoodDatumMappingContext): Datum {
  const indexed = resolveDatumIndexedEntry({ entry, catalogIndex });
  const addonDetails = getCachedAddonFoodDetails(entry.foodId);
  const localCatalog = resolveLocalCatalogEntry({ entry, addonDetails });
  const catId = resolveDatumCategoryId({ entry, indexed, localCatalog });
  const catInfo = getUsdaCategoryInfo(catId, language);
  const name = resolveDatumName({ indexed, localCatalog, entry, language });
  const sources = [indexed, localCatalog, entry];

  return {
    id: entry.foodId,
    name,
    name_en: pickTextField({ sources, key: "name_en", fallback: entry.name }),
    name_ar: pickTextField({ sources, key: "name_ar", fallback: entry.name }),
    aliases: collectDatumAliases({ indexed, localCatalog, entry }),
    searchMetadata: {
      fromHistory: true,
      historyTier: tier,
      historyFrequency: frequency,
    },
    energy: pickNumberField({ sources, key: "energy", fallback: entry.energy }),
    protein: pickNumberField({ sources, key: "protein", fallback: entry.protein }),
    carbohydrate: pickNumberField({
      sources,
      key: "carbohydrate",
      fallback: entry.carbohydrate,
    }),
    fat: pickNumberField({ sources, key: "fat", fallback: entry.fat }),
    image: pickTextField({ sources, key: "image", fallback: "" }),
    categoryId: catId,
    category: catInfo.name,
    category_ar: catInfo.name_ar,
    fromHistory: true,
    historyTier: tier,
    historyFrequency: frequency,
  };
}

const isExactHabitContext = ({
  withinWindow,
  sameMeal,
}: {
  withinWindow: boolean;
  sameMeal: boolean;
}): boolean => {
  if (!withinWindow) return false;
  return sameMeal;
};

const createHabitSignal = ({
  flags,
  exact,
  validMs,
}: {
  flags: { withinWindow: boolean; sameMeal: boolean };
  exact: boolean;
  validMs: number | undefined;
}) => ({
  totalCount: 1,
  withinTimeWindowCount: flags.withinWindow ? 1 : 0,
  sameMealOrderCount: flags.sameMeal ? 1 : 0,
  exactContextCount: exact ? 1 : 0,
  lastLoggedAtMs: validMs,
});

const incrementHabitSignal = ({
  existing,
  flags,
  exact,
}: {
  existing: FoodHabitSignal;
  flags: { withinWindow: boolean; sameMeal: boolean };
  exact: boolean;
}): void => {
  existing.totalCount += 1;
  if (flags.withinWindow) existing.withinTimeWindowCount += 1;
  if (flags.sameMeal) existing.sameMealOrderCount += 1;
  if (exact) existing.exactContextCount += 1;
};

const updateHabitLastLoggedAt = ({
  existing,
  validMs,
}: {
  existing: FoodHabitSignal;
  validMs: number | undefined;
}): void => {
  if (validMs === undefined) return;
  if (existing.lastLoggedAtMs === undefined) {
    existing.lastLoggedAtMs = validMs;
    return;
  }
  if (validMs > existing.lastLoggedAtMs) {
    existing.lastLoggedAtMs = validMs;
  }
};

function accumulateHabitSignal(
  signals: Map<string, FoodHabitSignal>,
  entry: FoodLogHistoryEntry,
  flags: { withinWindow: boolean; sameMeal: boolean },
): void {
  const parsedMs = Date.parse(entry.timestamp);
  const validMs = Number.isFinite(parsedMs) ? parsedMs : undefined;
  const exact = isExactHabitContext(flags);
  const existing = signals.get(entry.foodId);
  if (!existing) {
    signals.set(
      entry.foodId,
      createHabitSignal({ flags, exact, validMs }),
    );
    return;
  }
  incrementHabitSignal({ existing, flags, exact });
  updateHabitLastLoggedAt({ existing, validMs });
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

interface SearchEntryFlags {
  withinWindow: boolean;
  sameMeal: boolean;
  isTier1: boolean;
}

const isHistoryEntryAllowedForSearch = ({
  entry,
  isDrinkMode,
}: {
  entry: FoodLogHistoryEntry;
  isDrinkMode: boolean;
}): boolean => {
  if (isDrinkMode) {
    if (!isFoodAllowedForDrinkSearch(entry)) return false;
    return !entry.foodId.startsWith("custom-meal-");
  }
  return !entry.foodId.startsWith("custom-drink-");
};

const isHistoryEntryEligibleForSearch = ({
  entry,
  excludedSet,
  isDrinkMode,
  normQuery,
}: {
  entry: FoodLogHistoryEntry;
  excludedSet: Set<number>;
  isDrinkMode: boolean;
  normQuery: string;
}): boolean => {
  if (isCategoryExcluded({ categoryId: entry.categoryId, excludedSet })) {
    return false;
  }
  if (!isHistoryEntryAllowedForSearch({ entry, isDrinkMode })) return false;
  return matchesHistoryQuery(entry, normQuery);
};

const resolveSearchEntryFlags = ({
  entry,
  now,
  explicitMealTime,
  currentMealOrder,
}: {
  entry: FoodLogHistoryEntry;
  now: Date;
  explicitMealTime: string | undefined;
  currentMealOrder: number;
}): SearchEntryFlags => {
  const withinWindow = isWithinLocalTimeWindow(entry.timestamp, now, 3);
  const sameMeal = matchesMealContext({
    entry,
    explicitMealTime,
    currentMealOrder,
  });
  return { withinWindow, sameMeal, isTier1: withinWindow && sameMeal };
};

const createSearchHistoryBucket = ({
  entry,
  flags,
}: {
  entry: FoodLogHistoryEntry;
  flags: SearchEntryFlags;
}): RankedHistoryBucket<FoodLogHistoryEntry> => ({
  latest: entry,
  totalCount: 1,
  tier1Count: flags.isTier1 ? 1 : 0,
  timeWindowCount: flags.withinWindow ? 1 : 0,
  sameMealCount: flags.sameMeal ? 1 : 0,
});

const incrementSearchHistoryBucket = ({
  existing,
  flags,
}: {
  existing: RankedHistoryBucket<FoodLogHistoryEntry>;
  flags: SearchEntryFlags;
}): void => {
  existing.totalCount += 1;
  existing.tier1Count += flags.isTier1 ? 1 : 0;
  existing.timeWindowCount += flags.withinWindow ? 1 : 0;
  existing.sameMealCount += flags.sameMeal ? 1 : 0;
};

const promoteLatestSearchHistoryEntry = ({
  existing,
  entry,
}: {
  existing: RankedHistoryBucket<FoodLogHistoryEntry>;
  entry: FoodLogHistoryEntry;
}): void => {
  if (entry.timestamp > existing.latest.timestamp) {
    existing.latest = entry;
  }
};

const addSearchGroupedEntry = ({
  grouped,
  entry,
  flags,
}: {
  grouped: Map<string, RankedHistoryBucket<FoodLogHistoryEntry>>;
  entry: FoodLogHistoryEntry;
  flags: SearchEntryFlags;
}): void => {
  const existing = grouped.get(entry.foodId);
  if (!existing) {
    grouped.set(entry.foodId, createSearchHistoryBucket({ entry, flags }));
    return;
  }
  incrementSearchHistoryBucket({ existing, flags });
  promoteLatestSearchHistoryEntry({ existing, entry });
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
    if (
      !isHistoryEntryEligibleForSearch({
        entry,
        excludedSet,
        isDrinkMode,
        normQuery,
      })
    ) {
      continue;
    }
    const flags = resolveSearchEntryFlags({
      entry,
      now,
      explicitMealTime,
      currentMealOrder,
    });
    addSearchGroupedEntry({ grouped, entry, flags });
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

const pickFirstText = ({ values }: { values: (string | undefined)[] }): string => {
  for (const value of values) {
    if (value) return value;
  }
  return "";
};

const isCategoryExcluded = ({
  categoryId,
  excludedSet,
}: {
  categoryId?: number;
  excludedSet: Set<number>;
}): boolean => {
  if (categoryId === undefined) return false;
  return excludedSet.has(categoryId);
};

const shouldIncludeCuratedFood = ({
  item,
  excludedSet,
  isDrinkMode,
}: {
  item: (typeof CURATED_POPULAR_FOODS)[number];
  excludedSet: Set<number>;
  isDrinkMode: boolean;
}): boolean => {
  if (isCategoryExcluded({ categoryId: item.category_id, excludedSet })) {
    return false;
  }
  if (!isDrinkMode) return true;
  return isFoodAllowedForDrinkSearch(item);
};

const resolveCuratedCategory = ({
  item,
  isAr,
  catInfo,
}: {
  item: (typeof CURATED_POPULAR_FOODS)[number];
  isAr: boolean;
  catInfo: ReturnType<typeof getUsdaCategoryInfo>;
}): string => {
  if (isAr) {
    return pickFirstText({
      values: [item.category_ar, catInfo.name, item.category_description],
    });
  }
  return pickFirstText({
    values: [item.category_description, catInfo.name, item.category_ar],
  });
};

const buildCuratedFallbackDatum = ({
  item,
  language,
  isAr,
}: {
  item: (typeof CURATED_POPULAR_FOODS)[number];
  language?: string;
  isAr: boolean;
}) => {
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
    category: resolveCuratedCategory({ item, isAr, catInfo }),
    category_ar: item.category_ar || catInfo.name_ar,
  };
};

const isAddonDrinkAllowed = ({
  entry,
}: {
  entry: ReturnType<typeof getCachedAddonFoodEntries>[number];
}): boolean =>
  isFoodAllowedForDrinkSearch({
    ...entry.searchInput,
    id: entry.record.id,
    name: entry.record.name_en,
    name_en: entry.record.name_en,
    name_ar: entry.record.name_ar,
  });

const shouldIncludeAddonFood = ({
  entry,
  excludedSet,
  isDrinkMode,
}: {
  entry: ReturnType<typeof getCachedAddonFoodEntries>[number];
  excludedSet: Set<number>;
  isDrinkMode: boolean;
}): boolean => {
  if (excludedSet.has(entry.record.categoryId)) return false;
  if (!isDrinkMode) return true;
  return isAddonDrinkAllowed({ entry });
};

const resolveAddonCategory = ({
  details,
  isAr,
  catInfo,
}: {
  details: ReturnType<typeof getCachedAddonFoodEntries>[number]["details"];
  isAr: boolean;
  catInfo: ReturnType<typeof getUsdaCategoryInfo>;
}): string => {
  if (isAr) {
    return pickFirstText({
      values: [details.category_ar, details.category_description, catInfo.name],
    });
  }
  return pickFirstText({ values: [details.category_description, catInfo.name] });
};

const buildAddonFallbackDatum = ({
  entry,
  language,
  isAr,
}: {
  entry: ReturnType<typeof getCachedAddonFoodEntries>[number];
  language?: string;
  isAr: boolean;
}) => {
  const { details } = entry;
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
    category: resolveAddonCategory({ details, isAr, catInfo }),
    category_ar: details.category_ar || catInfo.name_ar,
  };
};

function buildFallbackCuratedFoods(
  excludedSet: Set<number>,
  isDrinkMode: boolean,
  language?: string,
): Datum[] {
  const isAr = Boolean(language?.startsWith("ar"));
  const curated = CURATED_POPULAR_FOODS.filter((item) =>
    shouldIncludeCuratedFood({ item, excludedSet, isDrinkMode }),
  ).map((item) => buildCuratedFallbackDatum({ item, language, isAr }));
  const addonItems = getCachedAddonFoodEntries()
    .filter((entry) => shouldIncludeAddonFood({ entry, excludedSet, isDrinkMode }))
    .slice(0, 12)
    .map((entry) => buildAddonFallbackDatum({ entry, language, isAr }));
  return [...curated, ...addonItems];
}

interface PreSearchHistoryGroup {
  latest: FoodLogHistoryEntry;
  totalFrequency: number;
  inContextFrequency: number;
}

const isPreSearchEntryInContext = ({
  entry,
  withinWindow,
  sameMeal,
  explicitMealTime,
}: {
  entry: FoodLogHistoryEntry;
  withinWindow: boolean;
  sameMeal: boolean;
  explicitMealTime: string | undefined;
}): boolean => {
  if (!explicitMealTime) return withinWindow && sameMeal;
  if (withinWindow && sameMeal) return true;
  return entry.mealTime === explicitMealTime;
};

const addPreSearchGroupedEntry = ({
  grouped,
  entry,
  inContext,
}: {
  grouped: Map<string, PreSearchHistoryGroup>;
  entry: FoodLogHistoryEntry;
  inContext: boolean;
}): void => {
  const existing = grouped.get(entry.foodId);
  if (!existing) {
    grouped.set(entry.foodId, {
      latest: entry,
      totalFrequency: 1,
      inContextFrequency: inContext ? 1 : 0,
    });
    return;
  }
  existing.totalFrequency += 1;
  if (inContext) existing.inContextFrequency += 1;
  if (entry.timestamp > existing.latest.timestamp) {
    existing.latest = entry;
  }
};

const isPreSearchEntryEligible = ({
  entry,
  excludedSet,
  isDrinkMode,
}: {
  entry: FoodLogHistoryEntry;
  excludedSet: Set<number>;
  isDrinkMode: boolean;
}): boolean => {
  if (isCategoryExcluded({ categoryId: entry.categoryId, excludedSet })) {
    return false;
  }
  return isHistoryEntryAllowedForSearch({ entry, isDrinkMode });
};

function groupPreSearchHistoryEntries({
  entries,
  now,
  explicitMealTime,
  currentMealOrder,
}: {
  entries: FoodLogHistoryEntry[];
  now: Date;
  explicitMealTime: string | undefined;
  currentMealOrder: number;
}): Map<string, PreSearchHistoryGroup> {
  const grouped = new Map<string, PreSearchHistoryGroup>();
  for (const entry of entries) {
    const withinWindow = isWithinLocalTimeWindow(entry.timestamp, now, 3);
    const sameMeal = matchesMealContext({
      entry,
      explicitMealTime,
      currentMealOrder,
    });
    const inContext = isPreSearchEntryInContext({
      entry,
      withinWindow,
      sameMeal,
      explicitMealTime,
    });
    addPreSearchGroupedEntry({ grouped, entry, inContext });
  }
  return grouped;
}

const selectPreSearchGroup1Items = ({
  values,
}: {
  values: PreSearchHistoryGroup[];
}): PreSearchHistoryGroup[] =>
  values
    .filter((item) => item.inContextFrequency > 0)
    .sort(
      (a, b) =>
        b.inContextFrequency - a.inContextFrequency ||
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 8);

const selectPreSearchGroup2Items = ({
  values,
  group1Items,
}: {
  values: PreSearchHistoryGroup[];
  group1Items: PreSearchHistoryGroup[];
}): PreSearchHistoryGroup[] => {
  const group1Ids = new Set(group1Items.map((item) => item.latest.foodId));
  return values
    .filter((item) => !group1Ids.has(item.latest.foodId))
    .sort(
      (a, b) =>
        b.totalFrequency - a.totalFrequency ||
        b.latest.timestamp.localeCompare(a.latest.timestamp),
    )
    .slice(0, 15);
};

type PreSearchFrequencyKey = "inContextFrequency" | "totalFrequency";

const mapPreSearchGroupItems = ({
  items,
  language,
  tier,
  frequencyKey,
}: {
  items: PreSearchHistoryGroup[];
  language?: string;
  tier: 1 | 2;
  frequencyKey: PreSearchFrequencyKey;
}): { food: Datum; frequency: number }[] =>
  items.map((item) => {
    const frequency = item[frequencyKey];
    return {
      food: toFoodDatum({
        entry: item.latest,
        language,
        frequency,
        tier,
      }),
      frequency,
    };
  });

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
  const entries = allEntries.filter((entry) =>
    isPreSearchEntryEligible({ entry, excludedSet, isDrinkMode }),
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

  const grouped = groupPreSearchHistoryEntries({
    entries,
    now,
    explicitMealTime,
    currentMealOrder,
  });
  const values = Array.from(grouped.values());
  const group1Items = selectPreSearchGroup1Items({ values });
  const group2Items = selectPreSearchGroup2Items({ values, group1Items });
  return {
    mode: "history",
    currentMealOrder,
    group1: mapPreSearchGroupItems({
      items: group1Items,
      language,
      tier: 1,
      frequencyKey: "inContextFrequency",
    }),
    group2: mapPreSearchGroupItems({
      items: group2Items,
      language,
      tier: 2,
      frequencyKey: "totalFrequency",
    }),
    fallback: [],
  };
};
