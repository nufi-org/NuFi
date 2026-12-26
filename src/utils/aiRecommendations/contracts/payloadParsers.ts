import type {
  AIRecommendation,
  AdvisorDiagnostics,
  AdvisorTimeBasis,
  BudgetState,
  CompactSignalCounts,
  DataGapSummary,
  EvaluationScope,
  FoodReferenceLookupResult,
  GroundingStatus,
  IngredientCompleteness,
  LocalizedFoodImpact,
  NutritionalCaveatNote,
  PreparationOriginContract,
  RecordGroundingStatusContract,
  SurfaceConsumerScope,
  UnifiedAdvisorSelection,
  UsdaSourceDataType,
  VerdictMode,
} from "../types";
import {
  ADVISOR_CONTRACT_VERSIONS,
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
  buildAdvisorCacheKey,
  isCacheEnvelopeCurrent,
  isPlainObject,
  canonicalStableStringify,
  recordDeprecatedFieldRead,
  recordSecondaryShimUse,
  type AdvisorCacheEnvelope,
  type AdvisorCacheKeyInput,
  type AdvisorContractVersions,
} from "./cacheAndTelemetry";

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

const isValidNovaGroup = (value: unknown): value is 1 | 2 | 3 | 4 =>
  value === 1 || value === 2 || value === 3 || value === 4;

const toStringArray = (raw: unknown, fallback: string[] = []): string[] =>
  Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string")
    : fallback;

const toNonEmptyString = (raw: unknown): string | null =>
  typeof raw === "string" && raw.trim() ? raw : null;

const toFiniteNumberOrNull = (raw: unknown): number | null =>
  typeof raw === "number" && Number.isFinite(raw) ? raw : null;

const pickEnumValue = <T extends string>(
  raw: unknown,
  allowed: ReadonlySet<T>,
  fallback: T,
): T => (typeof raw === "string" && allowed.has(raw as T) ? (raw as T) : fallback);

const parseJsonObject = (
  rawInput: unknown,
  label: string,
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } => {
  let raw = rawInput;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return { ok: false, error: `Invalid JSON for ${label} payload.` };
    }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: `${label} payload must be an object.` };
  }
  return { ok: true, data: raw };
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

const normalizeRecordGrounding = (
  raw: unknown,
  fallbackCoarse: unknown,
  ingredientsInspected: boolean,
): RecordGroundingStatusContract => {
  if (
    typeof raw === "string" &&
    VALID_RECORD_GROUNDING.has(raw as RecordGroundingStatusContract)
  ) {
    return raw as RecordGroundingStatusContract;
  }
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

const normalizeNutritionalCaveats = (raw: unknown): NutritionalCaveatNote[] => {
  if (!Array.isArray(raw)) return [];
  const notes: NutritionalCaveatNote[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.kind !== "string" || typeof item.noteKey !== "string") {
      continue;
    }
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

interface NormalizedGroundingFields {
  dataType: UsdaSourceDataType;
  ingredientsInspected: boolean;
  ingredientCompleteness: IngredientCompleteness;
  preparationOrigin: PreparationOriginContract;
  recordGroundingStatus: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
  suppressVerifiedBadge: boolean;
}

const normalizeGroundingContractFields = (
  raw: Record<string, unknown>,
  warnings: string[],
  options: { applyBrandedGate: boolean; ungroundedNovaWarning: string },
): NormalizedGroundingFields => {
  const dataType = normalizeDataType(raw.dataType);
  const ingredientsInspected = raw.ingredientsInspected === true;
  const ingredientCompleteness = pickEnumValue(
    raw.ingredientCompleteness,
    VALID_INGREDIENT_COMPLETENESS,
    ingredientsInspected ? "complete" : "missing",
  );
  const preparationOrigin = pickEnumValue(
    raw.preparationOrigin,
    VALID_PREPARATION_ORIGINS,
    "unknown_origin",
  );
  let recordGroundingStatus = normalizeRecordGrounding(
    raw.recordGroundingStatus,
    raw.groundingStatus ?? raw.lookupStatus,
    ingredientsInspected,
  );
  let novaGroup: 1 | 2 | 3 | 4 | null = isValidNovaGroup(raw.novaGroup)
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
    warnings.push(options.ungroundedNovaWarning);
  }
  if (
    options.applyBrandedGate &&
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
    if (options.applyBrandedGate) {
      warnings.push(
        "Prevented unknown_origin record from being promoted to verified_item.",
      );
    }
  }

  return {
    dataType,
    ingredientsInspected,
    ingredientCompleteness,
    preparationOrigin,
    recordGroundingStatus,
    novaGroup,
    suppressVerifiedBadge,
  };
};

const resolveLookupStatus = (
  rawStatus: unknown,
  recordGroundingStatus: RecordGroundingStatusContract,
): FoodReferenceLookupResult["lookupStatus"] => {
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

const resolveCoarseGrounding = (
  rawGrounding: unknown,
  recordGroundingStatus: RecordGroundingStatusContract,
): GroundingStatus => {
  if (
    recordGroundingStatus === "needs_ingredient_check" ||
    recordGroundingStatus === "ambiguous"
  ) {
    return "ambiguous";
  }
  if (recordGroundingStatus === "verified_item") return "verified";
  if (recordGroundingStatus === "low_confidence") return "low_confidence";
  return pickEnumValue(rawGrounding, VALID_COARSE_GROUNDING, "unverified");
};

const createDeprecatedTracker = (deprecatedFieldsRead: string[]) => (field: string) => {
  deprecatedFieldsRead.push(field);
  recordDeprecatedFieldRead(field);
};

export const parseFoodReferenceLookupPayload = (
  rawInput: unknown,
): ParseContractResult<FoodReferenceLookupResult> => {
  const warnings: string[] = [];
  const deprecatedFieldsRead: string[] = [];
  const parsed = parseJsonObject(rawInput, "FoodReferenceLookupResult");
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, warnings, deprecatedFieldsRead };
  }

  const raw = parsed.data;
  const trackDeprecated = createDeprecatedTracker(deprecatedFieldsRead);
  const migratedFromLegacy = !(
    typeof raw.schemaVersion === "string" &&
    typeof raw.taxonomyVersion === "string" &&
    typeof raw.rulesetVersion === "string"
  );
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

  const grounding = normalizeGroundingContractFields(raw, warnings, {
    applyBrandedGate: true,
    ungroundedNovaWarning:
      "Cleared ungrounded NOVA 4 on uninspected/unverified record.",
  });
  const lookupStatus = resolveLookupStatus(
    raw.lookupStatus,
    grounding.recordGroundingStatus,
  );
  const groundingStatus = resolveCoarseGrounding(
    raw.groundingStatus,
    grounding.recordGroundingStatus,
  );
  const referenceCitation =
    typeof raw.referenceCitation === "string"
      ? raw.referenceCitation
      : typeof raw.sourceName === "string"
        ? raw.sourceName
        : null;
  const defaultConfidence: FoodReferenceLookupResult["matchConfidence"] =
    grounding.recordGroundingStatus === "verified_item"
      ? "high"
      : grounding.recordGroundingStatus === "ambiguous"
        ? "medium"
        : "low";

  return {
    ok: true,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
    data: {
      lookupStatus,
      novaGroup: grounding.novaGroup,
      sourceName: referenceCitation,
      sourceNoteKey:
        toNonEmptyString(raw.sourceNoteKey) ??
        "aiRecommendation.lookup.unverifiedLimitNote",
      isContextDependent:
        typeof raw.isContextDependent === "boolean"
          ? raw.isContextDependent
          : lookupStatus === "context_dependent",
      isHomemadePrepared:
        typeof raw.isHomemadePrepared === "boolean"
          ? raw.isHomemadePrepared
          : grounding.preparationOrigin === "homemade",
      cookingMethodFlag:
        typeof raw.cookingMethodFlag === "string" &&
        VALID_COOKING_METHODS.has(
          raw.cookingMethodFlag as NonNullable<
            FoodReferenceLookupResult["cookingMethodFlag"]
          >,
        )
          ? (raw.cookingMethodFlag as FoodReferenceLookupResult["cookingMethodFlag"])
          : null,
      sourceType: pickEnumValue(raw.sourceType, VALID_SOURCE_TYPES, "unverified"),
      matchConfidence: pickEnumValue(
        raw.matchConfidence,
        VALID_MATCH_CONFIDENCE,
        defaultConfidence,
      ),
      lookupErrorReason:
        typeof raw.lookupErrorReason === "string" &&
        VALID_ERROR_REASONS.has(
          raw.lookupErrorReason as NonNullable<
            FoodReferenceLookupResult["lookupErrorReason"]
          >,
        )
          ? (raw.lookupErrorReason as FoodReferenceLookupResult["lookupErrorReason"])
          : null,
      fromCache: raw.fromCache === true,
      groundingStatus,
      fdcId: toFiniteNumberOrNull(raw.fdcId),
      dataType: grounding.dataType,
      ingredientsInspected: grounding.ingredientsInspected,
      ingredientCompleteness: grounding.ingredientCompleteness,
      sourceSyncDate: toNonEmptyString(raw.sourceSyncDate),
      preparationOrigin: grounding.preparationOrigin,
      recordGroundingStatus: grounding.recordGroundingStatus,
      upfAdditiveFlags: toStringArray(raw.upfAdditiveFlags),
      suppressVerifiedBadge: grounding.suppressVerifiedBadge,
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

  const grounding = normalizeGroundingContractFields(raw, warnings, {
    applyBrandedGate: false,
    ungroundedNovaWarning: `Cleared ungrounded NOVA 4 on foodImpact '${String(raw.id ?? "")}'.`,
  });
  const referenceCitation =
    typeof raw.referenceCitation === "string"
      ? raw.referenceCitation
      : typeof raw.lookupSource === "string"
        ? raw.lookupSource
        : null;

  return {
    ...(raw as unknown as LocalizedFoodImpact),
    novaGroup: grounding.novaGroup,
    lookupSource: referenceCitation,
    fdcId: toFiniteNumberOrNull(raw.fdcId),
    dataType: grounding.dataType,
    ingredientsInspected: grounding.ingredientsInspected,
    ingredientCompleteness: grounding.ingredientCompleteness,
    sourceSyncDate: toNonEmptyString(raw.sourceSyncDate),
    preparationOrigin: grounding.preparationOrigin,
    recordGroundingStatus: grounding.recordGroundingStatus,
    referenceCitation,
    suppressVerifiedBadge: grounding.suppressVerifiedBadge,
    nutritionalCaveats: normalizeNutritionalCaveats(raw.nutritionalCaveats),
  };
};

const unwrapEnvelopePayload = (
  parsed: Record<string, unknown>,
  expectedVersions: AdvisorContractVersions,
  strictVersionCheck: boolean,
  warnings: string[],
):
  | { ok: true; body: Record<string, unknown>; migratedFromLegacy: boolean }
  | { ok: false; error: string } => {
  if ("payload" in parsed && isPlainObject(parsed.payload)) {
    if (
      !isCacheEnvelopeCurrent(
        parsed as Partial<AdvisorContractVersions>,
        expectedVersions,
      )
    ) {
      if (strictVersionCheck) {
        warnings.push(
          `Envelope versions (s=${String(parsed.schemaVersion)}, t=${String(parsed.taxonomyVersion)}, r=${String(parsed.rulesetVersion)}) do not match expected.`,
        );
        return {
          ok: false,
          error: "Stale advisor cache envelope version mismatch.",
        };
      }
      warnings.push("Migrated advisor payload from outdated cache envelope version.");
      return { ok: true, body: parsed.payload, migratedFromLegacy: true };
    }
    return { ok: true, body: parsed.payload, migratedFromLegacy: false };
  }

  const hasVersions =
    typeof parsed.schemaVersion === "string" &&
    typeof parsed.taxonomyVersion === "string" &&
    typeof parsed.rulesetVersion === "string";
  if (!hasVersions) {
    warnings.push("Migrated legacy un-enveloped AIRecommendation payload.");
    return { ok: true, body: parsed, migratedFromLegacy: true };
  }
  if (
    !isCacheEnvelopeCurrent(
      parsed as Partial<AdvisorContractVersions>,
      expectedVersions,
    )
  ) {
    if (strictVersionCheck) {
      warnings.push("Payload version triple does not match expected versions.");
      return { ok: false, error: "Stale advisor payload version mismatch." };
    }
    warnings.push("Migrated advisor payload from older version triple.");
    return { ok: true, body: parsed, migratedFromLegacy: true };
  }
  return { ok: true, body: parsed, migratedFromLegacy: false };
};

const buildNormalizedDiagnostics = (
  rawDiag: Record<string, unknown>,
  rawDailyCtx: Record<string, unknown>,
  evaluationScope: EvaluationScope,
  verdictMode: VerdictMode,
  timeBindingApplied: boolean,
  timeBasis: AdvisorTimeBasis,
  expectedVersions: AdvisorContractVersions,
): AdvisorDiagnostics => {
  const dataGapsSummary: DataGapSummary = isPlainObject(rawDiag.dataGapsSummary)
    ? (rawDiag.dataGapsSummary as unknown as DataGapSummary)
    : {
        lookupFailureCount:
          typeof rawDiag.lookupFailureCount === "number"
            ? rawDiag.lookupFailureCount
            : 0,
        unverifiedItemsCount:
          typeof rawDiag.unverifiedItemsCount === "number"
            ? rawDiag.unverifiedItemsCount
            : 0,
        lowConfidenceCount: 0,
        missingTimestampCount: timeBindingApplied ? 0 : 1,
        missingIngredientCount: 0,
        loqGapCount: 0,
        timezoneShiftDetected: rawDiag.timezoneShiftDetected === true,
        targetsConfigured: rawDailyCtx.targetsConfigured === true,
        hasAnyGap: !timeBindingApplied,
      };
  const signalCounts: CompactSignalCounts = isPlainObject(rawDiag.signalCounts)
    ? (rawDiag.signalCounts as unknown as CompactSignalCounts)
    : {
        critical: 0,
        caution: 0,
        info: 0,
        dataGaps: dataGapsSummary.hasAnyGap ? 1 : 0,
        unverified: dataGapsSummary.unverifiedItemsCount,
      };
  return {
    ...(rawDiag as unknown as AdvisorDiagnostics),
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    timezoneShiftDetected: rawDiag.timezoneShiftDetected === true,
    detectedTimezoneOffsets: toStringArray(rawDiag.detectedTimezoneOffsets),
    appliedPrecedenceOrder: toStringArray(rawDiag.appliedPrecedenceOrder),
    suppressedCaveats: Array.isArray(rawDiag.suppressedCaveats)
      ? (rawDiag.suppressedCaveats as AdvisorDiagnostics["suppressedCaveats"])
      : [],
    dataGapsSummary,
    sourceBasisCaveats: Array.isArray(rawDiag.sourceBasisCaveats)
      ? (rawDiag.sourceBasisCaveats as AdvisorDiagnostics["sourceBasisCaveats"])
      : [],
    signalCounts,
    schemaVersion: expectedVersions.schemaVersion,
    taxonomyVersion: expectedVersions.taxonomyVersion,
    rulesetVersion: expectedVersions.rulesetVersion,
  };
};

const buildNormalizedDailyContext = (
  rawDailyCtx: Record<string, unknown>,
  evaluationScope: EvaluationScope,
  verdictMode: VerdictMode,
  timeBindingApplied: boolean,
  timeBasis: AdvisorTimeBasis,
  diagnostics: AdvisorDiagnostics,
): AIRecommendation["dailyContext"] => ({
  ...(rawDailyCtx as unknown as AIRecommendation["dailyContext"]),
  evaluationScope,
  verdictMode,
  timeBindingApplied,
  timeBasis,
  timezoneShiftDetected: rawDailyCtx.timezoneShiftDetected === true,
  detectedTimezoneOffsets: toStringArray(rawDailyCtx.detectedTimezoneOffsets),
  appliedPrecedenceOrder: toStringArray(
    rawDailyCtx.appliedPrecedenceOrder,
    diagnostics.appliedPrecedenceOrder,
  ),
  suppressedCaveats: Array.isArray(rawDailyCtx.suppressedCaveats)
    ? (rawDailyCtx.suppressedCaveats as AdvisorDiagnostics["suppressedCaveats"])
    : diagnostics.suppressedCaveats,
  dataGapsSummary: isPlainObject(rawDailyCtx.dataGapsSummary)
    ? (rawDailyCtx.dataGapsSummary as unknown as DataGapSummary)
    : diagnostics.dataGapsSummary,
  sourceBasisCaveats: Array.isArray(rawDailyCtx.sourceBasisCaveats)
    ? (rawDailyCtx.sourceBasisCaveats as AdvisorDiagnostics["sourceBasisCaveats"])
    : diagnostics.sourceBasisCaveats,
  signalCounts: isPlainObject(rawDailyCtx.signalCounts)
    ? (rawDailyCtx.signalCounts as unknown as CompactSignalCounts)
    : diagnostics.signalCounts,
  unmappedInputs: toStringArray(rawDailyCtx.unmappedInputs),
});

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

  const parsed = parseJsonObject(rawInput, "Persisted AIRecommendation");
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, warnings, deprecatedFieldsRead };
  }

  const unwrapped = unwrapEnvelopePayload(
    parsed.data,
    expectedVersions,
    Boolean(options?.strictVersionCheck),
    warnings,
  );
  if (!unwrapped.ok) {
    return { ok: false, error: unwrapped.error, warnings, deprecatedFieldsRead };
  }

  const { body, migratedFromLegacy } = unwrapped;
  const trackDeprecated = createDeprecatedTracker(deprecatedFieldsRead);
  if ("healthiness-point" in body) trackDeprecated("healthiness-point");
  if ("timeOfDayPhase" in body) trackDeprecated("timeOfDayPhase");
  if (
    isPlainObject(body.foodQualitySummary) &&
    "processedCaloriesPct" in body.foodQualitySummary
  ) {
    trackDeprecated("processedCaloriesPct");
  }

  const normalizedImpacts: LocalizedFoodImpact[] = [];
  for (const item of Array.isArray(body.foodImpacts) ? body.foodImpacts : []) {
    const norm = normalizeLocalizedFoodImpact(item, trackDeprecated, warnings);
    if (norm) normalizedImpacts.push(norm);
  }

  const evaluationScope = pickEnumValue(
    body.evaluationScope,
    VALID_EVALUATION_SCOPES,
    "day_plan",
  );
  const rawDailyCtx = isPlainObject(body.dailyContext) ? body.dailyContext : {};
  const timeBindingApplied = rawDailyCtx.timeBindingApplied === true;
  const timeBasis = pickEnumValue(
    rawDailyCtx.timeBasis,
    VALID_TIME_BASES,
    "time_unverified",
  );
  const defaultVerdict: VerdictMode =
    evaluationScope === "full_day"
      ? "full_day"
      : evaluationScope === "partial_day"
        ? "provisional"
        : "opening_plan";
  const verdictMode = pickEnumValue(
    rawDailyCtx.verdictMode,
    VALID_VERDICT_MODES,
    defaultVerdict,
  );
  const rawDiag = isPlainObject(body.diagnostics) ? body.diagnostics : {};
  const diagnostics = buildNormalizedDiagnostics(
    rawDiag,
    rawDailyCtx,
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    expectedVersions,
  );

  return {
    ok: true,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
    data: {
      ...(body as unknown as AIRecommendation),
      evaluationScope,
      schemaVersion: expectedVersions.schemaVersion,
      taxonomyVersion: expectedVersions.taxonomyVersion,
      rulesetVersion: expectedVersions.rulesetVersion,
      dailyContext: buildNormalizedDailyContext(
        rawDailyCtx,
        evaluationScope,
        verdictMode,
        timeBindingApplied,
        timeBasis,
        diagnostics,
      ),
      diagnostics,
      foodImpacts: normalizedImpacts,
    },
  };
};

const EMPTY_SIGNAL_COUNTS: CompactSignalCounts = {
  critical: 0,
  caution: 0,
  info: 0,
  dataGaps: 1,
  unverified: 1,
};

export const selectUnifiedAdvisorState = (
  recommendation: Partial<AIRecommendation> | null | undefined,
  consumerScope: SurfaceConsumerScope = "secondary_unknown",
): UnifiedAdvisorSelection => {
  if (!recommendation) {
    recordSecondaryShimUse(consumerScope, "missing_recommendation_payload");
    return {
      isUnifiedContractValid: false,
      downgradedToUnverified: true,
      downgradeReason: "missing_recommendation_payload",
      consumerScope,
      evaluationScope: null,
      groundingStatus: null,
      timeBindingApplied: false,
      timeBasis: "time_unverified",
      budgetState: "unconfigured",
      targetsConfigured: false,
      signalCounts: { ...EMPTY_SIGNAL_COUNTS },
      dataGapsSummary: null,
      sourceBasisCaveats: [],
      suppressedCaveats: [],
      appliedPrecedenceOrder: [],
      stateFlags: null,
      rulesetVersion: null,
    };
  }

  const rawScope =
    recommendation.evaluationScope ?? recommendation.dailyContext?.evaluationScope;
  const hasValidScope =
    typeof rawScope === "string" &&
    VALID_EVALUATION_SCOPES.has(rawScope as EvaluationScope);
  const rawGrounding =
    recommendation.diagnostics?.groundingStatus ??
    recommendation.foodQualitySummary?.groundingStatus;
  const hasValidGrounding =
    typeof rawGrounding === "string" &&
    VALID_COARSE_GROUNDING.has(rawGrounding as GroundingStatus);

  const ctx = recommendation.dailyContext;
  const diag = recommendation.diagnostics;

  if (!hasValidScope || !hasValidGrounding) {
    const reason =
      !hasValidScope && !hasValidGrounding
        ? "missing_evaluationScope_and_groundingStatus"
        : !hasValidScope
          ? "missing_evaluationScope"
          : "missing_groundingStatus";
    recordSecondaryShimUse(consumerScope, reason);
    return {
      isUnifiedContractValid: false,
      downgradedToUnverified: true,
      downgradeReason: reason,
      consumerScope,
      evaluationScope: null,
      groundingStatus: "unverified",
      timeBindingApplied: false,
      timeBasis: "time_unverified",
      budgetState: "unconfigured",
      targetsConfigured: ctx?.targetsConfigured === true,
      signalCounts: ctx?.signalCounts ?? { ...EMPTY_SIGNAL_COUNTS },
      dataGapsSummary: ctx?.dataGapsSummary ?? null,
      sourceBasisCaveats: ctx?.sourceBasisCaveats ?? [],
      suppressedCaveats: ctx?.suppressedCaveats ?? [],
      appliedPrecedenceOrder: ctx?.appliedPrecedenceOrder ?? [],
      stateFlags: ctx?.stateFlags ?? null,
      rulesetVersion: recommendation.rulesetVersion ?? null,
    };
  }

  const budgetState: BudgetState =
    ctx?.budgetState ?? diag?.budgetState ?? "unconfigured";
  return {
    isUnifiedContractValid: true,
    downgradedToUnverified: false,
    downgradeReason: null,
    consumerScope,
    evaluationScope: rawScope as EvaluationScope,
    groundingStatus: rawGrounding as GroundingStatus,
    timeBindingApplied: ctx?.timeBindingApplied === true,
    timeBasis: ctx?.timeBasis ?? diag?.timeBasis ?? "time_unverified",
    budgetState,
    targetsConfigured: ctx?.targetsConfigured === true,
    signalCounts: ctx?.signalCounts ?? diag?.signalCounts ?? { ...EMPTY_SIGNAL_COUNTS },
    dataGapsSummary: ctx?.dataGapsSummary ?? diag?.dataGapsSummary ?? null,
    sourceBasisCaveats: ctx?.sourceBasisCaveats ?? diag?.sourceBasisCaveats ?? [],
    suppressedCaveats: ctx?.suppressedCaveats ?? diag?.suppressedCaveats ?? [],
    appliedPrecedenceOrder:
      ctx?.appliedPrecedenceOrder ?? diag?.appliedPrecedenceOrder ?? [],
    stateFlags: ctx?.stateFlags ?? null,
    rulesetVersion: recommendation.rulesetVersion ?? diag?.rulesetVersion ?? null,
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
