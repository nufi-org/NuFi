/**
 * Phase 2 Advisor Data Contracts, Expand-Contract Parsers, Deterministic
 * Multi-Version Cache-Key Builders, Serializers, and Deprecated-Field Telemetry.
 *
 * Pure data-contract layer ONLY:
 * - No LLM calls
 * - No business-rule / timing overrides
 * - No UI rendering logic
 * - Zero external network or server dependencies (Android / iOS / Web safe)
 */

import { TAXONOMY_VERSION } from "@/src/utils/foodTaxonomy";
import type {
  AIRecommendation,
  AdvisorDiagnostics,
  AdvisorTimeBasis,
  EvaluationScope,
  FoodReferenceLookupResult,
  GroundingStatus,
  IngredientCompleteness,
  LocalizedFoodImpact,
  NutritionalCaveatNote,
  PreparationOriginContract,
  RecordGroundingStatusContract,
  UsdaSourceDataType,
  VerdictMode,
} from "./types";

export { TAXONOMY_VERSION };
export const SCHEMA_VERSION = "2.0.0";
export const RULESET_VERSION = "2026.12.r2";

export interface AdvisorContractVersions {
  schemaVersion: string;
  taxonomyVersion: string;
  rulesetVersion: string;
}

export const ADVISOR_CONTRACT_VERSIONS: Readonly<AdvisorContractVersions> = {
  schemaVersion: SCHEMA_VERSION,
  taxonomyVersion: TAXONOMY_VERSION,
  rulesetVersion: RULESET_VERSION,
};

export const DEPRECATED_ADVISOR_FIELDS = new Set<string>([
  "healthiness-point",
  "lookupStatus",
  "sourceName",
  "groundingStatus",
  "qualityTier",
  "timeOfDayPhase",
  "processedCaloriesPct",
]);

const deprecatedFieldCounters = new Map<string, number>();

export const isDeprecatedAdvisorField = (fieldName: string): boolean =>
  DEPRECATED_ADVISOR_FIELDS.has(fieldName);

export const recordDeprecatedFieldRead = (fieldName: string): void => {
  if (!fieldName) return;
  deprecatedFieldCounters.set(
    fieldName,
    (deprecatedFieldCounters.get(fieldName) ?? 0) + 1,
  );
};

export const getDeprecatedFieldCounters = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, v] of deprecatedFieldCounters.entries()) {
    out[k] = v;
  }
  return out;
};

export const resetDeprecatedFieldCounters = (): void => {
  deprecatedFieldCounters.clear();
};

export interface AdvisorCacheEnvelope<T> {
  schemaVersion: string;
  taxonomyVersion: string;
  rulesetVersion: string;
  cacheKey: string;
  serializedAt?: string;
  payload: T;
}

export type ParseContractResult<T> =
  | {
      ok: true;
      data: T;
      migratedFromLegacy: boolean;
      warnings: string[];
      deprecatedFieldsRead: string[];
    }
  | {
      ok: false;
      error: string;
      warnings: string[];
      deprecatedFieldsRead: string[];
    };

export interface AdvisorCacheKeyInput {
  date: string;
  language?: string;
  stateUpdatedAt?: string | null;
  usageSignalsRevision?: number | string | null;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
}

export interface LookupCacheKeyInput {
  name: string;
  categoryId?: number;
  fdcId?: number | null;
  dataType?: UsdaSourceDataType | string | null;
  ingredientsText?: string | null;
  schemaVersion?: string;
  taxonomyVersion?: string;
  rulesetVersion?: string;
}

const VALID_DATA_TYPES = new Set<UsdaSourceDataType>([
  "foundation",
  "sr_legacy",
  "fndds",
  "branded",
  "local_catalog",
  "custom_user",
  "unknown",
]);

const VALID_PREPARATION_ORIGINS = new Set<PreparationOriginContract>([
  "homemade",
  "whole_or_minimal",
  "commercial_standard",
  "commercial_ultra_processed",
  "unknown_origin",
]);

const VALID_RECORD_GROUNDING = new Set<RecordGroundingStatusContract>([
  "verified_item",
  "low_confidence",
  "ambiguous",
  "unverified_item",
  "needs_ingredient_check",
]);

const VALID_COARSE_GROUNDING = new Set<GroundingStatus>([
  "verified",
  "low_confidence",
  "ambiguous",
  "unverified",
]);

const VALID_INGREDIENT_COMPLETENESS = new Set<IngredientCompleteness>([
  "complete",
  "partial",
  "missing",
]);

const VALID_EVALUATION_SCOPES = new Set<EvaluationScope>([
  "day_plan",
  "partial_day",
  "full_day",
]);

const VALID_TIME_BASES = new Set<AdvisorTimeBasis>([
  "explicit_timezone",
  "local_clock",
  "past_day",
  "time_unverified",
]);

const VALID_VERDICT_MODES = new Set<VerdictMode>([
  "opening_plan",
  "provisional",
  "full_day",
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Deterministic canonical JSON serializer: recursively sorts object keys so
 * identical logical inputs always yield byte-for-byte identical strings.
 */
const canonicalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (isPlainObject(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const prop = value[key];
      if (prop !== undefined) {
        sorted[key] = canonicalizeValue(prop);
      }
    }
    return sorted;
  }
  return value;
};

export const canonicalStableStringify = (value: unknown): string =>
  JSON.stringify(canonicalizeValue(value));

export const buildAdvisorCacheKey = (input: AdvisorCacheKeyInput): string => {
  const schemaVersion = input.schemaVersion ?? SCHEMA_VERSION;
  const taxonomyVersion = input.taxonomyVersion ?? TAXONOMY_VERSION;
  const rulesetVersion = input.rulesetVersion ?? RULESET_VERSION;
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(input.date)
    ? input.date.slice(0, 10)
    : input.date.trim();
  const langPart = (input.language ?? "en").trim().toLowerCase();
  const updatedPart = (input.stateUpdatedAt ?? "").trim();
  const revPart =
    input.usageSignalsRevision === null || input.usageSignalsRevision === undefined
      ? ""
      : String(input.usageSignalsRevision);

  return [
    "advisor",
    `s:${schemaVersion}`,
    `t:${taxonomyVersion}`,
    `r:${rulesetVersion}`,
    `d:${datePart}`,
    `l:${langPart}`,
    `u:${updatedPart}`,
    `v:${revPart}`,
  ].join("|");
};

export const buildAdvisorQueryKey = (
  input: AdvisorCacheKeyInput,
): readonly [string, string, string, string, string, string, string, number | string] => {
  const schemaVersion = input.schemaVersion ?? SCHEMA_VERSION;
  const taxonomyVersion = input.taxonomyVersion ?? TAXONOMY_VERSION;
  const rulesetVersion = input.rulesetVersion ?? RULESET_VERSION;
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(input.date)
    ? input.date.slice(0, 10)
    : input.date.trim();
  const langPart = (input.language ?? "en").trim().toLowerCase();
  const updatedPart = (input.stateUpdatedAt ?? "").trim();
  const revPart = input.usageSignalsRevision ?? 0;

  return [
    "aiRecommendation",
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    datePart,
    langPart,
    updatedPart,
    revPart,
  ] as const;
};

export const buildLookupCacheKey = (input: LookupCacheKeyInput): string => {
  const schemaVersion = input.schemaVersion ?? SCHEMA_VERSION;
  const taxonomyVersion = input.taxonomyVersion ?? TAXONOMY_VERSION;
  const rulesetVersion = input.rulesetVersion ?? RULESET_VERSION;
  const namePart = (input.name ?? "").trim().toLowerCase();
  const catPart = input.categoryId === undefined ? "" : String(input.categoryId);
  const fdcPart =
    input.fdcId === null || input.fdcId === undefined ? "" : String(input.fdcId);
  const dataTypePart = (input.dataType ?? "").trim().toLowerCase();
  const ingPart = (input.ingredientsText ?? "").trim().toLowerCase();

  return [
    "lookup",
    `s:${schemaVersion}`,
    `t:${taxonomyVersion}`,
    `r:${rulesetVersion}`,
    `n:${namePart}`,
    `c:${catPart}`,
    `f:${fdcPart}`,
    `dt:${dataTypePart}`,
    `i:${ingPart}`,
  ].join("|");
};

export const isCacheEnvelopeCurrent = (
  envelope: Partial<AdvisorContractVersions> | null | undefined,
  expected: AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): boolean => {
  if (!envelope) return false;
  return (
    envelope.schemaVersion === expected.schemaVersion &&
    envelope.taxonomyVersion === expected.taxonomyVersion &&
    envelope.rulesetVersion === expected.rulesetVersion
  );
};

export const invalidateVersionedAdvisorCache = <T>(
  cache: Map<string, Partial<AdvisorContractVersions> & { value?: T }>,
  expected: AdvisorContractVersions = ADVISOR_CONTRACT_VERSIONS,
): number => {
  let evicted = 0;
  for (const [key, entry] of cache.entries()) {
    if (!isCacheEnvelopeCurrent(entry, expected)) {
      cache.delete(key);
      evicted += 1;
    }
  }
  return evicted;
};

const normalizeDataType = (raw: unknown): UsdaSourceDataType => {
  if (typeof raw !== "string") return "unknown";
  const clean = raw.trim().toLowerCase();
  if (VALID_DATA_TYPES.has(clean as UsdaSourceDataType)) {
    return clean as UsdaSourceDataType;
  }
  if (clean === "sr legacy") return "sr_legacy";
  if (clean === "survey" || clean === "survey (fndds)") return "fndds";
  return "unknown";
};

const normalizePreparationOrigin = (raw: unknown): PreparationOriginContract => {
  if (typeof raw === "string" && VALID_PREPARATION_ORIGINS.has(raw as PreparationOriginContract)) {
    return raw as PreparationOriginContract;
  }
  return "unknown_origin";
};

const normalizeRecordGrounding = (
  raw: unknown,
  fallbackCoarse: unknown,
  ingredientsInspected: boolean,
): RecordGroundingStatusContract => {
  if (typeof raw === "string" && VALID_RECORD_GROUNDING.has(raw as RecordGroundingStatusContract)) {
    return raw as RecordGroundingStatusContract;
  }
  // Conservative legacy migration: never coerce missing-ingredient items to verified_item
  if (!ingredientsInspected && fallbackCoarse === "context_dependent") {
    return "needs_ingredient_check";
  }
  if (fallbackCoarse === "verified" || fallbackCoarse === "verified_item") {
    return ingredientsInspected ? "verified_item" : "ambiguous";
  }
  if (fallbackCoarse === "low_confidence") return "low_confidence";
  if (fallbackCoarse === "ambiguous" || fallbackCoarse === "context_dependent") {
    return "ambiguous";
  }
  return "unverified_item";
};

const normalizeIngredientCompleteness = (
  raw: unknown,
  ingredientsInspected: boolean,
): IngredientCompleteness => {
  if (
    typeof raw === "string" &&
    VALID_INGREDIENT_COMPLETENESS.has(raw as IngredientCompleteness)
  ) {
    return raw as IngredientCompleteness;
  }
  return ingredientsInspected ? "complete" : "missing";
};

const normalizeNutritionalCaveats = (raw: unknown): NutritionalCaveatNote[] => {
  if (!Array.isArray(raw)) return [];
  const notes: NutritionalCaveatNote[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.kind !== "string" || typeof item.noteKey !== "string") continue;
    notes.push({
      kind: item.kind as NutritionalCaveatNote["kind"],
      noteKey: item.noteKey,
      ...(item.severity === "info" || item.severity === "caution"
        ? { severity: item.severity }
        : {}),
    });
  }
  return notes;
};

/**
 * Pure expand-contract parser for `FoodReferenceLookupResult` payloads (v1 or v2).
 * Never coerces missing metadata/ingredients into `verified_item` or NOVA 4.
 */
export const parseFoodReferenceLookupPayload = (
  rawInput: unknown,
): ParseContractResult<FoodReferenceLookupResult> => {
  const warnings: string[] = [];
  const deprecatedFieldsRead: string[] = [];

  let raw = rawInput;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return {
        ok: false,
        error: "Invalid JSON for FoodReferenceLookupResult payload.",
        warnings,
        deprecatedFieldsRead,
      };
    }
  }

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: "FoodReferenceLookupResult payload must be an object.",
      warnings,
      deprecatedFieldsRead,
    };
  }

  const trackDeprecated = (field: string) => {
    deprecatedFieldsRead.push(field);
    recordDeprecatedFieldRead(field);
  };

  const hasVersionTriple =
    typeof raw.schemaVersion === "string" &&
    typeof raw.taxonomyVersion === "string" &&
    typeof raw.rulesetVersion === "string";
  const migratedFromLegacy = !hasVersionTriple;
  if (migratedFromLegacy) {
    warnings.push("Migrated legacy lookup payload lacking full version triple.");
  }

  if ("lookupStatus" in raw) trackDeprecated("lookupStatus");
  if ("sourceName" in raw && !("referenceCitation" in raw)) {
    trackDeprecated("sourceName");
  }
  if ("groundingStatus" in raw && !("recordGroundingStatus" in raw)) {
    trackDeprecated("groundingStatus");
  }

  const dataType = normalizeDataType(raw.dataType);
  const ingredientsInspected = raw.ingredientsInspected === true;
  const ingredientCompleteness = normalizeIngredientCompleteness(
    raw.ingredientCompleteness,
    ingredientsInspected,
  );
  const preparationOrigin = normalizePreparationOrigin(raw.preparationOrigin);
  let recordGroundingStatus = normalizeRecordGrounding(
    raw.recordGroundingStatus,
    raw.groundingStatus ?? raw.lookupStatus,
    ingredientsInspected,
  );

  let novaGroup: 1 | 2 | 3 | 4 | null =
    raw.novaGroup === 1 ||
    raw.novaGroup === 2 ||
    raw.novaGroup === 3 ||
    raw.novaGroup === 4
      ? raw.novaGroup
      : null;

  let suppressVerifiedBadge = raw.suppressVerifiedBadge === true;

  // Missing-data safety gate: never allow ungrounded NOVA 4 or verified_item promotions
  if (
    (recordGroundingStatus === "needs_ingredient_check" ||
      recordGroundingStatus === "unverified_item") &&
    novaGroup === 4
  ) {
    novaGroup = null;
    suppressVerifiedBadge = true;
    warnings.push("Cleared ungrounded NOVA 4 on uninspected/unverified record.");
  }
  if (
    dataType === "branded" &&
    !ingredientsInspected &&
    (recordGroundingStatus === "verified_item" || novaGroup === 4)
  ) {
    recordGroundingStatus = "needs_ingredient_check";
    novaGroup = null;
    suppressVerifiedBadge = true;
    warnings.push(
      "Downgraded branded record missing inspected ingredients to needs_ingredient_check.",
    );
  }
  if (
    preparationOrigin === "unknown_origin" &&
    recordGroundingStatus === "verified_item"
  ) {
    recordGroundingStatus = "ambiguous";
    warnings.push("Prevented unknown_origin record from being promoted to verified_item.");
  }

  const lookupStatus: FoodReferenceLookupResult["lookupStatus"] =
    recordGroundingStatus === "needs_ingredient_check"
      ? "context_dependent"
      : raw.lookupStatus === "verified" ||
          raw.lookupStatus === "context_dependent" ||
          raw.lookupStatus === "unverified_lookup"
        ? raw.lookupStatus
        : recordGroundingStatus === "verified_item"
          ? "verified"
          : recordGroundingStatus === "ambiguous"
            ? "context_dependent"
            : "unverified_lookup";

  const groundingStatus: GroundingStatus =
    recordGroundingStatus === "needs_ingredient_check" ||
    recordGroundingStatus === "ambiguous"
      ? "ambiguous"
      : recordGroundingStatus === "verified_item"
        ? "verified"
        : recordGroundingStatus === "low_confidence"
          ? "low_confidence"
          : typeof raw.groundingStatus === "string" &&
              VALID_COARSE_GROUNDING.has(raw.groundingStatus as GroundingStatus)
            ? (raw.groundingStatus as GroundingStatus)
            : "unverified";

  const referenceCitation =
    typeof raw.referenceCitation === "string"
      ? raw.referenceCitation
      : typeof raw.sourceName === "string"
        ? raw.sourceName
        : null;

  return {
    ok: true,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
    data: {
      lookupStatus,
      novaGroup,
      sourceName: referenceCitation,
      sourceNoteKey:
        typeof raw.sourceNoteKey === "string" && raw.sourceNoteKey.trim()
          ? raw.sourceNoteKey
          : "aiRecommendation.lookup.unverifiedLimitNote",
      isContextDependent:
        typeof raw.isContextDependent === "boolean"
          ? raw.isContextDependent
          : lookupStatus === "context_dependent",
      isHomemadePrepared:
        typeof raw.isHomemadePrepared === "boolean"
          ? raw.isHomemadePrepared
          : preparationOrigin === "homemade",
      cookingMethodFlag:
        raw.cookingMethodFlag === "fried" ||
        raw.cookingMethodFlag === "deep_fried" ||
        raw.cookingMethodFlag === "creamy_butter"
          ? raw.cookingMethodFlag
          : null,
      sourceType:
        raw.sourceType === "off_nova_additive" ||
        raw.sourceType === "fao_nova_reference" ||
        raw.sourceType === "usda_category_rule" ||
        raw.sourceType === "external_provider" ||
        raw.sourceType === "unverified"
          ? raw.sourceType
          : "unverified",
      matchConfidence:
        raw.matchConfidence === "high" ||
        raw.matchConfidence === "medium" ||
        raw.matchConfidence === "low"
          ? raw.matchConfidence
          : recordGroundingStatus === "verified_item"
            ? "high"
            : recordGroundingStatus === "ambiguous"
              ? "medium"
              : "low",
      lookupErrorReason:
        raw.lookupErrorReason === "rate_limited" ||
        raw.lookupErrorReason === "timeout" ||
        raw.lookupErrorReason === "unavailable"
          ? raw.lookupErrorReason
          : null,
      fromCache: raw.fromCache === true,
      groundingStatus,
      fdcId: typeof raw.fdcId === "number" && Number.isFinite(raw.fdcId) ? raw.fdcId : null,
      dataType,
      ingredientsInspected,
      ingredientCompleteness,
      sourceSyncDate:
        typeof raw.sourceSyncDate === "string" && raw.sourceSyncDate.trim()
          ? raw.sourceSyncDate
          : null,
      preparationOrigin,
      recordGroundingStatus,
      upfAdditiveFlags: Array.isArray(raw.upfAdditiveFlags)
        ? raw.upfAdditiveFlags.filter((f): f is string => typeof f === "string")
        : [],
      suppressVerifiedBadge,
      referenceCitation,
      nutritionalCaveats: normalizeNutritionalCaveats(raw.nutritionalCaveats),
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
    },
  };
};

const normalizeLocalizedFoodImpact = (
  raw: unknown,
  trackDeprecated: (field: string) => void,
  warnings: string[],
): LocalizedFoodImpact | null => {
  if (!isPlainObject(raw)) return null;
  if ("qualityTier" in raw) trackDeprecated("qualityTier");
  if ("lookupStatus" in raw) trackDeprecated("lookupStatus");
  if ("groundingStatus" in raw && !("recordGroundingStatus" in raw)) {
    trackDeprecated("groundingStatus");
  }

  const dataType = normalizeDataType(raw.dataType);
  const ingredientsInspected = raw.ingredientsInspected === true;
  const ingredientCompleteness = normalizeIngredientCompleteness(
    raw.ingredientCompleteness,
    ingredientsInspected,
  );
  const preparationOrigin = normalizePreparationOrigin(raw.preparationOrigin);
  let recordGroundingStatus = normalizeRecordGrounding(
    raw.recordGroundingStatus,
    raw.groundingStatus ?? raw.lookupStatus,
    ingredientsInspected,
  );
  let novaGroup: 1 | 2 | 3 | 4 | null =
    raw.novaGroup === 1 ||
    raw.novaGroup === 2 ||
    raw.novaGroup === 3 ||
    raw.novaGroup === 4
      ? raw.novaGroup
      : null;
  let suppressVerifiedBadge = raw.suppressVerifiedBadge === true;

  if (
    (recordGroundingStatus === "needs_ingredient_check" ||
      recordGroundingStatus === "unverified_item") &&
    novaGroup === 4
  ) {
    novaGroup = null;
    suppressVerifiedBadge = true;
    warnings.push(`Cleared ungrounded NOVA 4 on foodImpact '${String(raw.id ?? "")}'.`);
  }
  if (
    preparationOrigin === "unknown_origin" &&
    recordGroundingStatus === "verified_item"
  ) {
    recordGroundingStatus = "ambiguous";
  }

  const referenceCitation =
    typeof raw.referenceCitation === "string"
      ? raw.referenceCitation
      : typeof raw.lookupSource === "string"
        ? raw.lookupSource
        : null;

  return {
    ...(raw as unknown as LocalizedFoodImpact),
    novaGroup,
    lookupSource: referenceCitation,
    fdcId: typeof raw.fdcId === "number" && Number.isFinite(raw.fdcId) ? raw.fdcId : null,
    dataType,
    ingredientsInspected,
    ingredientCompleteness,
    sourceSyncDate:
      typeof raw.sourceSyncDate === "string" && raw.sourceSyncDate.trim()
        ? raw.sourceSyncDate
        : null,
    preparationOrigin,
    recordGroundingStatus,
    referenceCitation,
    suppressVerifiedBadge,
    nutritionalCaveats: normalizeNutritionalCaveats(raw.nutritionalCaveats),
  };
};

/**
 * Pure expand-contract parser for persisted or cached `AIRecommendation`
 * payloads (legacy un-enveloped v1 OR versioned `AdvisorCacheEnvelope` v2).
 *
 * When `strictVersionCheck` is true, stale version envelopes are rejected
 * cleanly so callers recompute instead of serving masked stale data.
 */
export const parsePersistedAdvisorPayload = (
  rawInput: unknown,
  options?: {
    strictVersionCheck?: boolean;
    expectedVersions?: AdvisorContractVersions;
  },
): ParseContractResult<AIRecommendation> => {
  const warnings: string[] = [];
  const deprecatedFieldsRead: string[] = [];
  const expectedVersions = options?.expectedVersions ?? ADVISOR_CONTRACT_VERSIONS;

  let parsed = rawInput;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      return {
        ok: false,
        error: "Invalid JSON for persisted AIRecommendation payload.",
        warnings,
        deprecatedFieldsRead,
      };
    }
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: "Persisted AIRecommendation payload must be an object.",
      warnings,
      deprecatedFieldsRead,
    };
  }

  let body: Record<string, unknown> = parsed;
  let migratedFromLegacy = false;

  if ("payload" in parsed && isPlainObject(parsed.payload)) {
    const isCurrent = isCacheEnvelopeCurrent(
      parsed as Partial<AdvisorContractVersions>,
      expectedVersions,
    );
    if (!isCurrent) {
      if (options?.strictVersionCheck) {
        return {
          ok: false,
          error: "Stale advisor cache envelope version mismatch.",
          warnings: [
            `Envelope versions (s=${String(parsed.schemaVersion)}, t=${String(parsed.taxonomyVersion)}, r=${String(parsed.rulesetVersion)}) do not match expected.`,
          ],
          deprecatedFieldsRead,
        };
      }
      migratedFromLegacy = true;
      warnings.push("Migrated advisor payload from outdated cache envelope version.");
    }
    body = parsed.payload;
  } else {
    const hasVersions =
      typeof body.schemaVersion === "string" &&
      typeof body.taxonomyVersion === "string" &&
      typeof body.rulesetVersion === "string";
    if (!hasVersions) {
      migratedFromLegacy = true;
      warnings.push("Migrated legacy un-enveloped AIRecommendation payload.");
    } else if (
      !isCacheEnvelopeCurrent(
        body as Partial<AdvisorContractVersions>,
        expectedVersions,
      )
    ) {
      if (options?.strictVersionCheck) {
        return {
          ok: false,
          error: "Stale advisor payload version mismatch.",
          warnings: ["Payload version triple does not match expected versions."],
          deprecatedFieldsRead,
        };
      }
      migratedFromLegacy = true;
      warnings.push("Migrated advisor payload from older version triple.");
    }
  }

  const trackDeprecated = (field: string) => {
    deprecatedFieldsRead.push(field);
    recordDeprecatedFieldRead(field);
  };

  if ("healthiness-point" in body) trackDeprecated("healthiness-point");
  if ("timeOfDayPhase" in body) trackDeprecated("timeOfDayPhase");
  if (
    isPlainObject(body.foodQualitySummary) &&
    "processedCaloriesPct" in body.foodQualitySummary
  ) {
    trackDeprecated("processedCaloriesPct");
  }

  const rawImpacts = Array.isArray(body.foodImpacts) ? body.foodImpacts : [];
  const normalizedImpacts: LocalizedFoodImpact[] = [];
  for (const item of rawImpacts) {
    const norm = normalizeLocalizedFoodImpact(item, trackDeprecated, warnings);
    if (norm) normalizedImpacts.push(norm);
  }

  // Conservative Phase 3-4 pass-through defaults: never promote missing metadata to full_day
  const rawScope = body.evaluationScope;
  const evaluationScope: EvaluationScope =
    typeof rawScope === "string" && VALID_EVALUATION_SCOPES.has(rawScope as EvaluationScope)
      ? (rawScope as EvaluationScope)
      : "day_plan";

  const rawDailyCtx = isPlainObject(body.dailyContext) ? body.dailyContext : {};
  const timeBindingApplied = rawDailyCtx.timeBindingApplied === true;
  const timeBasis: AdvisorTimeBasis =
    typeof rawDailyCtx.timeBasis === "string" &&
    VALID_TIME_BASES.has(rawDailyCtx.timeBasis as AdvisorTimeBasis)
      ? (rawDailyCtx.timeBasis as AdvisorTimeBasis)
      : "time_unverified";
  const verdictMode: VerdictMode =
    typeof rawDailyCtx.verdictMode === "string" &&
    VALID_VERDICT_MODES.has(rawDailyCtx.verdictMode as VerdictMode)
      ? (rawDailyCtx.verdictMode as VerdictMode)
      : evaluationScope === "full_day"
        ? "full_day"
        : evaluationScope === "partial_day"
          ? "provisional"
          : "opening_plan";

  const rawDiag = isPlainObject(body.diagnostics) ? body.diagnostics : {};
  const diagnostics: AdvisorDiagnostics = {
    ...(rawDiag as unknown as AdvisorDiagnostics),
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    schemaVersion: expectedVersions.schemaVersion,
    taxonomyVersion: expectedVersions.taxonomyVersion,
    rulesetVersion: expectedVersions.rulesetVersion,
  };

  const result: AIRecommendation = {
    ...(body as unknown as AIRecommendation),
    evaluationScope,
    schemaVersion: expectedVersions.schemaVersion,
    taxonomyVersion: expectedVersions.taxonomyVersion,
    rulesetVersion: expectedVersions.rulesetVersion,
    dailyContext: {
      ...(rawDailyCtx as unknown as AIRecommendation["dailyContext"]),
      evaluationScope,
      verdictMode,
      timeBindingApplied,
      timeBasis,
    },
    diagnostics,
    foodImpacts: normalizedImpacts,
  };

  return {
    ok: true,
    data: result,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
  };
};

export const serializeAdvisorCacheEnvelope = (
  payload: AIRecommendation,
  keyInput: AdvisorCacheKeyInput,
): string => {
  const schemaVersion = keyInput.schemaVersion ?? SCHEMA_VERSION;
  const taxonomyVersion = keyInput.taxonomyVersion ?? TAXONOMY_VERSION;
  const rulesetVersion = keyInput.rulesetVersion ?? RULESET_VERSION;
  const cacheKey = buildAdvisorCacheKey({
    ...keyInput,
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
  });

  const envelope: AdvisorCacheEnvelope<AIRecommendation> = {
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    cacheKey,
    payload: {
      ...payload,
      schemaVersion,
      taxonomyVersion,
      rulesetVersion,
    },
  };
  return canonicalStableStringify(envelope);
};
