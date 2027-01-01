import type {
  DishIngredientNutrition,
  DishRecipeComponent,
} from "./recipeNutrition";
import { DishRecipeLeafVectorCache } from "./recipeIngredientLeafVectorCache";
import {
  BoundedDigestCache,
  MAX_COMPOSITION_DEPTH,
  compensatedSum,
  createContentDigest,
  scaleNutrientVector,
  sumRecipeWeights,
  vectorSignature,
  type CompositionVector,
  type NutrientVector,
  type NutrientVectorValue,
} from "./recipeNutrientVectorMath";

interface CompositionRequest {
  nodeId: string;
  components: readonly DishRecipeComponent[];
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>;
  nutrientIds: ReadonlySet<number>;
  ancestors?: readonly string[];
}

interface CompositionScope {
  nodeId: string;
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>;
  nutrientIds: ReadonlySet<number>;
  ancestors: readonly string[];
}

interface ComponentMasses {
  baseMasses: number[];
  oilMasses: number[];
}

interface CollectedComponents extends ComponentMasses {
  componentVectors: Map<number, NutrientVector>;
}

interface CompositionSignatureInput {
  totalActiveWeightGrams: number;
  baseIngredientGrams: number;
  absorbedFryingOilGrams: number;
  components: readonly DishRecipeComponent[];
  componentVectors: ReadonlyMap<number, NutrientVector>;
}

interface CompositionResultInput {
  nodeId: string;
  components: readonly DishRecipeComponent[];
  nutrientIds: ReadonlySet<number>;
  totalActiveWeightGrams: number;
  baseIngredientGrams: number;
  absorbedFryingOilGrams: number;
  signature: string;
  componentVectors: Map<number, NutrientVector>;
}

const collectMeasuredSubtotals = (
  entries: (NutrientVectorValue | undefined)[],
): number[] =>
  entries.flatMap((entry) => {
    if (entry === undefined || entry.measuredSubtotal === null) return [];
    return [entry.measuredSubtotal];
  });

const isCompleteEntry = (entry: NutrientVectorValue | undefined): boolean =>
  entry?.coverageStatus === "complete";

const buildCompositionSignature = ({
  totalActiveWeightGrams,
  baseIngredientGrams,
  absorbedFryingOilGrams,
  components,
  componentVectors,
}: CompositionSignatureInput): string =>
  JSON.stringify([
    totalActiveWeightGrams,
    baseIngredientGrams,
    absorbedFryingOilGrams,
    components.flatMap((component, index) =>
      component.batchGrams > 0
        ? [
            [
              component.batchGrams,
              vectorSignature(componentVectors.get(index) ?? new Map()),
            ],
          ]
        : [],
    ),
  ]);

export class DishRecipeCompositionVectorCache {
  private readonly entries = new BoundedDigestCache<CompositionVector>({
    maxSize: 256,
  });
  private readonly activeDigests = new Map<string, string>();
  private readonly reverseDependencies = new Map<string, Set<string>>();
  private readonly dependenciesByNode = new Map<string, Set<string>>();
  private readonly dirtyNodes = new Set<string>();
  private buildCount = 0;

  constructor(private readonly leafCache: DishRecipeLeafVectorCache) {}

  get size(): number {
    return this.entries.size;
  }

  get vectorsBuilt(): number {
    return this.buildCount;
  }

  getCompositionVector(request: CompositionRequest): CompositionVector {
    const ancestors = request.ancestors ?? [];
    const scope: CompositionScope = {
      nodeId: request.nodeId,
      foodsByFdcId: request.foodsByFdcId,
      nutrientIds: request.nutrientIds,
      ancestors,
    };
    this.assertSafePath(scope.nodeId, ancestors);
    const totalActiveWeightGrams = sumRecipeWeights(request.components);
    this.clearDependencies(scope.nodeId);
    const childDependencies = new Set<string>();
    this.dependenciesByNode.set(scope.nodeId, childDependencies);
    const collected = this.collectComponents({
      components: request.components,
      scope,
      childDependencies,
    });
    const baseIngredientGrams = compensatedSum(collected.baseMasses);
    const absorbedFryingOilGrams = compensatedSum(collected.oilMasses);
    const signature = buildCompositionSignature({
      totalActiveWeightGrams,
      baseIngredientGrams,
      absorbedFryingOilGrams,
      components: request.components,
      componentVectors: collected.componentVectors,
    });
    return this.finalizeComposition({
      nodeId: scope.nodeId,
      components: request.components,
      nutrientIds: request.nutrientIds,
      totalActiveWeightGrams,
      baseIngredientGrams,
      absorbedFryingOilGrams,
      signature,
      componentVectors: collected.componentVectors,
    });
  }

  private collectComponents({
    components,
    scope,
    childDependencies,
  }: {
    components: readonly DishRecipeComponent[];
    scope: CompositionScope;
    childDependencies: Set<string>;
  }): CollectedComponents {
    const componentVectors = new Map<number, NutrientVector>();
    const masses: ComponentMasses = { baseMasses: [], oilMasses: [] };
    for (const [index, component] of components.entries()) {
      const vector = component.subDish
        ? this.collectSubDishVector({
            component,
            scope,
            childDependencies,
            masses,
          })
        : this.collectLeafVector({ component, scope, masses });
      componentVectors.set(index, vector);
    }
    return { componentVectors, ...masses };
  }

  private collectSubDishVector({
    component,
    scope,
    childDependencies,
    masses,
  }: {
    component: DishRecipeComponent;
    scope: CompositionScope;
    childDependencies: Set<string>;
    masses: ComponentMasses;
  }): NutrientVector {
    this.assertValidSubDish(component);
    const subDish = component.subDish;
    if (!subDish) throw new Error("Sub-dish is required");
    const childNodeId = subDish.canonicalKey;
    childDependencies.add(childNodeId);
    this.addDependency(childNodeId, scope.nodeId);
    const child = this.getCompositionVector({
      nodeId: childNodeId,
      components: subDish.components,
      foodsByFdcId: scope.foodsByFdcId,
      nutrientIds: scope.nutrientIds,
      ancestors: [...scope.ancestors, scope.nodeId],
    });
    const ratio = this.getSubDishRatio({ component, child, childNodeId });
    masses.baseMasses.push(child.baseIngredientGrams * ratio);
    masses.oilMasses.push(child.absorbedFryingOilGrams * ratio);
    return scaleNutrientVector(child.vector, ratio);
  }

  private assertValidSubDish(component: DishRecipeComponent): void {
    if (component.isFryingOilAbsorbed) {
      throw new Error("A sub-dish cannot also be absorbed frying oil");
    }
    if (component.fdcId !== null) {
      throw new Error(
        `Sub-dish ${component.canonicalKey} cannot also map to an FDC food`,
      );
    }
  }

  private getSubDishRatio({
    component,
    child,
    childNodeId,
  }: {
    component: DishRecipeComponent;
    child: CompositionVector;
    childNodeId: string;
  }): number {
    if (component.batchGrams > 0 && child.totalActiveWeightGrams === 0) {
      throw new RangeError(
        `Sub-dish ${childNodeId} has no active ingredient weight`,
      );
    }
    return child.totalActiveWeightGrams === 0
      ? 0
      : component.batchGrams / child.totalActiveWeightGrams;
  }

  private collectLeafVector({
    component,
    scope,
    masses,
  }: {
    component: DishRecipeComponent;
    scope: CompositionScope;
    masses: ComponentMasses;
  }): NutrientVector {
    const food =
      component.fdcId === null
        ? null
        : scope.foodsByFdcId.get(component.fdcId) ?? null;
    const vector = this.leafCache.getVector({
      component,
      food,
      nutrientIds: scope.nutrientIds,
    });
    if (component.isFryingOilAbsorbed) {
      masses.oilMasses.push(component.batchGrams);
    } else {
      masses.baseMasses.push(component.batchGrams);
    }
    return vector;
  }

  private finalizeComposition(
    input: CompositionResultInput,
  ): CompositionVector {
    const cached = this.entries.lookup({
      nodeId: input.nodeId,
      signature: input.signature,
    });
    if (cached && this.dirtyNodes.has(input.nodeId)) {
      this.dirtyNodes.delete(input.nodeId);
    }
    const composition = this.buildComposition(input, cached);
    if (!cached) {
      this.buildCount += 1;
      this.entries.store({
        nodeId: input.nodeId,
        signature: input.signature,
        value: composition,
      });
    }
    this.updateDigest(input.nodeId, composition.digest);
    return composition;
  }

  private buildComposition(
    input: CompositionResultInput,
    cached: CompositionVector | undefined,
  ): CompositionVector {
    const vector =
      cached?.vector ??
      this.combineVectors({
        components: input.components,
        componentVectors: input.componentVectors,
        nutrientIds: input.nutrientIds,
      });
    if (cached) return { ...cached, componentVectors: input.componentVectors };
    return {
      digest: createContentDigest(input.signature),
      totalActiveWeightGrams: input.totalActiveWeightGrams,
      baseIngredientGrams: input.baseIngredientGrams,
      absorbedFryingOilGrams: input.absorbedFryingOilGrams,
      vector,
      componentVectors: input.componentVectors,
    };
  }

  private updateDigest(nodeId: string, digest: string): void {
    const previousDigest = this.activeDigests.get(nodeId);
    this.activeDigests.set(nodeId, digest);
    if (previousDigest !== digest) {
      this.invalidateParents(nodeId);
    } else {
      this.dirtyNodes.delete(nodeId);
    }
  }

  private assertSafePath(
    nodeId: string,
    ancestors: readonly string[],
  ): void {
    if (ancestors.includes(nodeId)) {
      throw new Error(
        `Circular dish composition: ${[...ancestors, nodeId].join(" -> ")}`,
      );
    }
    if (ancestors.length >= MAX_COMPOSITION_DEPTH) {
      throw new RangeError(
        `Dish composition exceeds maximum depth ${MAX_COMPOSITION_DEPTH}`,
      );
    }
  }

  private clearDependencies(nodeId: string): void {
    for (const previousChild of this.dependenciesByNode.get(nodeId) ?? []) {
      this.reverseDependencies.get(previousChild)?.delete(nodeId);
    }
  }

  private addDependency(childNodeId: string, parentNodeId: string): void {
    let parents = this.reverseDependencies.get(childNodeId);
    if (!parents) {
      parents = new Set();
      this.reverseDependencies.set(childNodeId, parents);
    }
    parents.add(parentNodeId);
  }

  private invalidateParents(changedNodeId: string): void {
    for (const parent of this.reverseDependencies.get(changedNodeId) ?? []) {
      this.dirtyNodes.add(parent);
    }
  }

  private combineVectors({
    components,
    componentVectors,
    nutrientIds,
  }: {
    components: readonly DishRecipeComponent[];
    componentVectors: ReadonlyMap<number, NutrientVector>;
    nutrientIds: ReadonlySet<number>;
  }): NutrientVector {
    const activeCount = components.filter(
      ({ batchGrams }) => batchGrams > 0,
    ).length;
    const result = new Map<number, NutrientVectorValue>();
    for (const nutrientId of nutrientIds) {
      const entries = components.flatMap((component, index) =>
        component.batchGrams > 0
          ? [componentVectors.get(index)?.get(nutrientId)]
          : [],
      );
      result.set(
        nutrientId,
        this.combineNutrientEntries({ entries, activeCount }),
      );
    }
    return result;
  }

  private combineNutrientEntries({
    entries,
    activeCount,
  }: {
    entries: (NutrientVectorValue | undefined)[];
    activeCount: number;
  }): NutrientVectorValue {
    const measured = collectMeasuredSubtotals(entries);
    const measuredSubtotal = measured.length > 0 ? compensatedSum(measured) : null;
    const measuredGrams = compensatedSum(
      entries.map((entry) => entry?.measuredGrams ?? 0),
    );
    const complete = activeCount > 0 && entries.every(isCompleteEntry);
    const coverageStatus = complete
      ? "complete"
      : measured.length > 0
        ? "partial"
        : "missing";
    return {
      state: complete ? "measured" : "missing",
      amount: complete ? measuredSubtotal : null,
      measuredSubtotal,
      coverageStatus,
      measuredGrams,
    };
  }
}
