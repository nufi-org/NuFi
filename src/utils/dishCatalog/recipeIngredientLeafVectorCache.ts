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
  type RawNutrient,
} from "./recipeNutrientVectorMath";

const nutrientMetadata = getUsdaNutrientsMap();

const missingValue = (): NutrientVectorValue => ({
  state: "missing",
  amount: null,
  measuredSubtotal: null,
  coverageStatus: "missing",
  measuredGrams: 0,
});

export interface LeafVectorRequest {
  component: DishRecipeComponent;
  food: DishIngredientNutrition | null;
  nutrientIds: ReadonlySet<number>;
}

interface NutrientContext {
  component: DishRecipeComponent;
  nutrientId: number;
  metadata?: { unitEn?: string | null };
}

interface RetentionContext extends NutrientContext {
  normalized: number | null;
}

const isRetentionUnchanged = (component: DishRecipeComponent): boolean =>
  component.preparationState === component.baselinePreparationState;

const applyRetention = ({
  component,
  nutrientId,
  normalized,
  metadata,
}: RetentionContext & { metadata?: unknown }): number | null => {
  void metadata;
  if (normalized === null) return null;
  if (isRetentionUnchanged(component)) return normalized;
  return normalized * (getRetentionFactor(component, nutrientId) ?? Number.NaN);
};

const getEdibleFraction = (component: DishRecipeComponent): number | null =>
  component.ediblePortionApplied ? 1 : component.ediblePortionFraction;

const isValidFraction = (fraction: number | null): fraction is number =>
  fraction !== null &&
  Number.isFinite(fraction) &&
  fraction >= 0 &&
  fraction <= 1;

const computeNutrientAmount = (
  context: NutrientContext & { normalized: number | null },
): number | null => {
  const retained = applyRetention(context);
  if (retained === null || !Number.isFinite(retained)) return null;
  const edibleFraction = getEdibleFraction(context.component);
  if (!isValidFraction(edibleFraction)) return null;
  const amount =
    (retained * edibleFraction * context.component.batchGrams) / 100;
  return Number.isFinite(amount) ? amount : null;
};

const buildLeafSignature = ({
  component,
  rawValues,
  nutrientIds,
}: {
  component: DishRecipeComponent;
  rawValues: ReadonlyMap<number, RawNutrient> | null;
  nutrientIds: ReadonlySet<number>;
}): string =>
  JSON.stringify([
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

const buildNutrientValue = (
  context: NutrientContext & { source: RawNutrient },
): NutrientVectorValue => {
  if (!Number.isFinite(context.source.amount)) return missingValue();
  const targetUnit = context.metadata?.unitEn ?? context.source.unit;
  const normalized = convertNutrientUnit(
    context.source.amount,
    context.source.unit,
    targetUnit,
  );
  const amount = computeNutrientAmount({ ...context, normalized });
  if (amount === null) return missingValue();
  return {
    state: "measured",
    amount,
    measuredSubtotal: amount,
    coverageStatus: "complete",
    measuredGrams: context.component.batchGrams,
  };
};

export class DishRecipeLeafVectorCache {
  private readonly entries = new BoundedDigestCache<NutrientVector>({
    maxSize: 256,
  });
  private buildCount = 0;

  get size(): number {
    return this.entries.size;
  }

  get vectorsBuilt(): number {
    return this.buildCount;
  }

  getVector(request: LeafVectorRequest): NutrientVector {
    const { component, food, nutrientIds } = request;
    const rawValues = getRawNutrients(
      food?.rawNutrientValues,
      component.nutrientFallback,
    );
    const signature = buildLeafSignature({ component, rawValues, nutrientIds });
    const nodeId = component.instanceId ?? component.canonicalKey;
    const cached = this.entries.lookup({ nodeId, signature });
    if (cached) return cached;

    const values = new Map<number, NutrientVectorValue>();
    for (const nutrientId of nutrientIds) {
      const source = rawValues?.get(nutrientId);
      const metadata = nutrientMetadata[String(nutrientId)];
      const value = source
        ? buildNutrientValue({ component, nutrientId, source, metadata })
        : missingValue();
      values.set(nutrientId, value);
    }
    this.buildCount += 1;
    this.entries.store({ nodeId, signature, value: values });
    return values;
  }
}
