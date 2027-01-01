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

const MAX_COMPOSITION_CACHE_SIZE = 256;

export class DishRecipeCompositionVectorCache {
  private readonly entries = new BoundedDigestCache<CompositionVector>(
    MAX_COMPOSITION_CACHE_SIZE,
  );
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

  getCompositionVector(
    nodeId: string,
    components: readonly DishRecipeComponent[],
    foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
    nutrientIds: ReadonlySet<number>,
    ancestors: readonly string[] = [],
  ): CompositionVector {
    this.assertSafePath(nodeId, ancestors);
    const totalActiveWeightGrams = sumRecipeWeights(components);
    const componentVectors = new Map<number, NutrientVector>();
    this.clearDependencies(nodeId);
    const childDependencies = new Set<string>();
    this.dependenciesByNode.set(nodeId, childDependencies);
    const baseMasses: number[] = [];
    const oilMasses: number[] = [];

    for (const [index, component] of components.entries()) {
      let vector: NutrientVector;
      if (component.subDish) {
        if (component.isFryingOilAbsorbed) {
          throw new Error("A sub-dish cannot also be absorbed frying oil");
        }
        if (component.fdcId !== null) {
          throw new Error(
            `Sub-dish ${component.canonicalKey} cannot also map to an FDC food`,
          );
        }
        const childNodeId = component.subDish.canonicalKey;
        childDependencies.add(childNodeId);
        this.addDependency(childNodeId, nodeId);
        const child = this.getCompositionVector(
          childNodeId,
          component.subDish.components,
          foodsByFdcId,
          nutrientIds,
          [...ancestors, nodeId],
        );
        if (component.batchGrams > 0 && child.totalActiveWeightGrams === 0) {
          throw new RangeError(
            `Sub-dish ${childNodeId} has no active ingredient weight`,
          );
        }
        const ratio =
          child.totalActiveWeightGrams === 0
            ? 0
            : component.batchGrams / child.totalActiveWeightGrams;
        vector = scaleNutrientVector(child.vector, ratio);
        baseMasses.push(child.baseIngredientGrams * ratio);
        oilMasses.push(child.absorbedFryingOilGrams * ratio);
      } else {
        const food =
          component.fdcId === null
            ? null
            : foodsByFdcId.get(component.fdcId) ?? null;
        vector = this.leafCache.getVector(component, food, nutrientIds);
        if (component.isFryingOilAbsorbed) {
          oilMasses.push(component.batchGrams);
        } else {
          baseMasses.push(component.batchGrams);
        }
      }
      componentVectors.set(index, vector);
    }

    const baseIngredientGrams = compensatedSum(baseMasses);
    const absorbedFryingOilGrams = compensatedSum(oilMasses);
    const signature = JSON.stringify([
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
    const cached = this.entries.get(nodeId, signature);
    if (cached && this.dirtyNodes.has(nodeId)) {
      this.dirtyNodes.delete(nodeId);
    }
    const vector = cached
      ? cached.vector
      : this.combineVectors(components, componentVectors, nutrientIds);
    const composition = cached
      ? { ...cached, componentVectors }
      : {
          digest: createContentDigest(signature),
          totalActiveWeightGrams,
          baseIngredientGrams,
          absorbedFryingOilGrams,
          vector,
          componentVectors,
        };
    if (!cached) {
      this.buildCount += 1;
      this.entries.set(nodeId, signature, composition);
    }

    const previousDigest = this.activeDigests.get(nodeId);
    this.activeDigests.set(nodeId, composition.digest);
    if (previousDigest !== composition.digest) {
      this.invalidateParents(nodeId);
    } else {
      this.dirtyNodes.delete(nodeId);
    }
    return composition;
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

  private combineVectors(
    components: readonly DishRecipeComponent[],
    componentVectors: ReadonlyMap<number, NutrientVector>,
    nutrientIds: ReadonlySet<number>,
  ): NutrientVector {
    const active = components.filter(({ batchGrams }) => batchGrams > 0);
    const result = new Map<number, NutrientVectorValue>();
    for (const nutrientId of nutrientIds) {
      const entries = components.flatMap((component, index) =>
        component.batchGrams > 0
          ? [componentVectors.get(index)?.get(nutrientId)]
          : [],
      );
      const measured = entries.flatMap((entry) =>
        entry?.measuredSubtotal === null || entry === undefined
          ? []
          : [entry.measuredSubtotal],
      );
      const measuredSubtotal =
        measured.length > 0 ? compensatedSum(measured) : null;
      const measuredGrams = compensatedSum(
        entries.map((entry) => entry?.measuredGrams ?? 0),
      );
      const complete =
        active.length > 0 &&
        entries.every(
          (entry) => entry?.coverageStatus === "complete",
        );
      const coverageStatus = complete
        ? "complete"
        : measured.length > 0
          ? "partial"
          : "missing";
      result.set(nutrientId, {
        state: complete ? "measured" : "missing",
        amount: complete ? measuredSubtotal : null,
        measuredSubtotal,
        coverageStatus,
        measuredGrams,
      });
    }
    return result;
  }
}
