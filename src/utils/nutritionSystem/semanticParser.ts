import {
  clearSemanticParserCache,
  formatLocalIsoDate,
  getCachedParseResult,
  getSemanticParserCacheStats,
  MAX_PARSER_CACHE_SIZE,
  setBoundedCache,
} from "./semanticParser/cacheAndDates";
import {
  classifySportTypeSemantic,
  detectPrecedenceConflicts,
  extractSignalsFromClauses,
} from "./semanticParser/clauseMatching";
import {
  DRIS_VERSION,
  MAX_VERBATIM_USER_TEXT_LENGTH,
  MEDICAL_SEMANTIC_FIELDS,
  normalizeNutritionText,
  NUTRITION_RULES_VERSION,
  sanitizeVerbatimUserText,
  SEMANTIC_PARSER_VERSION,
  splitClauses,
  type NormalizedClause,
  type ParseNutritionTextOptions,
  type Polarity,
  type PrecedenceTier,
  type SemanticFieldName,
  type SemanticParseProvenance,
  type SemanticParseResult,
  type SemanticParseStatus,
  type SemanticSignal,
  type UnmappedTextCue,
} from "./semanticParser/lexiconAndNormalization";

export type {
  ParseNutritionTextOptions,
  Polarity,
  PrecedenceTier,
  SemanticFieldName,
  SemanticParseProvenance,
  SemanticParseResult,
  SemanticParseStatus,
  SemanticSignal,
  UnmappedTextCue,
};

export {
  classifySportTypeSemantic,
  clearSemanticParserCache,
  detectPrecedenceConflicts,
  DRIS_VERSION,
  formatLocalIsoDate,
  getSemanticParserCacheStats,
  MAX_PARSER_CACHE_SIZE,
  MAX_VERBATIM_USER_TEXT_LENGTH,
  normalizeNutritionText,
  NUTRITION_RULES_VERSION,
  sanitizeVerbatimUserText,
  SEMANTIC_PARSER_VERSION,
};

const buildEarlyResult = (
  rawText: string,
  normalizedText: string,
  parserVersion: string,
  field: SemanticFieldName,
  kind: "disabled" | "empty",
): SemanticParseResult => ({
  raw_text: rawText,
  normalized_text: normalizedText,
  parser_version: parserVersion,
  field,
  source: kind === "disabled" ? "disabled_fallback" : "empty",
  provenance: kind === "disabled" ? "disabled_fallback" : "empty",
  status: kind === "disabled" ? "fallback" : "empty",
  cacheHit: false,
  fallbackUsed: kind === "disabled",
  signals: [],
  activeCodes: {},
  negatedCodes: {},
  conflicts: [],
  confidence: kind === "disabled" ? 0 : 1,
});

const hasConflictGuardOptions = (options: ParseNutritionTextOptions): boolean =>
  (options.activeAllergies?.length ?? 0) > 0 ||
  (options.activeReligiousRules?.length ?? 0) > 0 ||
  Boolean(options.dietaryPattern);

const findUnmatchedClauses = (
  clauses: readonly NormalizedClause[],
  signals: readonly SemanticSignal[],
): NormalizedClause[] => {
  if (clauses.length <= 1 || signals.length === 0) return [];
  const spans = signals
    .map((sig) => normalizeNutritionText(sig.matchedSpan))
    .filter(Boolean);
  return clauses.filter((clause) => {
    const hasSubstance = /[\p{L}\p{N}]{2,}/u.test(clause.text);
    if (!hasSubstance) return false;
    return !spans.some((span) => clause.text.includes(span));
  });
};

export const parseNutritionText = (
  rawText: string | null | undefined,
  options: ParseNutritionTextOptions = {},
): SemanticParseResult => {
  const { text: safeRaw, truncated } = sanitizeVerbatimUserText(rawText);
  const field: SemanticFieldName = options.field ?? "general";
  const parserVersion = options.parserVersion ?? SEMANTIC_PARSER_VERSION;
  const normalized = normalizeNutritionText(safeRaw);

  if (options.enabled === false) {
    return buildEarlyResult(safeRaw, normalized, parserVersion, field, "disabled");
  }
  if (!normalized) {
    return buildEarlyResult(safeRaw, "", parserVersion, field, "empty");
  }

  const canUseCache =
    options.useCache !== false && !hasConflictGuardOptions(options);
  const cacheKey = `${parserVersion}::${field}::${normalized}`;

  if (canUseCache) {
    const cached = getCachedParseResult(cacheKey, safeRaw);
    if (cached) return cached;
  }

  const clauses = splitClauses(normalized);
  const { signals, activeCodes, negatedCodes } = extractSignalsFromClauses(
    clauses,
    normalized,
  );
  if (field === "sportType") {
    const sportType = classifySportTypeSemantic(safeRaw);
    if (sportType) {
      const sportCode = `sportType_${sportType}`;
      activeCodes[sportCode] = true;
      signals.push({
        category: "sport",
        code: sportCode,
        precedence: "P4",
        polarity: "affirmed",
        active: true,
        confidence: 0.94,
        matchedSpan: normalized,
        matchMethod: "normalized",
      });
    }
  }
  const conflicts = detectPrecedenceConflicts(activeCodes, safeRaw, {
    activeAllergies: options.activeAllergies,
    activeReligiousRules: options.activeReligiousRules,
    dietaryPattern: options.dietaryPattern,
  });

  const isMedicalField = MEDICAL_SEMANTIC_FIELDS.has(field);
  const unmappedTextCues: UnmappedTextCue[] = [];
  let hasAmbiguousCues = false;
  let fallbackUsed = false;

  if (signals.length === 0) {
    fallbackUsed = true;
    hasAmbiguousCues = true;
    const unmappedCode = isMedicalField
      ? "unmapped_medical_context"
      : "unmapped_user_context";
    activeCodes[unmappedCode] = true;
    signals.push({
      category: "unclassified_context",
      code: unmappedCode,
      precedence: isMedicalField ? "P1" : "P4",
      polarity: "uncertain",
      active: true,
      confidence: 0,
      matchedSpan: safeRaw.slice(0, 120),
      matchMethod: "fallback",
      nonDiagnostic: true,
    });
    unmappedTextCues.push({
      field,
      kind: "unmapped",
      verbatimText: safeRaw,
      normalizedText: normalized,
      precedence: isMedicalField ? "P1" : "P4",
      ...(truncated ? { truncated: true } : {}),
      reason: isMedicalField
        ? "unrecognized_medical_text_requires_review"
        : "unrecognized_user_text_preserved_verbatim",
    });
  } else {
    const lowConfidenceMatch = signals.some(
      (sig) => sig.matchMethod === "fuzzy" && sig.confidence < 0.8,
    );
    const uncertainPolarity = signals.some((sig) => sig.polarity === "uncertain");
    const unmatchedClauses = isMedicalField
      ? findUnmatchedClauses(clauses, signals)
      : [];

    if (lowConfidenceMatch || uncertainPolarity) {
      hasAmbiguousCues = true;
      unmappedTextCues.push({
        field,
        kind: "ambiguous",
        verbatimText: safeRaw,
        normalizedText: normalized,
        precedence: isMedicalField ? "P1" : "P3",
        ...(truncated ? { truncated: true } : {}),
        reason: "low_confidence_or_uncertain_semantic_match",
      });
    }
    if (unmatchedClauses.length > 0) {
      hasAmbiguousCues = true;
      const unmatchedText = unmatchedClauses.map((c) => c.text).join("; ");
      unmappedTextCues.push({
        field,
        kind: "partial_unmapped",
        verbatimText: safeRaw,
        normalizedText: unmatchedText,
        precedence: "P1",
        ...(truncated ? { truncated: true } : {}),
        reason: "partial_medical_clauses_unrecognized",
      });
    }
  }

  const recognizedSignals = signals.filter(
    (sig) => sig.category !== "unclassified_context",
  );
  const confidence =
    recognizedSignals.length > 0
      ? Math.round(
          (recognizedSignals.reduce((sum, sig) => sum + sig.confidence, 0) /
            recognizedSignals.length) *
            100,
        ) / 100
      : 0;

  const status: SemanticParseStatus =
    conflicts.length > 0 || (isMedicalField && hasAmbiguousCues)
      ? "needs_confirmation"
      : fallbackUsed
        ? "fallback"
        : "ok";

  const result: SemanticParseResult = {
    raw_text: safeRaw,
    normalized_text: normalized,
    parser_version: parserVersion,
    field,
    source: "semantic_local",
    provenance: "local_semantic_lexicon",
    status,
    cacheHit: false,
    fallbackUsed,
    signals,
    activeCodes,
    negatedCodes,
    conflicts,
    confidence,
    ...(unmappedTextCues.length > 0 ? { unmappedTextCues } : {}),
    ...(hasAmbiguousCues ? { hasAmbiguousCues: true } : {}),
  };

  if (canUseCache) {
    setBoundedCache(cacheKey, result);
  }
  return result;
};
