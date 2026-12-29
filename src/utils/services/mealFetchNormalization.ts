import { findFood } from "@/src/mocks/foodCatalog";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import { loadAddonFoodCatalog } from "@/src/utils/addonManager/foodAddonAdapter";
import {
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import { normalizeMealItemSource } from "@/src/utils/nutritionSystem/supplementUtils";
import {
  getUsdaCategoryInfo,
  loadUsdaSearchIndex,
} from "@/src/utils/usdaDatabase";
import type { StoredMeal } from "./mealsService";

type UsdaSearchIndex = Awaited<ReturnType<typeof loadUsdaSearchIndex>> | null;
type AddonCatalog = Awaited<ReturnType<typeof loadAddonFoodCatalog>> | null;

export const createEmptyMealBuckets = (): Record<MealTime, MealFood[]> => ({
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
});

export const filterMealsByRange = ({
  meals,
  start,
  end,
}: {
  meals: StoredMeal[];
  start: string;
  end: string;
}): StoredMeal[] => {
  const filtered: StoredMeal[] = [];
  for (const meal of meals) {
    const mealDate = resolveRecordConsumedDay(meal);
    if (mealDate >= start && mealDate <= end) filtered.push(meal);
  }
  return filtered;
};

const isUsdaFoodMissingNames = ({ item }: { item: MealFood }): boolean => {
  if (typeof item?.id !== "string") return false;
  if (!item.id.startsWith("usda-")) return false;
  return !item.name_ar || !item.name_en;
};

const mealNeedsUsdaIndex = ({ meal }: { meal: StoredMeal }): boolean => {
  if (!Array.isArray(meal.food)) return false;
  return meal.food.some((item) => isUsdaFoodMissingNames({ item }));
};

const isAddonTaggedFood = ({
  raw,
}: {
  raw: MealFood & Record<string, unknown>;
}): boolean => {
  if (raw.food_source === "addon") return true;
  if (typeof raw.addon_id === "string") return true;
  return typeof raw.addonId === "string";
};

const isUnknownFoodId = ({ id }: { id: unknown }): boolean => {
  if (typeof id !== "string") return false;
  if (id.startsWith("local-")) return false;
  if (id.startsWith("usda-")) return false;
  return !id.startsWith("custom-");
};

const isAddonCandidateFood = ({ item }: { item: MealFood }): boolean => {
  const raw = item as MealFood & Record<string, unknown>;
  if (isAddonTaggedFood({ raw })) return true;
  return isUnknownFoodId({ id: item?.id });
};

const mealNeedsAddonCatalog = ({ meal }: { meal: StoredMeal }): boolean => {
  if (!Array.isArray(meal.food)) return false;
  return meal.food.some((item) => isAddonCandidateFood({ item }));
};

const loadOptionalResource = async <T,>({
  needs,
  loader,
}: {
  needs: boolean;
  loader: () => Promise<T>;
}): Promise<T | null> => {
  if (!needs) return null;
  try {
    return await loader();
  } catch {
    return null;
  }
};

export const loadFetchCatalogs = async ({
  matchingMeals,
}: {
  matchingMeals: StoredMeal[];
}): Promise<{ usdaSearchIndex: UsdaSearchIndex; addonCatalog: AddonCatalog }> => {
  const needsUsda = matchingMeals.some((meal) => mealNeedsUsdaIndex({ meal }));
  const needsAddon = matchingMeals.some((meal) =>
    mealNeedsAddonCatalog({ meal }),
  );
  const usdaSearchIndex = await loadOptionalResource({
    needs: needsUsda,
    loader: () => loadUsdaSearchIndex(),
  });
  const addonCatalog = await loadOptionalResource({
    needs: needsAddon,
    loader: () => loadAddonFoodCatalog(),
  });
  return { usdaSearchIndex, addonCatalog };
};

const pickNonEmptyList = <T,>({
  primary,
  fallback,
}: {
  primary: T[] | undefined;
  fallback: T[] | undefined;
}): T[] | undefined => {
  if (!Array.isArray(primary)) return fallback;
  if (primary.length === 0) return fallback;
  return primary;
};

const resolveMergedFoodBase = ({
  item,
  addonDetails,
}: {
  item: MealFood;
  addonDetails: MealFood | null;
}): MealFood => {
  if (!addonDetails) return item;
  return {
    ...addonDetails,
    ...item,
    additionalNutrients: pickNonEmptyList({
      primary: item.additionalNutrients,
      fallback: addonDetails.additionalNutrients,
    }),
    measurements: pickNonEmptyList({
      primary: item.measurements,
      fallback: addonDetails.measurements,
    }),
    aliases: pickNonEmptyList({
      primary: item.aliases,
      fallback: addonDetails.aliases,
    }),
  };
};

const isDefined = <T,>(value: T | null | undefined): value is T => {
  return value !== undefined && value !== null;
};

const firstDefined = <T,>(
  values: readonly (T | null | undefined)[],
): T | undefined => {
  for (const value of values) {
    if (isDefined(value)) return value;
  }
  return undefined;
};

const firstNonEmpty = (
  values: readonly (string | null | undefined)[],
): string | undefined => {
  for (const value of values) {
    if (value) return value;
  }
  return undefined;
};

const resolveReferencedCategoryId = ({
  usdaEntry,
  localCatalog,
}: {
  usdaEntry?: { categoryId?: number } | null;
  localCatalog?: { category_id?: number } | null;
}): number | undefined => {
  const usdaCategory = usdaEntry ? usdaEntry.categoryId : undefined;
  if (isDefined(usdaCategory)) return usdaCategory;
  if (!localCatalog) return undefined;
  return localCatalog.category_id;
};

const resolveAddonCategoryId = ({
  addonDetails,
}: {
  addonDetails?: { category_id?: number } | null;
}): number | undefined => {
  const addonCategory = addonDetails ? addonDetails.category_id : undefined;
  if (!addonCategory) return undefined;
  if (addonCategory <= 0) return undefined;
  return addonCategory;
};

const resolveFoodCategoryId = ({
  item,
  usdaEntry,
  localCatalog,
  addonDetails,
}: {
  item: MealFood;
  usdaEntry?: { categoryId?: number } | null;
  localCatalog?: { category_id?: number } | null;
  addonDetails?: { category_id?: number } | null;
}): number | undefined => {
  if (isDefined(item.category_id)) return item.category_id;
  if (item.wweia_category_number > 0) return item.wweia_category_number;
  const referencedCategory = resolveReferencedCategoryId({
    usdaEntry,
    localCatalog,
  });
  if (referencedCategory !== undefined) return referencedCategory;
  return resolveAddonCategoryId({ addonDetails });
};

const resolveEnglishFoodName = ({
  item,
  localCatalog,
  addonDetails,
  usdaEntry,
}: {
  item: MealFood;
  localCatalog?: { name_en?: string } | null;
  addonDetails?: { name_en?: string } | null;
  usdaEntry?: { name_en?: string } | null;
}): string | undefined => {
  const resolvedName = firstDefined([
    item.name_en,
    localCatalog?.name_en,
    addonDetails?.name_en,
    usdaEntry?.name_en,
  ]);
  if (resolvedName !== undefined) return resolvedName;
  if (isDefined(item.name)) return item.name;
  return item.foodName;
};

const resolveArabicFoodName = ({
  item,
  localCatalog,
  addonDetails,
  usdaEntry,
}: {
  item: MealFood;
  localCatalog?: { name_ar?: string } | null;
  addonDetails?: { name_ar?: string } | null;
  usdaEntry?: { name_ar?: string | null } | null;
}): string | undefined => {
  return firstDefined([
    item.name_ar,
    localCatalog?.name_ar,
    addonDetails?.name_ar,
    usdaEntry?.name_ar,
  ]);
};

const resolveFoodCategoryDescription = ({
  item,
  catInfo,
  localCatalog,
  addonDetails,
}: {
  item: MealFood;
  catInfo?: { name_en?: string } | null;
  localCatalog?: { category_description?: string } | null;
  addonDetails?: { category_description?: string } | null;
}): string => {
  return (
    firstNonEmpty([
      item.category_description,
      catInfo?.name_en,
      localCatalog?.category_description,
      addonDetails?.category_description,
    ]) ?? ""
  );
};

const resolveFoodCategoryAr = ({
  item,
  catInfo,
  localCatalog,
  addonDetails,
}: {
  item: MealFood;
  catInfo?: { name_ar?: string } | null;
  localCatalog?: { category_ar?: string } | null;
  addonDetails?: { category_ar?: string } | null;
}): string | undefined => {
  return firstDefined([
    item.category_ar,
    catInfo?.name_ar,
    localCatalog?.category_ar,
    addonDetails?.category_ar,
  ]);
};

const resolveMainFoodDescriptionAr = ({
  item,
  localCatalog,
  addonDetails,
}: {
  item: MealFood;
  localCatalog?: { main_food_description_ar?: string } | null;
  addonDetails?: { main_food_description_ar?: string } | null;
}): string | undefined => {
  return firstDefined([
    item.main_food_description_ar,
    localCatalog?.main_food_description_ar,
    addonDetails?.main_food_description_ar,
  ]);
};

interface NormalizeMealFoodParams {
  meal: StoredMeal;
  item: MealFood;
  foodIndex: number;
  loggedDay: string;
  effectiveConsumedAt: string | undefined;
  usdaSearchIndex: UsdaSearchIndex;
  addonCatalog: AddonCatalog;
}

const buildFoodProvenance = ({
  meal,
  foodIndex,
  loggedDay,
  effectiveConsumedAt,
}: {
  meal: StoredMeal;
  foodIndex: number;
  loggedDay: string;
  effectiveConsumedAt: string | undefined;
}) => ({
  storedMealId: meal.id,
  storedFoodIndex: foodIndex,
  loggedDay,
  loggedAt: effectiveConsumedAt,
  consumedAt: effectiveConsumedAt,
  timezone: meal.timezone,
  utcOffsetMinutes: meal.utcOffsetMinutes,
});

const resolveFoodLookups = ({
  item,
  usdaSearchIndex,
  addonCatalog,
}: {
  item: MealFood;
  usdaSearchIndex: UsdaSearchIndex;
  addonCatalog: AddonCatalog;
}) => {
  const hasStringId = typeof item.id === "string";
  return {
    localCatalog: hasStringId ? findFood(item.id) : undefined,
    usdaEntry: hasStringId
      ? usdaSearchIndex?.idToEntry.get(item.id)?.raw
      : undefined,
    addonDetails: hasStringId
      ? (addonCatalog?.byId.get(item.id)?.details ?? null)
      : null,
  };
};

const resolveCategoryInfo = ({
  catId,
}: {
  catId: number | undefined;
}) => {
  if (typeof catId !== "number") return undefined;
  if (catId <= 0) return undefined;
  return getUsdaCategoryInfo(catId, "en");
};

const resolveNormalizedFoodMetadata = ({
  item,
  lookups,
  catId,
  catInfo,
}: {
  item: MealFood;
  lookups: ReturnType<typeof resolveFoodLookups>;
  catId: number | undefined;
  catInfo: ReturnType<typeof resolveCategoryInfo>;
}): Partial<MealFood> => ({
  name_en: resolveEnglishFoodName({
    item,
    localCatalog: lookups.localCatalog,
    addonDetails: lookups.addonDetails,
    usdaEntry: lookups.usdaEntry,
  }),
  name_ar: resolveArabicFoodName({
    item,
    localCatalog: lookups.localCatalog,
    addonDetails: lookups.addonDetails,
    usdaEntry: lookups.usdaEntry,
  }),
  category_id: item.category_id ?? catId,
  category_description: resolveFoodCategoryDescription({
    item,
    catInfo,
    localCatalog: lookups.localCatalog,
    addonDetails: lookups.addonDetails,
  }),
  category_ar: resolveFoodCategoryAr({
    item,
    catInfo,
    localCatalog: lookups.localCatalog,
    addonDetails: lookups.addonDetails,
  }),
  main_food_description_ar: resolveMainFoodDescriptionAr({
    item,
    localCatalog: lookups.localCatalog,
    addonDetails: lookups.addonDetails,
  }),
});

const buildNormalizedMealFood = ({
  meal,
  item,
  foodIndex,
  loggedDay,
  effectiveConsumedAt,
  usdaSearchIndex,
  addonCatalog,
}: NormalizeMealFoodParams): MealFood => {
  const provenance = buildFoodProvenance({
    meal,
    foodIndex,
    loggedDay,
    effectiveConsumedAt,
  });
  const source = normalizeMealItemSource(
    item as Partial<MealFood> & Record<string, unknown>,
    meal,
  );
  if (source === "supplement") {
    return { ...item, ...provenance, source };
  }
  const lookups = resolveFoodLookups({
    item,
    usdaSearchIndex,
    addonCatalog,
  });
  const catId = resolveFoodCategoryId({ item, ...lookups });
  const catInfo = resolveCategoryInfo({ catId });
  const mergedBase = resolveMergedFoodBase({
    item,
    addonDetails: lookups.addonDetails,
  });
  const metadata = resolveNormalizedFoodMetadata({
    item,
    lookups,
    catId,
    catInfo,
  });
  return { ...mergedBase, ...provenance, source, ...metadata };
};

export const normalizeMealIntoBuckets = ({
  meal,
  mealsByTime,
  usdaSearchIndex,
  addonCatalog,
}: {
  meal: StoredMeal;
  mealsByTime: Record<MealTime, MealFood[]>;
  usdaSearchIndex: UsdaSearchIndex;
  addonCatalog: AddonCatalog;
}): void => {
  const targetBucket = mealsByTime[meal.mealTime];
  if (!targetBucket || !Array.isArray(meal.food)) return;
  const loggedDay = resolveRecordConsumedDay(meal);
  const effectiveConsumedAt = resolveRecordConsumedAtIso(meal);
  const normalizedFoods = meal.food.map((item, foodIndex) =>
    buildNormalizedMealFood({
      meal,
      item,
      foodIndex,
      loggedDay,
      effectiveConsumedAt,
      usdaSearchIndex,
      addonCatalog,
    }),
  );
  targetBucket.push(...normalizedFoods);
};

