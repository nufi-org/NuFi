import type { TFunction } from "i18next";
import {
  findGenericSupplementById,
  findGenericSupplementByNutrientId,
} from "@/src/data/genericSupplements";
import { findFood } from "@/src/mocks/foodCatalog";
import {
  getAddonFoodCategoryMeta,
  getCachedAddonFoodDetails,
} from "@/src/utils/addonManager/foodAddonAdapter";
import type { SupplementEntryMeta } from "@/src/screens/home/types";
import {
  getCachedUsdaSearchEntry,
  getUsdaCategoriesMap,
  getUsdaCategoryInfo,
  isArabicLanguage,
} from "./usdaDatabase";

export type LocalizableMealFood = {
  id?: string;
  foodName?: string;
  name?: string;
  name_en?: string;
  name_ar?: string;
  energy?: number;
  multiplier?: number;
  category_id?: number;
  wweia_category_number?: number;
  category_description?: string;
  category_ar?: string;
  main_food_description?: string;
  main_food_description_ar?: string;
  source?: "food" | "supplement";
  supplementMeta?: SupplementEntryMeta;
};

export type TranslateFn =
  | TFunction
  | ((key: string, options?: Record<string, unknown>) => string);

export interface LocalizedMealFoodResult {
  isSupplement: boolean;
  multiplier: number;
  scaledCalories: number;
  title: string;
  category: string;
  mainDescription: string;
  mealsListDescription: string;
  rightBadgeText?: string;
}

const GENERIC_SUPPLEMENT_LITERAL = "NIH ODS Generic Supplement";
const CUSTOM_FOOD_CATEGORY_EN = "Custom food";
const CUSTOM_FOOD_CATEGORY_AR = "طعام مخصص";
const CUSTOM_FOOD_DESC_EN = "Custom food nutrition values per serving.";
const CUSTOM_FOOD_DESC_AR = "القيم الغذائية للطعام المخصص لكل حصة.";
const USDA_DESC_REGEX =
  /^Nutrition values per 100 g \(USDA #([^)]+)\)\.?$/i;

const roundTwo = (value: number): number =>
  Math.round(value * 100) / 100;

export function resolveLocalizedMealFood(
  meal: LocalizableMealFood,
  {
    language,
    t,
  }: {
    language?: string;
    t: TranslateFn;
  },
): LocalizedMealFoodResult {
  const isAr = isArabicLanguage(language);
  const multiplier =
    typeof meal.multiplier === "number" &&
    Number.isFinite(meal.multiplier) &&
    meal.multiplier > 0
      ? meal.multiplier
      : 1;
  const scaledCalories = Math.round((meal.energy || 0) * multiplier);
  const meta = meal.supplementMeta;
  const isSupplement = meal.source === "supplement" || Boolean(meta);

  if (isSupplement) {
    const catalogById = meta?.catalogId
      ? findGenericSupplementById(meta.catalogId)
      : undefined;
    const catalogByNutrient = meta?.nutrientId
      ? findGenericSupplementByNutrientId(meta.nutrientId)
      : undefined;

    let title = "";
    if (catalogById) {
      title = t(catalogById.nameKey);
    } else if (isAr) {
      title =
        meal.name_ar ||
        (catalogByNutrient && !meal.name_en && !meal.foodName
          ? t(catalogByNutrient.nameKey)
          : "") ||
        meal.name ||
        meal.foodName ||
        meal.name_en ||
        "";
    } else {
      title =
        meal.name_en ||
        (catalogByNutrient && !meal.name_ar && !meal.foodName
          ? t(catalogByNutrient.nameKey)
          : "") ||
        meal.foodName ||
        meal.name ||
        meal.name_ar ||
        "";
    }

    const rawCategory = isAr
      ? meal.category_ar || meal.category_description || ""
      : meal.category_description || meal.category_ar || "";

    const resolvedRawForm =
      meta?.formLabel && meta.formLabel !== GENERIC_SUPPLEMENT_LITERAL
        ? meta.formLabel
        : rawCategory && rawCategory !== GENERIC_SUPPLEMENT_LITERAL
          ? rawCategory
          : t("supplements.ui.genericSupplementFallback");

    const category = meta?.formId
      ? t(`supplements.forms.${meta.formId}`, {
          defaultValue: resolvedRawForm,
        })
      : resolvedRawForm;

    const unitLabel = meta ? t(`supplements.units.${meta.enteredUnit}`) : "";
    const scaledEnteredDose = meta
      ? roundTwo(meta.enteredDose * multiplier)
      : 0;
    const scaledCanonicalDose = meta
      ? roundTwo(meta.canonicalDose * multiplier)
      : 0;

    const mainDescription = meta
      ? t("supplements.ui.convertedPreview", {
          amount: scaledCanonicalDose,
          unit: t(`supplements.units.${meta.canonicalUnit}`),
        })
      : (isAr
          ? meal.main_food_description_ar || meal.main_food_description
          : meal.main_food_description || meal.main_food_description_ar) || "";

    const mealsListDescription = meta
      ? t("Meals.SUPPLEMENT_DOSE_LINE", {
          dose: scaledEnteredDose,
          unit: unitLabel,
          form: category,
        })
      : category;

    const rightBadgeText = meta
      ? `${scaledEnteredDose} ${unitLabel}`
      : undefined;

    return {
      isSupplement: true,
      multiplier,
      scaledCalories,
      title,
      category,
      mainDescription,
      mealsListDescription,
      rightBadgeText,
    };
  }

  const localCatalog =
    typeof meal.id === "string" && meal.id ? findFood(meal.id) : undefined;
  const cachedUsda =
    typeof meal.id === "string" && meal.id.startsWith("usda-")
      ? getCachedUsdaSearchEntry(meal.id)
      : undefined;
  const cachedAddon =
    typeof meal.id === "string" && meal.id
      ? getCachedAddonFoodDetails(meal.id)
      : null;

  const isCustomFood =
    (typeof meal.id === "string" && meal.id.startsWith("custom-")) ||
    meal.category_description === CUSTOM_FOOD_CATEGORY_EN ||
    meal.category_description === CUSTOM_FOOD_CATEGORY_AR;

  const categoriesMap = getUsdaCategoriesMap();
  const pickValidCatId = (
    ...candidates: (number | undefined)[]
  ): number | undefined =>
    candidates.find(
      (id) =>
        typeof id === "number" &&
        id > 0 &&
        (Boolean(categoriesMap[String(id)]) ||
          Boolean(getAddonFoodCategoryMeta(id))),
    );

  const rawCatId = pickValidCatId(
    meal.category_id,
    meal.wweia_category_number,
    cachedUsda?.categoryId,
    localCatalog?.category_id,
    cachedAddon?.category_id,
  );

  const usdaCategory =
    typeof rawCatId === "number" && rawCatId > 0
      ? getUsdaCategoryInfo(rawCatId, language)
      : undefined;

  const title = isAr
    ? meal.name_ar ||
      localCatalog?.name_ar ||
      cachedAddon?.name_ar ||
      cachedUsda?.name_ar ||
      meal.name ||
      meal.foodName ||
      meal.name_en ||
      ""
    : meal.name_en ||
      localCatalog?.name_en ||
      cachedAddon?.name_en ||
      cachedUsda?.name_en ||
      meal.foodName ||
      meal.name ||
      meal.name_ar ||
      "";

  const category = isCustomFood
    ? t("foods.customFoodCategory")
    : isAr
      ? meal.category_ar ||
        localCatalog?.category_ar ||
        cachedAddon?.category_ar ||
        usdaCategory?.name_ar ||
        meal.category_description ||
        t("foods.title")
      : meal.category_description ||
        localCatalog?.category_description ||
        cachedAddon?.category_description ||
        usdaCategory?.name_en ||
        meal.category_ar ||
        t("foods.title");

  const usdaDescMatch =
    typeof meal.main_food_description === "string"
      ? meal.main_food_description.match(USDA_DESC_REGEX)
      : null;

  const derivedArMainDesc = usdaDescMatch
    ? `القيم الغذائية لكل 100 غرام (رمز USDA: ${usdaDescMatch[1]}).`
    : undefined;

  const mainDescription = isCustomFood
    ? t("foods.customFoodDescription")
    : isAr
      ? meal.main_food_description_ar ||
        localCatalog?.main_food_description_ar ||
        cachedAddon?.main_food_description_ar ||
        derivedArMainDesc ||
        (meal.main_food_description &&
        meal.main_food_description !== CUSTOM_FOOD_DESC_EN
          ? meal.main_food_description
          : "") ||
        category
      : (meal.main_food_description &&
        meal.main_food_description !== CUSTOM_FOOD_DESC_AR
          ? meal.main_food_description
          : "") ||
        localCatalog?.main_food_description ||
        cachedAddon?.main_food_description ||
        meal.main_food_description_ar ||
        category;

  return {
    isSupplement: false,
    multiplier,
    scaledCalories,
    title,
    category,
    mainDescription,
    mealsListDescription: category,
    rightBadgeText: undefined,
  };
}
