import { getUsdaNutrientsMap } from "@/src/utils/usda/usdaSearchAndHydration";
import type {
  DishIngredientNutrition,
  DishRecipeComponent,
} from "./recipeNutrition";
import { DishRecipeCompositionVectorCache } from "./recipeCompositionVectorCache";
import { DishRecipeLeafVectorCache } from "./recipeIngredientLeafVectorCache";
import {
  MAX_COMPOSITION_DEPTH,
  type CompositionVector,
} from "./recipeNutrientVectorMath";

export {
  getUsedFallbackSourceUrl,
  isVerifiedIngredientNutrientFallback,
  type CompositionVector,
  type NutrientVector,
  type NutrientVectorValue,
} from "./recipeNutrientVectorMath";

const nutrientMetadata = getUsdaNutrientsMap();

export class DishRecipeIngredientVectorCache {
  private readonly leafVectors = new DishRecipeLeafVectorCache();
  private readonly compositions = new DishRecipeCompositionVectorCache(
    this.leafVectors,
  );

  get size(): number {
    return this.leafVectors.size + this.compositions.size;
  }

  get vectorsBuilt(): number {
    return this.leafVectors.vectorsBuilt;
  }

  get compositionVectorsBuilt(): number {
    return this.compositions.vectorsBuilt;
  }

  getCompositionVector(
    nodeId: string,
    components: readonly DishRecipeComponent[],
    foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
    nutrientIds: ReadonlySet<number>,
  ): CompositionVector {
    return this.compositions.getCompositionVector({
      nodeId,
      components,
      foodsByFdcId,
      nutrientIds,
    });
  }
}

interface VisitState {
  components: readonly DishRecipeComponent[];
  depth: number;
  ancestors: readonly string[];
  ids: Set<number>;
}

const assertValidDepth = (depth: number): void => {
  if (depth > MAX_COMPOSITION_DEPTH) {
    throw new RangeError(
      `Dish composition exceeds maximum depth ${MAX_COMPOSITION_DEPTH}`,
    );
  }
};

const assertNoCycle = (nodeId: string, ancestors: readonly string[]): void => {
  if (ancestors.includes(nodeId)) {
    throw new Error(
      `Circular dish composition: ${[...ancestors, nodeId].join(" -> ")}`,
    );
  }
};

const addFallbackNutrientIds = (
  component: DishRecipeComponent,
  ids: Set<number>,
): void => {
  for (const nutrient of component.nutrientFallback?.rawNutrientValues ?? []) {
    ids.add(nutrient.id);
  }
};

const visitComponents = (state: VisitState): void => {
  assertValidDepth(state.depth);
  for (const component of state.components) {
    addFallbackNutrientIds(component, state.ids);
    const subDish = component.subDish;
    if (!subDish) continue;
    const nodeId = subDish.canonicalKey;
    assertNoCycle(nodeId, state.ancestors);
    visitComponents({
      components: subDish.components,
      depth: state.depth + 1,
      ancestors: [...state.ancestors, nodeId],
      ids: state.ids,
    });
  }
};

export const getRecipeNutrientIds = (
  components: readonly DishRecipeComponent[],
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
): Set<number> => {
  const ids = new Set<number>(Object.keys(nutrientMetadata).map(Number));
  for (const food of foodsByFdcId.values()) {
    for (const nutrient of food?.rawNutrientValues ?? []) ids.add(nutrient.id);
  }
  visitComponents({ components, depth: 0, ancestors: [], ids });
  return ids;
};
