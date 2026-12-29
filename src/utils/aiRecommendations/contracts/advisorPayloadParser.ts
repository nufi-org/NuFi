import type {
  AIRecommendation,
  AdvisorDiagnostics,
  AdvisorTimeBasis,
  BudgetState,
  CompactSignalCounts,
  DataGapSummary,
  EvaluationScope,
  LocalizedFoodImpact,
  VerdictMode,
} from "../types";
import {
  ADVISOR_CONTRACT_VERSIONS,
  isCacheEnvelopeCurrent,
  isPlainObject,
  type AdvisorContractVersions,
} from "./cacheAndTelemetry";
import {
  VALID_EVALUATION_SCOPES,
  VALID_TIME_BASES,
  VALID_VERDICT_MODES,
  createDeprecatedTracker,
  hasVersionTriple,
  normalizeGroundingContractFields,
  normalizeNutritionalCaveats,
  parseJsonObject,
  pickEnumValue,
  resolveStringOrNull,
  toFiniteNumberOrNull,
  toNonEmptyString,
  toStringArray,
  type ParseContractResult,
} from "./payloadContractHelpers";

const normalizeLocalizedFoodImpact = ({
  raw,
  trackDeprecated,
  warnings,
}: {
  raw: unknown;
  trackDeprecated: (field: string) => void;
  warnings: string[];
}): LocalizedFoodImpact | null => {
  if (!isPlainObject(raw)) return null;
  if ("qualityTier" in raw) trackDeprecated("qualityTier");
  if ("lookupStatus" in raw) trackDeprecated("lookupStatus");
  if ("groundingStatus" in raw && !("recordGroundingStatus" in raw)) {
    trackDeprecated("groundingStatus");
  }
  const grounding = normalizeGroundingContractFields({
    raw,
    warnings,
    options: {
      applyBrandedGate: false,
      ungroundedNovaWarning: `Cleared ungrounded NOVA 4 on foodImpact '${String(raw.id ?? "")}'.`,
    },
  });
  const directCitation = resolveStringOrNull(raw.referenceCitation);
  const referenceCitation =
    directCitation !== null
      ? directCitation
      : resolveStringOrNull(raw.lookupSource);
  return {
    ...(raw as unknown as LocalizedFoodImpact),
    novaGroup: grounding.novaGroup,
    lookupSource: referenceCitation,
    fdcId: toFiniteNumberOrNull({ raw: raw.fdcId }),
    dataType: grounding.dataType,
    ingredientsInspected: grounding.ingredientsInspected,
    ingredientCompleteness: grounding.ingredientCompleteness,
    sourceSyncDate: toNonEmptyString({ raw: raw.sourceSyncDate }),
    preparationOrigin: grounding.preparationOrigin,
    recordGroundingStatus: grounding.recordGroundingStatus,
    referenceCitation,
    suppressVerifiedBadge: grounding.suppressVerifiedBadge,
    nutritionalCaveats: normalizeNutritionalCaveats({
      raw: raw.nutritionalCaveats,
    }),
  };
};

const unwrapEnvelopePayload = ({
  parsed,
  expectedVersions,
  strictVersionCheck,
  warnings,
}: {
  parsed: Record<string, unknown>;
  expectedVersions: AdvisorContractVersions;
  strictVersionCheck: boolean;
  warnings: string[];
}):
  | { ok: true; body: Record<string, unknown>; migratedFromLegacy: boolean }
  | { ok: false; error: string } => {
  const payloadBody = isPlainObject(parsed.payload) ? parsed.payload : null;
  if (payloadBody) {
    return unwrapEnvelopeBody({
      payloadBody,
      parsed,
      expectedVersions,
      strictVersionCheck,
      warnings,
    });
  }
  return unwrapVersionTripleBody({
    parsed,
    expectedVersions,
    strictVersionCheck,
    warnings,
  });
};

const unwrapEnvelopeBody = ({
  payloadBody,
  parsed,
  expectedVersions,
  strictVersionCheck,
  warnings,
}: {
  payloadBody: Record<string, unknown>;
  parsed: Record<string, unknown>;
  expectedVersions: AdvisorContractVersions;
  strictVersionCheck: boolean;
  warnings: string[];
}):
  | { ok: true; body: Record<string, unknown>; migratedFromLegacy: boolean }
  | { ok: false; error: string } => {
  if (
    isCacheEnvelopeCurrent(
      parsed as Partial<AdvisorContractVersions>,
      expectedVersions,
    )
  ) {
    return { ok: true, body: payloadBody, migratedFromLegacy: false };
  }
  if (!strictVersionCheck) {
    warnings.push("Migrated advisor payload from outdated cache envelope version.");
    return { ok: true, body: payloadBody, migratedFromLegacy: true };
  }
  warnings.push(
    `Envelope versions (s=${String(parsed.schemaVersion)}, t=${String(parsed.taxonomyVersion)}, r=${String(parsed.rulesetVersion)}) do not match expected.`,
  );
  return { ok: false, error: "Stale advisor cache envelope version mismatch." };
};

const unwrapVersionTripleBody = ({
  parsed,
  expectedVersions,
  strictVersionCheck,
  warnings,
}: {
  parsed: Record<string, unknown>;
  expectedVersions: AdvisorContractVersions;
  strictVersionCheck: boolean;
  warnings: string[];
}):
  | { ok: true; body: Record<string, unknown>; migratedFromLegacy: boolean }
  | { ok: false; error: string } => {
  if (!hasVersionTriple(parsed)) {
    warnings.push("Migrated legacy un-enveloped AIRecommendation payload.");
    return { ok: true, body: parsed, migratedFromLegacy: true };
  }
  if (
    isCacheEnvelopeCurrent(
      parsed as Partial<AdvisorContractVersions>,
      expectedVersions,
    )
  ) {
    return { ok: true, body: parsed, migratedFromLegacy: false };
  }
  if (!strictVersionCheck) {
    warnings.push("Migrated advisor payload from older version triple.");
    return { ok: true, body: parsed, migratedFromLegacy: true };
  }
  warnings.push("Payload version triple does not match expected versions.");
  return { ok: false, error: "Stale advisor payload version mismatch." };
};

const resolveNumberOrDefault = ({
  raw,
  fallback,
}: {
  raw: unknown;
  fallback: number;
}): number => {
  if (typeof raw === "number") return raw;
  return fallback;
};

const resolveArrayOrFallback = <T,>({
  raw,
  fallback,
}: {
  raw: unknown;
  fallback: T;
}): T => {
  if (Array.isArray(raw)) return raw as T;
  return fallback;
};

const buildDefaultDataGapsSummary = ({
  rawDiag,
  rawDailyCtx,
  timeBindingApplied,
}: {
  rawDiag: Record<string, unknown>;
  rawDailyCtx: Record<string, unknown>;
  timeBindingApplied: boolean;
}): DataGapSummary => ({
  lookupFailureCount: resolveNumberOrDefault({
    raw: rawDiag.lookupFailureCount,
    fallback: 0,
  }),
  unverifiedItemsCount: resolveNumberOrDefault({
    raw: rawDiag.unverifiedItemsCount,
    fallback: 0,
  }),
  lowConfidenceCount: 0,
  missingTimestampCount: timeBindingApplied ? 0 : 1,
  missingIngredientCount: 0,
  loqGapCount: 0,
  timezoneShiftDetected: rawDiag.timezoneShiftDetected === true,
  targetsConfigured: rawDailyCtx.targetsConfigured === true,
  hasAnyGap: !timeBindingApplied,
});

const resolveDataGapsSummary = ({
  rawDiag,
  rawDailyCtx,
  timeBindingApplied,
}: {
  rawDiag: Record<string, unknown>;
  rawDailyCtx: Record<string, unknown>;
  timeBindingApplied: boolean;
}): DataGapSummary => {
  if (isPlainObject(rawDiag.dataGapsSummary)) {
    return rawDiag.dataGapsSummary as unknown as DataGapSummary;
  }
  return buildDefaultDataGapsSummary({
    rawDiag,
    rawDailyCtx,
    timeBindingApplied,
  });
};

const resolveSignalCounts = ({
  rawDiag,
  dataGapsSummary,
}: {
  rawDiag: Record<string, unknown>;
  dataGapsSummary: DataGapSummary;
}): CompactSignalCounts => {
  if (isPlainObject(rawDiag.signalCounts)) {
    return rawDiag.signalCounts as unknown as CompactSignalCounts;
  }
  return {
    critical: 0,
    caution: 0,
    info: 0,
    dataGaps: dataGapsSummary.hasAnyGap ? 1 : 0,
    unverified: dataGapsSummary.unverifiedItemsCount,
  };
};

const buildNormalizedDiagnostics = ({
  rawDiag,
  rawDailyCtx,
  evaluationScope,
  verdictMode,
  timeBindingApplied,
  timeBasis,
  expectedVersions,
}: {
  rawDiag: Record<string, unknown>;
  rawDailyCtx: Record<string, unknown>;
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  expectedVersions: AdvisorContractVersions;
}): AdvisorDiagnostics => {
  const dataGapsSummary = resolveDataGapsSummary({
    rawDiag,
    rawDailyCtx,
    timeBindingApplied,
  });
  const signalCounts = resolveSignalCounts({ rawDiag, dataGapsSummary });
  return {
    ...(rawDiag as unknown as AdvisorDiagnostics),
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    timezoneShiftDetected: rawDiag.timezoneShiftDetected === true,
    detectedTimezoneOffsets: toStringArray({
      raw: rawDiag.detectedTimezoneOffsets,
    }),
    appliedPrecedenceOrder: toStringArray({ raw: rawDiag.appliedPrecedenceOrder }),
    suppressedCaveats: resolveArrayOrFallback({
      raw: rawDiag.suppressedCaveats,
      fallback: [],
    }),
    dataGapsSummary,
    sourceBasisCaveats: resolveArrayOrFallback({
      raw: rawDiag.sourceBasisCaveats,
      fallback: [],
    }),
    signalCounts,
    schemaVersion: expectedVersions.schemaVersion,
    taxonomyVersion: expectedVersions.taxonomyVersion,
    rulesetVersion: expectedVersions.rulesetVersion,
  };
};

const buildNormalizedDailyContext = ({
  rawDailyCtx,
  evaluationScope,
  verdictMode,
  timeBindingApplied,
  timeBasis,
  diagnostics,
}: {
  rawDailyCtx: Record<string, unknown>;
  evaluationScope: EvaluationScope;
  verdictMode: VerdictMode;
  timeBindingApplied: boolean;
  timeBasis: AdvisorTimeBasis;
  diagnostics: AdvisorDiagnostics;
}): AIRecommendation["dailyContext"] => ({
  ...(rawDailyCtx as unknown as AIRecommendation["dailyContext"]),
  evaluationScope,
  verdictMode,
  timeBindingApplied,
  timeBasis,
  timezoneShiftDetected: rawDailyCtx.timezoneShiftDetected === true,
  detectedTimezoneOffsets: toStringArray({
    raw: rawDailyCtx.detectedTimezoneOffsets,
  }),
  appliedPrecedenceOrder: toStringArray({
    raw: rawDailyCtx.appliedPrecedenceOrder,
    fallback: diagnostics.appliedPrecedenceOrder,
  }),
  suppressedCaveats: resolveArrayOrFallback({
    raw: rawDailyCtx.suppressedCaveats,
    fallback: diagnostics.suppressedCaveats,
  }),
  dataGapsSummary: isPlainObject(rawDailyCtx.dataGapsSummary)
    ? (rawDailyCtx.dataGapsSummary as unknown as DataGapSummary)
    : diagnostics.dataGapsSummary,
  sourceBasisCaveats: resolveArrayOrFallback({
    raw: rawDailyCtx.sourceBasisCaveats,
    fallback: diagnostics.sourceBasisCaveats,
  }),
  signalCounts: isPlainObject(rawDailyCtx.signalCounts)
    ? (rawDailyCtx.signalCounts as unknown as CompactSignalCounts)
    : diagnostics.signalCounts,
  unmappedInputs: toStringArray({ raw: rawDailyCtx.unmappedInputs }),
});

const trackPersistedDeprecatedFields = ({
  body,
  trackDeprecated,
}: {
  body: Record<string, unknown>;
  trackDeprecated: (field: string) => void;
}): void => {
  if ("healthiness-point" in body) trackDeprecated("healthiness-point");
  if ("timeOfDayPhase" in body) trackDeprecated("timeOfDayPhase");
  if (
    isPlainObject(body.foodQualitySummary) &&
    "processedCaloriesPct" in body.foodQualitySummary
  ) {
    trackDeprecated("processedCaloriesPct");
  }
};

const normalizePersistedFoodImpacts = ({
  body,
  trackDeprecated,
  warnings,
}: {
  body: Record<string, unknown>;
  trackDeprecated: (field: string) => void;
  warnings: string[];
}): LocalizedFoodImpact[] => {
  const impacts: LocalizedFoodImpact[] = [];
  for (const item of Array.isArray(body.foodImpacts) ? body.foodImpacts : []) {
    const normalized = normalizeLocalizedFoodImpact({
      raw: item,
      trackDeprecated,
      warnings,
    });
    if (normalized) impacts.push(normalized);
  }
  return impacts;
};

const resolveDefaultVerdictMode = (
  evaluationScope: EvaluationScope,
): VerdictMode => {
  if (evaluationScope === "full_day") return "full_day";
  if (evaluationScope === "partial_day") return "provisional";
  return "opening_plan";
};

const buildPersistedContext = ({
  body,
  trackDeprecated,
  warnings,
  expectedVersions,
}: {
  body: Record<string, unknown>;
  trackDeprecated: (field: string) => void;
  warnings: string[];
  expectedVersions: AdvisorContractVersions;
}) => {
  const evaluationScope = pickEnumValue({
    raw: body.evaluationScope,
    allowed: VALID_EVALUATION_SCOPES,
    fallback: "day_plan",
  });
  const rawDailyCtx = isPlainObject(body.dailyContext) ? body.dailyContext : {};
  const timeBindingApplied = rawDailyCtx.timeBindingApplied === true;
  const timeBasis = pickEnumValue({
    raw: rawDailyCtx.timeBasis,
    allowed: VALID_TIME_BASES,
    fallback: "time_unverified",
  });
  const verdictMode = pickEnumValue({
    raw: rawDailyCtx.verdictMode,
    allowed: VALID_VERDICT_MODES,
    fallback: resolveDefaultVerdictMode(evaluationScope),
  });
  const rawDiag = isPlainObject(body.diagnostics) ? body.diagnostics : {};
  const diagnostics = buildNormalizedDiagnostics({
    rawDiag,
    rawDailyCtx,
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    expectedVersions,
  });
  return {
    evaluationScope,
    diagnostics,
    dailyContext: buildNormalizedDailyContext({
      rawDailyCtx,
      evaluationScope,
      verdictMode,
      timeBindingApplied,
      timeBasis,
      diagnostics,
    }),
  };
};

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

  const parsed = parseJsonObject({
    rawInput,
    label: "Persisted AIRecommendation",
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, warnings, deprecatedFieldsRead };
  }

  const unwrapped = unwrapEnvelopePayload({
    parsed: parsed.data,
    expectedVersions,
    strictVersionCheck: Boolean(options?.strictVersionCheck),
    warnings,
  });
  if (!unwrapped.ok) {
    return { ok: false, error: unwrapped.error, warnings, deprecatedFieldsRead };
  }

  const { body, migratedFromLegacy } = unwrapped;
  const trackDeprecated = createDeprecatedTracker(deprecatedFieldsRead);
  trackPersistedDeprecatedFields({ body, trackDeprecated });
  const normalizedImpacts = normalizePersistedFoodImpacts({
    body,
    trackDeprecated,
    warnings,
  });
  const context = buildPersistedContext({
    body,
    trackDeprecated,
    warnings,
    expectedVersions,
  });

  return {
    ok: true,
    migratedFromLegacy,
    warnings,
    deprecatedFieldsRead,
    data: {
      ...(body as unknown as AIRecommendation),
      evaluationScope: context.evaluationScope,
      schemaVersion: expectedVersions.schemaVersion,
      taxonomyVersion: expectedVersions.taxonomyVersion,
      rulesetVersion: expectedVersions.rulesetVersion,
      dailyContext: context.dailyContext,
      diagnostics: context.diagnostics,
      foodImpacts: normalizedImpacts,
    },
  };
};

