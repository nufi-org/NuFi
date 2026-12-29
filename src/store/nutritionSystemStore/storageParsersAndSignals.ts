import Storage from "@/src/storage";
import type { User } from "@/src/query/hooks/useMe";
import type {
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
  NutritionGoal,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  averageSiteReadings,
} from "@/src/utils/nutritionSystem";

export {
  ISO_DAY_REGEX,
  MAX_SINGLE_WATER_ENTRY_ML,
  MAX_DAILY_WATER_SUM_ML,
  parseWaterEntries,
  parseMealEntries,
} from "./waterAndMealParsers";
export type { RawWaterEntry, RawMealEntry } from "./waterAndMealParsers";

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

const resolveSeedGoal = (rawGoal: string | undefined): NutritionGoal => {
  const allowed: readonly string[] = ["cut", "bulk", "maintain"];
  return rawGoal && allowed.includes(rawGoal) ? (rawGoal as NutritionGoal) : "maintain";
};

export const buildSeedProfileFromSnapshot = (
  snapshot: SeedStorageSnapshot,
  todayWaterMl: number,
): Partial<CorePhysiologyProfile> => ({
  sex: snapshot.gender === "female" ? "female" : "male",
  age: snapshot.age ?? snapshot.user?.age ?? 28,
  heightCm: snapshot.heightCm ?? snapshot.user?.height ?? 175,
  weightKg: snapshot.weightKg ?? snapshot.user?.weight ?? 75,
  goal: resolveSeedGoal(snapshot.rawGoal),
  directBodyFatPct: snapshot.bodyFat ?? null,
  standardActivityLevel: getActivityLevelByKey(snapshot.fixedActivity).key,
  ...(todayWaterMl > 0 ? { dailyWaterLoggedMl: todayWaterMl } : {}),
});
