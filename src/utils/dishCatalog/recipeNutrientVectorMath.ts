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

export interface CacheLookup {
  nodeId: string;
  signature: string;
}

export interface CacheStore<T> extends CacheLookup {
  value: T;
}

interface CacheOptions {
  maxSize: number;
}

type Fallback = VerifiedIngredientNutrientFallback | null | undefined;
type VerifiedFallback = VerifiedIngredientNutrientFallback;

const USDA_HOSTS = ["fdc.nal.usda.gov", "api.nal.usda.gov"];
const EUROFIR_HOSTS = ["eurofir.org", "eurofir.eu"];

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

const hasValidFallbackShape = (fallback: Fallback): fallback is VerifiedFallback => {
  if (fallback?.status !== "verified") return false;
  const hasSourceId =
    typeof fallback.sourceId === "string" && fallback.sourceId.trim().length > 0;
  const hasValues =
    Array.isArray(fallback.rawNutrientValues) && fallback.rawNutrientValues.length > 0;
  const hasUrl =
    typeof fallback.sourceUrl === "string" && /^https:\/\//i.test(fallback.sourceUrl);
  return hasSourceId && hasValues && hasUrl;
};

const isAuthoritativeSource = (fallback: VerifiedFallback): boolean => {
  try {
    const url = new URL(fallback.sourceUrl);
    const host = url.hostname.toLowerCase();
    if (fallback.authority === "USDA") {
      const urlId = url.pathname.match(/\/(?:food-details|food)\/(\d+)(?:\/|$)/)?.[1];
      const sourceId = fallback.sourceId.match(/\b(\d+)\b/)?.[1];
      return USDA_HOSTS.includes(host) && Boolean(urlId) && sourceId === urlId;
    }
    if (fallback.authority === "EuroFIR") {
      return EUROFIR_HOSTS.some((base) => host === base || host.endsWith(`.${base}`));
    }
    return host.length > 0;
  } catch {
    return false;
  }
};

const toRawNutrientMap = (
  fallback: VerifiedFallback,
): ReadonlyMap<number, RawNutrient> | null => {
  const values = new Map(
    (fallback.rawNutrientValues ?? [])
      .filter(({ amount }) => Number.isFinite(amount))
      .map(({ id, amount, unit }) => [id, { amount, unit }]),
  );
  return values.size > 0 ? values : null;
};

const getFallbackValues = (fallback: Fallback): ReadonlyMap<number, RawNutrient> | null => {
  if (!hasValidFallbackShape(fallback)) return null;
  if (!isAuthoritativeSource(fallback)) return null;
  return toRawNutrientMap(fallback);
};

export const isVerifiedIngredientNutrientFallback = (
  fallback: Fallback,
): boolean => getFallbackValues(fallback) !== null;

export const getUsedFallbackSourceUrl = (
  component: DishRecipeComponent,
  records: readonly NutrientRecord[] | null | undefined,
  nutrientId: number,
): string | null => {
  const fallback = component.nutrientFallback;
  const hasNutrient = (source: readonly NutrientRecord[] | null | undefined) =>
    Boolean(
      source?.some(
        (record) => record.id === nutrientId && Number.isFinite(record.amount),
      ),
    );
  const usesFallback =
    !hasNutrient(records) &&
    hasNutrient(fallback?.rawNutrientValues) &&
    isVerifiedIngredientNutrientFallback(fallback);
  return usesFallback ? fallback?.sourceUrl ?? null : null;
};

export const getRawNutrients = (
  records: readonly NutrientRecord[] | null | undefined,
  fallback: Fallback,
): ReadonlyMap<number, RawNutrient> | null => {
  const result = new Map<number, RawNutrient>();
  const validRecords = (records ?? []).filter((record) =>
    Number.isFinite(record.amount),
  );
  for (const record of validRecords) {
    result.set(record.id, { amount: record.amount, unit: record.unit });
  }
  const missingFallbacks = [...(getFallbackValues(fallback) ?? [])].filter(
    ([id]) => !result.has(id),
  );
  for (const [id, value] of missingFallbacks) result.set(id, value);
  return result.size > 0 ? result : null;
};

export const getRetentionFactor = (
  component: DishRecipeComponent,
  nutrientId: number,
): number | null => {
  const profile = component.retentionFactors;
  if (!profile || profile.applied) return null;
  if (profile.baselinePreparationState !== component.baselinePreparationState) return null;
  if (profile.targetPreparationState !== component.preparationState) return null;
  const factor = profile.factorsByNutrientId[nutrientId];
  if (factor === undefined || factor === null) return null;
  return Number.isFinite(factor) ? factor : null;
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

const collectBatchWeights = (
  components: readonly DishRecipeComponent[],
): number[] =>
  components.map(({ batchGrams, canonicalKey }) => {
    if (!Number.isFinite(batchGrams) || batchGrams < 0) {
      throw new RangeError(`Invalid grams for ${canonicalKey}`);
    }
    return batchGrams;
  });

const isAbsorbedFryingOil = (component: DishRecipeComponent): boolean =>
  component.fdcId === 2710180 &&
  component.dataset === "FNDDS" &&
  component.isFryingOilAbsorbed === true;

const assertValidFryingOil = (
  components: readonly DishRecipeComponent[],
): void => {
  const isValid = components
    .filter((component) => component.canonicalKey === "cmp.frying")
    .every(isAbsorbedFryingOil);
  if (!isValid) {
    throw new Error("cmp.frying must remain absorbed FNDDS food 2710180");
  }
};

export const sumRecipeWeights = (
  components: readonly DishRecipeComponent[],
): number => {
  assertValidFryingOil(components);
  return compensatedSum(collectBatchWeights(components));
};

const buildScaledValue = ({
  value,
  ratio,
}: {
  value: NutrientVectorValue;
  ratio: number;
}): NutrientVectorValue => {
  const amount = value.amount === null ? null : value.amount * ratio;
  const measuredSubtotal =
    value.measuredSubtotal === null ? null : value.measuredSubtotal * ratio;
  const measuredGrams = value.measuredGrams * ratio;
  const finiteCheck = [amount ?? 0, measuredSubtotal ?? 0, measuredGrams];
  if (!finiteCheck.every((item) => Number.isFinite(item))) {
    throw new RangeError("Scaled dish nutrient vector overflowed");
  }
  return { ...value, amount, measuredSubtotal, measuredGrams };
};

export const scaleNutrientVector = (
  vector: NutrientVector,
  ratio: number,
): NutrientVector => {
  if (!Number.isFinite(ratio) || ratio < 0) {
    throw new RangeError("Invalid canonical sub-dish weight ratio");
  }
  return new Map(
    [...vector].map(([id, value]) => [id, buildScaledValue({ value, ratio })]),
  );
};

export class BoundedDigestCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly maxSize: number;

  constructor(options: CacheOptions) {
    this.maxSize = options.maxSize;
  }

  get size(): number {
    return this.entries.size;
  }

  lookup({ nodeId, signature }: CacheLookup): T | undefined {
    const key = `${nodeId}|${createContentDigest(signature)}`;
    const entry = this.entries.get(key);
    if (!entry || entry.signature !== signature) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  store({ nodeId, signature, value }: CacheStore<T>): void {
    const key = `${nodeId}|${createContentDigest(signature)}`;
    this.entries.set(key, { signature, value });
    while (this.entries.size > this.maxSize) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }
}
