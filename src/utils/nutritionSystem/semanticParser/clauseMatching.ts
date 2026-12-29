import type {
  CorePhysiologyProfile,
  NutritionAuditReason,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";
import {
  ALLERGY_GUARD_KEYWORDS,
  ALLERGY_NEGATED_RE,
  COMPILED_LEXICON_RULES,
  COMPILED_SPORT_KEYWORDS,
  CONFLICT_MAP,
  damerauLevenshtein,
  DOUBLE_NEG_RE,
  EXCLUSION_CUE_RE,
  EXCLUSION_FREE_RE,
  NEGATION_CUES_RE,
  normalizeNutritionText,
  RELIGIOUS_GUARD_KEYWORDS,
  SEMANTIC_PARSER_VERSION,
  type CompiledLexiconRule,
  type CompiledTerm,
  type NormalizedClause,
  type Polarity,
  type SemanticSignal,
} from "./lexiconAndNormalization";

export interface TermMatchHit {
  matchedSpan: string;
  index: number;
  method: SemanticSignal["matchMethod"];
  confidence: number;
  requiresExclusionCue: boolean;
}

const matchCompiledTerms = (
  clauseText: string,
  terms: readonly CompiledTerm[],
): TermMatchHit | null => {
  for (const compiled of terms) {
    const match = compiled.regex.exec(clauseText);
    if (!match) continue;
    const leadingSpace = match[0].startsWith(" ") ? 1 : 0;
    return {
      matchedSpan: compiled.term,
      index: match.index + leadingSpace,
      method: compiled.method,
      confidence: compiled.confidence,
      requiresExclusionCue: compiled.requiresExclusionCue,
    };
  }
  return null;
};

const findFuzzyTokenHit = ({
  clauseText,
  tok,
  targets,
  maxDist,
}: {
  clauseText: string;
  tok: string;
  targets: readonly string[];
  maxDist: number;
}): TermMatchHit | null => {
  for (const target of targets) {
    if (damerauLevenshtein(tok, target, maxDist) <= maxDist) {
      return {
        matchedSpan: tok,
        index: Math.max(0, clauseText.indexOf(tok)),
        method: "fuzzy",
        confidence: maxDist === 1 ? 0.78 : 0.68,
        requiresExclusionCue: false,
      };
    }
  }
  return null;
};

const matchFuzzyToken = ({
  clauseText,
  tokens,
  targets,
}: {
  clauseText: string;
  tokens: readonly string[];
  targets: readonly string[];
}): TermMatchHit | null => {
  if (targets.length === 0) return null;
  for (const tok of tokens) {
    if (tok.length < 5) continue;
    const maxDist = tok.length >= 8 ? 2 : 1;
    const hit = findFuzzyTokenHit({ clauseText, tok, targets, maxDist });
    if (hit) return hit;
  }
  return null;
};
export const findTermInClause = (
  clause: NormalizedClause,
  rule: CompiledLexiconRule,
): TermMatchHit | null =>
  matchCompiledTerms(clause.text, rule.primaryTerms) ??
  matchCompiledTerms(clause.text, rule.dialectTerms) ??
  matchFuzzyToken({
    clauseText: clause.text,
    tokens: clause.tokens,
    targets: rule.fuzzyTargets,
  });

const hasPrefixDoubleNegation = ({
  clauseText,
  prefix,
}: {
  clauseText: string;
  prefix: string;
}): boolean => {
  if (DOUBLE_NEG_RE.test(prefix)) return true;
  return DOUBLE_NEG_RE.test(clauseText);
};

const isExclusionFreeMarker = ({
  suffix,
  prefix,
  prefixAndSpan,
}: {
  suffix: string;
  prefix: string;
  prefixAndSpan: string;
}): boolean => {
  if (/^\s*free\b/.test(suffix)) return true;
  if (EXCLUSION_FREE_RE.test(prefix)) return true;
  return EXCLUSION_FREE_RE.test(prefixAndSpan);
};

const resolveExclusionPolarity = ({
  clauseText,
  matchIndex,
  matchedSpan,
  prefix,
}: {
  clauseText: string;
  matchIndex: number;
  matchedSpan: string;
  prefix: string;
}): Polarity => {
  const prefixAndSpan = clauseText.slice(
    Math.max(0, matchIndex - 42),
    matchIndex + matchedSpan.length,
  );
  if (ALLERGY_NEGATED_RE.test(prefix)) return "negated";
  if (ALLERGY_NEGATED_RE.test(prefixAndSpan)) return "negated";
  const suffix = clauseText.slice(
    matchIndex + matchedSpan.length,
    matchIndex + matchedSpan.length + 12,
  );
  if (isExclusionFreeMarker({ suffix, prefix, prefixAndSpan })) {
    return "affirmed";
  }
  return NEGATION_CUES_RE.test(prefix) ? "negated" : "affirmed";
};

export const resolveClausePolarity = (
  clauseText: string,
  matchIndex: number,
  matchedSpan: string,
  isExclusionRule: boolean,
): Polarity => {
  const prefix = clauseText.slice(Math.max(0, matchIndex - 42), matchIndex);
  if (hasPrefixDoubleNegation({ clauseText, prefix })) {
    return "double_negated_affirmed";
  }

  if (isExclusionRule) {
    return resolveExclusionPolarity({
      clauseText,
      matchIndex,
      matchedSpan,
      prefix,
    });
  }

  const strictPrefix = clauseText.slice(Math.max(0, matchIndex - 38), matchIndex);
  return NEGATION_CUES_RE.test(strictPrefix) ? "negated" : "affirmed";
};

const hasExclusionCue = ({ clauseText }: { clauseText: string }): boolean => {
  if (EXCLUSION_CUE_RE.test(clauseText)) return true;
  if (ALLERGY_NEGATED_RE.test(clauseText)) return true;
  return DOUBLE_NEG_RE.test(clauseText);
};

const isStomachWordSkip = ({
  rule,
  hit,
  clauseText,
}: {
  rule: CompiledLexiconRule;
  hit: TermMatchHit;
  clauseText: string;
}): boolean => {
  if (rule.code !== "giSymptomsCue") return false;
  if (hit.matchedSpan !== "stomach") return false;
  return /\bempty\s+stomach\b/.test(clauseText);
};

const shouldSkipHit = ({
  clauseText,
  rule,
  hit,
}: {
  clauseText: string;
  rule: CompiledLexiconRule;
  hit: TermMatchHit;
}): boolean => {
  if (hit.requiresExclusionCue && !hasExclusionCue({ clauseText })) {
    return true;
  }
  return isStomachWordSkip({ rule, hit, clauseText });
};

interface SignalAccumulator {
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
}

const recordClauseRuleSignal = (
  acc: SignalAccumulator,
  clause: NormalizedClause,
  rule: CompiledLexiconRule,
  hit: TermMatchHit,
): void => {
  const polarity = resolveClausePolarity(
    clause.text,
    hit.index,
    hit.matchedSpan,
    rule.isExclusionRule,
  );
  const active = polarity !== "negated";
  if (active) {
    acc.activeCodes[rule.code] = true;
  } else if (!acc.activeCodes[rule.code]) {
    acc.negatedCodes[rule.code] = true;
  }
  acc.signals.push({
    category: rule.category,
    code: rule.code,
    precedence: rule.precedence,
    polarity,
    active,
    confidence: hit.confidence,
    matchedSpan: hit.matchedSpan,
    matchMethod: hit.method,
    nonDiagnostic: rule.nonDiagnostic,
  });
};

const resolveClauseRuleHit = (
  clause: NormalizedClause,
  rule: CompiledLexiconRule,
): TermMatchHit | null => {
  const hit = findTermInClause(clause, rule);
  if (!hit) return null;
  if (shouldSkipHit({ clauseText: clause.text, rule, hit })) return null;
  return hit;
};

const collectClauseSignals = (
  acc: SignalAccumulator,
  clause: NormalizedClause,
): void => {
  for (const rule of COMPILED_LEXICON_RULES) {
    const hit = resolveClauseRuleHit(clause, rule);
    if (!hit) continue;
    recordClauseRuleSignal(acc, clause, rule, hit);
  }
};

const hasPlainKidneyMention = ({
  normalizedFull,
  activeCodes,
  negatedCodes,
}: {
  normalizedFull: string;
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
}): boolean => {
  if (activeCodes.kidneyCaution) return false;
  if (activeCodes.kidneyStones) return false;
  if (negatedCodes.kidneyCaution) return false;
  const stoneMentionText = normalizedFull
    .replace(/\b(?:no|without|never)\s+(?:any\s+)?(?:kidney\s+)?stones?\b/g, "")
    .replace(/(?:بدون|من غير|بلا)\s+(?:حصو|حصي)/g, "");
  if (!/(?:^|\s)(?:kidney|كلي|الكلي)(?=\s|$)/.test(normalizedFull)) {
    return false;
  }
  return !/(?:stone|stones|حصو|حصي)/.test(stoneMentionText);
};

export const extractSignalsFromClauses = (
  clauses: readonly NormalizedClause[],
  normalizedFull: string,
): {
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
} => {
  const acc: SignalAccumulator = {
    signals: [],
    activeCodes: {},
    negatedCodes: {},
  };
  for (const clause of clauses) {
    collectClauseSignals(acc, clause);
  }

  if (
    hasPlainKidneyMention({
      normalizedFull,
      activeCodes: acc.activeCodes,
      negatedCodes: acc.negatedCodes,
    })
  ) {
    acc.activeCodes.kidneyCaution = true;
    acc.signals.push({
      category: "clinical",
      code: "kidneyCaution",
      precedence: "P1",
      polarity: "affirmed",
      active: true,
      confidence: 0.72,
      matchedSpan: "kidney",
      matchMethod: "normalized",
    });
  }

  return acc;
};
const applyKeywordGuards = (
  target: Record<string, boolean>,
  items: readonly string[] | undefined,
  keywordMap: readonly [string, readonly string[]][],
): void => {
  for (const raw of items ?? []) {
    const normalized = normalizeNutritionText(raw);
    for (const [guardCode, needles] of keywordMap) {
      if (needles.some((needle) => normalized.includes(needle))) {
        target[guardCode] = true;
      }
    }
  }
};

type ConflictOptions = {
  activeAllergies?: string[];
  activeReligiousRules?: string[];
  dietaryPattern?: CorePhysiologyProfile["foodSources"]["dietaryPattern"];
};

const buildCombinedGuards = (
  activeCodes: Record<string, boolean>,
  options?: ConflictOptions,
): Record<string, boolean> => {
  const combinedGuards: Record<string, boolean> = { ...activeCodes };
  applyKeywordGuards(combinedGuards, options?.activeAllergies, ALLERGY_GUARD_KEYWORDS);
  applyKeywordGuards(
    combinedGuards,
    options?.activeReligiousRules,
    RELIGIOUS_GUARD_KEYWORDS,
  );
  if (options?.dietaryPattern === "vegan") combinedGuards.vegan = true;
  if (options?.dietaryPattern === "vegetarian") combinedGuards.vegetarian = true;
  return combinedGuards;
};

const buildConflictForRule = ({
  rule,
  activeCodes,
  combinedGuards,
  rawText,
  nowIso,
}: {
  rule: (typeof CONFLICT_MAP)[number];
  activeCodes: Record<string, boolean>;
  combinedGuards: Record<string, boolean>;
  rawText: string;
  nowIso: string;
}): NutritionAuditReason | null => {
  if (!activeCodes[rule.requestCode]) return null;
  const matchedGuard = rule.guardCodes.find((g) => combinedGuards[g]);
  if (!matchedGuard) return null;
  return {
    id: `conflict_${rule.requestCode}_${matchedGuard}`,
    code: `${rule.requestCode}_vs_${matchedGuard}`,
    status: "needs_confirmation",
    precedence: rule.guardPrecedence,
    messageKey: rule.reasonKey,
    detail: rule.detail,
    rawText: rawText.slice(0, 160),
    parserVersion: SEMANTIC_PARSER_VERSION,
    timestamp: nowIso,
  };
};

export const detectPrecedenceConflicts = (
  activeCodes: Record<string, boolean>,
  rawText: string,
  options?: ConflictOptions,
): NutritionAuditReason[] => {
  const combinedGuards = buildCombinedGuards(activeCodes, options);
  const conflicts: NutritionAuditReason[] = [];
  const nowIso = new Date().toISOString();
  for (const rule of CONFLICT_MAP) {
    const conflict = buildConflictForRule({
      rule,
      activeCodes,
      combinedGuards,
      rawText,
      nowIso,
    });
    if (conflict) conflicts.push(conflict);
  }
  return conflicts;
};

const findSportRegexType = ({
  normalized,
}: {
  normalized: string;
}): Tier2ExerciseType | null => {
  for (const entry of COMPILED_SPORT_KEYWORDS) {
    if (entry.regexes.some((re) => re.test(normalized))) {
      return entry.type;
    }
  }
  return null;
};

const findSportFuzzyTokenType = ({
  tok,
}: {
  tok: string;
}): Tier2ExerciseType | null => {
  for (const entry of COMPILED_SPORT_KEYWORDS) {
    if (entry.fuzzyPatterns.some((pat) => damerauLevenshtein(tok, pat, 1) <= 1)) {
      return entry.type;
    }
  }
  return null;
};

const findSportFuzzyType = ({
  normalized,
}: {
  normalized: string;
}): Tier2ExerciseType | null => {
  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 5);
  for (const tok of tokens) {
    const type = findSportFuzzyTokenType({ tok });
    if (type) return type;
  }
  return null;
};

export const classifySportTypeSemantic = (
  rawSport: string | null | undefined,
  enabled = true,
): Tier2ExerciseType | null => {
  if (!rawSport || typeof rawSport !== "string") return null;
  const normalized = normalizeNutritionText(rawSport);
  if (!normalized) return null;
  const regexType = findSportRegexType({ normalized });
  if (regexType) return regexType;
  if (!enabled) return null;
  return findSportFuzzyType({ normalized });
};