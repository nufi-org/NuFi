import {
  FOOD_CATALOG,
  findFood,
} from "@/src/mocks/foodCatalog";
import type { User } from "@/src/query/hooks/useMe";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import { getAddonFoodDetails } from "@/src/utils/addonManager/foodAddonAdapter";
import Storage from "@/src/storage";
import {
  collectAffectedDays,
  normalizeConsumedAtPayload,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import {
  computeMealOrderForDay,
  FOOD_LOG_HISTORY_STORAGE_KEY,
  type FoodLogHistoryEntry,
  getEffectiveFoodLogHistory,
  resolveLogTimestamp,
  writeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import {
  buildSupplementMealFoodItem,
  type BuildSupplementFoodInput,
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
  normalizeMealItemSource,
} from "@/src/utils/nutritionSystem/supplementUtils";
import {
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
} from "@/src/utils/usdaDatabase";
import {
  applyDeleteMealItem,
  applyMoveMealItemType,
  applyReplaceMealItem,
  applyUpdateMealConsumedAt,
  applyUpdateMealItemQuantity,
  locateStoredMealItem,
  type LoggedMealItemRef,
} from "./mealMutations";

export type { LoggedMealItemRef };

export type FoodToInsert = {
  id: string;
  multiplier?: number;
  name?: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  protein?: number;
  carbohydrate?: number;
  fat?: number;
  energy?: number;
  source?: "food" | "supplement";
  supplementInput?: BuildSupplementFoodInput;
};

export type StoredMeal = {
  id: string;
  mealTime: MealTime;
  createdAt: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  mealOrder?: number;
  food: MealFood[];
};

export type MacroSummary = {
  date: string;
  fat: number;
  protein: number;
  carbohydrate: number;
};

export type LocalStorageJSONKey = "MEALS" | "WATER_INTAKES" | "LOCAL_USERS";

type StoredWaterRecord = {
  id?: string;
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
};

/* ---------- مساعدات التخزين المحلي المشتركة ---------- */

export const readStoredJSON = <T>(
  key: LocalStorageJSONKey,
  fallback: T,
): T => {
  const value = Storage.getItem(key);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    Storage.removeItem(key);
    return fallback;
  }
};

export const writeStoredJSON = (
  key: LocalStorageJSONKey,
  value: unknown,
): void => {
  Storage.setItem(key, JSON.stringify(value));
};

export const readMeals = () => readStoredJSON<StoredMeal[]>("MEALS", []);

export const readWaterIntakes = () =>
  readStoredJSON<StoredWaterRecord[]>("WATER_INTAKES", []);

export const readLocalUsers = (): User[] =>
  readStoredJSON<User[]>("LOCAL_USERS", []);

export const saveLocalUser = (user: User) => {
  const users = readLocalUsers();
  const existingUserIndex = users.findIndex(
    (storedUser) =>
      storedUser.email.toLocaleLowerCase() === user.email.toLocaleLowerCase(),
  );
  if (existingUserIndex === -1) {
    users.push(user);
  } else {
    users[existingUserIndex] = user;
  }
  writeStoredJSON("LOCAL_USERS", users);
};

export const dateKey = (date: string | Date) => {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.slice(0, 10);
  }
  const parsedDate = typeof date === "string" ? new Date(date) : date;
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};


import {
  createEmptyMealBuckets,
  filterMealsByRange,
  loadFetchCatalogs,
  normalizeMealIntoBuckets,
} from "./mealFetchNormalization";

export const fetchMeals = async ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}): Promise<Record<MealTime, MealFood[]>> => {
  const mealsByTime = createEmptyMealBuckets();
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const matchingMeals = filterMealsByRange({
    meals: readMeals(),
    start,
    end,
  });
  const { usdaSearchIndex, addonCatalog } = await loadFetchCatalogs({
    matchingMeals,
  });
  for (const meal of matchingMeals) {
    normalizeMealIntoBuckets({
      meal,
      mealsByTime,
      usdaSearchIndex,
      addonCatalog,
    });
  }
  return mealsByTime;
};

/* ---------- تفاصيل إدخال الوجبة (تفكيك mealFoods) ---------- */

type ResolveMealFoodOptions = {
  id: string;
  multiplier: number;
  candidateFoods: FoodToInsert[];
};

type BuildCustomMealFoodInput = {
  customFood: FoodToInsert;
  id: string;
  multiplier: number;
};

const hasCompleteCustomNutrients = (
  customFood: FoodToInsert | undefined,
): boolean => {
  if (!customFood) return false;
  const requiredValues = [
    customFood.name,
    customFood.protein,
    customFood.carbohydrate,
    customFood.fat,
    customFood.energy,
  ];
  return requiredValues.every((value) => value != null);
};

export const buildCustomMealFood = ({
  customFood,
  id,
  multiplier,
}: BuildCustomMealFoodInput) => {
  const template = FOOD_CATALOG[0];
  const customName = customFood.name ?? "";
  return {
    ...template,
    id,
    name: customName,
    name_en: customFood.name_en ?? customName,
    name_ar: customFood.name_ar ?? customName,
    ...(customFood.aliases ? { aliases: customFood.aliases } : {}),
    foodName: customName,
    category_id: 0,
    wweia_category_number: 0,
    category_description: "Custom food",
    category_ar: "طعام مخصص",
    main_food_description: "Custom food nutrition values per serving.",
    main_food_description_ar: "القيم الغذائية للطعام المخصص لكل حصة.",
    protein: customFood.protein ?? 0,
    carbohydrate: customFood.carbohydrate ?? 0,
    fat: customFood.fat ?? 0,
    energy: customFood.energy ?? 0,
    multiplier,
  };
};

const attachResolvedFoodSource = <T extends object>({
  food,
  multiplier,
  item,
}: {
  food: T;
  multiplier: number;
  item?: FoodToInsert;
}) => ({
  ...food,
  multiplier,
  source: item?.source ?? ("food" as const),
});

const resolveCatalogMealFood = async ({
  id,
  multiplier,
  item,
}: ResolveMealFoodOptions & { item?: FoodToInsert }) => {
  const catalogFood = findFood(id);
  if (!catalogFood) return null;
  const hydrated = await hydrateLocalFoodDetails(catalogFood);
  return attachResolvedFoodSource({ food: hydrated, multiplier, item });
};

const resolveUsdaMealFood = async ({
  id,
  multiplier,
  item,
}: ResolveMealFoodOptions & { item?: FoodToInsert }) => {
  const usdaFood = await getUsdaFoodDetails(id);
  if (!usdaFood) return null;
  return attachResolvedFoodSource({ food: usdaFood, multiplier, item });
};

const resolveAddonMealFood = async ({
  id,
  multiplier,
  item,
}: ResolveMealFoodOptions & { item?: FoodToInsert }) => {
  let addonFood = null;
  try {
    addonFood = await getAddonFoodDetails(id);
  } catch {
    addonFood = null;
  }
  if (!addonFood) return null;
  return attachResolvedFoodSource({ food: addonFood, multiplier, item });
};

const resolveCustomMealFoodOrThrow = ({
  id,
  multiplier,
  candidateFoods,
  item,
}: ResolveMealFoodOptions & { item?: FoodToInsert }) => {
  const customFood = candidateFoods.find((candidate) => candidate.id === id);
  if (hasCompleteCustomNutrients(customFood)) {
    const built = buildCustomMealFood({
      customFood: customFood as FoodToInsert,
      id,
      multiplier,
    });
    return attachResolvedFoodSource({ food: built, multiplier, item });
  }
  throw new Error(`Food "${id}" is not available in the local catalog.`);
};

export const resolveMealFood = async ({
  id,
  multiplier,
  candidateFoods,
  item,
}: ResolveMealFoodOptions & { item?: FoodToInsert }) => {
  if (item?.supplementInput) {
    const built = buildSupplementMealFoodItem(item.supplementInput);
    return { ...built, id: item.id || built.id, multiplier };
  }
  const catalogFood = await resolveCatalogMealFood({
    id,
    multiplier,
    candidateFoods,
    item,
  });
  if (catalogFood) return catalogFood;
  const usdaFood = await resolveUsdaMealFood({
    id,
    multiplier,
    candidateFoods,
    item,
  });
  if (usdaFood) return usdaFood;
  const addonFood = await resolveAddonMealFood({
    id,
    multiplier,
    candidateFoods,
    item,
  });
  if (addonFood) return addonFood;
  return resolveCustomMealFoodOrThrow({
    id,
    multiplier,
    candidateFoods,
    item,
  });
};

export const buildMealFoods = async (foods: FoodToInsert[]) =>
  Promise.all(
    foods.map((item) =>
      resolveMealFood({
        id: item.id,
        multiplier: item.multiplier ?? 1,
        candidateFoods: foods,
        item,
      }),
    ),
  );

const resolveInsertedMealHistory = ({
  meals,
}: {
  meals: StoredMeal[];
}): FoodLogHistoryEntry[] => {
  const hasStoredHistory =
    Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY) !== undefined;
  if (!hasStoredHistory && meals.length > 0) {
    return getEffectiveFoodLogHistory(meals);
  }
  return getEffectiveFoodLogHistory();
};

const buildStoredMeal = ({
  id,
  mealTime,
  auditCreatedAtIso,
  consumedAtIso,
  normalizedConsumed,
  mealDay,
  mealOrder,
  finalizedMealFoods,
}: {
  id: string;
  mealTime: string;
  auditCreatedAtIso: string;
  consumedAtIso: string;
  normalizedConsumed: ReturnType<typeof normalizeConsumedAtPayload>;
  mealDay: string;
  mealOrder: number;
  finalizedMealFoods: MealFood[];
}): StoredMeal => ({
  id,
  mealTime: mealTime as MealTime,
  createdAt: auditCreatedAtIso,
  loggedAt: consumedAtIso,
  consumedAt: consumedAtIso,
  timezone: normalizedConsumed.timezone,
  utcOffsetMinutes: normalizedConsumed.utcOffsetMinutes,
  day: mealDay,
  mealOrder,
  food: finalizedMealFoods,
});

const resolveInsertedMealConsumedAt = ({
  date,
  loggedAt,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: {
  date: Date;
  loggedAt?: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
}) => {
  const rawConsumedSource =
    consumedAt !== undefined
      ? consumedAt
      : resolveLogTimestamp(date, loggedAt);
  return normalizeConsumedAtPayload(rawConsumedSource, {
    timezone,
    utcOffsetMinutes,
  });
};

export const insertMeal = async ({
  mealTime,
  foods,
  date,
  loggedAt,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: {
  mealTime: string;
  foods: FoodToInsert[];
  date: Date;
  loggedAt?: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
}) => {
  validateInsertMealRequest(mealTime, foods);
  const mealFoods = await buildMealFoods(foods);
  const auditCreatedAtIso = new Date().toISOString();
  const id = `meal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const meals = readMeals();
  const normalizedConsumed = resolveInsertedMealConsumedAt({
    date,
    loggedAt,
    consumedAt,
    timezone,
    utcOffsetMinutes,
  });
  const mealDay = normalizedConsumed.day;
  const mealOrder = computeMealOrderForDay(meals, mealDay);
  const consumedAtIso = normalizedConsumed.consumedAt;
  const existingHistory = resolveInsertedMealHistory({ meals });
  const finalizedMealFoods = finalizeInsertedMealFoods(mealFoods, mealTime);
  meals.push(
    buildStoredMeal({
      id,
      mealTime,
      auditCreatedAtIso,
      consumedAtIso,
      normalizedConsumed,
      mealDay,
      mealOrder,
      finalizedMealFoods,
    }),
  );
  Storage.setItem("MEALS", JSON.stringify(meals));
  appendInsertedMealHistory({
    mealTime,
    finalizedMealFoods,
    consumedAtIso,
    mealDay,
    mealOrder,
    existingHistory,
  });
  return {
    status: true,
    payload: {
      id,
      consumedAt: consumedAtIso,
      day: mealDay,
      timezone: normalizedConsumed.timezone,
      utcOffsetMinutes: normalizedConsumed.utcOffsetMinutes,
    },
  };
};

const validateInsertMealRequest = (
  mealTime: string,
  foods: FoodToInsert[],
): void => {
  if (!Object.values(MealTime).includes(mealTime as MealTime)) {
    throw new Error(`Invalid meal time: ${mealTime}`);
  }
  if (!foods.length) {
    throw new Error("Select at least one food before saving a meal.");
  }
};

type InsertedMealFoodInput = Awaited<ReturnType<typeof buildMealFoods>>[number];

const finalizeInsertedMealFoods = (
  mealFoods: InsertedMealFoodInput[],
  mealTime: string,
): MealFood[] =>
  mealFoods.map((food) => ({
    ...food,
    source: normalizeMealItemSource(
      food as Partial<MealFood> & Record<string, unknown>,
      { mealTime },
    ),
  })) as MealFood[];

const resolveHistoryCategoryId = ({
  raw,
}: {
  raw: MealFood & Record<string, unknown>;
}): number | undefined => {
  if (typeof raw.category_id === "number") return raw.category_id;
  if (typeof raw.wweia_category_number === "number") {
    return raw.wweia_category_number;
  }
  return undefined;
};

const resolveHistoryAliases = ({
  raw,
}: {
  raw: MealFood & Record<string, unknown>;
}): string[] | undefined => {
  if (!Array.isArray(raw.aliases)) return undefined;
  return raw.aliases.filter(
    (alias): alias is string => typeof alias === "string",
  );
};

const resolveAliasField = ({
  aliases,
}: {
  aliases: string[] | undefined;
}): { aliases?: string[] } => {
  if (!aliases) return {};
  if (aliases.length === 0) return {};
  return { aliases };
};

const readRawStringValue = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: string;
}): string => {
  if (typeof value === "string") return value;
  return fallback;
};

const resolveHistoryEntryName = ({
  raw,
}: {
  raw: MealFood & Record<string, unknown>;
}): string => {
  if (raw.name != null) return String(raw.name);
  if (raw.foodName != null) return String(raw.foodName);
  return "";
};

const toSafeNumber = ({ value }: { value: unknown }): number => {
  return Number(value) || 0;
};

const buildInsertedHistoryEntry = ({
  raw,
  consumedAtIso,
  mealDay,
  mealOrder,
  mealTime,
}: {
  raw: MealFood & Record<string, unknown>;
  consumedAtIso: string;
  mealDay: string;
  mealOrder: number;
  mealTime: string;
}): FoodLogHistoryEntry => {
  const name = resolveHistoryEntryName({ raw });
  const aliases = resolveHistoryAliases({ raw });
  return {
    foodId: String(raw.id),
    name,
    name_en: readRawStringValue({ value: raw.name_en, fallback: name }),
    name_ar: readRawStringValue({ value: raw.name_ar, fallback: name }),
    ...resolveAliasField({ aliases }),
    energy: toSafeNumber({ value: raw.energy }),
    protein: toSafeNumber({ value: raw.protein }),
    carbohydrate: toSafeNumber({ value: raw.carbohydrate }),
    fat: toSafeNumber({ value: raw.fat ?? raw.total_fat }),
    image: readRawStringValue({ value: raw.image, fallback: "" }),
    categoryId: resolveHistoryCategoryId({ raw }),
    timestamp: consumedAtIso,
    day: mealDay,
    mealOrder,
    mealTime,
  };
};

const appendInsertedMealHistory = ({
  mealTime,
  finalizedMealFoods,
  consumedAtIso,
  mealDay,
  mealOrder,
  existingHistory,
}: {
  mealTime: string;
  finalizedMealFoods: MealFood[];
  consumedAtIso: string;
  mealDay: string;
  mealOrder: number;
  existingHistory: FoodLogHistoryEntry[];
}): void => {
  if (mealTime === MealTime.Supplements) return;
  const newEntries: FoodLogHistoryEntry[] = [];
  for (const food of finalizedMealFoods) {
    const raw = food as MealFood & Record<string, unknown>;
    if (isSupplementFoodEntry(raw, { mealTime })) continue;
    newEntries.push(
      buildInsertedHistoryEntry({
        raw,
        consumedAtIso,
        mealDay,
        mealOrder,
        mealTime,
      }),
    );
  }
  if (newEntries.length > 0) {
    writeFoodLogHistory([...existingHistory, ...newEntries]);
  }
};

const persistMealMutation = (
  mutate: (meals: StoredMeal[]) => StoredMeal[],
): { status: true } => {
  const meals = readMeals();
  const nextMeals = mutate(meals);
  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
};

export const updateLoggedMealItemQuantity = async ({
  ref,
  multiplier,
}: {
  ref: LoggedMealItemRef;
  multiplier: number;
}) => {
  return persistMealMutation((meals) =>
    applyUpdateMealItemQuantity(meals, ref, multiplier),
  );
};

export const moveLoggedMealItemType = async ({
  ref,
  targetMealTime,
}: {
  ref: LoggedMealItemRef;
  targetMealTime: MealTime;
}) => {
  return persistMealMutation((meals) =>
    applyMoveMealItemType(meals, ref, targetMealTime),
  );
};

export const deleteLoggedMealItem = async ({
  ref,
}: {
  ref: LoggedMealItemRef;
}) => {
  return persistMealMutation((meals) => applyDeleteMealItem(meals, ref));
};

export const deleteMealById = async (mealId: string) => {
  const meals = readMeals();
  const nextMeals = meals.filter((meal) => meal.id !== mealId);
  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
};

export const replaceLoggedMealItem = async ({
  ref,
  replacementFood,
  targetMealTime,
}: {
  ref: LoggedMealItemRef;
  replacementFood: FoodToInsert;
  targetMealTime?: MealTime;
}) => {
  const meals = readMeals();
  const located = locateStoredMealItem(meals, ref);
  if (!located) {
    throw new Error("Logged meal item could not be found.");
  }

  const targetMeal = meals[located.mealIndex];
  const existingItem = targetMeal.food[located.foodIndex];
  const effectiveMealTime = targetMealTime ?? targetMeal.mealTime;
  const effectiveMultiplier =
    replacementFood.multiplier ?? existingItem?.multiplier ?? 1;

  const resolvedFood = await resolveMealFood({
    id: replacementFood.id,
    multiplier: effectiveMultiplier,
    candidateFoods: [replacementFood],
    item: replacementFood,
  });

  const finalizedReplacement = {
    ...resolvedFood,
    source: normalizeMealItemSource(
      resolvedFood as Partial<MealFood> & Record<string, unknown>,
      { mealTime: effectiveMealTime },
    ),
  } as MealFood;

  let nextMeals = applyReplaceMealItem(meals, ref, finalizedReplacement);
  if (targetMealTime && targetMealTime !== targetMeal.mealTime) {
    nextMeals = applyMoveMealItemType(
      nextMeals,
      {
        storedMealId: targetMeal.id,
        storedFoodIndex: located.foodIndex,
        foodId: finalizedReplacement.id,
      },
      targetMealTime,
    );
  }

  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
};

const matchesHistoryEntryForUpdate = ({
  entry,
  alreadyUpdated,
  ref,
  previousDay,
}: {
  entry: FoodLogHistoryEntry;
  alreadyUpdated: boolean;
  ref: LoggedMealItemRef;
  previousDay: string;
}): boolean => {
  if (alreadyUpdated) return false;
  if (entry.foodId !== ref.foodId) return false;
  if (entry.day !== previousDay) return false;
  if (!ref.mealTime) return true;
  return entry.mealTime === ref.mealTime;
};

const syncHistoryConsumedAt = ({
  ref,
  previousDay,
  nextDay,
  consumedAt,
}: {
  ref: LoggedMealItemRef;
  previousDay: string;
  nextDay: string;
  consumedAt: string;
}): void => {
  const existingHistory = getEffectiveFoodLogHistory();
  if (existingHistory.length === 0) return;
  let updated = false;
  const nextHistory = existingHistory.map((entry) => {
    const matches = matchesHistoryEntryForUpdate({
      entry,
      alreadyUpdated: updated,
      ref,
      previousDay,
    });
    if (!matches) return entry;
    updated = true;
    return {
      ...entry,
      timestamp: consumedAt,
      day: nextDay,
    };
  });
  if (updated) writeFoodLogHistory(nextHistory);
};

export const updateLoggedMealConsumedAt = async ({
  ref,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: {
  ref: LoggedMealItemRef;
  consumedAt: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
}) => {
  const meals = readMeals();
  const normalized = normalizeConsumedAtPayload(consumedAt, {
    timezone,
    utcOffsetMinutes,
  });
  const result = applyUpdateMealConsumedAt(meals, ref, {
    consumedAt: normalized.consumedAt,
    timezone: normalized.timezone,
    utcOffsetMinutes: normalized.utcOffsetMinutes,
    day: normalized.day,
  });
  Storage.setItem("MEALS", JSON.stringify(result.meals));
  syncHistoryConsumedAt({
    ref,
    previousDay: result.previousDay,
    nextDay: normalized.day,
    consumedAt: normalized.consumedAt,
  });

  return {
    status: true,
    previousDay: result.previousDay,
    nextDay: result.nextDay,
    affectedDays: collectAffectedDays(result.previousDay, result.nextDay),
    consumedAt: normalized.consumedAt,
    timezone: normalized.timezone,
    utcOffsetMinutes: normalized.utcOffsetMinutes,
    targetMealId: result.targetMealId,
  };
};

/* ---------- الملخص الغذائي اليومي ---------- */

export const mealDateOf = (meal: StoredMeal) => resolveRecordConsumedDay(meal);

const filterMealsInRange = (
  meals: StoredMeal[],
  start: string,
  end: string,
): StoredMeal[] =>
  meals.filter((meal) => {
    const mealDate = mealDateOf(meal);
    return mealDate >= start && mealDate <= end;
  });

export const aggregateMealIntoSummary = (
  summaries: Map<string, MacroSummary>,
  meal: StoredMeal,
): Map<string, MacroSummary> => {
  if (meal.mealTime === MealTime.Supplements) {
    return summaries;
  }
  const key = mealDateOf(meal);
  const summary = summaries.get(key) ?? {
    date: key,
    fat: 0,
    protein: 0,
    carbohydrate: 0,
  };
  meal.food.forEach((food) => {
    if (
      isPureMicronutrientSupplement(
        food as Partial<MealFood> & Record<string, unknown>,
        meal,
      )
    ) {
      return;
    }
    summary.fat += food.total_fat * food.multiplier;
    summary.protein += food.protein * food.multiplier;
    summary.carbohydrate += food.carbohydrate * food.multiplier;
  });
  summaries.set(key, summary);
  return summaries;
};

export const fetchSummary = async (
  startDate: string,
  endDate: string,
): Promise<MacroSummary[]> => {
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const summaries = new Map<string, MacroSummary>();

  filterMealsInRange(readMeals(), start, end).forEach((meal) =>
    aggregateMealIntoSummary(summaries, meal),
  );

  return [...summaries.values()];
};
