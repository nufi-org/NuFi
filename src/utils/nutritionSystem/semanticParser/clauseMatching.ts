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

const matchFuzzyToken = (
  clauseText: string,
  tokens: readonly string[],
  targets: readonly string[],
): TermMatchHit | null => {
  if (targets.length === 0) return null;
  for (const tok of tokens) {
    if (tok.length < 5) continue;
    const maxDist = tok.length >= 8 ? 2 : 1;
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
  }
  return null;
};

export const findTermInClause = (
  clause: NormalizedClause,
  rule: CompiledLexiconRule,
): TermMatchHit | null =>
  matchCompiledTerms(clause.text, rule.primaryTerms) ??
  matchCompiledTerms(clause.text, rule.dialectTerms) ??
  matchFuzzyToken(clause.text, clause.tokens, rule.fuzzyTargets);

export const resolveClausePolarity = (
  clauseText: string,
  matchIndex: number,
  matchedSpan: string,
  isExclusionRule: boolean,
): Polarity => {
  const prefix = clauseText.slice(Math.max(0, matchIndex - 42), matchIndex);
  if (DOUBLE_NEG_RE.test(prefix) || DOUBLE_NEG_RE.test(clauseText)) {
    return "double_negated_affirmed";
  }

  if (isExclusionRule) {
    const prefixAndSpan = clauseText.slice(
      Math.max(0, matchIndex - 42),
      matchIndex + matchedSpan.length,
    );
    if (ALLERGY_NEGATED_RE.test(prefix) || ALLERGY_NEGATED_RE.test(prefixAndSpan)) {
      return "negated";
    }
    const suffix = clauseText.slice(
      matchIndex + matchedSpan.length,
      matchIndex + matchedSpan.length + 12,
    );
    if (
      /^\s*free\b/.test(suffix) ||
      EXCLUSION_FREE_RE.test(prefix) ||
      EXCLUSION_FREE_RE.test(prefixAndSpan)
    ) {
      return "affirmed";
    }
    return NEGATION_CUES_RE.test(prefix) ? "negated" : "affirmed";
  }

  const strictPrefix = clauseText.slice(Math.max(0, matchIndex - 38), matchIndex);
  return NEGATION_CUES_RE.test(strictPrefix) ? "negated" : "affirmed";
};

const shouldSkipHit = (
  clauseText: string,
  rule: CompiledLexiconRule,
  hit: TermMatchHit,
): boolean => {
  if (
    hit.requiresExclusionCue &&
    !EXCLUSION_CUE_RE.test(clauseText) &&
    !ALLERGY_NEGATED_RE.test(clauseText) &&
    !DOUBLE_NEG_RE.test(clauseText)
  ) {
    return true;
  }
  return (
    rule.code === "giSymptomsCue" &&
    hit.matchedSpan === "stomach" &&
    /\bempty\s+stomach\b/.test(clauseText)
  );
};

export const extractSignalsFromClauses = (
  clauses: readonly NormalizedClause[],
  normalizedFull: string,
): {
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
} => {
  const signals: SemanticSignal[] = [];
  const activeCodes: Record<string, boolean> = {};
  const negatedCodes: Record<string, boolean> = {};

  for (const clause of clauses) {
    for (const rule of COMPILED_LEXICON_RULES) {
      const hit = findTermInClause(clause, rule);
      if (!hit || shouldSkipHit(clause.text, rule, hit)) continue;

      const polarity = resolveClausePolarity(
        clause.text,
        hit.index,
        hit.matchedSpan,
        rule.isExclusionRule,
      );
      const active = polarity !== "negated";

      if (active) {
        activeCodes[rule.code] = true;
      } else if (!activeCodes[rule.code]) {
        negatedCodes[rule.code] = true;
      }

      signals.push({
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
    }
  }

  const stoneMentionText = normalizedFull
    .replace(/\b(?:no|without|never)\s+(?:any\s+)?(?:kidney\s+)?stones?\b/g, "")
    .replace(/(?:بدون|من غير|بلا)\s+(?:حصو|حصي)/g, "");
  const plainKidneyMention =
    !activeCodes.kidneyCaution &&
    !activeCodes.kidneyStones &&
    !negatedCodes.kidneyCaution &&
    /(?:^|\s)(?:kidney|كلي|الكلي)(?=\s|$)/.test(normalizedFull) &&
    !/(?:stone|stones|حصو|حصي)/.test(stoneMentionText);

  if (plainKidneyMention) {
    activeCodes.kidneyCaution = true;
    signals.push({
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

  return { signals, activeCodes, negatedCodes };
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

export const detectPrecedenceConflicts = (
  activeCodes: Record<string, boolean>,
  rawText: string,
  options?: {
    activeAllergies?: string[];
    activeReligiousRules?: string[];
    dietaryPattern?: CorePhysiologyProfile["foodSources"]["dietaryPattern"];
  },
): NutritionAuditReason[] => {
  const combinedGuards: Record<string, boolean> = { ...activeCodes };
  applyKeywordGuards(combinedGuards, options?.activeAllergies, ALLERGY_GUARD_KEYWORDS);
  applyKeywordGuards(
    combinedGuards,
    options?.activeReligiousRules,
    RELIGIOUS_GUARD_KEYWORDS,
  );
  if (options?.dietaryPattern === "vegan") combinedGuards.vegan = true;
  if (options?.dietaryPattern === "vegetarian") combinedGuards.vegetarian = true;

  const conflicts: NutritionAuditReason[] = [];
  const nowIso = new Date().toISOString();

  for (const rule of CONFLICT_MAP) {
    if (!activeCodes[rule.requestCode]) continue;
    const matchedGuard = rule.guardCodes.find((g) => combinedGuards[g]);
    if (!matchedGuard) continue;
    conflicts.push({
      id: `conflict_${rule.requestCode}_${matchedGuard}`,
      code: `${rule.requestCode}_vs_${matchedGuard}`,
      status: "needs_confirmation",
      precedence: rule.guardPrecedence,
      messageKey: rule.reasonKey,
      detail: rule.detail,
      rawText: rawText.slice(0, 160),
      parserVersion: SEMANTIC_PARSER_VERSION,
      timestamp: nowIso,
    });
  }
  return conflicts;
};

export const classifySportTypeSemantic = (
  rawSport: string | null | undefined,
  enabled = true,
): Tier2ExerciseType | null => {
  if (!rawSport || typeof rawSport !== "string") return null;
  const normalized = normalizeNutritionText(rawSport);
  if (!normalized) return null;

  for (const entry of COMPILED_SPORT_KEYWORDS) {
    if (entry.regexes.some((re) => re.test(normalized))) {
      return entry.type;
    }
  }

  if (!enabled) return null;

  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 5);
  for (const tok of tokens) {
    for (const entry of COMPILED_SPORT_KEYWORDS) {
      if (entry.fuzzyPatterns.some((pat) => damerauLevenshtein(tok, pat, 1) <= 1)) {
        return entry.type;
      }
    }
  }
  return null;
};
