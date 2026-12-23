import {
  FOOD_CATALOG,
  findFood,
  LocalFoodDetails,
} from "@/src/mocks/foodCatalog";
import { SEARCH_FOOD_BY_IMAGE_API } from "@/src/constants/Api";
import Storage from "@/src/storage";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import type { User } from "@/src/query/hooks/useMe";
import {
  loadUsdaSearchIndex,
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
  localizeFoodDisplayName,
  getUsdaCategoryInfo,
} from "@/src/utils/usdaDatabase";
import { queryFoodSearchIndex } from "@/src/utils/foodSearchEngine";
import {
  computeMealOrderForDay,
  FOOD_LOG_HISTORY_STORAGE_KEY,
  type FoodLogHistoryEntry,
  getEffectiveFoodLogHistory,
  resolveLogTimestamp,
  searchFoodHistory,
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
  applyDeleteMealItem,
  applyMoveMealItemType,
  applyReplaceMealItem,
  applyUpdateMealConsumedAt,
  applyUpdateMealItemQuantity,
  locateStoredMealItem,
  type LoggedMealItemRef,
} from "./mealMutations";
import {
  collectAffectedDays,
  normalizeConsumedAtPayload,
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import { File, UploadType } from "expo-file-system";
import { Platform } from "react-native";
import {
  analyzeMicronutrients,
  formatLocalDateKey,
  isFoodAllowedForDrinkSearch,
} from "@/src/utils/nutritionSystem";
import {
  buildDeterministicAdvisorFallback,
  generateStructuredAIRecommendation,
  localizeAIRecommendation,
  type AIRecommendation,
} from "@/src/utils/aiRecommendations";

export type DailyTip = {
  id: number;
  title: string;
  content: string;
  image: string;
};

export interface Food {
  carbohydrate: number;
  protein: number;
  fat: number;
  energy: number;
  name: string;
  id: string;
  image: string;
  name_en?: string;
  name_ar?: string;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  fromHistory?: boolean;
  historyTier?: 1 | 2 | 3;
  historyFrequency?: number;
}

export interface PageResponse {
  data: Food[];
  page: number;
  hasNextPage: boolean;
}

export type FoodToInsert = {
  id: string;
  multiplier?: number;
  name?: string;
  name_en?: string;
  name_ar?: string;
  protein?: number;
  carbohydrate?: number;
  fat?: number;
  energy?: number;
  source?: "food" | "supplement";
  supplementInput?: BuildSupplementFoodInput;
};

export type WaterIntake = {
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
};

type StoredMeal = {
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

type MacroSummary = {
  date: string;
  fat: number;
  protein: number;
  carbohydrate: number;
};

/* ---------- مساعدات التخزين المحلي الآمنة (داخلية، غير مصدرة) ---------- */

type LocalStorageJSONKey = "MEALS" | "WATER_INTAKES" | "LOCAL_USERS";

const readStoredJSON = <T>(key: LocalStorageJSONKey, fallback: T): T => {
  const value = Storage.getItem(key);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    Storage.removeItem(key);
    return fallback;
  }
};

const writeStoredJSON = (key: LocalStorageJSONKey, value: unknown): void => {
  Storage.setItem(key, JSON.stringify(value));
};

const readMeals = () => readStoredJSON<StoredMeal[]>("MEALS", []);
const readWaterIntakes = () =>
  readStoredJSON<WaterIntake[]>("WATER_INTAKES", []);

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

const dateKey = (date: string | Date) => {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.slice(0, 10);
  }
  const parsedDate = typeof date === "string" ? new Date(date) : date;
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const fetchDailyTips = async (): Promise<DailyTip[]> => [
  {
    id: 1,
    title: "Build a balanced plate",
    content:
      "Include a source of protein, whole grains, and vegetables in your meals.",
    image: "",
  },
  {
    id: 2,
    title: "Stay hydrated",
    content: "Keep water nearby and drink regularly throughout the day.",
    image: "",
  },
  {
    id: 3,
    title: "Choose whole foods",
    content:
      "Fruits, vegetables, and minimally processed foods add useful nutrients.",
    image: "",
  },
];

export const fetchFoodSearch = async ({
  searchTerm,
  page,
  pageSize = 15,
  language,
  excludedCategoryIds,
  now,
  mealTime,
}: {
  searchTerm: string;
  page: number;
  pageSize?: number;
  language?: string;
  excludedCategoryIds?: number[];
  now?: Date;
  mealTime?: string;
}): Promise<PageResponse> => {
  const effectiveNow = now ?? new Date();
  const effectivePage = Math.max(1, Math.floor(page));
  const effectivePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)));
  const start = (effectivePage - 1) * effectivePageSize;

  const index = await loadUsdaSearchIndex();
  const historyMatches = searchTerm.trim()
    ? searchFoodHistory({
        searchTerm,
        now: effectiveNow,
        mealTime,
        language,
        excludedCategoryIds,
        catalogIndex: index,
      })
    : [];

  const historyTotal = historyMatches.length;
  const historySlice: Food[] =
    start < historyTotal
      ? historyMatches.slice(start, start + effectivePageSize).map((item) => ({
          id: item.food.id,
          name: item.food.name,
          name_en: item.food.name_en,
          name_ar: item.food.name_ar,
          carbohydrate: item.food.carbohydrate,
          protein: item.food.protein,
          fat: item.food.fat,
          energy: item.food.energy,
          image: item.food.image || "",
          categoryId: item.food.categoryId,
          category: item.food.category,
          category_ar: item.food.category_ar,
          fromHistory: true,
          historyTier: item.tier,
          historyFrequency: item.frequency,
        }))
      : [];

  const excludedFoodIds =
    historyTotal > 0
      ? new Set(historyMatches.map((item) => item.food.id))
      : undefined;
  const catalogOffset = Math.max(0, start - historyTotal);
  const catalogLimit = effectivePageSize - historySlice.length;

  const isDrinkMode = mealTime === MealTime.Drink;

  const catalogResult = queryFoodSearchIndex(index, searchTerm, {
    page: 1,
    pageSize: catalogLimit,
    offset: catalogOffset,
    language,
    excludedCategoryIds,
    excludedFoodIds,
    filterPredicate: isDrinkMode ? isFoodAllowedForDrinkSearch : undefined,
  });

  const catalogSlice: Food[] = catalogResult.data.map((item) => {
    const catInfo = getUsdaCategoryInfo(item.categoryId, language);
    return {
      id: item.id,
      name: localizeFoodDisplayName(item, language),
      name_en: item.name_en,
      name_ar: item.name_ar,
      carbohydrate: item.carbohydrate,
      protein: item.protein,
      fat: item.fat,
      energy: item.energy,
      image: item.image || "",
      categoryId: item.categoryId,
      category: catInfo.name,
      category_ar: catInfo.name_ar,
    };
  });

  const data = [...historySlice, ...catalogSlice];
  const total = historyTotal + catalogResult.total;

  return {
    data,
    page: effectivePage,
    hasNextPage: start + data.length < total,
  };
};

export const fetchFoodDetails = async (
  foodId: string,
): Promise<LocalFoodDetails> => {
  const localFood = findFood(foodId);
  if (localFood) {
    return hydrateLocalFoodDetails(localFood);
  }
  const usdaFood = await getUsdaFoodDetails(foodId);
  if (usdaFood) {
    return usdaFood;
  }
  throw new Error(`Food "${foodId}" is not available in the local catalog.`);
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

  const needsUsdaIndex = matchingMeals.some((meal) =>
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
      if (source === "supplement") {
        return { ...item, ...provenance, source };
      }

      const localCatalog =
        typeof item.id === "string" ? findFood(item.id) : undefined;
      const usdaEntry =
        typeof item.id === "string"
          ? usdaSearchIndex?.idToEntry.get(item.id)?.raw
          : undefined;
      const catId =
        item.category_id ??
        (item.wweia_category_number > 0
          ? item.wweia_category_number
          : undefined) ??
        usdaEntry?.categoryId ??
        localCatalog?.category_id;
      const catInfo =
        typeof catId === "number" && catId > 0
          ? getUsdaCategoryInfo(catId, "en")
          : undefined;

      return {
        ...item,
        ...provenance,
        source,
        name_en:
          item.name_en ??
          localCatalog?.name_en ??
          usdaEntry?.name_en ??
          item.name ??
          item.foodName,
        name_ar:
          item.name_ar ??
          localCatalog?.name_ar ??
          usdaEntry?.name_ar,
        category_id: item.category_id ?? catId,
        category_description:
          item.category_description ||
          catInfo?.name_en ||
          localCatalog?.category_description ||
          "",
        category_ar:
          item.category_ar ?? catInfo?.name_ar ?? localCatalog?.category_ar,
        main_food_description_ar:
          item.main_food_description_ar ??
          localCatalog?.main_food_description_ar,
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

const buildCustomMealFood = ({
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

const resolveMealFood = async ({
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
    return { ...hydrated, multiplier, source: item?.source ?? ("food" as const) };
  }

  const usdaFood = await getUsdaFoodDetails(id);
  if (usdaFood) {
    return { ...usdaFood, multiplier, source: item?.source ?? ("food" as const) };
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

const buildMealFoods = async (foods: FoodToInsert[]) =>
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
  if (!Object.values(MealTime).includes(mealTime as MealTime)) {
    throw new Error(`Invalid meal time: ${mealTime}`);
  }
  if (!foods.length) {
    throw new Error("Select at least one food before saving a meal.");
  }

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

  const finalizedMealFoods = mealFoods.map((item) => ({
    ...item,
    source: normalizeMealItemSource(
      item as Partial<MealFood> & Record<string, unknown>,
      { mealTime },
    ),
  })) as MealFood[];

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

  if (mealTime !== MealTime.Supplements) {
    const newHistoryEntries: FoodLogHistoryEntry[] = finalizedMealFoods
      .filter(
        (item) =>
          !isSupplementFoodEntry(
            item as Partial<MealFood> & Record<string, unknown>,
            { mealTime },
          ),
      )
      .map((item) => {
        const typedItem = item as MealFood & Partial<LocalFoodDetails>;
        const displayName = typedItem.name ?? typedItem.foodName;
        const nameEn = typedItem.name_en ?? displayName;
        const nameAr = typedItem.name_ar ?? displayName;
        return {
          foodId: typedItem.id,
          name: displayName,
          name_en: nameEn,
          name_ar: nameAr,
          energy: typedItem.energy,
          protein: typedItem.protein,
          carbohydrate: typedItem.carbohydrate,
          fat: typedItem.fat ?? typedItem.total_fat,
          image: typedItem.image ?? "",
          categoryId: typedItem.category_id ?? typedItem.wweia_category_number,
          timestamp: consumedAtIso,
          day: mealDay,
          mealOrder,
          mealTime,
        };
      });
    if (newHistoryEntries.length > 0) {
      writeFoodLogHistory([...existingHistory, ...newHistoryEntries]);
    }
  }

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

export type { LoggedMealItemRef };

export const updateLoggedMealItemQuantity = async ({
  ref,
  multiplier,
}: {
  ref: LoggedMealItemRef;
  multiplier: number;
}) => {
  const meals = readMeals();
  const nextMeals = applyUpdateMealItemQuantity(meals, ref, multiplier);
  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
};

export const moveLoggedMealItemType = async ({
  ref,
  targetMealTime,
}: {
  ref: LoggedMealItemRef;
  targetMealTime: MealTime;
}) => {
  const meals = readMeals();
  const nextMeals = applyMoveMealItemType(meals, ref, targetMealTime);
  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
};

export const deleteLoggedMealItem = async ({
  ref,
}: {
  ref: LoggedMealItemRef;
}) => {
  const meals = readMeals();
  const nextMeals = applyDeleteMealItem(meals, ref);
  Storage.setItem("MEALS", JSON.stringify(nextMeals));
  return { status: true };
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

export const fetchWater = async (date: string) => {
  const targetDay = dateKey(date);
  const dailyIntakes = readWaterIntakes().filter(
    (intake) => resolveRecordConsumedDay(intake) === targetDay,
  );
  return {
    date: targetDay,
    daily_intakes: dailyIntakes.map((intake) => {
      const effectiveIso = resolveRecordConsumedAtIso(intake) ?? intake.createdAt;
      return {
        createdAt: new Date(intake.createdAt),
        consumedAt: effectiveIso,
        timezone: intake.timezone,
        utcOffsetMinutes: intake.utcOffsetMinutes,
        ml: intake.ml,
      };
    }),
    daily_total: dailyIntakes.reduce((total, intake) => total + intake.ml, 0),
  };
};

export const addWater = async ({
  amount,
  date,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: {
  amount: number;
  date?: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
}) => {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Water amount must be greater than zero.");
  }
  const normalized = normalizeConsumedAtPayload(
    consumedAt ?? date ?? new Date(),
    { timezone, utcOffsetMinutes },
  );
  const intakes = readWaterIntakes();
  intakes.push({
    createdAt: new Date().toISOString(),
    consumedAt: normalized.consumedAt,
    timezone: normalized.timezone,
    utcOffsetMinutes: normalized.utcOffsetMinutes,
    day: normalized.day,
    ml: amount,
  });
  Storage.setItem("WATER_INTAKES", JSON.stringify(intakes));
  return fetchWater(normalized.day);
};

/* ---------- الملخص الغذائي اليومي ---------- */

const mealDateOf = (meal: StoredMeal) => resolveRecordConsumedDay(meal);

const filterMealsInRange = (
  meals: StoredMeal[],
  start: string,
  end: string,
): StoredMeal[] =>
  meals.filter((meal) => {
    const mealDate = mealDateOf(meal);
    return mealDate >= start && mealDate <= end;
  });

const aggregateMealIntoSummary = (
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

export const fetchAiRecommendation = async (
  date: string,
  options?: {
    now?: Date | null;
    timezone?: string | null;
    timeVerified?: boolean;
    language?: string;
    surfaceScope?: import("@/src/utils/aiRecommendations").SurfaceConsumerScope;
    referenceLookup?: import("@/src/utils/aiRecommendations").FoodReferenceLookupProvider;
  },
): Promise<AIRecommendation> => {
  const effectiveNow =
    options && "now" in options ? options.now : new Date();
  const targetDate =
    date && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : effectiveNow instanceof Date && !Number.isNaN(effectiveNow.getTime())
        ? formatLocalDateKey(effectiveNow)
        : formatLocalDateKey(new Date());

  const {
    useNutritionSystemStore,
    readAppUsageSignalsFromStorage,
  } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/src/store/nutritionSystemStore") as typeof import("@/src/store/nutritionSystemStore");

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const i18nModule = require("@/src/i18n") as typeof import("@/src/i18n");
  const i18n = i18nModule.default;

  const storeState = useNutritionSystemStore.getState();
  const [meals, water] = await Promise.all([
    fetchMeals({ startDate: targetDate, endDate: targetDate }),
    fetchWater(targetDate),
  ]);

  const appSignals = readAppUsageSignalsFromStorage();
  const micronutrientAnalysis = analyzeMicronutrients({
    state: storeState.state,
    isoDate: targetDate,
    appSignals: {
      ...appSignals,
      todayWaterMl: water.daily_total,
    },
    evaluationMode: "selected_day_only",
  });

  const foodHistory = getEffectiveFoodLogHistory(
    readMeals() as unknown as Parameters<typeof getEffectiveFoodLogHistory>[0],
  );

  const language = options?.language ?? i18n.language ?? "en";
  let resolvedTimezone: string | null | undefined;
  if (options && "timezone" in options) {
    resolvedTimezone = options.timezone;
  } else {
    try {
      resolvedTimezone =
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
          : null;
    } catch {
      resolvedTimezone = null;
    }
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nutritionSystemMod = require("@/src/utils/nutritionSystem") as typeof import("@/src/utils/nutritionSystem");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const routingStoreMod = require("@/src/screens/addMeal/mealRoutingStore") as typeof import("@/src/screens/addMeal/mealRoutingStore");
    const routingPrefs = routingStoreMod.loadAddMealRoutingPreferences();
    const todayDateKey = formatLocalDateKey(
      effectiveNow instanceof Date && !Number.isNaN(effectiveNow.getTime())
        ? effectiveNow
        : new Date(),
    );
    const activeTargets = nutritionSystemMod.resolveActiveDailyTargets(
      storeState.state,
      storeState.plan,
      targetDate,
    );
    const mainSlots = nutritionSystemMod.resolveConfiguredMainMealSlots(
      storeState.state.profile.mealsPerDay,
      storeState.state.profile.mainMealOrder,
    );
    const liveSlots = nutritionSystemMod.normalizeLiveSlots([
      ...mainSlots,
      "snack",
      ...(storeState.state.profile.showWorkoutMeals
        ? ["pre_workout", "post_workout"]
        : []),
      ...(storeState.state.profile.showDrinkShortcut !== false ? ["drink"] : []),
    ]);
    const liveSnapshot = nutritionSystemMod.buildLiveMealSnapshot({
      date: targetDate,
      todayDate: todayDateKey,
      dailyGoalKcal: activeTargets.targetCalories,
      liveSlots,
      mealsBySlot: meals,
      preferences: routingPrefs,
      waterMl: water.daily_total,
      waterTargetMl: activeTargets.hydrationTargetMl,
      dailyLogs: appSignals.dailyLogs,
      isDraft: false,
      generatedAt:
        effectiveNow instanceof Date && !Number.isNaN(effectiveNow.getTime())
          ? effectiveNow.toISOString()
          : undefined,
    });
    const liveMealContext = nutritionSystemMod.buildAdvisorContextFromSnapshot(
      liveSnapshot,
      {
        now: effectiveNow,
        postSaveMovesCount: routingStoreMod.getPostSaveMovesCount(),
      },
    );

    const structured = generateStructuredAIRecommendation(
      {
        date: targetDate,
        now: effectiveNow,
        timezone: resolvedTimezone,
        timeVerified: options?.timeVerified,
        surfaceScope: options?.surfaceScope ?? "primary_advisor",
        meals,
        waterMl: water.daily_total,
        waterEntriesCount: water.daily_intakes.length,
        foodHistory,
        nutritionState: storeState.state,
        nutritionPlan: storeState.plan,
        micronutrientAnalysis,
        dailyLogs: appSignals.dailyLogs,
        referenceLookup: options?.referenceLookup,
        liveMealContext,
      },
      language,
    );

    const fixedT = i18n.getFixedT ? i18n.getFixedT(language) : i18n.t.bind(i18n);

    return localizeAIRecommendation(
      structured,
      (key, params) => String(params ? fixedT(key, params) : fixedT(key)),
      language,
    );
  } catch {
    const loggedMealsCount = Object.values(meals ?? {}).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0,
    );
    return buildDeterministicAdvisorFallback({
      date: targetDate,
      loggedMealsCount,
      timeBindingApplied: false,
      timeBasis: "time_unverified",
      targetsConfigured: false,
      language,
      failureReason: "transient_generation_error",
    });
  }
};

/* ---------- البحث عن الطعام بالصورة (تفكيك foods) ---------- */

const parseSearchResponse = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Food analysis returned an invalid response.");
  }
};

const isValidSearchPayload = (payload: unknown): payload is { data: any[] } =>
  typeof payload === "object" &&
  payload !== null &&
  "data" in payload &&
  Array.isArray(payload.data);

const carbohydrateOf = (food: Record<string, unknown>): number =>
  (food.carbohydrate ?? food.carbonhydrate) as number;

const validateSearchFoodItem = (item: any): Food => {
  if (
    typeof item !== "object" ||
    item === null ||
    !("id" in item) ||
    !("name" in item)
  ) {
    throw new Error("Food analysis returned an invalid food item.");
  }

  const food = item as Record<string, unknown>;
  const carbohydrate = carbohydrateOf(food);

  if (
    typeof food.id !== "string" ||
    typeof food.name !== "string" ||
    typeof carbohydrate !== "number" ||
    typeof food.protein !== "number" ||
    typeof food.fat !== "number" ||
    typeof food.energy !== "number" ||
    typeof food.image !== "string"
  ) {
    throw new Error("Food analysis returned an incomplete food item.");
  }

  return {
    id: food.id as string,
    name: food.name as string,
    carbohydrate,
    protein: food.protein as number,
    fat: food.fat as number,
    energy: food.energy as number,
    image: food.image as string,
  } as Food;
};

const mapSearchFoodItems = (data: any[]): Food[] =>
  data.map(validateSearchFoodItem);

const assertCanUploadFoodImage = (image: string): void => {
  if (Platform.OS === "web") {
    throw new Error("Food photo analysis is available in the mobile app only.");
  }
  if (!image || image === "local-camera-preview") {
    throw new Error("A real photo is required for food analysis.");
  }
};

const uploadFoodImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  assertCanUploadFoodImage(image);

  const response = await new File(image).upload(SEARCH_FOOD_BY_IMAGE_API, {
    fieldName: "image",
    mimeType: "image/jpeg",
    uploadType: UploadType.MULTIPART,
    onProgress: ({ bytesSent, totalBytes }) => {
      if (totalBytes > 0) {
        onProgress(bytesSent / totalBytes);
      }
    },
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Food analysis failed (HTTP ${response.status}).`);
  }

  return response;
};

export const fetchSearchFoodByImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  const response = await uploadFoodImage(image, onProgress);

  const payload = parseSearchResponse(response.body);

  if (!isValidSearchPayload(payload)) {
    throw new Error("Food analysis returned no valid food results.");
  }

  const foods = mapSearchFoodItems(payload.data);

  onProgress(1);
  return { data: foods };
};
