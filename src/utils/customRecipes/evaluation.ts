import { resolveRecipeCatalogFood } from "./catalog";
import {
  isMacroRecord,
  positiveFinite,
  roundValue,
} from "./helpers";
import {
  RECIPE_EPSILON,
  type CustomRecipe,
  type LiveRecipeEvaluation,
  type MacroValues,
  type RecipeComponent,
  type RecipeComponentSnapshot,
  type RecipeFoodResolver,
  type ResolvedRecipeFood,
} from "./types";

const transformMacros = ({
  macros,
  transform,
}: {
  macros: MacroValues;
  transform: (value: number) => number;
}): MacroValues => ({
  energy: roundValue({ value: transform(macros.energy) }),
  protein: roundValue({ value: transform(macros.protein) }),
  carbohydrate: roundValue({ value: transform(macros.carbohydrate) }),
  fat: roundValue({ value: transform(macros.fat) }),
});

export const multiplyMacros = ({
  macros,
  factor,
}: {
  macros: MacroValues;
  factor: number;
}): MacroValues =>
  transformMacros({ macros, transform: (value) => value * factor });

export const divideMacros = ({
  macros,
  divisor,
}: {
  macros: MacroValues;
  divisor: number;
}): MacroValues =>
  transformMacros({ macros, transform: (value) => value / divisor });

export const calculateRecipeVolume = ({
  type,
  components,
  explicitVolume,
}: {
  type: CustomRecipe["type"];
  components: RecipeComponent[];
  explicitVolume: number | undefined;
}): number => {
  const validExplicit = positiveFinite(explicitVolume);
  if (type === "drink") {
    if (validExplicit !== null) return roundValue({ value: validExplicit });
    const total = components.reduce(
      (sum, component) => sum + component.quantity,
      0,
    );
    return roundValue({ value: total });
  }
  return validExplicit !== null ? roundValue({ value: validExplicit }) : 0;
};

const valueDiffers = ({
  left,
  right,
}: {
  left: number;
  right: number;
}): boolean => Math.abs(left - right) > RECIPE_EPSILON;

const macroValuesDiffer = ({
  a,
  b,
}: {
  a: MacroValues;
  b: MacroValues;
}): boolean => {
  if (valueDiffers({ left: a.energy, right: b.energy })) return true;
  if (valueDiffers({ left: a.protein, right: b.protein })) return true;
  if (valueDiffers({ left: a.carbohydrate, right: b.carbohydrate })) {
    return true;
  }
  return valueDiffers({ left: a.fat, right: b.fat });
};

const normalizeResolvedFood = ({
  food,
  fallbackFoodId,
}: {
  food: ResolvedRecipeFood;
  fallbackFoodId: string;
}): ResolvedRecipeFood => ({
  ...food,
  foodId: food.foodId || fallbackFoodId,
  energy: food.energy,
  protein: food.protein,
  carbohydrate: food.carbohydrate,
  fat: food.fat,
});

const resolveComponentFood = async ({
  component,
  resolved,
  resolver,
}: {
  component: RecipeComponent;
  resolved: Map<string, ResolvedRecipeFood>;
  resolver: RecipeFoodResolver;
}): Promise<ResolvedRecipeFood | null | undefined> => {
  const cached = resolved.get(component.foodId);
  if (cached) return cached;
  try {
    return await resolver(component.foodId);
  } catch {
    return null;
  }
};

const addMissingComponentId = ({
  missingComponentIds,
  foodId,
}: {
  missingComponentIds: string[];
  foodId: string;
}): void => {
  if (!missingComponentIds.includes(foodId)) {
    missingComponentIds.push(foodId);
  }
};

const collectSnapshotsByFood = (
  snapshots: RecipeComponentSnapshot[],
): Map<string, RecipeComponentSnapshot> => {
  const map = new Map<string, RecipeComponentSnapshot>();
  for (const snapshot of snapshots) {
    if (!map.has(snapshot.foodId)) map.set(snapshot.foodId, snapshot);
  }
  return map;
};

interface RecordResolvedParams {
  component: RecipeComponent;
  food: ResolvedRecipeFood;
  resolved: Map<string, ResolvedRecipeFood>;
  snapshotsByFood: Map<string, RecipeComponentSnapshot>;
  seenResolved: Set<string>;
  changedComponentIds: string[];
}

const recordResolvedComponent = ({
  component,
  food,
  resolved,
  snapshotsByFood,
  seenResolved,
  changedComponentIds,
}: RecordResolvedParams): void => {
  const normalizedFood = normalizeResolvedFood({
    food,
    fallbackFoodId: component.foodId,
  });
  resolved.set(component.foodId, normalizedFood);
  if (seenResolved.has(component.foodId)) return;
  seenResolved.add(component.foodId);
  const snapshot = snapshotsByFood.get(component.foodId);
  if (!snapshot) {
    changedComponentIds.push(component.foodId);
    return;
  }
  if (macroValuesDiffer({ a: snapshot, b: normalizedFood })) {
    changedComponentIds.push(component.foodId);
  }
};

interface IncompleteEvaluationParams {
  resolved: Map<string, ResolvedRecipeFood>;
  missingComponentIds: string[];
  changedComponentIds: string[];
  volumeMl: number;
  servings: number;
}

const buildIncompleteEvaluation = ({
  resolved,
  missingComponentIds,
  changedComponentIds,
  volumeMl,
  servings,
}: IncompleteEvaluationParams): LiveRecipeEvaluation => ({
  resolved,
  missingComponentIds,
  changedComponentIds,
  hasMissing: true,
  hasDrift: changedComponentIds.length > 0,
  totals: null,
  perServing: null,
  per100ml: null,
  totalVolumeMl: volumeMl,
  perServingVolumeMl: roundValue({ value: volumeMl / servings }),
  complete: false,
});

interface ComputeTotalsParams {
  components: RecipeComponent[];
  resolved: Map<string, ResolvedRecipeFood>;
}

const computeRecipeTotals = ({
  components,
  resolved,
}: ComputeTotalsParams): MacroValues | null => {
  let totals: MacroValues = {
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    fat: 0,
  };
  for (const component of components) {
    const food = resolved.get(component.foodId);
    if (!food) return null;
    const factor = component.quantity / 100;
    totals = {
      energy: totals.energy + food.energy * factor,
      protein: totals.protein + food.protein * factor,
      carbohydrate: totals.carbohydrate + food.carbohydrate * factor,
      fat: totals.fat + food.fat * factor,
    };
  }
  return {
    energy: roundValue({ value: totals.energy }),
    protein: roundValue({ value: totals.protein }),
    carbohydrate: roundValue({ value: totals.carbohydrate }),
    fat: roundValue({ value: totals.fat }),
  };
};

export const computeRecipePer100ml = ({
  type,
  totals,
  volumeMl,
}: {
  type: CustomRecipe["type"];
  totals: MacroValues;
  volumeMl: number;
}): MacroValues | null => {
  if (type !== "drink") return null;
  if (!(volumeMl > 0)) return null;
  return multiplyMacros({ macros: totals, factor: 100 / volumeMl });
};

interface CompleteEvaluationParams {
  resolved: Map<string, ResolvedRecipeFood>;
  missingComponentIds: string[];
  changedComponentIds: string[];
  totals: MacroValues;
  servings: number;
  volumeMl: number;
  type: CustomRecipe["type"];
}

const buildCompleteEvaluation = ({
  resolved,
  missingComponentIds,
  changedComponentIds,
  totals,
  servings,
  volumeMl,
  type,
}: CompleteEvaluationParams): LiveRecipeEvaluation => ({
  resolved,
  missingComponentIds,
  changedComponentIds,
  hasMissing: false,
  hasDrift: changedComponentIds.length > 0,
  totals,
  perServing: divideMacros({ macros: totals, divisor: servings }),
  per100ml: computeRecipePer100ml({ type, totals, volumeMl }),
  totalVolumeMl: volumeMl,
  perServingVolumeMl: roundValue({ value: volumeMl / servings }),
  complete: true,
});

interface CollectedComponents {
  resolved: Map<string, ResolvedRecipeFood>;
  missingComponentIds: string[];
  changedComponentIds: string[];
}

const collectRecipeComponents = async ({
  recipe,
  resolver,
}: {
  recipe: Pick<CustomRecipe, "components" | "componentSnapshots">;
  resolver: RecipeFoodResolver;
}): Promise<CollectedComponents> => {
  const resolved = new Map<string, ResolvedRecipeFood>();
  const missingComponentIds: string[] = [];
  const changedComponentIds: string[] = [];
  const snapshotsByFood = collectSnapshotsByFood(recipe.componentSnapshots);
  const seenResolved = new Set<string>();
  for (const component of recipe.components) {
    const food = await resolveComponentFood({ component, resolved, resolver });
    if (!food) {
      addMissingComponentId({
        missingComponentIds,
        foodId: component.foodId,
      });
      continue;
    }
    if (!isMacroRecord(food)) {
      addMissingComponentId({
        missingComponentIds,
        foodId: component.foodId,
      });
      continue;
    }
    recordResolvedComponent({
      component,
      food,
      resolved,
      snapshotsByFood,
      seenResolved,
      changedComponentIds,
    });
  }
  return { resolved, missingComponentIds, changedComponentIds };
};

export const evaluateRecipeLive = async (
  recipe: Pick<
    CustomRecipe,
    "type" | "servings" | "components" | "volumeMl" | "componentSnapshots"
  >,
  resolver: RecipeFoodResolver = resolveRecipeCatalogFood,
): Promise<LiveRecipeEvaluation> => {
  const collected = await collectRecipeComponents({ recipe, resolver });
  const { resolved, missingComponentIds, changedComponentIds } = collected;
  const servings = positiveFinite(recipe.servings) ?? 1;
  const volumeMl = calculateRecipeVolume({
    type: recipe.type,
    components: recipe.components,
    explicitVolume: recipe.volumeMl,
  });
  const incompleteParams = {
    resolved,
    missingComponentIds,
    changedComponentIds,
    volumeMl,
    servings,
  };
  if (missingComponentIds.length > 0) {
    return buildIncompleteEvaluation(incompleteParams);
  }
  if (resolved.size === 0) {
    return buildIncompleteEvaluation(incompleteParams);
  }
  const totals = computeRecipeTotals({
    components: recipe.components,
    resolved,
  });
  if (!totals) return buildIncompleteEvaluation(incompleteParams);
  return buildCompleteEvaluation({
    resolved,
    missingComponentIds,
    changedComponentIds,
    totals,
    servings,
    volumeMl,
    type: recipe.type,
  });
};
