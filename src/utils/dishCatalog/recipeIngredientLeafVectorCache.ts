import usdaMetadata from "@/src/assets/data/usda_metadata.json";
import { getUsdaNutrientsMap } from "@/src/utils/usda/usdaSearchAndHydration";
import type {
  DishIngredientNutrition,
  DishRecipeComponent,
} from "./recipeNutrition";
import { convertNutrientUnit } from "./recipeNutrientUnits";
import {
  BoundedDigestCache,
  getRawNutrients,
  getRetentionFactor,
  type NutrientVector,
  type NutrientVectorValue,
} from "./recipeNutrientVectorMath";

const nutrientMetadata = getUsdaNutrientsMap();
const MAX_LEAF_CACHE_SIZE = 256;

const missingValue = (): NutrientVectorValue => ({
  state: "missing",
  amount: null,
  measuredSubtotal: null,
  coverageStatus: "missing",
  measuredGrams: 0,
});

export class DishRecipeLeafVectorCache {
  private readonly entries = new BoundedDigestCache<NutrientVector>(
    MAX_LEAF_CACHE_SIZE,
  );
  private buildCount = 0;

  get size(): number {
    return this.entries.size;
  }

  get vectorsBuilt(): number {
    return this.buildCount;
  }

  getVector(
    component: DishRecipeComponent,
    food: DishIngredientNutrition | null,
    nutrientIds: ReadonlySet<number>,
  ): NutrientVector {
    const rawValues = getRawNutrients(
      food?.rawNutrientValues,
      component.nutrientFallback,
    );
    const signature = JSON.stringify([
      component.instanceId ?? component.canonicalKey,
      component.fdcId,
      component.batchGrams,
      component.preparationState,
      component.baselinePreparationState,
      component.ediblePortionFraction,
      component.ediblePortionApplied,
      component.retentionFactors,
      rawValues === null ? null : [...rawValues].sort(([a], [b]) => a - b),
      [...nutrientIds].sort((a, b) => a - b),
      usdaMetadata.version,
    ]);
    const cached = this.entries.get(
      component.instanceId ?? component.canonicalKey,
      signature,
    );
    if (cached) return cached;

    const values = new Map<number, NutrientVectorValue>();
    for (const nutrientId of nutrientIds) {
      const source = rawValues?.get(nutrientId);
      const metadata = nutrientMetadata[String(nutrientId)];
      if (!source || !Number.isFinite(source.amount)) {
        values.set(nutrientId, missingValue());
        continue;
      }
      const targetUnit = metadata?.unitEn ?? source.unit;
      const normalized = convertNutrientUnit(
        source.amount,
        source.unit,
        targetUnit,
      );
      const retained =
        normalized === null
          ? null
          : component.preparationState === component.baselinePreparationState
            ? normalized
            : normalized *
              (getRetentionFactor(component, nutrientId) ?? Number.NaN);
      const edibleFraction =
        component.ediblePortionApplied ||
        component.ediblePortionFraction === null
          ? component.ediblePortionApplied
            ? 1
            : null
          : component.ediblePortionFraction;
      const amount =
        retained === null ||
        !Number.isFinite(retained) ||
        edibleFraction === null ||
        !Number.isFinite(edibleFraction) ||
        edibleFraction < 0 ||
        edibleFraction > 1
          ? null
          : (retained * edibleFraction * component.batchGrams) / 100;
      values.set(
        nutrientId,
        amount === null || !Number.isFinite(amount)
          ? missingValue()
          : {
              state: "measured",
              amount,
              measuredSubtotal: amount,
              coverageStatus: "complete",
              measuredGrams: component.batchGrams,
            },
      );
    }

    this.buildCount += 1;
    this.entries.set(
      component.instanceId ?? component.canonicalKey,
      signature,
      values,
    );
    return values;
  }
}
