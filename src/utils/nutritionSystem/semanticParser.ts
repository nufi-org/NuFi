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
  normalizeNutritionText,
  NUTRITION_RULES_VERSION,
  SEMANTIC_PARSER_VERSION,
  splitClauses,
  type ParseNutritionTextOptions,
  type Polarity,
  type PrecedenceTier,
  type SemanticFieldName,
  type SemanticParseProvenance,
  type SemanticParseResult,
  type SemanticParseStatus,
  type SemanticSignal,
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
};

export {
  classifySportTypeSemantic,
  clearSemanticParserCache,
  detectPrecedenceConflicts,
  DRIS_VERSION,
  formatLocalIsoDate,
  getSemanticParserCacheStats,
  MAX_PARSER_CACHE_SIZE,
  normalizeNutritionText,
  NUTRITION_RULES_VERSION,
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

export const parseNutritionText = (
  rawText: string | null | undefined,
  options: ParseNutritionTextOptions = {},
): SemanticParseResult => {
  const safeRaw = typeof rawText === "string" ? rawText : "";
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
  const conflicts = detectPrecedenceConflicts(activeCodes, safeRaw, {
    activeAllergies: options.activeAllergies,
    activeReligiousRules: options.activeReligiousRules,
    dietaryPattern: options.dietaryPattern,
  });
  const confidence =
    signals.length > 0
      ? Math.round(
          (signals.reduce((sum, sig) => sum + sig.confidence, 0) / signals.length) *
            100,
        ) / 100
      : 0;

  const result: SemanticParseResult = {
    raw_text: safeRaw,
    normalized_text: normalized,
    parser_version: parserVersion,
    field,
    source: "semantic_local",
    provenance: "local_semantic_lexicon",
    status: conflicts.length > 0 ? "needs_confirmation" : "ok",
    cacheHit: false,
    fallbackUsed: false,
    signals,
    activeCodes,
    negatedCodes,
    conflicts,
    confidence,
  };

  if (canUseCache) {
    setBoundedCache(cacheKey, result);
  }
  return result;
};
