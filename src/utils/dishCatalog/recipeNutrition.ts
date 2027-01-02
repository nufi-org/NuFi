import recipeData from "./recipeData.json";
import { dishCatalogItems } from "./catalogData";
import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";
import type {
  RebalanceBounds,
  RebalancePolicy,
} from "@/src/utils/dishPipeline/rebalance";
import type { UsdaNutrientGroup } from "@/src/utils/usda/usdaSearchAndHydration";

export type PreparationState =
  | "raw"
  | "cooked_boiled"
  | "cooked_grilled"
  | "cooked_steamed"
  | "fried"
  | "other";

export interface RetentionFactorProfile {
  applied: boolean;
  baselinePreparationState: PreparationState;
  targetPreparationState: PreparationState;
  factorsByNutrientId: Readonly<Record<number, number | null>>;
}

export interface DishRecipeComponent {
  instanceId?: string;
  canonicalKey: string;
  nameEn: string;
  nameAr: string;
  role: "main" | "seasoning_or_fat";
  lockByDefault: boolean;
  sharePct: number;
  batchGrams: number;
  uiBounds: RebalanceBounds;
  rebalancePolicy: RebalancePolicy;
  fdcId: number | null;
  dataset: string | null;
  mappingConfidence: string | null;
  referenceHint: string | null;
  sourceEntryState: string | null;
  localCheckPassed: boolean;
  cookingState: "raw" | "cooked" | null;
  baselinePreparationState: PreparationState | null;
  preparationState: PreparationState;
  ediblePortionFraction: number | null;
  ediblePortionApplied: boolean;
  isFryingOilAbsorbed: boolean;
  retentionFactors: RetentionFactorProfile | null;
  subDish?: DishRecipe | null;
  nutrientFallback?: VerifiedIngredientNutrientFallback | null;
}

export interface DishRecipe {
  dishId: number;
  canonicalKey: string;
  inputBatchGrams: number;
  recordedInputBatchGrams: number | null;
  recordedBatchGrams: number | null;
  defaultServingGrams: number | null;
  yieldFactorEdible: number | null;
  yieldFactorWithWaste: number | null;
  components: DishRecipeComponent[];
}

export interface DishRecipeIngredientLibraryItem {
  fdcId: number;
  dataset: string;
  nameEn: string;
  nameAr: string;
  canonicalKey: string;
  referenceHint: string | null;
  sourceEntryState: string | null;
  mappingConfidence: string | null;
  localCheckPassed: boolean;
  role: "main" | "seasoning_or_fat";
  lockByDefault: boolean;
  uiBounds: RebalanceBounds;
  rebalancePolicy: RebalancePolicy;
  cookingState: "raw" | "cooked" | null;
  baselinePreparationState: PreparationState | null;
  preparationState: PreparationState;
  ediblePortionFraction: number | null;
  ediblePortionApplied: boolean;
  isFryingOilAbsorbed: boolean;
  retentionFactors: RetentionFactorProfile | null;
}

export interface DishRecipeNutrientTotal {
  id: number;
  nameEn: string | null;
  nameAr: string | null;
  group: UsdaNutrientGroup | null;
  unitEn: string | null;
  unitAr: string | null;
  totals: number | null;
  per_serving: number | null;
  per_100g_cooked: number | null;
  measuredSubtotal: number | null;
  delta_from_baseline: number | null;
  delta_from_previous: number | null;
  measured_subtotal_delta_from_baseline: number | null;
  measured_subtotal_delta_from_previous: number | null;
  coverage_status: "complete" | "partial" | "missing";
  measurement_state: "measured" | "missing";
  measured_weight_share_pct: number;
  ingredient_contributions: {
    ingredientId: string;
    nameEn: string;
    nameAr: string;
    grams: number;
    amount: number | null;
    share_pct: number | null;
    sourceUrl: string | null;
  }[];
}

export interface VerifiedIngredientNutrientFallback {
  status: "verified" | "unverified";
  authority: "USDA" | "EuroFIR" | "documented_regional_table";
  sourceId: string;
  sourceUrl: string;
  rawNutrientValues: LocalFoodDetails["rawNutrientValues"];
}

export interface DishRecipeNutritionOutputOptions {
  rootNodeId?: string;
  servingGrams?: number | null;
  cookedYieldFactor?: number | null;
}

export interface DishRecipeNutrition {
  totalInputGrams: number;
  baseIngredientGrams: number;
  absorbedFryingOilGrams: number;
  missingComponentKeys: string[];
  nutrients: DishRecipeNutrientTotal[];
}

export type DishIngredientNutrition = Pick<
  LocalFoodDetails,
  "rawNutrientValues"
>;

interface RawDishRecipeData {
  recipes: DishRecipe[];
}

const recipes = (recipeData as RawDishRecipeData).recipes;
const MACRO_NUTRIENT_IDS = new Set([1003, 1004, 1005, 1008]);
const ingredientLibrary = new Map<number, DishRecipeIngredientLibraryItem>();

for (const recipe of recipes) {
  for (const component of recipe.components) {
    if (
      component.fdcId === null ||
      component.dataset === null ||
      component.localCheckPassed !== true ||
      component.dataset === "Branded"
    ) {
      continue;
    }
    const existing = ingredientLibrary.get(component.fdcId);
    if (existing && !component.isFryingOilAbsorbed) continue;
    ingredientLibrary.set(component.fdcId, {
      fdcId: component.fdcId,
      dataset: component.dataset,
      nameEn: component.nameEn,
      nameAr: component.nameAr,
      canonicalKey: component.canonicalKey,
      referenceHint: component.referenceHint,
      sourceEntryState: component.sourceEntryState,
      mappingConfidence: component.mappingConfidence,
      localCheckPassed: true,
      role: component.role,
      lockByDefault: component.lockByDefault,
      uiBounds: component.uiBounds,
      rebalancePolicy: component.rebalancePolicy,
      cookingState: component.cookingState,
      baselinePreparationState: component.baselinePreparationState,
      preparationState: component.preparationState,
      ediblePortionFraction: component.ediblePortionFraction,
      ediblePortionApplied: component.ediblePortionApplied,
      isFryingOilAbsorbed: component.isFryingOilAbsorbed,
      retentionFactors: component.retentionFactors,
    });
  }
}

export const getDishRecipe = (dishId: number): DishRecipe | undefined => {
  const recordedRecipe = recipes.find((recipe) => recipe.dishId === dishId);
  if (recordedRecipe) return recordedRecipe;

  const catalogItem = dishCatalogItems.find((item) => item.dishId === dishId);
  if (!catalogItem || catalogItem.recordKind !== "catalog") return undefined;

  return {
    dishId: catalogItem.dishId,
    canonicalKey: catalogItem.canonicalKey,
    inputBatchGrams: 0,
    recordedInputBatchGrams: null,
    recordedBatchGrams: null,
    defaultServingGrams: null,
    yieldFactorEdible: null,
    yieldFactorWithWaste: null,
    components: [],
  };
};

export const getDishRecipeIngredientLibrary = (): DishRecipeIngredientLibraryItem[] =>
  [...ingredientLibrary.values()].sort((left, right) =>
    left.nameEn.localeCompare(right.nameEn),
  );

export const getDishRecipeIngredientId = (
  component: DishRecipeComponent,
): string => component.instanceId ?? component.canonicalKey;

export const getDishRecipeComponentPath = (
  component: DishRecipeComponent,
  parentPath = "",
  index?: number,
): string => {
  const baseId = getDishRecipeIngredientId(component);
  const id = index === undefined ? baseId : `${baseId}#${index}`;
  return parentPath ? `${parentPath}/${id}` : id;
};

export const isDishRecipeMacroNutrient = (id: number): boolean =>
  MACRO_NUTRIENT_IDS.has(id);

export { DishRecipeNutritionCalculator } from "./recipeNutrientEngine";
