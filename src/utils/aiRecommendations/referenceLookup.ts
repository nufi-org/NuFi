import type { Food } from "@/src/screens/home/types";
import {
  TAXONOMY_VERSION,
  normalizeUsdaDataType,
  type UsdaDataType,
} from "@/src/utils/foodTaxonomy";
import {
  ADVISOR_CONTRACT_VERSIONS,
  RULESET_VERSION,
  SCHEMA_VERSION,
  buildLookupCacheKey,
  invalidateVersionedAdvisorCache,
  isCacheEnvelopeCurrent,
  type AdvisorContractVersions,
} from "./contracts";
import {
  classifyFoodReference,
  type FoodReferenceLookupQuery,
} from "./referenceLookup/classificationRules";
import type {
  ExtractedFoodNutrients,
  FoodReferenceLookupProvider,
  FoodReferenceLookupResult,
  GroundingStatus,
  LookupErrorReason,
  MatchConfidence,
  NutrientSourceType,
} from "./types";

export {
  FRIED_OR_HEAVY_NAME_REGEX,
  INDUSTRIAL_UPF_NAME_REGEX,
  MODERATE_CATEGORY_IDS,
  PROCESSED_CAUTION_CATEGORY_IDS,
  REF_FAO_NOVA_2019,
  REF_FAO_USDA,
  REF_FAO_WHO,
  REF_WHO_2023,
  SUGARY_BEVERAGE_OR_JUICE_REGEX,
  TRADITIONAL_MODERATE_NAME_REGEX,
  ULTRA_PROCESSED_CATEGORY_IDS,
  WHOLE_FOOD_CATEGORY_IDS,
  WHOLE_FOOD_NAME_REGEX,
  type FoodReferenceLookupQuery,
} from "./referenceLookup/classificationRules";

const EXTERNAL_LOOKUP_CACHE_TTL_MS = 1000 * 60 * 15;
const EXTERNAL_LOOKUP_CACHE_MAX = 250;
const externalLookupCache = new Map<
  string,
  {
    cachedAt: number;
    schemaVersion: string;
    taxonomyVersion: string;
    rulesetVersion: string;
    result: FoodReferenceLookupResult;
  }
>();

export const clearReferenceLookupCache = (): void => {
  externalLookupCache.clear();
};

export const invalidateStaleReferenceLookupCache = (
  expected: string | AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): number => {
  const expectedVersions: AdvisorContractVersions =
    typeof expected === "string"
      ? {
          schemaVersion: SCHEMA_VERSION,
          taxonomyVersion: expected,
          rulesetVersion: RULESET_VERSION,
        }
      : expected;
  return invalidateVersionedAdvisorCache(externalLookupCache, expectedVersions);
};

export const getReferenceLookupCacheSize = (): number => externalLookupCache.size;

const classifyProviderError = (err: unknown): LookupErrorReason => {
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err ?? "").toLowerCase();
  if (/429|rate.?limit|quota|too many requests/.test(msg)) return "rate_limited";
  if (/timeout|timed out|abort/.test(msg)) return "timeout";
  return "unavailable";
};

export const resolveGroundingStatus = (
  lookup: Pick<
    FoodReferenceLookupResult,
    | "lookupStatus"
    | "matchConfidence"
    | "lookupErrorReason"
    | "isContextDependent"
    | "groundingStatus"
  >,
): GroundingStatus => {
  if (lookup.lookupErrorReason) return "unverified";
  if (lookup.lookupStatus === "unverified_lookup") return "unverified";
  if (lookup.lookupStatus === "context_dependent" || lookup.isContextDependent) {
    return "ambiguous";
  }
  if (lookup.groundingStatus) return lookup.groundingStatus;
  if (lookup.matchConfidence === "low") return "low_confidence";
  return "verified";
};

interface ExternalLookupQuery {
  name: string;
  categoryId?: number;
  fdcId?: number | null;
  dataType?: UsdaDataType | string | null;
  ingredientsText?: string;
}

const deriveMatchConfidence = (
  raw: FoodReferenceLookupResult,
): MatchConfidence => {
  if (raw.matchConfidence) return raw.matchConfidence;
  if (raw.lookupStatus === "verified") return "high";
  if (raw.lookupStatus === "context_dependent") return "medium";
  return "low";
};

const normalizeExternalResult = (
  raw: FoodReferenceLookupResult,
  query: ExternalLookupQuery,
  normalizedDataType: UsdaDataType,
  ingredientsInspected: boolean,
): FoodReferenceLookupResult => {
  const matchConfidence = deriveMatchConfidence(raw);
  const lookupErrorReason = raw.lookupErrorReason ?? null;
  return {
    ...raw,
    sourceType: raw.sourceType ?? "external_provider",
    matchConfidence,
    lookupErrorReason,
    groundingStatus: resolveGroundingStatus({
      lookupStatus: raw.lookupStatus,
      matchConfidence,
      lookupErrorReason,
      isContextDependent: raw.isContextDependent,
      groundingStatus: raw.groundingStatus,
    }),
    fdcId: raw.fdcId ?? (typeof query.fdcId === "number" ? query.fdcId : null),
    dataType: raw.dataType ?? normalizedDataType,
    ingredientsInspected: raw.ingredientsInspected ?? ingredientsInspected,
    ingredientCompleteness:
      raw.ingredientCompleteness ?? (ingredientsInspected ? "complete" : "missing"),
    sourceSyncDate: raw.sourceSyncDate ?? null,
    referenceCitation: raw.referenceCitation ?? raw.sourceName ?? null,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
    fromCache: false,
  };
};

const buildProviderErrorResult = (
  err: unknown,
  query: ExternalLookupQuery,
  normalizedDataType: UsdaDataType,
  ingredientsInspected: boolean,
): FoodReferenceLookupResult => ({
  lookupStatus: "unverified_lookup",
  novaGroup: null,
  sourceName: null,
  sourceNoteKey: "aiRecommendation.lookup.unverifiedLimitNote",
  isContextDependent: false,
  sourceType: "unverified",
  matchConfidence: "low",
  lookupErrorReason: classifyProviderError(err),
  groundingStatus: "unverified",
  fdcId: typeof query.fdcId === "number" ? query.fdcId : null,
  dataType: normalizedDataType,
  ingredientsInspected,
  ingredientCompleteness: ingredientsInspected ? "complete" : "missing",
  sourceSyncDate: null,
  referenceCitation: null,
  schemaVersion: SCHEMA_VERSION,
  taxonomyVersion: TAXONOMY_VERSION,
  rulesetVersion: RULESET_VERSION,
  fromCache: false,
});

export const resolveWithExternalLookupCache = (
  provider: FoodReferenceLookupProvider,
  query: ExternalLookupQuery,
): FoodReferenceLookupResult | null => {
  const cacheKey = buildLookupCacheKey({
    name: query.name,
    categoryId: query.categoryId,
    fdcId: query.fdcId,
    dataType: query.dataType,
    ingredientsText: query.ingredientsText,
  });
  const nowMs = Date.now();
  const cached = externalLookupCache.get(cacheKey);
  if (
    cached &&
    isCacheEnvelopeCurrent(cached, ADVISOR_CONTRACT_VERSIONS) &&
    nowMs - cached.cachedAt <= EXTERNAL_LOOKUP_CACHE_TTL_MS
  ) {
    return { ...cached.result, fromCache: true };
  }
  if (cached && !isCacheEnvelopeCurrent(cached, ADVISOR_CONTRACT_VERSIONS)) {
    externalLookupCache.delete(cacheKey);
  }

  const ingredientsInspected = Boolean((query.ingredientsText ?? "").trim());
  const normalizedDataType = normalizeUsdaDataType(
    query.dataType ?? null,
    query.categoryId,
  );

  try {
    const raw = provider(query);
    if (!raw) return null;
    const normalized = normalizeExternalResult(
      raw,
      query,
      normalizedDataType,
      ingredientsInspected,
    );
    if (externalLookupCache.size >= EXTERNAL_LOOKUP_CACHE_MAX) {
      const oldestKey = externalLookupCache.keys().next().value;
      if (oldestKey) externalLookupCache.delete(oldestKey);
    }
    externalLookupCache.set(cacheKey, {
      cachedAt: nowMs,
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
      result: normalized,
    });
    return normalized;
  } catch (err) {
    return buildProviderErrorResult(
      err,
      query,
      normalizedDataType,
      ingredientsInspected,
    );
  }
};

const attachLookupContractMetadata = (
  result: FoodReferenceLookupResult,
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult => {
  const ingredientsInspected = Boolean((query.ingredientsText ?? "").trim());
  return {
    ...result,
    fdcId:
      result.fdcId ?? (typeof query.fdcId === "number" ? query.fdcId : null),
    dataType:
      result.dataType ??
      normalizeUsdaDataType(query.dataType ?? null, query.categoryId),
    ingredientsInspected: result.ingredientsInspected ?? ingredientsInspected,
    ingredientCompleteness:
      result.ingredientCompleteness ??
      (ingredientsInspected ? "complete" : "missing"),
    sourceSyncDate: result.sourceSyncDate ?? null,
    referenceCitation: result.referenceCitation ?? result.sourceName ?? null,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
  };
};

export const lookupFoodClassification = (
  query: FoodReferenceLookupQuery,
): FoodReferenceLookupResult =>
  attachLookupContractMetadata(classifyFoodReference(query), query);

const USDA_SOURCES = new Set(["foundation", "sr_legacy", "fndds"]);

const hasCatalogIdentifier = (food: Partial<Food>): boolean => {
  if (typeof food.food_code === "number" && food.food_code > 0) return true;
  if (
    typeof food.food_code === "string" &&
    food.food_code.trim().length > 0 &&
    food.food_code !== "0"
  ) {
    return true;
  }
  return (
    (typeof food.wweia_category_number === "number" &&
      food.wweia_category_number > 0) ||
    (typeof food.category_id === "number" && food.category_id > 0)
  );
};

export const resolveNutrientMathGrounding = (
  food: Partial<Food>,
  nutrients: ExtractedFoodNutrients,
): {
  nutrientSourceType: NutrientSourceType;
  nutrientMatchConfidence: MatchConfidence;
} => {
  const hasMacroSignals =
    nutrients.calories > 0 ||
    nutrients.protein > 0 ||
    nutrients.carbs > 0 ||
    nutrients.fat > 0;
  if (!hasMacroSignals) {
    return { nutrientSourceType: "unknown", nutrientMatchConfidence: "low" };
  }

  const idStr = typeof food.id === "string" ? food.id : "";
  if (
    (typeof food.food_source === "string" && USDA_SOURCES.has(food.food_source)) ||
    idStr.startsWith("usda-")
  ) {
    return { nutrientSourceType: "usda_fdc", nutrientMatchConfidence: "high" };
  }
  if (food.food_source === "addon" || idStr.startsWith("addon-")) {
    const hasRichMicros =
      nutrients.sodiumMg > 0 ||
      nutrients.potassiumMg > 0 ||
      nutrients.fiber > 0 ||
      nutrients.ironMg > 0 ||
      nutrients.calciumMg > 0 ||
      nutrients.vitaminCMg > 0;
    return {
      nutrientSourceType: "app_catalog",
      nutrientMatchConfidence: hasRichMicros ? "high" : "medium",
    };
  }
  if (
    food.category_description === "Custom food" ||
    idStr.startsWith("custom-")
  ) {
    return { nutrientSourceType: "custom_user", nutrientMatchConfidence: "medium" };
  }
  if (hasCatalogIdentifier(food)) {
    const hasRichMicros =
      nutrients.sodiumMg > 0 || nutrients.potassiumMg > 0 || nutrients.fiber > 0;
    return {
      nutrientSourceType: "app_catalog",
      nutrientMatchConfidence: hasRichMicros ? "high" : "medium",
    };
  }
  return { nutrientSourceType: "custom_user", nutrientMatchConfidence: "low" };
};

export const isVerifiedUltraProcessedEntry = (
  name: string,
  categoryId?: number,
): boolean => {
  const result = lookupFoodClassification({ name, categoryId });
  return result.lookupStatus === "verified" && result.novaGroup === 4;
};

export const getFoodIngredientsText = (
  food: Partial<Food>,
): string | undefined => {
  const raw = food as Partial<Food> & {
    ingredients?: string;
    ingredients_text?: string;
  };
  if (typeof raw.ingredients_text === "string" && raw.ingredients_text.trim()) {
    return raw.ingredients_text.trim();
  }
  if (typeof raw.ingredients === "string" && raw.ingredients.trim()) {
    return raw.ingredients.trim();
  }
  return undefined;
};
