import Storage from "@/src/storage";
import type { User } from "@/src/query/hooks/useMe";
import type {
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
  NutritionGoal,
} from "@/src/types/nutritionSystem";
import { resolveRecordConsumedDay } from "@/src/utils/consumedAt";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  averageSiteReadings,
  type DailyTrackedNutritionTotals,
} from "@/src/utils/nutritionSystem";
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

export interface SeedStorageSnapshot {
  user: Partial<User> | undefined;
  gender: string | undefined;
  rawGoal: string | undefined;
  fixedActivity: string | undefined;
  age: number | undefined;
  heightCm: number | undefined;
  weightKg: number | undefined;
  bodyFat: number | undefined;
}

const isPositiveFinite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const toFiniteOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export const parseNum = (raw: string | undefined): number | undefined => {
  if (!raw) return undefined;
  const n = Number(raw);
  return isPositiveFinite(n) ? n : undefined;
};

export const normalizeSitePair = (raw: unknown): CircumferenceSiteReadings => {
  if (isPositiveFinite(raw)) return [raw, null];
  if (!Array.isArray(raw)) return [null, null];

  const valid = raw.filter(isPositiveFinite);
  if (raw.length > 2 && valid.length >= 3) {
    return [averageSiteReadings(valid), null];
  }
  return [toFiniteOrNull(raw[0]), toFiniteOrNull(raw[1])];
};

export const normalizeOptionalSingle = (raw: unknown): number | null => {
  if (isPositiveFinite(raw)) return raw;
  if (Array.isArray(raw)) return averageSiteReadings(raw);
  return null;
};

export const parseJsonArray = <T>(raw: string | undefined): T[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
};

export const parseJsonObject = <T>(raw: string | undefined): T | undefined => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
};

export const parseWaterEntries = (
  entries: RawWaterEntry[],
  todayIso: string,
  onDayWater: (date: string, ml: number) => void,
): { waterEntriesCount: number; todayWaterMl: number } => {
  let todayWaterMl = 0;
  let validCount = 0;
  const seenKeys = new Set<string>();
  const dailyTotals = new Map<string, number>();

  for (const item of entries) {
    if (!item || typeof item !== "object") continue;
    const itemDay = resolveRecordConsumedDay(item).slice(0, 10);
    const ml =
      typeof item.ml === "number" && Number.isFinite(item.ml) ? item.ml : 0;
    if (ml <= 0 || ml > MAX_SINGLE_WATER_ENTRY_ML) {
      continue;
    }

    const dedupeKey =
      typeof item.id === "string" && item.id.trim().length > 0
        ? `id:${item.id.trim()}`
        : item.consumedAt
          ? `ts:${itemDay}|${item.consumedAt}|${ml}`
          : null;
    if (dedupeKey) {
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
    }

    validCount += 1;
    const prevDayTotal = dailyTotals.get(itemDay) ?? 0;
    const nextDayTotal = Math.min(MAX_DAILY_WATER_SUM_ML, prevDayTotal + ml);
    const acceptedDelta = Math.max(0, nextDayTotal - prevDayTotal);
    if (acceptedDelta <= 0) continue;

    dailyTotals.set(itemDay, nextDayTotal);
    if (itemDay === todayIso) {
      todayWaterMl += acceptedDelta;
    }
    if (ISO_DAY_REGEX.test(itemDay)) {
      onDayWater(itemDay, acceptedDelta);
    }
  }
  return { waterEntriesCount: validCount, todayWaterMl };
};

const mealContainsNonSupplementFood = (
  meal: RawMealEntry,
  foods: Record<string, unknown>[],
): boolean => {
  if (meal.mealTime === "supplements" || meal.source === "supplement") {
    return false;
  }
  return (
    foods.length === 0 ||
    foods.some(
      (f) => f && typeof f === "object" && !isSupplementFoodEntry(f, meal),
    )
  );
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
    const mealDay = resolveRecordConsumedDay(meal).slice(0, 10);
    if (!ISO_DAY_REGEX.test(mealDay)) continue;

    const dayLog = getDayLog(mealDay);
    const foods = Array.isArray(meal.food) ? meal.food : [];
    if (mealContainsNonSupplementFood(meal, foods)) {
      loggedMealsCount += 1;
      dayLog.mealsCount += 1;
      dayLog.foodMealsCount = (dayLog.foodMealsCount ?? 0) + 1;
    }
    for (const food of foods) {
      if (!food || typeof food !== "object") continue;
      recordFood(dayLog, food, meal);
    }
  }
  return loggedMealsCount;
};

export const readSeedStorageSnapshot = (): SeedStorageSnapshot => {
  const user = parseJsonObject<Partial<User>>(Storage.getItem("USER"));
  return {
    user,
    gender: Storage.getItem("USER_GENDER") ?? user?.gender,
    rawGoal: Storage.getItem("USER_TARGET_GOAL"),
    fixedActivity: Storage.getItem("USER_FIXED_ACTIVITY"),
    age: parseNum(Storage.getItem("USER_AGE")),
    heightCm: parseNum(Storage.getItem("USER_HEIGHT")),
    weightKg: parseNum(Storage.getItem("USER_WEIGHT")),
    bodyFat: parseNum(Storage.getItem("USER_BODY_FAT")),
  };
};

export const buildSeedProfileFromSnapshot = (
  snapshot: SeedStorageSnapshot,
  todayWaterMl: number,
): Partial<CorePhysiologyProfile> => {
  const sex = snapshot.gender === "female" ? "female" : "male";
  const goal: NutritionGoal =
    snapshot.rawGoal === "cut" ||
    snapshot.rawGoal === "bulk" ||
    snapshot.rawGoal === "maintain"
      ? snapshot.rawGoal
      : "maintain";
  return {
    sex,
    age: snapshot.age ?? snapshot.user?.age ?? 28,
    heightCm: snapshot.heightCm ?? snapshot.user?.height ?? 175,
    weightKg: snapshot.weightKg ?? snapshot.user?.weight ?? 75,
    goal,
    directBodyFatPct: snapshot.bodyFat ?? null,
    standardActivityLevel: getActivityLevelByKey(snapshot.fixedActivity).key,
    ...(todayWaterMl > 0 ? { dailyWaterLoggedMl: todayWaterMl } : {}),
  };
};
