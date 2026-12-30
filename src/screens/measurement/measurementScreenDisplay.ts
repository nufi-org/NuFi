import type { Href } from "expo-router";
import type { NormalizedConsumedAt } from "@/src/utils/consumedAt";
import type { InsertMealVariables } from "@/src/query/hooks/useInsertMeal";
import type { FoodDetailsType } from "@/src/query/hooks/useFoodDetails";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";
import { resolveCategoryIconName, type IoniconName } from "./constants";

const HOME_ROUTE = "/(auth)/(tabs)/(home)";

export const resolveHomeRoute = (): Href => HOME_ROUTE;

export const buildInsertMealVariables = (
  foodId: string,
  mealTime: string,
  multiplier: number,
  timestampPayload: NormalizedConsumedAt,
): InsertMealVariables => ({
  foods: [{ id: foodId, multiplier }],
  mealTime,
  date: timestampPayload.date,
  consumedAt: timestampPayload.consumedAt,
  timezone: timestampPayload.timezone,
  utcOffsetMinutes: timestampPayload.utcOffsetMinutes,
});

export type HandWidgetFood = {
  id: string;
  fdcId: number | null;
  categoryId: number;
  nameEn: string;
  nameAr: string;
  source?: "foundation" | "fndds" | "sr_legacy" | "addon";
};

const resolveNumericId = (foodKey: string): number | null => {
  if (!foodKey.startsWith("usda-")) return null;
  const numericId = Number(foodKey.slice(5));
  return Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null;
};

const ALLOWED_FOOD_SOURCES = new Set<string>([
  "foundation",
  "fndds",
  "sr_legacy",
  "addon",
]);

const resolveFoodSource = (
  source: string | undefined,
): HandWidgetFood["source"] => {
  return source && ALLOWED_FOOD_SOURCES.has(source)
    ? (source as HandWidgetFood["source"])
    : undefined;
};

export const buildHandWidgetFood = (
  foodKey: string,
  foodDetails: FoodDetailsType | undefined,
): HandWidgetFood | null => {
  if (!foodDetails) return null;
  return {
    id: foodKey,
    fdcId: resolveNumericId(foodKey),
    categoryId: foodDetails.category_id ?? foodDetails.wweia_category_number ?? 0,
    nameEn: foodDetails.name_en || foodDetails.name || foodDetails.foodName || "",
    nameAr: foodDetails.name_ar || "",
    source: resolveFoodSource(foodDetails.food_source),
  };
};

const firstNonEmpty = (...values: (string | undefined)[]): string => {
  for (const value of values) {
    if (value) return value;
  }
  return "";
};

const resolveDisplayName = (
  foodDetails: FoodDetailsType | undefined,
  isArabic: boolean,
): string => {
  if (!foodDetails) return "";
  const localized = isArabic ? foodDetails.name_ar : foodDetails.name_en;
  return firstNonEmpty(localized, foodDetails.name, foodDetails.foodName);
};

const resolveCategoryTitle = (
  foodDetails: FoodDetailsType | undefined,
  categoryName: string | undefined,
  isArabic: boolean,
): string => {
  if (!foodDetails) return categoryName ?? "";
  const localized = isArabic ? foodDetails.category_ar : foodDetails.category_description;
  const secondary = isArabic ? foodDetails.category_description : foodDetails.category_ar;
  return firstNonEmpty(localized, categoryName, secondary);
};

export const resolveMeasurementDisplayMeta = (params: {
  foodKey: string;
  foodDetails: FoodDetailsType | undefined;
  isArabic: boolean;
  language: string;
}) => {
  const { foodKey, foodDetails, isArabic, language } = params;
  const categoryInfo = getUsdaCategoryInfo(
    foodDetails?.category_id ?? foodDetails?.wweia_category_number,
    language,
  );
  return {
    displayName: resolveDisplayName(foodDetails, isArabic),
    categoryIconName: resolveCategoryIconName(categoryInfo.icon) as IoniconName,
    categoryTitle: resolveCategoryTitle(foodDetails, categoryInfo.name, isArabic),
    handWidgetFood: buildHandWidgetFood(foodKey, foodDetails),
  };
};
