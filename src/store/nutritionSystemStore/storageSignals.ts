import Storage from "@/src/storage";
import type { SupplementEntryMeta } from "@/src/screens/home/types";
import type { CorePhysiologyProfile } from "@/src/types/nutritionSystem";
import {
  type DailyTrackedNutritionTotals,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import {
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
} from "@/src/utils/nutritionSystem/supplementUtils";
import {
  applyAdditionalNutrients,
  extractScalarMicros,
  recordExtractedMicros,
  resolveInitialRetinol,
  type RawAdditionalNutrient,
} from "./nutrientAccumulators";
import {
  buildSeedProfileFromSnapshot,
  normalizeOptionalSingle,
  normalizeSitePair,
  parseJsonArray,
  parseMealEntries,
  parseNum,
  parseWaterEntries,
  readSeedStorageSnapshot,
  type RawMealEntry,
  type RawWaterEntry,
} from "./storageParsersAndSignals";

export { normalizeOptionalSingle, normalizeSitePair, parseNum };

export interface AppUsageSignalsSnapshot {
  waterEntriesCount: number;
  todayWaterMl: number;
  loggedMealsCount: number;
  dailyLogs: DailyTrackedNutritionTotals[];
}

export interface RecordFoodContext {
  dayLog: DailyTrackedNutritionTotals;
  food: Record<string, unknown>;
  meal: RawMealEntry;
}

export const getOrCreateDayLog = (
  map: Map<string, DailyTrackedNutritionTotals>,
  date: string,
): DailyTrackedNutritionTotals => {
  const existing = map.get(date);
  if (existing) return existing;
  const fresh: DailyTrackedNutritionTotals = {
    date,
    mealsCount: 0,
    foodMealsCount: 0,
    supplementEntriesCount: 0,
    hasSupplementData: false,
    hasFoodMicronutrientData: false,
    foodMicronutrientTotals: {},
    supplementMicronutrientTotals: {},
    supplementedNutrientIds: [],
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 0,
    hasMicronutrientData: false,
    micronutrientTotals: {},
    addedOrSupplementTotals: {},
    totalFoodsCount: 0,
    foodsWithMicroDataCount: 0,
    caffeineMg: 0,
  };
  map.set(date, fresh);
  return fresh;
};

const addFoodMacros = (
  dayLog: DailyTrackedNutritionTotals,
  food: Record<string, unknown>,
  multiplier: number,
): void => {
  dayLog.calories += (Number(food.energy) || 0) * multiplier;
  dayLog.proteinGrams += (Number(food.protein) || 0) * multiplier;
  dayLog.carbsGrams += (Number(food.carbohydrate) || 0) * multiplier;
  dayLog.fatGrams += (Number(food.total_fat ?? food.fat) || 0) * multiplier;
};

function resolveFoodMultiplier(food: Record<string, unknown>): number {
  const rawMult = Number(food.multiplier);
  return Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;
}

function resolveSupplementMeta(food: Record<string, unknown>): SupplementEntryMeta | undefined {
  const meta = food.supplementMeta;
  if (meta && typeof meta === "object") return meta as SupplementEntryMeta;
  return undefined;
}

function applyAdditionalNutrientsList(params: {
  food: Record<string, unknown>;
  dayLog: DailyTrackedNutritionTotals;
  perFoodMicros: ReturnType<typeof extractScalarMicros>;
  multiplier: number;
  isExplicitSupplement: boolean;
  foodCaffeine: number;
  foodRetinolMcg: number;
  hasExplicitRetinolSource: boolean;
}) {
  const {
    food,
    dayLog,
    perFoodMicros,
    multiplier,
    isExplicitSupplement,
    foodCaffeine,
    foodRetinolMcg,
    hasExplicitRetinolSource,
  } = params;
  const extras = Array.isArray(food.additionalNutrients)
    ? (food.additionalNutrients as RawAdditionalNutrient[])
    : [];
  const hasAdditionalList = extras.length > 0;
  let nextRetinolMcg = foodRetinolMcg;
  let nextExplicitRetinol = hasExplicitRetinolSource;
  if (!hasAdditionalList) {
    return { foodCaffeine, foodRetinolMcg: nextRetinolMcg, hasExplicitRetinolSource: nextExplicitRetinol, hasAdditionalList };
  }
  if (!isExplicitSupplement) nextExplicitRetinol = true;
  const extraResult = applyAdditionalNutrients({
    extras,
    perFoodMicros,
    initialCaffeine: foodCaffeine,
    multiplier,
    isExplicitSupplement,
    dayLog,
  });
  if (!isExplicitSupplement && extraResult.retinolFromUsda1105 > 0) {
    nextRetinolMcg = extraResult.retinolFromUsda1105;
  }
  return {
    foodCaffeine: extraResult.foodCaffeine,
    foodRetinolMcg: nextRetinolMcg,
    hasExplicitRetinolSource: nextExplicitRetinol,
    hasAdditionalList,
  };
}

const recordFoodFromContext = ({ dayLog, food, meal }: RecordFoodContext): void => {
  const isExplicitSupplement = isSupplementFoodEntry(food, meal);
  if (isExplicitSupplement) {
    dayLog.supplementEntriesCount = (dayLog.supplementEntriesCount ?? 0) + 1;
  } else {
    dayLog.totalFoodsCount = (dayLog.totalFoodsCount ?? 0) + 1;
  }
  const multiplier = resolveFoodMultiplier(food);
  if (!isPureMicronutrientSupplement(food, meal)) {
    addFoodMacros(dayLog, food, multiplier);
  }
  const perFoodMicros = extractScalarMicros(food, multiplier);
  const supplementMeta = resolveSupplementMeta(food);
  const initialRetinol = resolveInitialRetinol({
    food,
    perFoodMicros,
    isExplicitSupplement,
    supplementMeta,
    multiplier,
  });
  const extraSummary = applyAdditionalNutrientsList({
    food,
    dayLog,
    perFoodMicros,
    multiplier,
    isExplicitSupplement,
    foodCaffeine: (Number(food.caffeine) || 0) * multiplier,
    foodRetinolMcg: initialRetinol.foodRetinolMcg,
    hasExplicitRetinolSource: initialRetinol.hasExplicitRetinolSource,
  });
  if (extraSummary.foodCaffeine > 0) {
    dayLog.caffeineMg = (dayLog.caffeineMg ?? 0) + extraSummary.foodCaffeine;
  }
  recordExtractedMicros({
    dayLog,
    extractedEntries: Object.entries(perFoodMicros),
    hasAdditionalList: extraSummary.hasAdditionalList,
    isExplicitSupplement,
    supplementMeta,
    multiplier,
    hasExplicitRetinolSource: extraSummary.hasExplicitRetinolSource,
    foodRetinolMcg: extraSummary.foodRetinolMcg,
  });
};

let cachedSignalsKey: string | null = null;
let cachedSignalsSnapshot: AppUsageSignalsSnapshot | null = null;

export const readAppUsageSignalsFromStorage = (): AppUsageSignalsSnapshot => {
  const todayIso = formatLocalDateKey(new Date());
  const rawWater = Storage.getItem("WATER_INTAKES");
  const rawMeals = Storage.getItem("MEALS");
  const cacheKey = `${todayIso}\u0000${rawWater === undefined ? "__U__" : rawWater}\u0000${rawMeals === undefined ? "__U__" : rawMeals}`;

  if (cachedSignalsKey === cacheKey && cachedSignalsSnapshot !== null) {
    return cachedSignalsSnapshot;
  }

  const dailyMap = new Map<string, DailyTrackedNutritionTotals>();
  const { waterEntriesCount, todayWaterMl } = parseWaterEntries(
    parseJsonArray<RawWaterEntry>(rawWater),
    todayIso,
    (date, ml) => {
      getOrCreateDayLog(dailyMap, date).waterMl += ml;
    },
  );
  const loggedMealsCount = parseMealEntries(
    parseJsonArray<RawMealEntry>(rawMeals),
    (date) => getOrCreateDayLog(dailyMap, date),
    (dayLog, food, meal) => recordFoodFromContext({ dayLog, food, meal }),
  );
  const dailyLogs = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const result: AppUsageSignalsSnapshot = {
    waterEntriesCount,
    todayWaterMl,
    loggedMealsCount,
    dailyLogs,
  };
  cachedSignalsKey = cacheKey;
  cachedSignalsSnapshot = result;
  return result;
};

export const readSeedFromAppStorage = (): Partial<CorePhysiologyProfile> => {
  const snapshot = readSeedStorageSnapshot();
  const appSignals = readAppUsageSignalsFromStorage();
  return buildSeedProfileFromSnapshot(snapshot, appSignals.todayWaterMl);
};
