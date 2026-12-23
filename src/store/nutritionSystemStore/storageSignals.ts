import Storage from "@/src/storage";
import { resolveRecordConsumedDay } from "@/src/utils/consumedAt";
import type { User } from "@/src/query/hooks/useMe";
import type {
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
  NutritionGoal,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  averageSiteReadings,
  type DailyTrackedNutritionTotals,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import {
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
} from "@/src/utils/nutritionSystem/supplementUtils";
import type { SupplementEntryMeta } from "@/src/screens/home/types";

const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const SCALAR_FOOD_MICRO_FIELDS: readonly { targetId: string; field: string }[] = [
  { targetId: "sodium", field: "sodium" },
  { targetId: "potassium", field: "potassium" },
  { targetId: "magnesium", field: "magnesium" },
  { targetId: "iron", field: "iron" },
  { targetId: "zinc", field: "zinc" },
  { targetId: "vitamin_b1", field: "vitamin_b_1" },
  { targetId: "vitamin_b2", field: "vitamin_b_2" },
  { targetId: "vitamin_b3", field: "vitamin_b_3" },
  { targetId: "vitamin_b5", field: "vitamin_b_5" },
  { targetId: "vitamin_b6", field: "vitamin_b_6" },
  { targetId: "vitamin_b12", field: "vitamin_b_12" },
  { targetId: "folate", field: "folate" },
  { targetId: "vitamin_a", field: "vitamin_a" },
  { targetId: "vitamin_d", field: "vitamin_d" },
  { targetId: "vitamin_e", field: "vitamin_e" },
  { targetId: "vitamin_k", field: "vitamin_k" },
  { targetId: "vitamin_c", field: "vitamin_c" },
  { targetId: "calcium", field: "calcium" },
  { targetId: "phosphorus", field: "phosphorus" },
  { targetId: "iodine", field: "iodine" },
  { targetId: "selenium", field: "selenium" },
  { targetId: "copper", field: "copper" },
];

const USDA_ADDITIONAL_NUTRIENT_SPECS: Readonly<
  Record<number, { targetId: string; factor?: number }>
> = {
  1093: { targetId: "sodium" },
  1092: { targetId: "potassium" },
  1090: { targetId: "magnesium" },
  1089: { targetId: "iron" },
  1095: { targetId: "zinc" },
  1165: { targetId: "vitamin_b1" },
  1166: { targetId: "vitamin_b2" },
  1167: { targetId: "vitamin_b3" },
  1170: { targetId: "vitamin_b5" },
  1175: { targetId: "vitamin_b6" },
  1178: { targetId: "vitamin_b12" },
  1106: { targetId: "vitamin_a" },
  1105: { targetId: "vitamin_a" },
  1104: { targetId: "vitamin_a", factor: 0.3 },
  1114: { targetId: "vitamin_d" },
  1111: { targetId: "vitamin_d" },
  1112: { targetId: "vitamin_d" },
  1110: { targetId: "vitamin_d", factor: 1 / 40 },
  1109: { targetId: "vitamin_e" },
  2068: { targetId: "vitamin_e" },
  1185: { targetId: "vitamin_k" },
  1162: { targetId: "vitamin_c" },
  1190: { targetId: "folate" },
  1177: { targetId: "folate" },
  1087: { targetId: "calcium" },
  1091: { targetId: "phosphorus" },
  1100: { targetId: "iodine" },
  1103: { targetId: "selenium" },
  1098: { targetId: "copper", factor: 1000 },
};

const ADDED_FORTIFIED_USDA_IDS: Readonly<Record<number, string>> = {
  1186: "folate",
  1242: "vitamin_e",
  1246: "vitamin_b12",
};

interface RawWaterEntry {
  createdAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml?: number;
}

interface RawMealEntry {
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

interface RawAdditionalNutrient {
  id?: number;
  name_en?: string;
  value?: number;
  amount?: number;
}

export interface AppUsageSignalsSnapshot {
  waterEntriesCount: number;
  todayWaterMl: number;
  loggedMealsCount: number;
  dailyLogs: DailyTrackedNutritionTotals[];
}

export const parseNum = (raw: string | undefined): number | undefined => {
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export const normalizeSitePair = (raw: unknown): CircumferenceSiteReadings => {
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
    );
    if (raw.length > 2 && valid.length >= 3) {
      return [averageSiteReadings(valid), null];
    }
    return [
      typeof raw[0] === "number" && Number.isFinite(raw[0]) ? raw[0] : null,
      typeof raw[1] === "number" && Number.isFinite(raw[1]) ? raw[1] : null,
    ];
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return [raw, null];
  }
  return [null, null];
};

export const normalizeOptionalSingle = (raw: unknown): number | null => {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (Array.isArray(raw)) return averageSiteReadings(raw);
  return null;
};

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

const addRecordValue = (
  target: Partial<Record<string, number>>,
  key: string,
  delta: number,
): void => {
  target[key] = (target[key] ?? 0) + delta;
};

const ensureRecord = (
  dayLog: DailyTrackedNutritionTotals,
  key:
    | "addedOrSupplementTotals"
    | "supplementMicronutrientTotals"
    | "foodMicronutrientTotals",
): Partial<Record<string, number>> => {
  const existing = dayLog[key];
  if (existing) return existing;
  const fresh: Partial<Record<string, number>> = {};
  dayLog[key] = fresh;
  return fresh;
};

const parseWaterEntries = (
  rawWater: string | undefined,
  todayIso: string,
  dailyMap: Map<string, DailyTrackedNutritionTotals>,
): { waterEntriesCount: number; todayWaterMl: number } => {
  if (!rawWater) return { waterEntriesCount: 0, todayWaterMl: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawWater);
  } catch {
    return { waterEntriesCount: 0, todayWaterMl: 0 };
  }
  if (!Array.isArray(parsed)) return { waterEntriesCount: 0, todayWaterMl: 0 };

  let todayWaterMl = 0;
  for (const item of parsed as RawWaterEntry[]) {
    const itemDay = resolveRecordConsumedDay(item).slice(0, 10);
    const ml =
      typeof item.ml === "number" && Number.isFinite(item.ml) ? item.ml : 0;
    if (itemDay === todayIso) {
      todayWaterMl += ml;
    }
    if (ISO_DAY_REGEX.test(itemDay) && ml > 0) {
      getOrCreateDayLog(dailyMap, itemDay).waterMl += ml;
    }
  }
  return { waterEntriesCount: parsed.length, todayWaterMl };
};

interface AdditionalNutrientAccumulator {
  perFoodMicros: Record<string, number>;
  folateDfeFound: boolean;
  copperMcgFound: boolean;
  vitARaeFound: boolean;
  vitAAltPriority: number;
  vitDCombinedFound: boolean;
  vitDComponentsSum: number;
  hasVitDComponent: boolean;
  vitDIuMcg: number;
  retinolFromUsda1105: number;
  foodCaffeine: number;
}

const applyVitaminAAdditional = (
  acc: AdditionalNutrientAccumulator,
  nid: number,
  rawAmount: number,
  factor: number,
  mult: number,
): void => {
  if (acc.vitARaeFound) return;
  if (nid === 1106) {
    acc.perFoodMicros.vitamin_a = rawAmount * mult;
    acc.vitARaeFound = true;
  } else if (nid === 1105) {
    acc.perFoodMicros.vitamin_a = rawAmount * mult;
    acc.vitAAltPriority = 2;
  } else if (nid === 1104 && acc.vitAAltPriority < 1) {
    acc.perFoodMicros.vitamin_a = rawAmount * factor * mult;
    acc.vitAAltPriority = 1;
  }
};

const applyVitaminDAdditional = (
  acc: AdditionalNutrientAccumulator,
  nid: number,
  rawAmount: number,
  factor: number,
  mult: number,
): void => {
  if (acc.vitDCombinedFound) return;
  if (nid === 1114) {
    acc.perFoodMicros.vitamin_d = rawAmount * mult;
    acc.vitDCombinedFound = true;
  } else if (nid === 1111 || nid === 1112) {
    acc.vitDComponentsSum += rawAmount * mult;
    acc.hasVitDComponent = true;
  } else if (nid === 1110) {
    acc.vitDIuMcg = rawAmount * factor * mult;
  }
};

const applySpecAdditionalNutrient = (
  acc: AdditionalNutrientAccumulator,
  nid: number,
  rawAmount: number,
  mult: number,
  spec: { targetId: string; factor?: number },
): void => {
  if (spec.targetId === "vitamin_a") {
    applyVitaminAAdditional(acc, nid, rawAmount, spec.factor ?? 0.3, mult);
    return;
  }
  if (spec.targetId === "vitamin_d") {
    applyVitaminDAdditional(acc, nid, rawAmount, spec.factor ?? 1 / 40, mult);
    return;
  }
  if (spec.targetId === "folate") {
    if (
      acc.perFoodMicros.folate === undefined ||
      (nid === 1190 && !acc.folateDfeFound)
    ) {
      acc.perFoodMicros.folate = rawAmount * mult;
      if (nid === 1190) acc.folateDfeFound = true;
    }
    return;
  }
  if (spec.targetId === "copper" && !acc.copperMcgFound) {
    if (acc.perFoodMicros.copper === undefined) {
      acc.perFoodMicros.copper = rawAmount * (spec.factor ?? 1) * mult;
      acc.copperMcgFound = true;
    }
    return;
  }
  if (acc.perFoodMicros[spec.targetId] === undefined) {
    acc.perFoodMicros[spec.targetId] = rawAmount * (spec.factor ?? 1) * mult;
  }
};

const applyAdditionalNutrients = (
  extras: RawAdditionalNutrient[],
  perFoodMicros: Record<string, number>,
  initialCaffeine: number,
  mult: number,
  isExplicitSupplement: boolean,
  dayLog: DailyTrackedNutritionTotals,
): { foodCaffeine: number; retinolFromUsda1105: number } => {
  const acc: AdditionalNutrientAccumulator = {
    perFoodMicros,
    folateDfeFound: false,
    copperMcgFound: false,
    vitARaeFound: perFoodMicros.vitamin_a !== undefined,
    vitAAltPriority: 0,
    vitDCombinedFound: perFoodMicros.vitamin_d !== undefined,
    vitDComponentsSum: 0,
    hasVitDComponent: false,
    vitDIuMcg: 0,
    retinolFromUsda1105: 0,
    foodCaffeine: initialCaffeine,
  };

  for (const extra of extras) {
    if (!extra) continue;
    const rawAmount = Number(extra.amount ?? extra.value) || 0;
    if (rawAmount <= 0) continue;

    const nid = extra.id;
    if (nid === 1057 && acc.foodCaffeine === 0) {
      acc.foodCaffeine = rawAmount * mult;
    }
    if (nid === 1105) {
      acc.retinolFromUsda1105 += rawAmount * mult;
    }
    if (!isExplicitSupplement && nid !== undefined && ADDED_FORTIFIED_USDA_IDS[nid]) {
      addRecordValue(
        ensureRecord(dayLog, "addedOrSupplementTotals"),
        ADDED_FORTIFIED_USDA_IDS[nid],
        rawAmount * mult,
      );
    }

    const spec = nid !== undefined ? USDA_ADDITIONAL_NUTRIENT_SPECS[nid] : undefined;
    if (spec && nid !== undefined) {
      applySpecAdditionalNutrient(acc, nid, rawAmount, mult, spec);
    } else if (
      acc.perFoodMicros.folate === undefined &&
      extra.name_en?.toLowerCase().includes("folate")
    ) {
      acc.perFoodMicros.folate = rawAmount * mult;
    }
  }

  if (!acc.vitDCombinedFound) {
    if (acc.hasVitDComponent && acc.vitDComponentsSum > 0) {
      acc.perFoodMicros.vitamin_d = acc.vitDComponentsSum;
    } else if (acc.vitDIuMcg > 0) {
      acc.perFoodMicros.vitamin_d = acc.vitDIuMcg;
    }
  }

  return {
    foodCaffeine: acc.foodCaffeine,
    retinolFromUsda1105: acc.retinolFromUsda1105,
  };
};

const resolveInitialRetinol = (
  food: Record<string, unknown>,
  perFoodMicros: Record<string, number>,
  isExplicitSupplement: boolean,
  supplementMeta: SupplementEntryMeta | undefined,
  mult: number,
): { foodRetinolMcg: number; hasExplicitRetinolSource: boolean } => {
  const rawRetinol = Number(food.retinol);
  let foodRetinolMcg = 0;

  if (
    isExplicitSupplement &&
    typeof supplementMeta?.preformedRetinolMcg === "number"
  ) {
    foodRetinolMcg = supplementMeta.preformedRetinolMcg * mult;
  } else if (Number.isFinite(rawRetinol) && rawRetinol > 0) {
    foodRetinolMcg = rawRetinol * mult;
  } else if (isExplicitSupplement && perFoodMicros.vitamin_a !== undefined) {
    foodRetinolMcg =
      supplementMeta?.isPreformedRetinol === false ? 0 : perFoodMicros.vitamin_a;
  }

  const hasExplicitRetinolSource = isExplicitSupplement
    ? perFoodMicros.vitamin_a !== undefined ||
      typeof supplementMeta?.preformedRetinolMcg === "number"
    : Number.isFinite(rawRetinol) && rawRetinol >= 0;

  return { foodRetinolMcg, hasExplicitRetinolSource };
};

const recordExtractedMicros = (
  dayLog: DailyTrackedNutritionTotals,
  extractedEntries: [string, number][],
  hasAdditionalList: boolean,
  isExplicitSupplement: boolean,
  supplementMeta: SupplementEntryMeta | undefined,
  mult: number,
  hasExplicitRetinolSource: boolean,
  foodRetinolMcg: number,
): void => {
  if (extractedEntries.length === 0 && !hasAdditionalList) return;

  dayLog.hasMicronutrientData = true;
  if (isExplicitSupplement) {
    dayLog.hasSupplementData = true;
  } else {
    dayLog.hasFoodMicronutrientData = true;
    dayLog.foodsWithMicroDataCount = (dayLog.foodsWithMicroDataCount ?? 0) + 1;
  }

  if (hasExplicitRetinolSource) {
    dayLog.hasRetinolAssayData = true;
    dayLog.preformedRetinolMcg =
      (dayLog.preformedRetinolMcg ?? 0) + foodRetinolMcg;
  }

  for (const [targetId, val] of extractedEntries) {
    addRecordValue(dayLog.micronutrientTotals, targetId, val);
    if (!isExplicitSupplement) {
      addRecordValue(ensureRecord(dayLog, "foodMicronutrientTotals"), targetId, val);
      continue;
    }

    addRecordValue(
      ensureRecord(dayLog, "supplementMicronutrientTotals"),
      targetId,
      val,
    );
    if (!dayLog.supplementedNutrientIds) {
      dayLog.supplementedNutrientIds = [];
    }
    if (!dayLog.supplementedNutrientIds.includes(targetId)) {
      dayLog.supplementedNutrientIds.push(targetId);
    }
    const ulPortion =
      targetId === "folate" &&
      typeof supplementMeta?.syntheticFolicAcidMcg === "number"
        ? supplementMeta.syntheticFolicAcidMcg * mult
        : val;
    addRecordValue(
      ensureRecord(dayLog, "addedOrSupplementTotals"),
      targetId,
      ulPortion,
    );
  }
};

const recordFoodIntoDayLog = (
  dayLog: DailyTrackedNutritionTotals,
  food: Record<string, unknown>,
  meal: RawMealEntry,
): void => {
  const isExplicitSupplement = isSupplementFoodEntry(food, meal);
  const isPureSupplement = isPureMicronutrientSupplement(food, meal);

  if (isExplicitSupplement) {
    dayLog.supplementEntriesCount = (dayLog.supplementEntriesCount ?? 0) + 1;
  } else {
    dayLog.totalFoodsCount = (dayLog.totalFoodsCount ?? 0) + 1;
  }

  const rawMult = Number(food.multiplier);
  const mult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;

  if (!isPureSupplement) {
    dayLog.calories += (Number(food.energy) || 0) * mult;
    dayLog.proteinGrams += (Number(food.protein) || 0) * mult;
    dayLog.carbsGrams += (Number(food.carbohydrate) || 0) * mult;
    dayLog.fatGrams += (Number(food.total_fat ?? food.fat) || 0) * mult;
  }

  const perFoodMicros: Record<string, number> = {};
  const supplementMeta =
    food.supplementMeta && typeof food.supplementMeta === "object"
      ? (food.supplementMeta as SupplementEntryMeta)
      : undefined;

  for (const { targetId, field } of SCALAR_FOOD_MICRO_FIELDS) {
    const rawVal = Number(food[field]);
    if (Number.isFinite(rawVal) && rawVal > 0) {
      perFoodMicros[targetId] = rawVal * mult;
    }
  }

  let foodCaffeine = (Number(food.caffeine) || 0) * mult;
  const initialRetinol = resolveInitialRetinol(
    food,
    perFoodMicros,
    isExplicitSupplement,
    supplementMeta,
    mult,
  );
  let foodRetinolMcg = initialRetinol.foodRetinolMcg;
  let hasExplicitRetinolSource = initialRetinol.hasExplicitRetinolSource;
  let hasAdditionalList = false;

  if (Array.isArray(food.additionalNutrients)) {
    hasAdditionalList = food.additionalNutrients.length > 0;
    if (hasAdditionalList && !isExplicitSupplement) {
      hasExplicitRetinolSource = true;
    }
    const extraResult = applyAdditionalNutrients(
      food.additionalNutrients as RawAdditionalNutrient[],
      perFoodMicros,
      foodCaffeine,
      mult,
      isExplicitSupplement,
      dayLog,
    );
    foodCaffeine = extraResult.foodCaffeine;
    if (!isExplicitSupplement && extraResult.retinolFromUsda1105 > 0) {
      foodRetinolMcg = extraResult.retinolFromUsda1105;
    }
  }

  if (foodCaffeine > 0) {
    dayLog.caffeineMg = (dayLog.caffeineMg ?? 0) + foodCaffeine;
  }

  recordExtractedMicros(
    dayLog,
    Object.entries(perFoodMicros),
    hasAdditionalList,
    isExplicitSupplement,
    supplementMeta,
    mult,
    hasExplicitRetinolSource,
    foodRetinolMcg,
  );
};

const parseMealEntries = (
  rawMeals: string | undefined,
  dailyMap: Map<string, DailyTrackedNutritionTotals>,
): number => {
  if (!rawMeals) return 0;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawMeals);
  } catch {
    return 0;
  }
  if (!Array.isArray(parsed)) return 0;

  let loggedMealsCount = 0;
  for (const meal of parsed as RawMealEntry[]) {
    const mealDay = resolveRecordConsumedDay(meal).slice(0, 10);
    if (!ISO_DAY_REGEX.test(mealDay)) continue;

    const dayLog = getOrCreateDayLog(dailyMap, mealDay);
    const foods = Array.isArray(meal.food) ? meal.food : [];
    const isSupplementMeal =
      meal.mealTime === "supplements" || meal.source === "supplement";
    const mealHasNonSupplementFood =
      !isSupplementMeal &&
      (foods.length === 0 ||
        foods.some(
          (f) => f && typeof f === "object" && !isSupplementFoodEntry(f, meal),
        ));

    if (mealHasNonSupplementFood) {
      loggedMealsCount += 1;
      dayLog.mealsCount += 1;
      dayLog.foodMealsCount = (dayLog.foodMealsCount ?? 0) + 1;
    }

    for (const food of foods) {
      if (!food || typeof food !== "object") continue;
      recordFoodIntoDayLog(dayLog, food, meal);
    }
  }
  return loggedMealsCount;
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
    rawWater,
    todayIso,
    dailyMap,
  );
  const loggedMealsCount = parseMealEntries(rawMeals, dailyMap);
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
  const rawUser = Storage.getItem("USER");
  let user: Partial<User> | undefined;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as Partial<User>;
    } catch {
      user = undefined;
    }
  }

  const gender = Storage.getItem("USER_GENDER") ?? user?.gender;
  const sex = gender === "female" ? "female" : "male";
  const rawGoal = Storage.getItem("USER_TARGET_GOAL");
  const goal: NutritionGoal =
    rawGoal === "cut" || rawGoal === "bulk" || rawGoal === "maintain"
      ? rawGoal
      : "maintain";

  const fixedActivity = Storage.getItem("USER_FIXED_ACTIVITY");
  const standardActivityLevel = getActivityLevelByKey(fixedActivity).key;
  const appSignals = readAppUsageSignalsFromStorage();

  return {
    sex,
    age: parseNum(Storage.getItem("USER_AGE")) ?? user?.age ?? 28,
    heightCm: parseNum(Storage.getItem("USER_HEIGHT")) ?? user?.height ?? 175,
    weightKg: parseNum(Storage.getItem("USER_WEIGHT")) ?? user?.weight ?? 75,
    goal,
    directBodyFatPct: parseNum(Storage.getItem("USER_BODY_FAT")) ?? null,
    standardActivityLevel,
    ...(appSignals.todayWaterMl > 0
      ? { dailyWaterLoggedMl: appSignals.todayWaterMl }
      : {}),
  };
};
