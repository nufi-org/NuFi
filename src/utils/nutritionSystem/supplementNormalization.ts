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

const resolveExplicitElementalAmount = (
  input: ConvertSupplementDoseInput,
): number | null => {
  const explicit = input.explicitElementalAmount;
  if (typeof explicit !== "number") return null;
  if (!Number.isFinite(explicit) || explicit <= 0) return null;
  return explicit;
};

const resolveExplicitElementalRatio = (
  input: ConvertSupplementDoseInput,
  form: GenericSupplementForm | undefined,
): number => {
  const ratio = input.explicitElementalRatio;
  const hasExplicitRatio =
    typeof ratio === "number" && Number.isFinite(ratio) && ratio > 0 && ratio <= 1;
  if (hasExplicitRatio) return ratio as number;
  return form?.compoundElementalRatio ?? 1;
};

const resolveMineralElementalDose = (
  input: ConvertSupplementDoseInput,
  safeAmount: number,
  metricSpec: UnitConversionSpec,
  form: GenericSupplementForm | undefined,
): { effectiveAmount: number; elementalAmount: number; isCompoundAdjusted: boolean } => {
  const explicitElemental = resolveExplicitElementalAmount(input);
  if (explicitElemental !== null) {
    return {
      effectiveAmount: explicitElemental,
      elementalAmount: roundPrecision(explicitElemental * metricSpec.factor),
      isCompoundAdjusted: true,
    };
  }
  if (input.isCompoundWeight) {
    const ratio = resolveExplicitElementalRatio(input, form);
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

const buildVitaminAAdjustments = (
  input: ConvertSupplementDoseInput,
  baseConverted: number,
  form: GenericSupplementForm | undefined,
): SpecialVitaminAdjustments => {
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
};

const isFolicAcidForm = (form: GenericSupplementForm | undefined): boolean =>
  form?.id === "folic_acid" ||
  form?.conversionVariant === "folic_acid_with_food";

const buildFolateAdjustments = (
  input: ConvertSupplementDoseInput,
  baseConverted: number,
  form: GenericSupplementForm | undefined,
): SpecialVitaminAdjustments => {
  if (!isFolicAcidForm(form)) {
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
};

const applySpecialNutrientRules = (
  input: ConvertSupplementDoseInput,
  baseConverted: number,
  form: GenericSupplementForm | undefined,
): SpecialVitaminAdjustments => {
  if (input.nutrientId === "vitamin_a") {
    return buildVitaminAAdjustments(input, baseConverted, form);
  }
  if (input.nutrientId === "folate") {
    return buildFolateAdjustments(input, baseConverted, form);
  }
  return {
    canonicalAmount: baseConverted,
    preformedRetinolMcg: 0,
    syntheticFolicAcidMcg: 0,
  };
};

const isSyntheticVitaminE = (
  input: ConvertSupplementDoseInput,
  form: GenericSupplementForm | undefined,
): boolean =>
  input.vitaminEVariant === "synthetic" ||
  form?.conversionVariant === "vit_e_synthetic";

const isAmountInRange = (
  amount: unknown,
  spec: UnitConversionSpec,
): amount is number => {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return false;
  return amount >= spec.minAmount && amount <= spec.maxAmount;
};

const resolveMineralAdjustment = ({
  catalogItem,
  input,
  safeAmount,
  spec,
  form,
}: {
  catalogItem: GenericSupplementCatalogItem | undefined;
  input: ConvertSupplementDoseInput;
  safeAmount: number;
  spec: UnitConversionSpec;
  form: GenericSupplementForm | undefined;
}) => {
  if (catalogItem?.kind !== "mineral") {
    return {
      effectiveAmount: safeAmount,
      elementalAmount: null,
      isCompoundAdjusted: false,
    };
  }
  return resolveMineralElementalDose(input, safeAmount, spec, form);
};

const resolveUlAssessmentAmount = (
  nutrientId: string,
  special: SpecialVitaminAdjustments,
  canonicalAmount: number,
): number => {
  if (nutrientId === "vitamin_a") return special.preformedRetinolMcg;
  if (nutrientId === "folate") return special.syntheticFolicAcidMcg;
  return canonicalAmount;
};

const evaluateSupplementUl = (
  supplementUl: number | null,
  ulAssessmentAmount: number,
): { ulExceeded: boolean; ulApproaching: boolean } => {
  if (supplementUl === null || supplementUl <= 0) {
    return { ulExceeded: false, ulApproaching: false };
  }
  const ulExceeded = ulAssessmentAmount > supplementUl;
  const ulApproaching = !ulExceeded && ulAssessmentAmount >= supplementUl * 0.8;
  return { ulExceeded, ulApproaching };
};
export const convertSupplementDoseToCanonical = (
  input: ConvertSupplementDoseInput,
): ConvertedSupplementDoseResult => {
  const catalogItem = findGenericSupplementByNutrientId(input.nutrientId);
  const canonicalUnit: CanonicalSupplementUnit = catalogItem?.canonicalUnit ?? "mg";
  const supplementUl = catalogItem?.supplementUl.amount ?? null;
  const form = resolveForm(catalogItem, input.formId);
  const spec = resolveUnitConversionSpec(
    input.nutrientId,
    input.unit,
    canonicalUnit,
    isSyntheticVitaminE(input, form),
  );
  if (!spec) {
    return buildFailureResult(input, canonicalUnit, supplementUl, "invalid_unit");
  }
  if (!isAmountInRange(input.amount, spec)) {
    return buildFailureResult(input, canonicalUnit, supplementUl, "out_of_range");
  }
  const safeAmount = input.amount;
  const mineral = resolveMineralAdjustment({
    catalogItem,
    input,
    safeAmount,
    spec,
    form,
  });
  const baseConverted = mineral.effectiveAmount * spec.factor;
  const special = applySpecialNutrientRules(input, baseConverted, form);
  const canonicalAmount = roundPrecision(special.canonicalAmount);
  const ulAssessmentAmount = resolveUlAssessmentAmount(
    input.nutrientId,
    special,
    canonicalAmount,
  );
  const { ulExceeded, ulApproaching } = evaluateSupplementUl(
    supplementUl,
    ulAssessmentAmount,
  );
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
const SUPPLEMENT_MARKERS = new Set<unknown>(["supplement"]);
const SUPPLEMENT_MEAL_TIMES = new Set<unknown>(["supplements"]);

type MealFoodLike =
  | Partial<MealFood>
  | (Partial<MealFood> & Record<string, unknown>);
type MealContext = { mealTime?: string; source?: string };

const hasSupplementFoodMarker = ({
  food,
}: {
  food?: MealFoodLike;
}): boolean => {
  if (!food) return false;
  const extra = food as Record<string, unknown>;
  const markers = [food.source, extra.sourceType];
  return (
    markers.some((marker) => SUPPLEMENT_MARKERS.has(marker)) ||
    extra.isSupplement === true
  );
};

const hasSupplementMealMarker = ({
  meal,
}: {
  meal?: MealContext;
}): boolean => {
  if (!meal) return false;
  return (
    SUPPLEMENT_MARKERS.has(meal.source) ||
    SUPPLEMENT_MEAL_TIMES.has(meal.mealTime)
  );
};

export const normalizeMealItemSource = (
  food?: MealFoodLike,
  meal?: MealContext,
): "food" | "supplement" =>
  hasSupplementFoodMarker({ food }) || hasSupplementMealMarker({ meal })
    ? "supplement"
    : "food";

export const isSupplementFoodEntry = (
  food?: MealFoodLike,
  meal?: MealContext,
): boolean => normalizeMealItemSource(food, meal) === "supplement";

const resolveMacroNumber = ({ value }: { value: unknown }): number => {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return 0;
  return numeric;
};

export const isPureMicronutrientSupplement = (
  food?: MealFoodLike,
  meal?: MealContext,
): boolean => {
  if (normalizeMealItemSource(food, meal) !== "supplement") return false;
  const extra = food as Record<string, unknown> | undefined;
  const amounts = [
    food?.energy,
    food?.protein,
    food?.carbohydrate,
    food?.total_fat ?? extra?.fat,
  ];
  const limits = [2, 0.5, 0.5, 0.5];
  return amounts.every(
    (value, index) =>
      resolveMacroNumber({ value }) < limits[index]!,
  );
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

const buildSupplementItemId = (input: BuildSupplementFoodInput): string =>
  input.id ??
  `supp-entry-${input.nutrientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

const resolveSupplementCatalogItem = (
  input: BuildSupplementFoodInput,
): GenericSupplementCatalogItem | undefined =>
  (input.catalogId ? findGenericSupplementById(input.catalogId) : undefined) ??
  findGenericSupplementByNutrientId(input.nutrientId);

const buildSupplementAdditionalNutrients = (
  input: BuildSupplementFoodInput,
  catalogItem: GenericSupplementCatalogItem | undefined,
  converted: ConvertedSupplementDoseResult,
) => {
  if (!catalogItem) return [];
  return [
    {
      id: catalogItem.usdaNutrientId,
      name_en: input.nameEn ?? input.name,
      amount:
        input.nutrientId === "copper"
          ? converted.canonicalAmount / 1000
          : converted.canonicalAmount,
    },
  ];
};

const buildSupplementMealFoodBase = ({
  input,
  itemId,
  converted,
  meta,
  additionalNutrients,
}: {
  input: BuildSupplementFoodInput;
  itemId: string;
  converted: ConvertedSupplementDoseResult;
  meta: SupplementEntryMeta;
  additionalNutrients: ReturnType<typeof buildSupplementAdditionalNutrients>;
}): MealFood & Record<string, unknown> => ({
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
  additionalNutrients,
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
  const catalogItem = resolveSupplementCatalogItem(input);
  const form = catalogItem?.forms.find((f) => f.id === input.formId);
  const meta = buildSupplementMeta(input, converted, catalogItem, form);
  const itemId = buildSupplementItemId(input);
  const additionalNutrients = buildSupplementAdditionalNutrients(
    input,
    catalogItem,
    converted,
  );
  const item = buildSupplementMealFoodBase({
    input,
    itemId,
    converted,
    meta,
    additionalNutrients,
  });
  const scalarField = CANONICAL_NUTRIENT_SCALAR_FIELDS[input.nutrientId];
  if (scalarField) {
    item[scalarField] = converted.canonicalAmount;
  }
  return item;
};