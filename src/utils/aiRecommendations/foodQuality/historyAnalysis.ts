import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import { formatLocalIsoDate } from "@/src/utils/nutritionSystem/semanticParser";
import { isVerifiedUltraProcessedEntry } from "../referenceLookup";
import type { FoodHistoryInsights, LocalizedTextRef } from "../types";

const HISTORY_WINDOW_DAYS = 14;
const REPEATED_FOOD_MIN_COUNT = 3;
const REPEATED_FOOD_LIMIT = 3;
const HIGH_PROCESSED_SHARE_THRESHOLD_PCT = 35;
const LOW_PRODUCE_RATIO = 0.6;

const FISH_NAME_RE =
  /(salmon|tuna|sardine|mackerel|fish|shrimp|cod|سمك|سلمون|تونة|سردين)/i;
const PRODUCE_NAME_RE =
  /(fruit|vegetable|apple|banana|berry|spinach|broccoli|salad|tomato|خضار|فاكهة|تفاح|موز|سبانخ|سلطة)/i;

interface HistoryAggregation {
  dayEntriesMap: Map<string, FoodLogHistoryEntry[]>;
  uniqueFoodIds: Set<string>;
  uniqueCategories: Set<number>;
  foodFreq: Map<string, { label: string; count: number }>;
  ultraCount: number;
  hasFishInHistory: boolean;
}

function getEntryDay(entry: FoodLogHistoryEntry, fallback = ""): string {
  return entry.day?.slice(0, 10) || entry.timestamp?.slice(0, 10) || fallback;
}

function getCombinedEntryName(entry: FoodLogHistoryEntry): string {
  return `${entry.name_en ?? entry.name} ${entry.name_ar ?? ""}`;
}

function filterRecentHistoryEntries(
  history: readonly FoodLogHistoryEntry[],
  cleanTarget: string,
): FoodLogHistoryEntry[] {
  const cutoffDate = new Date(`${cleanTarget}T12:00:00`);
  cutoffDate.setDate(cutoffDate.getDate() - HISTORY_WINDOW_DAYS);
  const minIso = formatLocalIsoDate(cutoffDate);

  return history.filter((entry) => {
    const day = getEntryDay(entry);
    return day >= minIso && day <= cleanTarget;
  });
}

function createEmptyHistoryInsights(): FoodHistoryInsights {
  return {
    recentDaysCount: 0,
    recentEntriesCount: 0,
    uniqueFoodsCount: 0,
    diversityCategoriesCount: 0,
    ultraProcessedDaysCount: 0,
    ultraProcessedSharePct: 0,
    lowProduceDaysCount: 0,
    hasFishInHistory: false,
    repeatedFoods: [],
    summaryRef: { key: "aiRecommendation.history.empty" },
  };
}

function addDayEntry(
  dayEntriesMap: Map<string, FoodLogHistoryEntry[]>,
  day: string,
  entry: FoodLogHistoryEntry,
): void {
  const list = dayEntriesMap.get(day) ?? [];
  list.push(entry);
  dayEntriesMap.set(day, list);
}

function addPositiveCategory(uniqueCategories: Set<number>, categoryId?: number): void {
  if (typeof categoryId === "number" && categoryId > 0) uniqueCategories.add(categoryId);
}

function resolveLocalizedEntryLabel(entry: FoodLogHistoryEntry, isAr: boolean): string {
  return isAr ? entry.name_ar || entry.name : entry.name_en || entry.name;
}

function updateFoodFrequency(
  foodFreq: Map<string, { label: string; count: number }>,
  entry: FoodLogHistoryEntry,
  isAr: boolean,
): void {
  const label = resolveLocalizedEntryLabel(entry, isAr);
  const existing = foodFreq.get(entry.foodId);
  foodFreq.set(entry.foodId, { label, count: (existing?.count ?? 0) + 1 });
}

function classifyEntryFlags(entry: FoodLogHistoryEntry): { ultra: boolean; fish: boolean } {
  const combinedName = getCombinedEntryName(entry);
  return {
    ultra: isVerifiedUltraProcessedEntry(combinedName, entry.categoryId),
    fish: entry.categoryId === 15 || FISH_NAME_RE.test(combinedName),
  };
}

function aggregateRecentEntries(
  recent: readonly FoodLogHistoryEntry[],
  cleanTarget: string,
  isAr: boolean,
): HistoryAggregation {
  const dayEntriesMap = new Map<string, FoodLogHistoryEntry[]>();
  const uniqueFoodIds = new Set<string>();
  const uniqueCategories = new Set<number>();
  const foodFreq = new Map<string, { label: string; count: number }>();
  let ultraCount = 0;
  let hasFishInHistory = false;
  for (const entry of recent) {
    const day = getEntryDay(entry, cleanTarget);
    addDayEntry(dayEntriesMap, day, entry);
    uniqueFoodIds.add(entry.foodId);
    addPositiveCategory(uniqueCategories, entry.categoryId);
    updateFoodFrequency(foodFreq, entry, isAr);
    const flags = classifyEntryFlags(entry);
    if (flags.ultra) ultraCount += 1;
    if (flags.fish) hasFishInHistory = true;
  }
  return { dayEntriesMap, uniqueFoodIds, uniqueCategories, foodFreq, ultraCount, hasFishInHistory };
}
function isProduceEntry(entry: FoodLogHistoryEntry): boolean {
  return (
    entry.categoryId === 9 ||
    entry.categoryId === 11 ||
    PRODUCE_NAME_RE.test(getCombinedEntryName(entry))
  );
}

function countDailyPatterns(
  dayEntriesMap: ReadonlyMap<string, readonly FoodLogHistoryEntry[]>,
): { ultraProcessedDaysCount: number; lowProduceDaysCount: number } {
  let ultraProcessedDaysCount = 0;
  let lowProduceDaysCount = 0;

  for (const entries of dayEntriesMap.values()) {
    const hasUltra = entries.some((entry) =>
      isVerifiedUltraProcessedEntry(getCombinedEntryName(entry), entry.categoryId),
    );
    if (hasUltra) ultraProcessedDaysCount += 1;
    if (!entries.some(isProduceEntry)) lowProduceDaysCount += 1;
  }

  return { ultraProcessedDaysCount, lowProduceDaysCount };
}

function selectRepeatedFoods(
  foodFreq: ReadonlyMap<string, { label: string; count: number }>,
): string[] {
  return [...foodFreq.values()]
    .filter((item) => item.count >= REPEATED_FOOD_MIN_COUNT)
    .sort((a, b) => b.count - a.count)
    .slice(0, REPEATED_FOOD_LIMIT)
    .map((item) => item.label);
}

function buildHistorySummaryRef(params: {
  recentDaysCount: number;
  ultraProcessedSharePct: number;
  lowProduceDaysCount: number;
  uniqueFoodsCount: number;
  diversityCategoriesCount: number;
}): LocalizedTextRef {
  if (params.ultraProcessedSharePct >= HIGH_PROCESSED_SHARE_THRESHOLD_PCT) {
    return {
      key: "aiRecommendation.history.summaryHighProcessed",
      params: {
        days: params.recentDaysCount,
        pct: params.ultraProcessedSharePct,
        categories: params.diversityCategoriesCount,
      },
    };
  }
  const lowProduceCutoff = Math.max(
    2,
    Math.ceil(params.recentDaysCount * LOW_PRODUCE_RATIO),
  );
  if (params.lowProduceDaysCount >= lowProduceCutoff) {
    return {
      key: "aiRecommendation.history.summaryLowProduce",
      params: {
        days: params.recentDaysCount,
        lowDays: params.lowProduceDaysCount,
        unique: params.uniqueFoodsCount,
      },
    };
  }
  return {
    key: "aiRecommendation.history.summaryBalanced",
    params: {
      days: params.recentDaysCount,
      unique: params.uniqueFoodsCount,
      categories: params.diversityCategoriesCount,
    },
  };
}

export const analyzeFoodLogHistory = (
  history: FoodLogHistoryEntry[],
  targetDateIso: string,
  language?: string,
): FoodHistoryInsights => {
  const isAr = Boolean(language?.startsWith("ar"));
  const cleanTarget = targetDateIso.slice(0, 10);
  const recent = filterRecentHistoryEntries(history, cleanTarget);
  if (recent.length === 0) {
    return createEmptyHistoryInsights();
  }

  const agg = aggregateRecentEntries(recent, cleanTarget, isAr);
  const dailyPatterns = countDailyPatterns(agg.dayEntriesMap);
  const ultraProcessedSharePct = Math.round((agg.ultraCount / recent.length) * 100);
  const recentDaysCount = agg.dayEntriesMap.size;
  const uniqueFoodsCount = agg.uniqueFoodIds.size;
  const diversityCategoriesCount = agg.uniqueCategories.size;

  return {
    recentDaysCount,
    recentEntriesCount: recent.length,
    uniqueFoodsCount,
    diversityCategoriesCount,
    ultraProcessedDaysCount: dailyPatterns.ultraProcessedDaysCount,
    ultraProcessedSharePct,
    lowProduceDaysCount: dailyPatterns.lowProduceDaysCount,
    hasFishInHistory: agg.hasFishInHistory,
    repeatedFoods: selectRepeatedFoods(agg.foodFreq),
    summaryRef: buildHistorySummaryRef({
      recentDaysCount,
      ultraProcessedSharePct,
      lowProduceDaysCount: dailyPatterns.lowProduceDaysCount,
      uniqueFoodsCount,
      diversityCategoriesCount,
    }),
  };
};
