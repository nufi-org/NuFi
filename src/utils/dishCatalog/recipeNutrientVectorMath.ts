import type {
  DishRecipeComponent,
  VerifiedIngredientNutrientFallback,
} from "./recipeNutrition";

export interface RawNutrient {
  amount: number;
  unit: string | null;
}

export interface NutrientRecord extends RawNutrient {
  id: number;
}

export interface NutrientVectorValue {
  state: "measured" | "missing";
  amount: number | null;
  measuredSubtotal: number | null;
  coverageStatus: "complete" | "partial" | "missing";
  measuredGrams: number;
}

export type NutrientVector = ReadonlyMap<number, NutrientVectorValue>;

export interface CompositionVector {
  digest: string;
  totalActiveWeightGrams: number;
  baseIngredientGrams: number;
  absorbedFryingOilGrams: number;
  vector: NutrientVector;
  componentVectors: ReadonlyMap<number, NutrientVector>;
}

interface CacheEntry<T> {
  signature: string;
  value: T;
}

export const MAX_COMPOSITION_DEPTH = 32;

export const compensatedSum = (values: readonly number[]): number => {
  let sum = 0;
  let compensation = 0;
  for (const value of values) {
    const adjusted = value - compensation;
    const next = sum + adjusted;
    if (!Number.isFinite(next)) {
      throw new RangeError("Nutrient or recipe weight aggregation overflowed");
    }
    compensation = next - sum - adjusted;
    sum = next;
  }
  return sum;
};

export const createContentDigest = (signature: string): string => {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < signature.length; index += 1) {
    const code = signature.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(16)}${(second >>> 0).toString(16)}`;
};

export const makeCacheKey = (nodeId: string, signature: string): string =>
  `${nodeId}|${createContentDigest(signature)}`;

const getFallbackValues = (
  fallback: VerifiedIngredientNutrientFallback | null | undefined,
): ReadonlyMap<number, RawNutrient> | null => {
  if (
    fallback?.status !== "verified" ||
    typeof fallback.sourceId !== "string" ||
    !fallback.sourceId.trim() ||
    !Array.isArray(fallback.rawNutrientValues) ||
    fallback.rawNutrientValues.length === 0 ||
    typeof fallback.sourceUrl !== "string" ||
    !/^https:\/\//i.test(fallback.sourceUrl)
  ) {
    return null;
  }
  try {
    const url = new URL(fallback.sourceUrl);
    const host = url.hostname.toLowerCase();
    const authoritativeHost =
      fallback.authority === "USDA"
        ? host === "fdc.nal.usda.gov" || host === "api.nal.usda.gov"
        : fallback.authority === "EuroFIR"
          ? host === "eurofir.org" ||
            host.endsWith(".eurofir.org") ||
            host === "eurofir.eu" ||
            host.endsWith(".eurofir.eu")
          : host.length > 0;
    if (!authoritativeHost) return null;
    if (fallback.authority === "USDA") {
      const urlId = url.pathname.match(
        /\/(?:food-details|food)\/(\d+)(?:\/|$)/,
      )?.[1];
      const sourceId = fallback.sourceId.match(/\b(\d+)\b/)?.[1];
      if (!urlId || sourceId !== urlId) return null;
    }
  } catch {
    return null;
  }
  const values = new Map(
    fallback.rawNutrientValues
      .filter(({ amount }) => Number.isFinite(amount))
      .map(({ id, amount, unit }) => [id, { amount, unit }]),
  );
  return values.size > 0 ? values : null;
};

export const isVerifiedIngredientNutrientFallback = (
  fallback: VerifiedIngredientNutrientFallback | null | undefined,
): boolean => getFallbackValues(fallback) !== null;

export const getUsedFallbackSourceUrl = (
  component: DishRecipeComponent,
  records: readonly NutrientRecord[] | null | undefined,
  nutrientId: number,
): string | null => {
  const hasLocalValue = records?.some(
    (record) => record.id === nutrientId && Number.isFinite(record.amount),
  );
  const hasFallbackValue = component.nutrientFallback?.rawNutrientValues?.some(
    (record) => record.id === nutrientId && Number.isFinite(record.amount),
  );
  return !hasLocalValue &&
    hasFallbackValue &&
    isVerifiedIngredientNutrientFallback(component.nutrientFallback)
    ? component.nutrientFallback?.sourceUrl ?? null
    : null;
};

export const getRawNutrients = (
  records: readonly NutrientRecord[] | null | undefined,
  fallback: VerifiedIngredientNutrientFallback | null | undefined,
): ReadonlyMap<number, RawNutrient> | null => {
  const result = new Map<number, RawNutrient>();
  for (const record of records ?? []) {
    if (Number.isFinite(record.amount)) {
      result.set(record.id, { amount: record.amount, unit: record.unit });
    }
  }
  for (const [id, value] of getFallbackValues(fallback) ?? []) {
    if (!result.has(id)) result.set(id, value);
  }
  return result.size > 0 ? result : null;
};

export const getRetentionFactor = (
  component: DishRecipeComponent,
  nutrientId: number,
): number | null => {
  const profile = component.retentionFactors;
  if (
    !profile ||
    profile.applied ||
    profile.baselinePreparationState !== component.baselinePreparationState ||
    profile.targetPreparationState !== component.preparationState
  ) {
    return null;
  }
  const factor = profile.factorsByNutrientId[nutrientId];
  return factor !== undefined && factor !== null && Number.isFinite(factor)
    ? factor
    : null;
};

export const vectorSignature = (vector: NutrientVector): string =>
  JSON.stringify(
    [...vector]
      .sort(([left], [right]) => left - right)
      .map(([id, value]) => [
        id,
        value.state,
        value.amount,
        value.measuredSubtotal,
        value.coverageStatus,
        value.measuredGrams,
      ]),
  );

export const sumRecipeWeights = (
  components: readonly DishRecipeComponent[],
): number => {
  const weights = components.map(({ batchGrams, canonicalKey }) => {
    if (!Number.isFinite(batchGrams) || batchGrams < 0) {
      throw new RangeError(`Invalid grams for ${canonicalKey}`);
    }
    return batchGrams;
  });
  for (const component of components) {
    if (
      component.canonicalKey === "cmp.frying" &&
      (component.fdcId !== 2710180 ||
        component.dataset !== "FNDDS" ||
        component.isFryingOilAbsorbed !== true)
    ) {
      throw new Error("cmp.frying must remain absorbed FNDDS food 2710180");
    }
  }
  return compensatedSum(weights);
};

export const scaleNutrientVector = (
  vector: NutrientVector,
  ratio: number,
): NutrientVector => {
  if (!Number.isFinite(ratio) || ratio < 0) {
    throw new RangeError("Invalid canonical sub-dish weight ratio");
  }
  return new Map(
    [...vector].map(([id, value]) => {
      const amount =
        value.amount === null ? null : value.amount * ratio;
      const measuredSubtotal =
        value.measuredSubtotal === null
          ? null
          : value.measuredSubtotal * ratio;
      const measuredGrams = value.measuredGrams * ratio;
      if (
        (amount !== null && !Number.isFinite(amount)) ||
        (measuredSubtotal !== null && !Number.isFinite(measuredSubtotal)) ||
        !Number.isFinite(measuredGrams)
      ) {
        throw new RangeError("Scaled dish nutrient vector overflowed");
      }
      return [id, { ...value, amount, measuredSubtotal, measuredGrams }];
    }),
  );
};

export class BoundedDigestCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();

  constructor(private readonly maxSize: number) {}

  get size(): number {
    return this.entries.size;
  }

  get(nodeId: string, signature: string): T | undefined {
    const key = makeCacheKey(nodeId, signature);
    const entry = this.entries.get(key);
    if (!entry || entry.signature !== signature) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(nodeId: string, signature: string, value: T): void {
    const key = makeCacheKey(nodeId, signature);
    this.entries.set(key, { signature, value });
    while (this.entries.size > this.maxSize) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }
}
