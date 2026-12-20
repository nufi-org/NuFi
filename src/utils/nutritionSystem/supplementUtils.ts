import {
  findGenericSupplementById,
  findGenericSupplementByNutrientId,
  type CanonicalSupplementUnit,
  type GenericSupplementCatalogItem,
  type GenericSupplementForm,
  type SupplementUnit,
} from "@/src/data/genericSupplements";
import type {
  Food as MealFood,
  SupplementEntryMeta,
} from "@/src/screens/home/types";

export const CANONICAL_NUTRIENT_SCALAR_FIELDS: Record<string, string> = {
  sodium: "sodium",
  potassium: "potassium",
  magnesium: "magnesium",
  iron: "iron",
  zinc: "zinc",
  vitamin_b1: "vitamin_b_1",
  vitamin_b2: "vitamin_b_2",
  vitamin_b3: "vitamin_b_3",
  vitamin_b5: "vitamin_b_5",
  vitamin_b6: "vitamin_b_6",
  vitamin_b12: "vitamin_b_12",
  folate: "folate",
  vitamin_a: "vitamin_a",
  vitamin_d: "vitamin_d",
  vitamin_e: "vitamin_e",
  vitamin_k: "vitamin_k",
  vitamin_c: "vitamin_c",
  calcium: "calcium",
  phosphorus: "phosphorus",
  iodine: "iodine",
  selenium: "selenium",
  copper: "copper",
};

const roundPrecision = (value: number, decimals = 3): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export interface ConvertSupplementDoseInput {
  nutrientId: string;
  amount: number;
  unit: SupplementUnit;
  formId?: string;
  isCompoundWeight?: boolean;
  explicitElementalAmount?: number | null;
  explicitElementalRatio?: number | null;
  folateTakenWithFood?: boolean;
  vitaminEVariant?: "natural" | "synthetic";
  vitaminAVariant?: "retinol" | "beta_carotene";
}

export interface ConvertedSupplementDoseResult {
  nutrientId: string;
  enteredAmount: number;
  enteredUnit: SupplementUnit;
  canonicalAmount: number;
  canonicalUnit: CanonicalSupplementUnit;
  elementalAmount: number | null;
  preformedRetinolMcg: number;
  syntheticFolicAcidMcg: number;
  isCompoundAdjusted: boolean;
  ulAssessmentAmount: number;
  ulExceeded: boolean;
  ulApproaching: boolean;
  supplementUl: number | null;
}

const resolveForm = (
  catalogItem: GenericSupplementCatalogItem | undefined,
  formId?: string,
): GenericSupplementForm | undefined => {
  if (!catalogItem) return undefined;
  if (formId) {
    const found = catalogItem.forms.find((f) => f.id === formId);
    if (found) return found;
  }
  return catalogItem.forms.find((f) => f.id === catalogItem.defaultFormId);
};

/**
 * Pure, testable NIH ODS conversion and elemental calculation helper.
 * Handles:
 * - Vitamin D: 40 IU = 1 mcg
 * - Vitamin A: 1 IU retinol/supp beta-carotene = 0.3 mcg RAE; 2 mcg supp beta-carotene = 1 mcg RAE (zero retinol UL load)
 * - Folate: 1 mcg synthetic folic acid = 1.67 mcg DFE (with food) or 2.0 mcg DFE (fasted); UL tracked on raw folic acid mcg
 * - Vitamin E: 1 IU natural d-alpha = 0.67 mg; 1 IU synthetic dl-alpha = 0.45 mg
 * - Minerals: elemental vs compound salt weight conversion or explicit elemental override
 * - Metric scaling: mg <-> mcg
 */
export const convertSupplementDoseToCanonical = (
  input: ConvertSupplementDoseInput,
): ConvertedSupplementDoseResult => {
  const catalogItem = findGenericSupplementByNutrientId(input.nutrientId);
  const canonicalUnit: CanonicalSupplementUnit =
    catalogItem?.canonicalUnit ?? "mg";
  const safeAmount =
    typeof input.amount === "number" &&
    Number.isFinite(input.amount) &&
    input.amount > 0
      ? input.amount
      : 0;

  const form = resolveForm(catalogItem, input.formId);

  if (safeAmount === 0) {
    return {
      nutrientId: input.nutrientId,
      enteredAmount: 0,
      enteredUnit: input.unit,
      canonicalAmount: 0,
      canonicalUnit,
      elementalAmount: null,
      preformedRetinolMcg: 0,
      syntheticFolicAcidMcg: 0,
      isCompoundAdjusted: false,
      ulAssessmentAmount: 0,
      ulExceeded: false,
      ulApproaching: false,
      supplementUl: catalogItem?.supplementUl.amount ?? null,
    };
  }

  let effectiveAmount = safeAmount;
  let elementalAmount: number | null = null;
  let isCompoundAdjusted = false;

  // 1. Elemental mineral resolution
  if (catalogItem?.kind === "mineral") {
    if (
      typeof input.explicitElementalAmount === "number" &&
      Number.isFinite(input.explicitElementalAmount) &&
      input.explicitElementalAmount > 0
    ) {
      effectiveAmount = input.explicitElementalAmount;
      elementalAmount = roundPrecision(
        input.unit === "mg" && canonicalUnit === "mcg"
          ? effectiveAmount * 1000
          : input.unit === "mcg" && canonicalUnit === "mg"
            ? effectiveAmount / 1000
            : effectiveAmount,
      );
      isCompoundAdjusted = true;
    } else if (input.isCompoundWeight) {
      const ratio =
        typeof input.explicitElementalRatio === "number" &&
        Number.isFinite(input.explicitElementalRatio) &&
        input.explicitElementalRatio > 0 &&
        input.explicitElementalRatio <= 1
          ? input.explicitElementalRatio
          : form?.compoundElementalRatio ?? 1;
      effectiveAmount = safeAmount * ratio;
      isCompoundAdjusted = ratio < 1;
      elementalAmount = roundPrecision(
        input.unit === "mg" && canonicalUnit === "mcg"
          ? effectiveAmount * 1000
          : input.unit === "mcg" && canonicalUnit === "mg"
            ? effectiveAmount / 1000
            : effectiveAmount,
      );
    } else {
      elementalAmount = roundPrecision(
        input.unit === "mg" && canonicalUnit === "mcg"
          ? safeAmount * 1000
          : input.unit === "mcg" && canonicalUnit === "mg"
            ? safeAmount / 1000
            : safeAmount,
      );
    }
  }

  // 2. Unit & nutrient-specific NIH ODS conversions
  let canonicalAmount = effectiveAmount;
  let preformedRetinolMcg = 0;
  let syntheticFolicAcidMcg = 0;

  if (input.nutrientId === "vitamin_d") {
    if (input.unit === "IU") {
      canonicalAmount = effectiveAmount / 40; // 40 IU = 1 mcg
    } else if (input.unit === "mg") {
      canonicalAmount = effectiveAmount * 1000;
    } else {
      canonicalAmount = effectiveAmount;
    }
  } else if (input.nutrientId === "vitamin_a") {
    const isBetaCarotene =
      input.vitaminAVariant === "beta_carotene" ||
      form?.isPreformedRetinol === false;

    if (input.unit === "IU") {
      // NIH ODS: 1 IU preformed retinol = 0.3 mcg RAE; 1 IU supplemental beta-carotene = 0.3 mcg RAE
      canonicalAmount = effectiveAmount * 0.3;
    } else if (input.unit === "mg") {
      const mcgRaw = effectiveAmount * 1000;
      canonicalAmount = isBetaCarotene ? mcgRaw / 2 : mcgRaw;
    } else {
      canonicalAmount = isBetaCarotene ? effectiveAmount / 2 : effectiveAmount;
    }
    preformedRetinolMcg = isBetaCarotene ? 0 : roundPrecision(canonicalAmount);
  } else if (input.nutrientId === "folate") {
    const isFolicAcid =
      form?.id === "folic_acid" ||
      form?.conversionVariant === "folic_acid_with_food";
    const mcgRaw =
      input.unit === "mg" ? effectiveAmount * 1000 : effectiveAmount;

    if (isFolicAcid) {
      // NIH ODS: 1 mcg DFE = 0.6 mcg folic acid w/ food (~1.67x) or 0.5 mcg fasted (2.0x)
      const dfeFactor = input.folateTakenWithFood === false ? 2.0 : 1 / 0.6;
      canonicalAmount = mcgRaw * dfeFactor;
      syntheticFolicAcidMcg = roundPrecision(mcgRaw);
    } else {
      canonicalAmount = mcgRaw;
      syntheticFolicAcidMcg = 0;
    }
  } else if (input.nutrientId === "vitamin_e") {
    const isSynthetic =
      input.vitaminEVariant === "synthetic" ||
      form?.conversionVariant === "vit_e_synthetic";
    if (input.unit === "IU") {
      canonicalAmount = effectiveAmount * (isSynthetic ? 0.45 : 0.67);
    } else if (input.unit === "mcg") {
      canonicalAmount = effectiveAmount / 1000;
    } else {
      canonicalAmount = effectiveAmount;
    }
  } else {
    if (canonicalUnit === "mg") {
      canonicalAmount =
        input.unit === "mcg" ? effectiveAmount / 1000 : effectiveAmount;
    } else {
      canonicalAmount =
        input.unit === "mg" ? effectiveAmount * 1000 : effectiveAmount;
    }
  }

  canonicalAmount = roundPrecision(canonicalAmount);

  const supplementUl = catalogItem?.supplementUl.amount ?? null;
  const ulAssessmentAmount =
    input.nutrientId === "vitamin_a"
      ? preformedRetinolMcg
      : input.nutrientId === "folate"
        ? syntheticFolicAcidMcg
        : canonicalAmount;

  const ulExceeded =
    supplementUl !== null && supplementUl > 0 && ulAssessmentAmount > supplementUl;
  const ulApproaching =
    supplementUl !== null &&
    supplementUl > 0 &&
    !ulExceeded &&
    ulAssessmentAmount >= supplementUl * 0.8;

  return {
    nutrientId: input.nutrientId,
    enteredAmount: safeAmount,
    enteredUnit: input.unit,
    canonicalAmount,
    canonicalUnit,
    elementalAmount,
    preformedRetinolMcg,
    syntheticFolicAcidMcg,
    isCompoundAdjusted,
    ulAssessmentAmount,
    ulExceeded,
    ulApproaching,
    supplementUl,
  };
};

export const normalizeMealItemSource = (
  food?: Partial<MealFood> | (Partial<MealFood> & Record<string, unknown>),
  meal?: { mealTime?: string; source?: string },
): "food" | "supplement" => {
  const extra = food as Record<string, unknown> | undefined;
  if (
    food?.source === "supplement" ||
    extra?.isSupplement === true ||
    extra?.sourceType === "supplement" ||
    meal?.source === "supplement" ||
    meal?.mealTime === "supplements"
  ) {
    return "supplement";
  }
  return "food";
};

export const isSupplementFoodEntry = (
  food?: Partial<MealFood> | (Partial<MealFood> & Record<string, unknown>),
  meal?: { mealTime?: string; source?: string },
): boolean => normalizeMealItemSource(food, meal) === "supplement";

export const isPureMicronutrientSupplement = (
  food?: Partial<MealFood> | (Partial<MealFood> & Record<string, unknown>),
  meal?: { mealTime?: string; source?: string },
): boolean => {
  if (!isSupplementFoodEntry(food, meal)) return false;
  const extra = food as Record<string, unknown> | undefined;
  const energy = Number(food?.energy ?? 0) || 0;
  const protein = Number(food?.protein ?? 0) || 0;
  const carbs = Number(food?.carbohydrate ?? 0) || 0;
  const fat = Number(food?.total_fat ?? extra?.fat ?? 0) || 0;
  return energy < 2 && protein < 0.5 && carbs < 0.5 && fat < 0.5;
};

export interface BuildSupplementFoodInput {
  id?: string;
  name: string;
  nameEn?: string;
  nameAr?: string;
  nutrientId: string;
  amount: number;
  unit: SupplementUnit;
  formId?: string;
  formLabel?: string;
  isCompoundWeight?: boolean;
  explicitElementalAmount?: number | null;
  explicitElementalRatio?: number | null;
  folateTakenWithFood?: boolean;
  vitaminEVariant?: "natural" | "synthetic";
  vitaminAVariant?: "retinol" | "beta_carotene";
  catalogId?: string;
}

export const buildSupplementMealFoodItem = (
  input: BuildSupplementFoodInput,
): MealFood & Record<string, unknown> => {
  const converted = convertSupplementDoseToCanonical({
    nutrientId: input.nutrientId,
    amount: input.amount,
    unit: input.unit,
    formId: input.formId,
    isCompoundWeight: input.isCompoundWeight,
    explicitElementalAmount: input.explicitElementalAmount,
    explicitElementalRatio: input.explicitElementalRatio,
    folateTakenWithFood: input.folateTakenWithFood,
    vitaminEVariant: input.vitaminEVariant,
    vitaminAVariant: input.vitaminAVariant,
  });

  const catalogItem =
    (input.catalogId
      ? findGenericSupplementById(input.catalogId)
      : undefined) ?? findGenericSupplementByNutrientId(input.nutrientId);

  const scalarField = CANONICAL_NUTRIENT_SCALAR_FIELDS[input.nutrientId];
  const form = catalogItem?.forms.find((f) => f.id === input.formId);

  const meta: SupplementEntryMeta = {
    catalogId: catalogItem?.id ?? input.catalogId,
    nutrientId: input.nutrientId,
    formId: input.formId ?? form?.id,
    formLabel: input.formLabel,
    enteredDose: converted.enteredAmount,
    enteredUnit: converted.enteredUnit,
    canonicalDose: converted.canonicalAmount,
    canonicalUnit: converted.canonicalUnit,
    isCompoundWeight: Boolean(input.isCompoundWeight),
    elementalAmount: converted.elementalAmount ?? undefined,
    isPreformedRetinol:
      input.nutrientId === "vitamin_a"
        ? input.vitaminAVariant !== "beta_carotene" &&
          form?.isPreformedRetinol !== false
        : undefined,
    preformedRetinolMcg:
      input.nutrientId === "vitamin_a"
        ? converted.preformedRetinolMcg
        : undefined,
    syntheticFolicAcidMcg:
      input.nutrientId === "folate"
        ? converted.syntheticFolicAcidMcg
        : undefined,
  };

  const itemId =
    input.id ??
    `supp-entry-${input.nutrientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const item: MealFood & Record<string, unknown> = {
    id: itemId,
    source: "supplement",
    multiplier: 1,
    alcohol: 0,
    caffeine: 0,
    calcium: 0,
    carbohydrate: 0,
    category_description: input.formLabel || "NIH ODS Generic Supplement",
    category_ar: input.formLabel || "مكمل غذائي عام (NIH ODS)",
    cholesterol: 0,
    energy: 0,
    fatty_acids: 0,
    fiber_total: 0,
    foodName: input.name,
    name: input.name,
    name_en: input.nameEn ?? input.name,
    name_ar: input.nameAr ?? input.name,
    food_code: itemId,
    highResImage: "",
    imageName: "",
    image: "",
    iron: 0,
    lowResImage: "",
    magnesium: 0,
    main_food_description: `${converted.enteredAmount} ${converted.enteredUnit}`,
    phosphorus: 0,
    potassium: 0,
    protein: 0,
    selenium: 0,
    sodium: 0,
    sugars_total: 0,
    total_fat: 0,
    fat: 0,
    vitamin_a: 0,
    vitamin_b_12: 0,
    vitamin_c: 0,
    vitamin_d: 0,
    vitamin_e: 0,
    vitamin_k: 0,
    water: 0,
    wweia_category_number: 0,
    zinc: 0,
    supplementMeta: meta,
    additionalNutrients: catalogItem
      ? [
          {
            id: catalogItem.usdaNutrientId,
            name_en: input.nameEn ?? input.name,
            amount:
              input.nutrientId === "copper"
                ? converted.canonicalAmount / 1000 // USDA 1098 is stored in mg
                : converted.canonicalAmount,
          },
        ]
      : [],
  };

  if (scalarField) {
    item[scalarField] = converted.canonicalAmount;
  }

  return item;
};
