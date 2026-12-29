import {
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import type { DailyTrackedNutritionTotals } from "@/src/utils/nutritionSystem";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";

export const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_SINGLE_WATER_ENTRY_ML = 5000;
export const MAX_DAILY_WATER_SUM_ML = 12000;

export interface RawWaterEntry {
  id?: string;
  createdAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml?: number;
}

export interface RawMealEntry {
  createdAt?: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  mealTime?: string;
  source?: string;
  food?: Record<string, unknown>[];
}

interface NormalizedWaterEntry {
  day: string;
  ml: number;
  dedupeKey: string | null;
}

interface WaterParseState {
  todayIso: string;
  todayWaterMl: number;
  validCount: number;
  seenKeys: Set<string>;
  dailyTotals: Map<string, number>;
  onDayWater: (date: string, ml: number) => void;
}

const resolveWaterMl = (item: RawWaterEntry): number => {
  const raw = item.ml;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
};

const resolveWaterDedupeKey = (
  item: RawWaterEntry,
  day: string,
  ml: number,
): string | null => {
  if (typeof item.id === "string" && item.id.trim().length > 0) {
    return `id:${item.id.trim()}`;
  }
  if (item.consumedAt) return `ts:${day}|${item.consumedAt}|${ml}`;
  return null;
};

const normalizeWaterEntry = (
  item: RawWaterEntry | null | undefined,
): NormalizedWaterEntry | null => {
  if (!item || typeof item !== "object") return null;
  const day = resolveRecordConsumedDay(item).slice(0, 10);
  const ml = resolveWaterMl(item);
  if (ml <= 0 || ml > MAX_SINGLE_WATER_ENTRY_ML) return null;
  return { day, ml, dedupeKey: resolveWaterDedupeKey(item, day, ml) };
};

const isDuplicateWaterEntry = (
  entry: NormalizedWaterEntry,
  seenKeys: Set<string>,
): boolean => {
  if (!entry.dedupeKey) return false;
  if (seenKeys.has(entry.dedupeKey)) return true;
  seenKeys.add(entry.dedupeKey);
  return false;
};

const applyAcceptedWaterEntry = (
  state: WaterParseState,
  entry: NormalizedWaterEntry,
): void => {
  const prevDayTotal = state.dailyTotals.get(entry.day) ?? 0;
  const nextDayTotal = Math.min(MAX_DAILY_WATER_SUM_ML, prevDayTotal + entry.ml);
  const acceptedDelta = Math.max(0, nextDayTotal - prevDayTotal);
  if (acceptedDelta <= 0) return;
  state.dailyTotals.set(entry.day, nextDayTotal);
  if (entry.day === state.todayIso) state.todayWaterMl += acceptedDelta;
  if (ISO_DAY_REGEX.test(entry.day)) state.onDayWater(entry.day, acceptedDelta);
};

export const parseWaterEntries = (
  entries: RawWaterEntry[],
  todayIso: string,
  onDayWater: (date: string, ml: number) => void,
): { waterEntriesCount: number; todayWaterMl: number } => {
  const state: WaterParseState = {
    todayIso,
    todayWaterMl: 0,
    validCount: 0,
    seenKeys: new Set(),
    dailyTotals: new Map(),
    onDayWater,
  };
  for (const item of entries) {
    const entry = normalizeWaterEntry(item);
    if (!entry) continue;
    if (isDuplicateWaterEntry(entry, state.seenKeys)) continue;
    state.validCount += 1;
    applyAcceptedWaterEntry(state, entry);
  }
  return { waterEntriesCount: state.validCount, todayWaterMl: state.todayWaterMl };
};

const mealContainsNonSupplementFood = (
  meal: RawMealEntry,
  foods: Record<string, unknown>[],
): boolean => {
  if (meal.mealTime === "supplements" || meal.source === "supplement") return false;
  return (
    foods.length === 0 ||
    foods.some((f) => f && typeof f === "object" && !isSupplementFoodEntry(f, meal))
  );
};

const recordMealDay = (
  meal: RawMealEntry,
  getDayLog: (date: string) => DailyTrackedNutritionTotals,
): { dayLog: DailyTrackedNutritionTotals; foods: Record<string, unknown>[] } | null => {
  const mealDay = resolveRecordConsumedDay(meal).slice(0, 10);
  if (!ISO_DAY_REGEX.test(mealDay)) return null;
  return {
    dayLog: getDayLog(mealDay),
    foods: Array.isArray(meal.food) ? meal.food : [],
  };
};

const recordFoodsForMeal = (
  meal: RawMealEntry,
  foods: Record<string, unknown>[],
  dayLog: DailyTrackedNutritionTotals,
  recordFood: (
    dayLog: DailyTrackedNutritionTotals,
    food: Record<string, unknown>,
    meal: RawMealEntry,
  ) => void,
): void => {
  for (const food of foods) {
    if (!food || typeof food !== "object") continue;
    recordFood(dayLog, food, meal);
  }
};

export const parseMealEntries = (
  meals: RawMealEntry[],
  getDayLog: (date: string) => DailyTrackedNutritionTotals,
  recordFood: (
    dayLog: DailyTrackedNutritionTotals,
    food: Record<string, unknown>,
    meal: RawMealEntry,
  ) => void,
): number => {
  let loggedMealsCount = 0;
  for (const meal of meals) {
    const parsed = recordMealDay(meal, getDayLog);
    if (!parsed) continue;
    const { dayLog, foods } = parsed;
    if (mealContainsNonSupplementFood(meal, foods)) {
      loggedMealsCount += 1;
      dayLog.mealsCount += 1;
      dayLog.foodMealsCount = (dayLog.foodMealsCount ?? 0) + 1;
    }
    recordFoodsForMeal(meal, foods, dayLog, recordFood);
  }
  return loggedMealsCount;
};
