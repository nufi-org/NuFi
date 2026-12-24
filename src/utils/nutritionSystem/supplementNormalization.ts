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

export type SupplementConversionFailure = "invalid_unit" | "out_of_range";
export type SupplementConversionStatus = "ok" | SupplementConversionFailure;

export interface UnitConversionSpec {
  sourceUnit: SupplementUnit;
  targetUnit: CanonicalSupplementUnit;
  factor: number;
  minAmount: number;
  maxAmount: number;
}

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
  conversionStatus: SupplementConversionStatus;
  elementalAmount: number | null;
  preformedRetinolMcg: number;
  syntheticFolicAcidMcg: number;
  isCompoundAdjusted: boolean;
  ulAssessmentAmount: number;
  ulExceeded: boolean;
  ulApproaching: boolean;
  supplementUl: number | null;
}

const METRIC_UNIT_SPECS: Readonly<
  Partial<Record<`${SupplementUnit}->${CanonicalSupplementUnit}`, UnitConversionSpec>>
> = {
  "mg->mg": { sourceUnit: "mg", targetUnit: "mg", factor: 1, minAmount: 1e-6, maxAmount: 1_000_000 },
  "mg->mcg": { sourceUnit: "mg", targetUnit: "mcg", factor: 1000, minAmount: 1e-6, maxAmount: 1_000_000 },
  "mcg->mcg": { sourceUnit: "mcg", targetUnit: "mcg", factor: 1, minAmount: 1e-6, maxAmount: 10_000_000 },
  "mcg->mg": { sourceUnit: "mcg", targetUnit: "mg", factor: 0.001, minAmount: 1e-6, maxAmount: 10_000_000 },
};

const IU_UNIT_SPECS: Readonly<Partial<Record<string, UnitConversionSpec>>> = {
  vitamin_d: { sourceUnit: "IU", targetUnit: "mcg", factor: 1 / 40, minAmount: 1e-6, maxAmount: 10_000_000 },
  vitamin_a: { sourceUnit: "IU", targetUnit: "mcg", factor: 0.3, minAmount: 1e-6, maxAmount: 10_000_000 },
  vitamin_e: { sourceUnit: "IU", targetUnit: "mg", factor: 0.67, minAmount: 1e-6, maxAmount: 10_000_000 },
};

export const roundPrecision = (value: number, decimals = 3): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const resolveForm = (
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

export const resolveUnitConversionSpec = (
  nutrientId: string,
  sourceUnit: SupplementUnit,
  targetUnit: CanonicalSupplementUnit,
  isSyntheticVitE = false,
): UnitConversionSpec | null => {
  if (sourceUnit === "IU") {
    const baseSpec = IU_UNIT_SPECS[nutrientId];
    if (!baseSpec) return null;
    if (nutrientId === "vitamin_e" && isSyntheticVitE) {
      return { ...baseSpec, factor: 0.45 };
    }
    return baseSpec;
  }
  return METRIC_UNIT_SPECS[`${sourceUnit}->${targetUnit}`] ?? null;
};

const buildFailureResult = (
  input: ConvertSupplementDoseInput,
  canonicalUnit: CanonicalSupplementUnit,
  supplementUl: number | null,
  status: SupplementConversionFailure,
): ConvertedSupplementDoseResult => ({
  nutrientId: input.nutrientId,
  enteredAmount: 0,
  enteredUnit: input.unit,
  canonicalAmount: 0,
  canonicalUnit,
  conversionStatus: status,
  elementalAmount: null,
  preformedRetinolMcg: 0,
  syntheticFolicAcidMcg: 0,
  isCompoundAdjusted: false,
  ulAssessmentAmount: 0,
  ulExceeded: false,
  ulApproaching: false,
  supplementUl,
});

const resolveMineralElementalDose = (
  input: ConvertSupplementDoseInput,
  safeAmount: number,
  metricSpec: UnitConversionSpec,
  form: GenericSupplementForm | undefined,
): { effectiveAmount: number; elementalAmount: number; isCompoundAdjusted: boolean } => {
  if (
    typeof input.explicitElementalAmount === "number" &&
    Number.isFinite(input.explicitElementalAmount) &&
    input.explicitElementalAmount > 0
  ) {
    const effective = input.explicitElementalAmount;
    return {
      effectiveAmount: effective,
      elementalAmount: roundPrecision(effective * metricSpec.factor),
      isCompoundAdjusted: true,
    };
  }

  if (input.isCompoundWeight) {
    const hasExplicitRatio =
      typeof input.explicitElementalRatio === "number" &&
      Number.isFinite(input.explicitElementalRatio) &&
      input.explicitElementalRatio > 0 &&
      input.explicitElementalRatio <= 1;
    const ratio = hasExplicitRatio
      ? (input.explicitElementalRatio as number)
      : (form?.compoundElementalRatio ?? 1);
    const effective = safeAmount * ratio;
    return {
      effectiveAmount: effective,
      elementalAmount: roundPrecision(effective * metricSpec.factor),
      isCompoundAdjusted: ratio < 1,
    };
  }

  return {
    effectiveAmount: safeAmount,
    elementalAmount: roundPrecision(safeAmount * metricSpec.factor),
    isCompoundAdjusted: false,
  };
};

interface SpecialVitaminAdjustments {
  canonicalAmount: number;
  preformedRetinolMcg: number;
  syntheticFolicAcidMcg: number;
}

const applySpecialNutrientRules = (
  input: ConvertSupplementDoseInput,
  baseConverted: number,
  form: GenericSupplementForm | undefined,
): SpecialVitaminAdjustments => {
  if (input.nutrientId === "vitamin_a") {
    const isBetaCarotene =
      input.vitaminAVariant === "beta_carotene" ||
      form?.isPreformedRetinol === false;
    const raeMcg =
      input.unit !== "IU" && isBetaCarotene ? baseConverted / 2 : baseConverted;
    return {
      canonicalAmount: raeMcg,
      preformedRetinolMcg: isBetaCarotene ? 0 : roundPrecision(raeMcg),
      syntheticFolicAcidMcg: 0,
    };
  }

  if (input.nutrientId === "folate") {
    const isFolicAcid =
      form?.id === "folic_acid" ||
      form?.conversionVariant === "folic_acid_with_food";
    if (!isFolicAcid) {
      return {
        canonicalAmount: baseConverted,
        preformedRetinolMcg: 0,
        syntheticFolicAcidMcg: 0,
      };
    }
    const dfeFactor = input.folateTakenWithFood === false ? 2.0 : 1 / 0.6;
    return {
      canonicalAmount: baseConverted * dfeFactor,
      preformedRetinolMcg: 0,
      syntheticFolicAcidMcg: roundPrecision(baseConverted),
    };
  }

  return {
    canonicalAmount: baseConverted,
    preformedRetinolMcg: 0,
    syntheticFolicAcidMcg: 0,
  };
};

export const convertSupplementDoseToCanonical = (
  input: ConvertSupplementDoseInput,
): ConvertedSupplementDoseResult => {
  const catalogItem = findGenericSupplementByNutrientId(input.nutrientId);
  const canonicalUnit: CanonicalSupplementUnit = catalogItem?.canonicalUnit ?? "mg";
  const supplementUl = catalogItem?.supplementUl.amount ?? null;
  const form = resolveForm(catalogItem, input.formId);

  const isSyntheticVitE =
    input.vitaminEVariant === "synthetic" ||
    form?.conversionVariant === "vit_e_synthetic";
  const spec = resolveUnitConversionSpec(
    input.nutrientId,
    input.unit,
    canonicalUnit,
    isSyntheticVitE,
  );
  if (!spec) {
    return buildFailureResult(input, canonicalUnit, supplementUl, "invalid_unit");
  }

  if (
    typeof input.amount !== "number" ||
    !Number.isFinite(input.amount) ||
    input.amount < spec.minAmount ||
    input.amount > spec.maxAmount
  ) {
    return buildFailureResult(input, canonicalUnit, supplementUl, "out_of_range");
  }

  const safeAmount = input.amount;
  const mineral =
    catalogItem?.kind === "mineral"
      ? resolveMineralElementalDose(input, safeAmount, spec, form)
      : {
          effectiveAmount: safeAmount,
          elementalAmount: null,
          isCompoundAdjusted: false,
        };

  const baseConverted = mineral.effectiveAmount * spec.factor;
  const special = applySpecialNutrientRules(input, baseConverted, form);
  const canonicalAmount = roundPrecision(special.canonicalAmount);

  const ulAssessmentAmount =
    input.nutrientId === "vitamin_a"
      ? special.preformedRetinolMcg
      : input.nutrientId === "folate"
        ? special.syntheticFolicAcidMcg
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
    conversionStatus: "ok",
    elementalAmount: mineral.elementalAmount,
    preformedRetinolMcg: special.preformedRetinolMcg,
    syntheticFolicAcidMcg: special.syntheticFolicAcidMcg,
    isCompoundAdjusted: mineral.isCompoundAdjusted,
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
  const isSupplement =
    food?.source === "supplement" ||
    extra?.isSupplement === true ||
    extra?.sourceType === "supplement" ||
    meal?.source === "supplement" ||
    meal?.mealTime === "supplements";
  return isSupplement ? "supplement" : "food";
};

export const isSupplementFoodEntry = (
  food?: Partial<MealFood> | (Partial<MealFood> & Record<string, unknown>),
  meal?: { mealTime?: string; source?: string },
): boolean => normalizeMealItemSource(food, meal) === "supplement";

export const isPureMicronutrientSupplement = (
  food?: Partial<MealFood> | (Partial<MealFood> & Record<string, unknown>),
  meal?: { mealTime?: string; source?: string },
): boolean => {
  if (normalizeMealItemSource(food, meal) !== "supplement") return false;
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

const buildSupplementMeta = (
  input: BuildSupplementFoodInput,
  converted: ConvertedSupplementDoseResult,
  catalogItem: GenericSupplementCatalogItem | undefined,
  form: GenericSupplementForm | undefined,
): SupplementEntryMeta => ({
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
    input.nutrientId === "vitamin_a" ? converted.preformedRetinolMcg : undefined,
  syntheticFolicAcidMcg:
    input.nutrientId === "folate" ? converted.syntheticFolicAcidMcg : undefined,
});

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
    (input.catalogId ? findGenericSupplementById(input.catalogId) : undefined) ??
    findGenericSupplementByNutrientId(input.nutrientId);
  const form = catalogItem?.forms.find((f) => f.id === input.formId);
  const meta = buildSupplementMeta(input, converted, catalogItem, form);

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
                ? converted.canonicalAmount / 1000
                : converted.canonicalAmount,
          },
        ]
      : [],
  };

  const scalarField = CANONICAL_NUTRIENT_SCALAR_FIELDS[input.nutrientId];
  if (scalarField) {
    item[scalarField] = converted.canonicalAmount;
  }

  return item;
};
