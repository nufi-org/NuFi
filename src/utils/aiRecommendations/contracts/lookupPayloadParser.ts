import type {
  FoodReferenceLookupResult,
  GroundingStatus,
  RecordGroundingStatusContract,
} from "../types";
import {
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
  isPlainObject,
  recordDeprecatedFieldRead,
} from "./cacheAndTelemetry";
import {
  VALID_COARSE_GROUNDING,
  normalizeGroundingContractFields,
  normalizeNutritionalCaveats,
  orDefault,
  parseJsonObject,
  pickEnumValue,
  toFiniteNumberOrNull,
  toNonEmptyString,
  toStringArray,
  type NormalizedGroundingFields,
  type ParseContractResult,
} from "./payloadContractHelpers";

const VALID_COOKING_METHODS = new Set<
  NonNullable<FoodReferenceLookupResult["cookingMethodFlag"]>
>(["fried", "deep_fried", "creamy_butter"]);
const VALID_SOURCE_TYPES = new Set<
  NonNullable<FoodReferenceLookupResult["sourceType"]>
>([
  "off_nova_additive",
  "fao_nova_reference",
  "usda_category_rule",
  "external_provider",
  "unverified",
]);
const VALID_MATCH_CONFIDENCE = new Set<
  NonNullable<FoodReferenceLookupResult["matchConfidence"]>
>(["high", "medium", "low"]);
const VALID_ERROR_REASONS = new Set<
  NonNullable<FoodReferenceLookupResult["lookupErrorReason"]>
>(["rate_limited", "timeout", "unavailable"]);

const resolveLookupStatus = ({
  rawStatus,
  recordGroundingStatus,
}: {
  rawStatus: unknown;
  recordGroundingStatus: RecordGroundingStatusContract;
}): FoodReferenceLookupResult["lookupStatus"] => {
  if (recordGroundingStatus === "needs_ingredient_check") {
    return "context_dependent";
  }
  if (
    rawStatus === "verified" ||
    rawStatus === "context_dependent" ||
    rawStatus === "unverified_lookup"
  ) {
    return rawStatus;
  }
  if (recordGroundingStatus === "verified_item") return "verified";
  if (recordGroundingStatus === "ambiguous") return "context_dependent";
  return "unverified_lookup";
};

const resolveCoarseGrounding = ({
  rawGrounding,
  recordGroundingStatus,
}: {
  rawGrounding: unknown;
  recordGroundingStatus: RecordGroundingStatusContract;
}): GroundingStatus => {
  if (
    recordGroundingStatus === "needs_ingredient_check" ||
    recordGroundingStatus === "ambiguous"
  ) {
    return "ambiguous";
  }
  if (recordGroundingStatus === "verified_item") return "verified";
  if (recordGroundingStatus === "low_confidence") return "low_confidence";
  return pickEnumValue({
    raw: rawGrounding,
    allowed: VALID_COARSE_GROUNDING,
    fallback: "unverified",
  });
};

const createDeprecatedTracker = (deprecatedFieldsRead: string[]) => (field: string) => {
  deprecatedFieldsRead.push(field);
  recordDeprecatedFieldRead(field);
};

const hasVersionTriple = (raw: Record<string, unknown>): boolean => {
  if (typeof raw.schemaVersion !== "string") return false;
  if (typeof raw.taxonomyVersion !== "string") return false;
  return typeof raw.rulesetVersion === "string";
};

const trackLookupDeprecatedFields = ({
  raw,
  trackDeprecated,
}: {
  raw: Record<string, unknown>;
  trackDeprecated: (field: string) => void;
}): void => {
  if ("lookupStatus" in raw) trackDeprecated("lookupStatus");
  if ("sourceName" in raw && !("referenceCitation" in raw)) {
    trackDeprecated("sourceName");
  }
  if ("groundingStatus" in raw && !("recordGroundingStatus" in raw)) {
    trackDeprecated("groundingStatus");
  }
};

const resolveStringOrNull = (value: unknown): string | null => {
  if (typeof value === "string") return value;
  return null;
};

const resolveReferenceCitation = (raw: Record<string, unknown>): string | null => {
  const direct = resolveStringOrNull(raw.referenceCitation);
  if (direct !== null) return direct;
  return resolveStringOrNull(raw.sourceName);
};

const resolveDefaultLookupConfidence = (
  status: RecordGroundingStatusContract,
): NonNullable<FoodReferenceLookupResult["matchConfidence"]> => {
  if (status === "verified_item") return "high";
  if (status === "ambiguous") return "medium";
  return "low";
};

const normalizeCookingMethodFlag = (
  raw: unknown,
): FoodReferenceLookupResult["cookingMethodFlag"] => {
  if (typeof raw !== "string") return null;
  if (
    !VALID_COOKING_METHODS.has(
      raw as NonNullable<FoodReferenceLookupResult["cookingMethodFlag"]>,
    )
  ) {
    return null;
  }
  return raw as NonNullable<FoodReferenceLookupResult["cookingMethodFlag"]>;
};

const normalizeLookupErrorReason = (
  raw: unknown,
): FoodReferenceLookupResult["lookupErrorReason"] => {
  if (typeof raw !== "string") return null;
  if (
    !VALID_ERROR_REASONS.has(
      raw as NonNullable<FoodReferenceLookupResult["lookupErrorReason"]>,
    )
  ) {
    return null;
  }
  return raw as NonNullable<FoodReferenceLookupResult["lookupErrorReason"]>;
};

const resolveBooleanFallback = ({
  raw,
  fallback,
}: {
  raw: unknown;
  fallback: boolean;
}): boolean => {
  if (typeof raw === "boolean") return raw;
  return fallback;
};

const buildLookupResultData = ({
  raw,
  grounding,
  lookupStatus,
  groundingStatus,
  referenceCitation,
}: {
  raw: Record<string, unknown>;
  grounding: NormalizedGroundingFields;
  lookupStatus: FoodReferenceLookupResult["lookupStatus"];
  groundingStatus: GroundingStatus;
  referenceCitation: string | null;
}): FoodReferenceLookupResult => ({
  lookupStatus,
  novaGroup: grounding.novaGroup,
  sourceName: referenceCitation,
  sourceNoteKey: orDefault(
    toNonEmptyString({ raw: raw.sourceNoteKey }),
    "aiRecommendation.lookup.unverifiedLimitNote",
  ),
  isContextDependent: resolveBooleanFallback({
    raw: raw.isContextDependent,
    fallback: lookupStatus === "context_dependent",
  }),
  isHomemadePrepared: resolveBooleanFallback({
    raw: raw.isHomemadePrepared,
    fallback: grounding.preparationOrigin === "homemade",
  }),
  cookingMethodFlag: normalizeCookingMethodFlag(raw.cookingMethodFlag),
  sourceType: pickEnumValue<NonNullable<FoodReferenceLookupResult["sourceType"]>>({
    raw: raw.sourceType,
    allowed: VALID_SOURCE_TYPES,
    fallback: "unverified",
  }),
  matchConfidence: pickEnumValue<
    NonNullable<FoodReferenceLookupResult["matchConfidence"]>
  >({
    raw: raw.matchConfidence,
    allowed: VALID_MATCH_CONFIDENCE,
    fallback: resolveDefaultLookupConfidence(grounding.recordGroundingStatus),
  }),
  lookupErrorReason: normalizeLookupErrorReason(raw.lookupErrorReason),
  fromCache: raw.fromCache === true,
  groundingStatus,
  fdcId: toFiniteNumberOrNull({ raw: raw.fdcId }),
  dataType: grounding.dataType,
  ingredientsInspected: grounding.ingredientsInspected,
  ingredientCompleteness: grounding.ingredientCompleteness,
  sourceSyncDate: toNonEmptyString({ raw: raw.sourceSyncDate }),
  preparationOrigin: grounding.preparationOrigin,
  recordGroundingStatus: grounding.recordGroundingStatus,
  upfAdditiveFlags: toStringArray({ raw: raw.upfAdditiveFlags }),
  suppressVerifiedBadge: grounding.suppressVerifiedBadge,
  referenceCitation,
  nutritionalCaveats: normalizeNutritionalCaveats({
    raw: raw.nutritionalCaveats,
  }),
  schemaVersion: SCHEMA_VERSION,
  taxonomyVersion: TAXONOMY_VERSION,
  rulesetVersion: RULESET_VERSION,
});

export const parseFoodReferenceLookupPayload = (
  rawInput: unknown,
): ParseContractResult<FoodReferenceLookupResult> => {
  const warnings: string[] = [];
  const deprecatedFieldsRead: string[] = [];
  const parsed = parseJsonObject({
    rawInput,
    label: "FoodReferenceLookupResult",
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, warnings, deprecatedFieldsRead };
  }

  const raw = parsed.data;
  const trackDeprecated = createDeprecatedTracker(deprecatedFieldsRead);
  const migratedFromLegacy = !hasVersionTriple(raw);
  if (migratedFromLegacy) {
    warnings.push("Migrated legacy lookup payload lacking full version triple.");
  }
  trackLookupDeprecatedFields({ raw, trackDeprecated });
  const grounding = normalizeGroundingContractFields({
    raw,
    warnings,
    options: {
      applyBrandedGate: true,
      ungroundedNovaWarning:
        "Cleared ungrounded NOVA 4 on uninspected/unverified record.",
    },
  });
  const lookupStatus = resolveLookupStatus({
    rawStatus: raw.lookupStatus,
    recordGroundingStatus: grounding.recordGroundingStatus,
  });
  const groundingStatus = resolveCoarseGrounding({
    rawGrounding: raw.groundingStatus,
    recordGroundingStatus: grounding.recordGroundingStatus,
  });
  const referenceCitation = resolveReferenceCitation(raw);
  return {
    ok: true,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
    data: buildLookupResultData({
      raw,
      grounding,
      lookupStatus,
      groundingStatus,
      referenceCitation,
    }),
  };
};

