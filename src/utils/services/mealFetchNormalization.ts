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
  if (item.category_id !== undefined && item.category_id !== null) {
    return item.category_id;
  }
  if (item.wweia_category_number > 0) return item.wweia_category_number;
  if (usdaEntry?.categoryId !== undefined && usdaEntry.categoryId !== null) {
    return usdaEntry.categoryId;
  }
  if (localCatalog?.category_id !== undefined && localCatalog.category_id !== null) {
    return localCatalog.category_id;
  }
  const addonCategory = addonDetails?.category_id;
  if (addonCategory && addonCategory > 0) return addonCategory;
  return undefined;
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
  if (item.name_en !== undefined && item.name_en !== null) return item.name_en;
  if (localCatalog?.name_en !== undefined && localCatalog.name_en !== null) {
    return localCatalog.name_en;
  }
  if (addonDetails?.name_en !== undefined && addonDetails.name_en !== null) {
    return addonDetails.name_en;
  }
  if (usdaEntry?.name_en !== undefined && usdaEntry.name_en !== null) {
    return usdaEntry.name_en;
  }
  if (item.name !== undefined && item.name !== null) return item.name;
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
  if (item.name_ar !== undefined && item.name_ar !== null) return item.name_ar;
  if (localCatalog?.name_ar !== undefined && localCatalog.name_ar !== null) {
    return localCatalog.name_ar;
  }
  if (addonDetails?.name_ar !== undefined && addonDetails.name_ar !== null) {
    return addonDetails.name_ar;
  }
  if (usdaEntry?.name_ar !== undefined && usdaEntry.name_ar !== null) {
    return usdaEntry.name_ar;
  }
  return undefined;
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
  if (item.category_description) return item.category_description;
  if (catInfo?.name_en) return catInfo.name_en;
  if (localCatalog?.category_description) {
    return localCatalog.category_description;
  }
  if (addonDetails?.category_description) {
    return addonDetails.category_description;
  }
  return "";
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
  if (item.category_ar !== undefined && item.category_ar !== null) {
    return item.category_ar;
  }
  if (catInfo?.name_ar !== undefined && catInfo.name_ar !== null) {
    return catInfo.name_ar;
  }
  if (localCatalog?.category_ar !== undefined && localCatalog.category_ar !== null) {
    return localCatalog.category_ar;
  }
  if (addonDetails?.category_ar !== undefined && addonDetails.category_ar !== null) {
    return addonDetails.category_ar;
  }
  return undefined;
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
  if (
    item.main_food_description_ar !== undefined &&
    item.main_food_description_ar !== null
  ) {
    return item.main_food_description_ar;
  }
  if (
    localCatalog?.main_food_description_ar !== undefined &&
    localCatalog.main_food_description_ar !== null
  ) {
    return localCatalog.main_food_description_ar;
  }
  if (
    addonDetails?.main_food_description_ar !== undefined &&
    addonDetails.main_food_description_ar !== null
  ) {
    return addonDetails.main_food_description_ar;
  }
  return undefined;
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

