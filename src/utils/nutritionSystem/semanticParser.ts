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

const buildEarlyResult = ({
  rawText,
  normalizedText,
  parserVersion,
  field,
  kind,
}: {
  rawText: string;
  normalizedText: string;
  parserVersion: string;
  field: SemanticFieldName;
  kind: "disabled" | "empty";
}): SemanticParseResult => ({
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

interface ParseInputContext {
  safeRaw: string;
  truncated: boolean;
  field: SemanticFieldName;
  parserVersion: string;
  normalized: string;
}

interface SignalAnalysisResult {
  unmappedTextCues: UnmappedTextCue[];
  hasAmbiguousCues: boolean;
  fallbackUsed: boolean;
}

interface SemanticResultContext {
  input: ParseInputContext;
  clauses: readonly NormalizedClause[];
  conflicts: SemanticParseResult["conflicts"];
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
  analysis: SignalAnalysisResult;
  isMedicalField: boolean;
  confidence: number;
  status: SemanticParseStatus;
}

const resolveParseInput = ({
  rawText,
  options,
}: {
  rawText: string | null | undefined;
  options: ParseNutritionTextOptions;
}): ParseInputContext => {
  const { text: safeRaw, truncated } = sanitizeVerbatimUserText(rawText);
  return {
    safeRaw,
    truncated,
    field: options.field ?? "general",
    parserVersion: options.parserVersion ?? SEMANTIC_PARSER_VERSION,
    normalized: normalizeNutritionText(safeRaw),
  };
};

const shouldUseParserCache = ({
  options,
}: {
  options: ParseNutritionTextOptions;
}): boolean =>
  options.useCache !== false && !hasConflictGuardOptions(options);

const appendSportTypeSignal = ({
  safeRaw,
  normalized,
  field,
  signals,
  activeCodes,
}: {
  safeRaw: string;
  normalized: string;
  field: SemanticFieldName;
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
}): void => {
  if (field !== "sportType") return;
  const sportType = classifySportTypeSemantic(safeRaw);
  if (!sportType) return;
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
};

const resolveMedicalPrecedence = ({
  isMedicalField,
}: {
  isMedicalField: boolean;
}): PrecedenceTier => (isMedicalField ? "P1" : "P4");

const resolveUnmappedReason = ({
  isMedicalField,
}: {
  isMedicalField: boolean;
}): string =>
  isMedicalField
    ? "unrecognized_medical_text_requires_review"
    : "unrecognized_user_text_preserved_verbatim";

const appendUnmappedFallback = ({
  signals,
  activeCodes,
  isMedicalField,
  input,
}: {
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  isMedicalField: boolean;
  input: ParseInputContext;
}): UnmappedTextCue => {
  const unmappedCode = isMedicalField
    ? "unmapped_medical_context"
    : "unmapped_user_context";
  activeCodes[unmappedCode] = true;
  const precedence = resolveMedicalPrecedence({ isMedicalField });
  signals.push({
    category: "unclassified_context",
    code: unmappedCode,
    precedence,
    polarity: "uncertain",
    active: true,
    confidence: 0,
    matchedSpan: input.safeRaw.slice(0, 120),
    matchMethod: "fallback",
    nonDiagnostic: true,
  });
  return {
    field: input.field,
    kind: "unmapped",
    verbatimText: input.safeRaw,
    normalizedText: input.normalized,
    precedence,
    ...(input.truncated ? { truncated: true } : {}),
    reason: resolveUnmappedReason({ isMedicalField }),
  };
};

const isLowConfidenceFuzzySignal = ({
  signal,
}: {
  signal: SemanticSignal;
}): boolean => {
  if (signal.matchMethod !== "fuzzy") return false;
  return signal.confidence < 0.8;
};

const hasLowConfidenceOrUncertainSignal = ({
  signals,
}: {
  signals: readonly SemanticSignal[];
}): boolean => {
  if (signals.some((signal) => isLowConfidenceFuzzySignal({ signal }))) {
    return true;
  }
  return signals.some((signal) => signal.polarity === "uncertain");
};

const buildAmbiguousCue = ({
  input,
  isMedicalField,
}: {
  input: ParseInputContext;
  isMedicalField: boolean;
}): UnmappedTextCue => ({
  field: input.field,
  kind: "ambiguous",
  verbatimText: input.safeRaw,
  normalizedText: input.normalized,
  precedence: isMedicalField ? "P1" : "P3",
  ...(input.truncated ? { truncated: true } : {}),
  reason: "low_confidence_or_uncertain_semantic_match",
});

const buildPartialUnmappedCue = ({
  input,
  unmatchedClauses,
}: {
  input: ParseInputContext;
  unmatchedClauses: readonly NormalizedClause[];
}): UnmappedTextCue => ({
  field: input.field,
  kind: "partial_unmapped",
  verbatimText: input.safeRaw,
  normalizedText: unmatchedClauses.map((c) => c.text).join("; "),
  precedence: "P1",
  ...(input.truncated ? { truncated: true } : {}),
  reason: "partial_medical_clauses_unrecognized",
});

const analyzeSemanticSignals = ({
  input,
  clauses,
  signals,
  activeCodes,
  isMedicalField,
}: {
  input: ParseInputContext;
  clauses: readonly NormalizedClause[];
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  isMedicalField: boolean;
}): SignalAnalysisResult => {
  if (signals.length === 0) {
    const cue = appendUnmappedFallback({
      signals,
      activeCodes,
      isMedicalField,
      input,
    });
    return {
      unmappedTextCues: [cue],
      hasAmbiguousCues: true,
      fallbackUsed: true,
    };
  }
  const unmappedTextCues: UnmappedTextCue[] = [];
  let hasAmbiguousCues = false;
  if (hasLowConfidenceOrUncertainSignal({ signals })) {
    hasAmbiguousCues = true;
    unmappedTextCues.push(buildAmbiguousCue({ input, isMedicalField }));
  }
  if (!isMedicalField) {
    return { unmappedTextCues, hasAmbiguousCues, fallbackUsed: false };
  }
  const unmatchedClauses = findUnmatchedClauses(clauses, signals);
  if (unmatchedClauses.length > 0) {
    hasAmbiguousCues = true;
    unmappedTextCues.push(buildPartialUnmappedCue({ input, unmatchedClauses }));
  }
  return { unmappedTextCues, hasAmbiguousCues, fallbackUsed: false };
};

const computeSentenceConfidence = ({
  signals,
}: {
  signals: readonly SemanticSignal[];
}): number => {
  const recognizedSignals = signals.filter(
    (sig) => sig.category !== "unclassified_context",
  );
  if (recognizedSignals.length === 0) return 0;
  const total = recognizedSignals.reduce((sum, sig) => sum + sig.confidence, 0);
  return Math.round((total / recognizedSignals.length) * 100) / 100;
};

const resolveParseStatus = ({
  conflicts,
  isMedicalField,
  hasAmbiguousCues,
  fallbackUsed,
}: {
  conflicts: SemanticParseResult["conflicts"];
  isMedicalField: boolean;
  hasAmbiguousCues: boolean;
  fallbackUsed: boolean;
}): SemanticParseStatus => {
  if (conflicts.length > 0) return "needs_confirmation";
  if (isMedicalField && hasAmbiguousCues) return "needs_confirmation";
  if (fallbackUsed) return "fallback";
  return "ok";
};

const buildSemanticResult = ({
  input,
  conflicts,
  signals,
  activeCodes,
  negatedCodes,
  analysis,
  confidence,
  status,
}: SemanticResultContext): SemanticParseResult => ({
  raw_text: input.safeRaw,
  normalized_text: input.normalized,
  parser_version: input.parserVersion,
  field: input.field,
  source: "semantic_local",
  provenance: "local_semantic_lexicon",
  status,
  cacheHit: false,
  fallbackUsed: analysis.fallbackUsed,
  signals,
  activeCodes,
  negatedCodes,
  conflicts,
  confidence,
  ...(analysis.unmappedTextCues.length > 0
    ? { unmappedTextCues: analysis.unmappedTextCues }
    : {}),
  ...(analysis.hasAmbiguousCues ? { hasAmbiguousCues: true } : {}),
});

const extractSignalsForInput = ({ input }: { input: ParseInputContext }) => {
  const clauses = splitClauses(input.normalized);
  return {
    clauses,
    ...extractSignalsFromClauses(clauses, input.normalized),
  };
};

const readCachedParse = ({
  canUseCache,
  cacheKey,
  safeRaw,
}: {
  canUseCache: boolean;
  cacheKey: string;
  safeRaw: string;
}) => {
  if (!canUseCache) return null;
  return getCachedParseResult(cacheKey, safeRaw);
};

const buildEarlyResultFromInput = ({
  input,
  kind,
}: {
  input: ParseInputContext;
  kind: "disabled" | "empty";
}): SemanticParseResult =>
  buildEarlyResult({
    rawText: input.safeRaw,
    normalizedText: kind === "empty" ? "" : input.normalized,
    parserVersion: input.parserVersion,
    field: input.field,
    kind,
  });

export const parseNutritionText = (
  rawText: string | null | undefined,
  options: ParseNutritionTextOptions = {},
): SemanticParseResult => {
  const input = resolveParseInput({ rawText, options });
  if (options.enabled === false) {
    return buildEarlyResultFromInput({ input, kind: "disabled" });
  }
  if (!input.normalized) {
    return buildEarlyResultFromInput({ input, kind: "empty" });
  }
  const canUseCache = shouldUseParserCache({ options });
  const cacheKey = `${input.parserVersion}::${input.field}::${input.normalized}`;
  const cached = readCachedParse({ canUseCache, cacheKey, safeRaw: input.safeRaw });
  if (cached) return cached;
  const { clauses, signals, activeCodes, negatedCodes } =
    extractSignalsForInput({ input });
  appendSportTypeSignal({
    safeRaw: input.safeRaw,
    normalized: input.normalized,
    field: input.field,
    signals,
    activeCodes,
  });
  const conflicts = detectPrecedenceConflicts(activeCodes, input.safeRaw, {
    activeAllergies: options.activeAllergies,
    activeReligiousRules: options.activeReligiousRules,
    dietaryPattern: options.dietaryPattern,
  });
  const isMedicalField = MEDICAL_SEMANTIC_FIELDS.has(input.field);
  const analysis = analyzeSemanticSignals({
    input,
    clauses,
    signals,
    activeCodes,
    isMedicalField,
  });
  const confidence = computeSentenceConfidence({ signals });
  const status = resolveParseStatus({
    conflicts,
    isMedicalField,
    hasAmbiguousCues: analysis.hasAmbiguousCues,
    fallbackUsed: analysis.fallbackUsed,
  });
  const result = buildSemanticResult({
    input,
    clauses,
    conflicts,
    signals,
    activeCodes,
    negatedCodes,
    analysis,
    isMedicalField,
    confidence,
    status,
  });
  if (canUseCache) setBoundedCache(cacheKey, result);
  return result;
};
