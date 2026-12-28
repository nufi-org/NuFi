import {
  FOOD_CATALOG,
  findFood,
} from "@/src/mocks/foodCatalog";
import type { User } from "@/src/query/hooks/useMe";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import {
  getAddonFoodDetails,
  loadAddonFoodCatalog,
} from "@/src/utils/addonManager/foodAddonAdapter";
import Storage from "@/src/storage";
import {
  collectAffectedDays,
  normalizeConsumedAtPayload,
  resolveRecordConsumedAtIso,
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
  getUsdaCategoryInfo,
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
  loadUsdaSearchIndex,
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


export const fetchMeals = async ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}): Promise<Record<MealTime, MealFood[]>> => {
  const mealsByTime: Record<MealTime, MealFood[]> = {
    [MealTime.Breakfast]: [],
    [MealTime.Lunch]: [],
    [MealTime.Dinner]: [],
    [MealTime.Meal4]: [],
    [MealTime.Meal5]: [],
    [MealTime.Meal6]: [],
    [MealTime.Snack]: [],
    [MealTime.QuickMeal]: [],
    [MealTime.PreWorkout]: [],
    [MealTime.PostWorkout]: [],
    [MealTime.Drink]: [],
    [MealTime.Supplements]: [],
  };
  const start = dateKey(startDate);
  const end = dateKey(endDate);

  const matchingMeals = readMeals().filter((meal) => {
    const mealDate = resolveRecordConsumedDay(meal);
    return mealDate >= start && mealDate <= end;
  });

  const needsUsdaIndex = matchingMeals.some(
    (meal) =>
      Array.isArray(meal.food) &&
      meal.food.some(
        (item) =>
          typeof item?.id === "string" &&
          item.id.startsWith("usda-") &&
          (!item.name_ar || !item.name_en),
      ),
  );
  const usdaSearchIndex = needsUsdaIndex
    ? await loadUsdaSearchIndex().catch(() => null)
    : null;
  const needsAddonCatalog = matchingMeals.some(
    (meal) =>
      Array.isArray(meal.food) &&
      meal.food.some((item) => {
        const raw = item as MealFood & Record<string, unknown>;
        if (
          raw.food_source === "addon" ||
          typeof raw.addon_id === "string" ||
          typeof raw.addonId === "string"
        ) {
          return true;
        }
        if (typeof item?.id !== "string") return false;
        return !(
          item.id.startsWith("local-") ||
          item.id.startsWith("usda-") ||
          item.id.startsWith("custom-")
        );
      }),
  );
  const addonCatalog = needsAddonCatalog
    ? await loadAddonFoodCatalog().catch(() => null)
    : null;

  matchingMeals.forEach((meal) => {
    const targetBucket = mealsByTime[meal.mealTime];
    if (!targetBucket || !Array.isArray(meal.food)) return;
    const loggedDay = resolveRecordConsumedDay(meal);
    const effectiveConsumedAt = resolveRecordConsumedAtIso(meal);
    const normalizedFoods = meal.food.map((item, foodIndex) => {
      const provenance = {
        storedMealId: meal.id,
        storedFoodIndex: foodIndex,
        loggedDay,
        loggedAt: effectiveConsumedAt,
        consumedAt: effectiveConsumedAt,
        timezone: meal.timezone,
        utcOffsetMinutes: meal.utcOffsetMinutes,
      };
      const source = normalizeMealItemSource(
        item as Partial<MealFood> & Record<string, unknown>,
        meal,
      );
      if (source === "supplement") return { ...item, ...provenance, source };
      const localCatalog =
        typeof item.id === "string" ? findFood(item.id) : undefined;
      const usdaEntry =
        typeof item.id === "string"
          ? usdaSearchIndex?.idToEntry.get(item.id)?.raw
          : undefined;
      const addonDetails =
        typeof item.id === "string"
          ? addonCatalog?.byId.get(item.id)?.details ?? null
          : null;
      const catId =
        item.category_id ??
        (item.wweia_category_number > 0
          ? item.wweia_category_number
          : undefined) ??
        usdaEntry?.categoryId ??
        localCatalog?.category_id ??
        (addonDetails?.category_id && addonDetails.category_id > 0
          ? addonDetails.category_id
          : undefined);
      const catInfo =
        typeof catId === "number" && catId > 0
          ? getUsdaCategoryInfo(catId, "en")
          : undefined;
      const mergedBase = addonDetails
        ? {
            ...addonDetails,
            ...item,
            additionalNutrients:
              Array.isArray(item.additionalNutrients) &&
              item.additionalNutrients.length > 0
                ? item.additionalNutrients
                : addonDetails.additionalNutrients,
            measurements:
              Array.isArray(item.measurements) && item.measurements.length > 0
                ? item.measurements
                : addonDetails.measurements,
            aliases:
              Array.isArray(item.aliases) && item.aliases.length > 0
                ? item.aliases
                : addonDetails.aliases,
          }
        : item;
      return {
        ...mergedBase,
        ...provenance,
        source,
        name_en:
          item.name_en ??
          localCatalog?.name_en ??
          addonDetails?.name_en ??
          usdaEntry?.name_en ??
          item.name ??
          item.foodName,
        name_ar:
          item.name_ar ??
          localCatalog?.name_ar ??
          addonDetails?.name_ar ??
          usdaEntry?.name_ar,
        category_id: item.category_id ?? catId,
        category_description:
          item.category_description ||
          catInfo?.name_en ||
          localCatalog?.category_description ||
          addonDetails?.category_description ||
          "",
        category_ar:
          item.category_ar ??
          catInfo?.name_ar ??
          localCatalog?.category_ar ??
          addonDetails?.category_ar,
        main_food_description_ar:
          item.main_food_description_ar ??
          localCatalog?.main_food_description_ar ??
          addonDetails?.main_food_description_ar,
      };
    });
    targetBucket.push(...normalizedFoods);
  });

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
): boolean =>
  customFood?.name != null &&
  customFood.protein != null &&
  customFood.carbohydrate != null &&
  customFood.fat != null &&
  customFood.energy != null;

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

  const catalogFood = findFood(id);
  if (catalogFood) {
    const hydrated = await hydrateLocalFoodDetails(catalogFood);
    return {
      ...hydrated,
      multiplier,
      source: item?.source ?? ("food" as const),
    };
  }

  const usdaFood = await getUsdaFoodDetails(id);
  if (usdaFood) {
    return {
      ...usdaFood,
      multiplier,
      source: item?.source ?? ("food" as const),
    };
  }

  const addonFood = await getAddonFoodDetails(id).catch(() => null);
  if (addonFood) {
    return {
      ...addonFood,
      multiplier,
      source: item?.source ?? ("food" as const),
    };
  }

  const customFood = candidateFoods.find((candidate) => candidate.id === id);
  if (hasCompleteCustomNutrients(customFood)) {
    return {
      ...buildCustomMealFood({
        customFood: customFood as FoodToInsert,
        id,
        multiplier,
      }),
      source: item?.source ?? ("food" as const),
    };
  }
  throw new Error(`Food "${id}" is not available in the local catalog.`);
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
  const rawConsumedSource =
    consumedAt !== undefined
      ? consumedAt
      : resolveLogTimestamp(date, loggedAt);
  const normalizedConsumed = normalizeConsumedAtPayload(rawConsumedSource, {
    timezone,
    utcOffsetMinutes,
  });
  const mealDay = normalizedConsumed.day;
  const mealOrder = computeMealOrderForDay(meals, mealDay);
  const consumedAtIso = normalizedConsumed.consumedAt;
  const existingHistory =
    Storage.getItem(FOOD_LOG_HISTORY_STORAGE_KEY) === undefined &&
    meals.length > 0
      ? getEffectiveFoodLogHistory(meals)
      : getEffectiveFoodLogHistory();
  const finalizedMealFoods = finalizeInsertedMealFoods(mealFoods, mealTime);
  meals.push({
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
  Storage.setItem("MEALS", JSON.stringify(meals));
  appendInsertedMealHistory(
    mealTime,
    finalizedMealFoods,
    consumedAtIso,
    mealDay,
    mealOrder,
    existingHistory,
  );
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

const appendInsertedMealHistory = (
  mealTime: string,
  finalizedMealFoods: MealFood[],
  consumedAtIso: string,
  mealDay: string,
  mealOrder: number,
  existingHistory: FoodLogHistoryEntry[],
): void => {
  if (mealTime === MealTime.Supplements) {
    return;
  }

  const newEntries: FoodLogHistoryEntry[] = [];
  for (const food of finalizedMealFoods) {
    const raw = food as MealFood & Record<string, unknown>;
    if (isSupplementFoodEntry(raw, { mealTime })) {
      continue;
    }
    const name = String(raw.name ?? raw.foodName ?? "");
    const categoryId =
      typeof raw.category_id === "number"
        ? raw.category_id
        : typeof raw.wweia_category_number === "number"
          ? raw.wweia_category_number
          : undefined;
    const aliases = Array.isArray(raw.aliases)
      ? raw.aliases.filter((alias): alias is string => typeof alias === "string")
      : undefined;

    newEntries.push({
      foodId: String(raw.id),
      name,
      name_en: typeof raw.name_en === "string" ? raw.name_en : name,
      name_ar: typeof raw.name_ar === "string" ? raw.name_ar : name,
      ...(aliases && aliases.length > 0 ? { aliases } : {}),
      energy: Number(raw.energy) || 0,
      protein: Number(raw.protein) || 0,
      carbohydrate: Number(raw.carbohydrate) || 0,
      fat: Number(raw.fat ?? raw.total_fat) || 0,
      image: typeof raw.image === "string" ? raw.image : "",
      categoryId,
      timestamp: consumedAtIso,
      day: mealDay,
      mealOrder,
      mealTime,
    });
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

  // Best-effort sync of FOOD_LOG_HISTORY entry timestamp/day for ranking parity
  const existingHistory = getEffectiveFoodLogHistory();
  if (existingHistory.length > 0) {
    let updated = false;
    const nextHistory = existingHistory.map((entry) => {
      if (
        !updated &&
        entry.foodId === ref.foodId &&
        entry.day === result.previousDay &&
        (!ref.mealTime || entry.mealTime === ref.mealTime)
      ) {
        updated = true;
        return {
          ...entry,
          timestamp: normalized.consumedAt,
          day: normalized.day,
        };
      }
      return entry;
    });
    if (updated) {
      writeFoodLogHistory(nextHistory);
    }
  }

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
