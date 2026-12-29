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

const pickText = ({
  values,
  fallback = "",
}: {
  values: (string | undefined)[];
  fallback?: string;
}): string => {
  for (const value of values) {
    if (value) return value;
  }
  return fallback;
};

const resolveMultiplier = (meal: LocalizableMealFood): number => {
  if (typeof meal.multiplier !== "number") return 1;
  if (!Number.isFinite(meal.multiplier)) return 1;
  if (meal.multiplier <= 0) return 1;
  return meal.multiplier;
};

const resolveNutrientTitleFallback = ({
  catalogByNutrient,
  meal,
  isAr,
  t,
}: {
  catalogByNutrient: ReturnType<typeof findGenericSupplementByNutrientId>;
  meal: LocalizableMealFood;
  isAr: boolean;
  t: TranslateFn;
}): string => {
  if (!catalogByNutrient) return "";
  if (meal.foodName) return "";
  if (isAr) {
    if (meal.name_en) return "";
    return t(catalogByNutrient.nameKey);
  }
  if (meal.name_ar) return "";
  return t(catalogByNutrient.nameKey);
};

const resolveSupplementTitle = ({
  meal,
  isAr,
  catalogById,
  catalogByNutrient,
  t,
}: {
  meal: LocalizableMealFood;
  isAr: boolean;
  catalogById: ReturnType<typeof findGenericSupplementById>;
  catalogByNutrient: ReturnType<typeof findGenericSupplementByNutrientId>;
  t: TranslateFn;
}): string => {
  if (catalogById) return t(catalogById.nameKey);
  const nutrientFallback = resolveNutrientTitleFallback({
    catalogByNutrient,
    meal,
    isAr,
    t,
  });
  if (isAr) {
    return pickText({
      values: [
        meal.name_ar,
        nutrientFallback,
        meal.name,
        meal.foodName,
        meal.name_en,
      ],
    });
  }
  return pickText({
    values: [
      meal.name_en,
      nutrientFallback,
      meal.foodName,
      meal.name,
      meal.name_ar,
    ],
  });
};

const resolveSupplementRawCategory = ({
  meal,
  isAr,
}: {
  meal: LocalizableMealFood;
  isAr: boolean;
}): string => {
  if (isAr) {
    return pickText({ values: [meal.category_ar, meal.category_description] });
  }
  return pickText({ values: [meal.category_description, meal.category_ar] });
};

const resolveSupplementFormInput = ({
  meta,
  rawCategory,
}: {
  meta: LocalizableMealFood["supplementMeta"];
  rawCategory: string;
}): string | undefined => {
  const formLabel = meta?.formLabel;
  if (formLabel && formLabel !== GENERIC_SUPPLEMENT_LITERAL) {
    return formLabel;
  }
  if (!rawCategory) return undefined;
  if (rawCategory === GENERIC_SUPPLEMENT_LITERAL) return undefined;
  return rawCategory;
};

const resolveSupplementCategory = ({
  meal,
  meta,
  isAr,
  t,
}: {
  meal: LocalizableMealFood;
  meta: LocalizableMealFood["supplementMeta"];
  isAr: boolean;
  t: TranslateFn;
}): string => {
  const rawCategory = resolveSupplementRawCategory({ meal, isAr });
  const customForm = resolveSupplementFormInput({ meta, rawCategory });
  const resolvedRawForm =
    customForm ?? t("supplements.ui.genericSupplementFallback");
  if (!meta?.formId) return resolvedRawForm;
  return t(`supplements.forms.${meta.formId}`, {
    defaultValue: resolvedRawForm,
  });
};
const resolveSupplementMainDescription = ({
  meal,
  meta,
  isAr,
  canonicalDose,
  t,
}: {
  meal: LocalizableMealFood;
  meta: LocalizableMealFood["supplementMeta"];
  isAr: boolean;
  canonicalDose: number;
  t: TranslateFn;
}): string => {
  if (meta) {
    return t("supplements.ui.convertedPreview", {
      amount: canonicalDose,
      unit: t(`supplements.units.${meta.canonicalUnit}`),
    });
  }
  if (isAr) {
    return pickText({
      values: [
        meal.main_food_description_ar,
        meal.main_food_description,
      ],
    });
  }
  return pickText({
    values: [
      meal.main_food_description,
      meal.main_food_description_ar,
    ],
  });
};

const resolveSupplementDoses = ({
  meta,
  multiplier,
  t,
}: {
  meta: LocalizableMealFood["supplementMeta"];
  multiplier: number;
  t: TranslateFn;
}): { enteredDose: number; canonicalDose: number; unitLabel: string } => {
  if (!meta) {
    return { enteredDose: 0, canonicalDose: 0, unitLabel: "" };
  }
  return {
    enteredDose: roundTwo(meta.enteredDose * multiplier),
    canonicalDose: roundTwo(meta.canonicalDose * multiplier),
    unitLabel: t(`supplements.units.${meta.enteredUnit}`),
  };
};

const resolveSupplementListDescription = ({
  meta,
  category,
  doses,
  t,
}: {
  meta: LocalizableMealFood["supplementMeta"];
  category: string;
  doses: { enteredDose: number; unitLabel: string };
  t: TranslateFn;
}): string => {
  if (!meta) return category;
  return t("Meals.SUPPLEMENT_DOSE_LINE", {
    dose: doses.enteredDose,
    unit: doses.unitLabel,
    form: category,
  });
};

const resolveSupplementResult = ({
  meal,
  meta,
  isAr,
  multiplier,
  scaledCalories,
  t,
}: {
  meal: LocalizableMealFood;
  meta: LocalizableMealFood["supplementMeta"];
  isAr: boolean;
  multiplier: number;
  scaledCalories: number;
  t: TranslateFn;
}): LocalizedMealFoodResult => {
  const safeMeta: NonNullable<LocalizableMealFood["supplementMeta"]> | null =
    meta ?? null;
  const catalogById = safeMeta?.catalogId
    ? findGenericSupplementById(safeMeta.catalogId)
    : undefined;
  const catalogByNutrient = safeMeta?.nutrientId
    ? findGenericSupplementByNutrientId(safeMeta.nutrientId)
    : undefined;
  const title = resolveSupplementTitle({
    meal,
    isAr,
    catalogById,
    catalogByNutrient,
    t,
  });
  const category = resolveSupplementCategory({ meal, meta, isAr, t });
  const doses = resolveSupplementDoses({ meta, multiplier, t });
  const mainDescription = resolveSupplementMainDescription({
    meal,
    meta,
    isAr,
    canonicalDose: doses.canonicalDose,
    t,
  });
  const mealsListDescription = resolveSupplementListDescription({
    meta,
    category,
    doses,
    t,
  });
  const rightBadgeText = meta
    ? `${doses.enteredDose} ${doses.unitLabel}`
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
};

const resolveCatalogCandidates = ({
  meal,
}: {
  meal: LocalizableMealFood;
}) => {
  const hasId = typeof meal.id === "string" && meal.id.length > 0;
  return {
    localCatalog: hasId ? findFood(meal.id as string) : undefined,
    cachedUsda:
      hasId && (meal.id as string).startsWith("usda-")
        ? getCachedUsdaSearchEntry(meal.id as string)
        : undefined,
    cachedAddon: hasId ? getCachedAddonFoodDetails(meal.id as string) : null,
  };
};

const isCustomFoodRecord = ({
  meal,
}: {
  meal: LocalizableMealFood;
}): boolean => {
  if (typeof meal.id === "string" && meal.id.startsWith("custom-")) {
    return true;
  }
  if (meal.category_description === CUSTOM_FOOD_CATEGORY_EN) return true;
  return meal.category_description === CUSTOM_FOOD_CATEGORY_AR;
};

const resolveValidCategoryCandidate = ({
  id,
  categoriesMap,
}: {
  id: number | undefined;
  categoriesMap: ReturnType<typeof getUsdaCategoriesMap>;
}): number | undefined => {
  if (typeof id !== "number") return undefined;
  if (id <= 0) return undefined;
  if (categoriesMap[String(id)]) return id;
  if (getAddonFoodCategoryMeta(id)) return id;
  return undefined;
};

const pickValidCategoryId = ({
  candidates,
  categoriesMap,
}: {
  candidates: (number | undefined)[];
  categoriesMap: ReturnType<typeof getUsdaCategoriesMap>;
}): number | undefined => {
  for (const id of candidates) {
    const validId = resolveValidCategoryCandidate({ id, categoriesMap });
    if (validId !== undefined) return validId;
  }
  return undefined;
};

type LocalCatalogFood = Partial<NonNullable<ReturnType<typeof findFood>>>;
type CachedAddonFood = Partial<NonNullable<ReturnType<typeof getCachedAddonFoodDetails>>>;
type CachedUsdaFood = Partial<NonNullable<ReturnType<typeof getCachedUsdaSearchEntry>>>;
type UsdaCategory = Partial<NonNullable<ReturnType<typeof getUsdaCategoryInfo>>>;

const resolveFoodTitle = ({
  meal,
  isAr,
  localCatalog,
  cachedAddon,
  cachedUsda,
}: {
  meal: LocalizableMealFood;
  isAr: boolean;
  localCatalog: ReturnType<typeof findFood>;
  cachedAddon: ReturnType<typeof getCachedAddonFoodDetails>;
  cachedUsda: ReturnType<typeof getCachedUsdaSearchEntry>;
}): string => {
  const local: LocalCatalogFood = localCatalog ?? {};
  const addon: CachedAddonFood = cachedAddon ?? {};
  const usda: CachedUsdaFood = cachedUsda ?? {};
  if (isAr) {
    return pickText({
      values: [
        meal.name_ar,
        local.name_ar,
        addon.name_ar,
        usda.name_ar,
        meal.name,
        meal.foodName,
        meal.name_en,
      ],
    });
  }
  return pickText({
    values: [
      meal.name_en,
      local.name_en,
      addon.name_en,
      usda.name_en,
      meal.foodName,
      meal.name,
      meal.name_ar,
    ],
  });
};

const resolveFoodCategory = ({
  isCustomFood,
  isAr,
  meal,
  localCatalog,
  cachedAddon,
  usdaCategory,
  t,
}: {
  isCustomFood: boolean;
  isAr: boolean;
  meal: LocalizableMealFood;
  localCatalog: ReturnType<typeof findFood>;
  cachedAddon: ReturnType<typeof getCachedAddonFoodDetails>;
  usdaCategory: ReturnType<typeof getUsdaCategoryInfo> | undefined;
  t: TranslateFn;
}): string => {
  if (isCustomFood) return t("foods.customFoodCategory");
  const local: LocalCatalogFood = localCatalog ?? {};
  const addon: CachedAddonFood = cachedAddon ?? {};
  const usda: UsdaCategory = usdaCategory ?? {};
  const fallback = t("foods.title");
  if (isAr) {
    return pickText({
      values: [
        meal.category_ar,
        local.category_ar,
        addon.category_ar,
        usda.name_ar,
        meal.category_description,
      ],
      fallback,
    });
  }
  return pickText({
    values: [
      meal.category_description,
      local.category_description,
      addon.category_description,
      usda.name_en,
      meal.category_ar,
    ],
    fallback,
  });
};

const resolveDerivedArabicMainDescription = ({
  meal,
}: {
  meal: LocalizableMealFood;
}): string | undefined => {
  if (typeof meal.main_food_description !== "string") return undefined;
  const match = meal.main_food_description.match(USDA_DESC_REGEX);
  if (!match) return undefined;
  return `القيم الغذائية لكل 100 غرام (رمز USDA: ${match[1]}).`;
};

const resolveArabicFoodDescription = ({
  meal,
  localCatalog,
  cachedAddon,
  derivedArMainDesc,
  category,
}: {
  meal: LocalizableMealFood;
  localCatalog: ReturnType<typeof findFood>;
  cachedAddon: ReturnType<typeof getCachedAddonFoodDetails>;
  derivedArMainDesc: string | undefined;
  category: string;
}): string => {
  const local: LocalCatalogFood = localCatalog ?? {};
  const addon: CachedAddonFood = cachedAddon ?? {};
  const usableMain = meal.main_food_description !== CUSTOM_FOOD_DESC_EN
    ? meal.main_food_description
    : "";
  return pickText({
    values: [
      meal.main_food_description_ar,
      local.main_food_description_ar,
      addon.main_food_description_ar,
      derivedArMainDesc,
      usableMain,
    ],
    fallback: category,
  });
};

const resolveEnglishFoodDescription = ({
  meal,
  localCatalog,
  cachedAddon,
  category,
}: {
  meal: LocalizableMealFood;
  localCatalog: ReturnType<typeof findFood>;
  cachedAddon: ReturnType<typeof getCachedAddonFoodDetails>;
  category: string;
}): string => {
  const local: LocalCatalogFood = localCatalog ?? {};
  const addon: CachedAddonFood = cachedAddon ?? {};
  const usableMain = meal.main_food_description !== CUSTOM_FOOD_DESC_AR
    ? meal.main_food_description
    : "";
  return pickText({
    values: [
      usableMain,
      local.main_food_description,
      addon.main_food_description,
      meal.main_food_description_ar,
    ],
    fallback: category,
  });
};

const resolveFoodMainDescription = ({
  meal,
  isCustomFood,
  isAr,
  localCatalog,
  cachedAddon,
  category,
  t,
}: {
  meal: LocalizableMealFood;
  isCustomFood: boolean;
  isAr: boolean;
  localCatalog: ReturnType<typeof findFood>;
  cachedAddon: ReturnType<typeof getCachedAddonFoodDetails>;
  category: string;
  t: TranslateFn;
}): string => {
  if (isCustomFood) return t("foods.customFoodDescription");
  if (isAr) {
    return resolveArabicFoodDescription({
      meal,
      localCatalog,
      cachedAddon,
      derivedArMainDesc: resolveDerivedArabicMainDescription({ meal }),
      category,
    });
  }
  return resolveEnglishFoodDescription({
    meal,
    localCatalog,
    cachedAddon,
    category,
  });
};

function resolveStandardMealPresentation(params: {
  meal: LocalizableMealFood;
  language?: string;
  isAr: boolean;
  t: TranslateFn;
}): { title: string; category: string; mainDescription: string } {
  const { meal, language, isAr, t } = params;
  const { localCatalog, cachedUsda, cachedAddon } = resolveCatalogCandidates({ meal });
  const isCustomFood = isCustomFoodRecord({ meal });
  const rawCatId = pickValidCategoryId({
    candidates: [
      meal.category_id,
      meal.wweia_category_number,
      cachedUsda?.categoryId,
      localCatalog?.category_id,
      cachedAddon?.category_id,
    ],
    categoriesMap: getUsdaCategoriesMap(),
  });
  const usdaCategory = rawCatId !== undefined ? getUsdaCategoryInfo(rawCatId, language) : undefined;
  const title = resolveFoodTitle({ meal, isAr, localCatalog, cachedAddon, cachedUsda });
  const category = resolveFoodCategory({
    isCustomFood,
    isAr,
    meal,
    localCatalog,
    cachedAddon,
    usdaCategory,
    t,
  });
  const mainDescription = resolveFoodMainDescription({
    meal,
    isCustomFood,
    isAr,
    localCatalog,
    cachedAddon,
    category,
    t,
  });
  return { title, category, mainDescription };
}

export function resolveLocalizedMealFood(
  meal: LocalizableMealFood,
  { language, t }: { language?: string; t: TranslateFn },
): LocalizedMealFoodResult {
  const isAr = isArabicLanguage(language);
  const multiplier = resolveMultiplier(meal);
  const scaledCalories = Math.round((meal.energy || 0) * multiplier);
  const meta = meal.supplementMeta;
  if (meal.source === "supplement" || Boolean(meta)) {
    return resolveSupplementResult({ meal, meta, isAr, multiplier, scaledCalories, t });
  }
  const { title, category, mainDescription } = resolveStandardMealPresentation({
    meal,
    language,
    isAr,
    t,
  });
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