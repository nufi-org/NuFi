import type { FoodItem } from "../../voiceMatcher";
import type {
  ScoreQueryResult,
  VoiceParsedAlternative,
} from "../schemas/contracts";
import {
  CATALOG_ALIASES,
  COUNTABLE_HINT_TOKENS,
  DUAL_FORMS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
  WEIGHT_HINT_TOKENS,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import { LEVENSHTEIN_MAX_TOKEN_LENGTH } from "../tables/normalizationRules";
import { normalizeForMatch } from "./normalizeAndSegment";

export const getFoodCandidateNames = (food: FoodItem): string[] => [
  ...new Set(
    [
      food.name,
      food.name_en,
      food.name_ar,
      ...(food.aliases ?? []),
      ...(CATALOG_ALIASES[food.id] ?? []),
    ]
      .filter((name): name is string => typeof name === "string")
      .map((name) => name.trim())
      .filter(Boolean),
  ),
];

const addNormalizedKeys = (
  target: Set<string>,
  keys: Iterable<string>,
): void => {
  for (const key of keys) {
    target.add(normalizeForMatch(key));
  }
};

export const buildKnownFoodFirstTokens = (
  catalogFoods: readonly FoodItem[],
): Set<string> => {
  const known = new Set<string>();
  addNormalizedKeys(known, Object.keys(WORD_QUANTITIES));
  addNormalizedKeys(known, Object.keys(DUAL_FORMS));
  addNormalizedKeys(known, Object.keys(UNIT_KEYWORDS));
  addNormalizedKeys(known, Object.keys(SIZE_MODIFIERS));
  addNormalizedKeys(known, COUNTABLE_HINT_TOKENS);
  addNormalizedKeys(known, WEIGHT_HINT_TOKENS);

  for (const food of catalogFoods) {
    for (const candidate of getFoodCandidateNames(food)) {
      const first = normalizeForMatch(candidate).split(/\s+/)[0];
      if (first && first.length >= 2) {
        known.add(first);
      }
    }
  }
  return known;
};

export const levenshteinDistance = (
  rawA: string,
  rawB: string,
  maxDistance?: number,
): number => {
  const a = rawA.length > LEVENSHTEIN_MAX_TOKEN_LENGTH
    ? rawA.slice(0, LEVENSHTEIN_MAX_TOKEN_LENGTH)
    : rawA;
  const b = rawB.length > LEVENSHTEIN_MAX_TOKEN_LENGTH
    ? rawB.slice(0, LEVENSHTEIN_MAX_TOKEN_LENGTH)
    : rawB;

  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const lengthDelta = Math.abs(a.length - b.length);
  if (maxDistance !== undefined && lengthDelta > maxDistance) {
    return maxDistance + 1;
  }
  return computeBoundedLevenshtein(a, b);
};

const computeBoundedLevenshtein = (a: string, b: string): number => {
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
};

const stripArabicDefiniteArticle = (token: string): string =>
  token.startsWith("ال") && token.length >= 4 ? token.slice(2) : token;

const ARABIC_DUAL_SUFFIXES = ["ات", "ين", "ون"] as const;
const ARABIC_FEMININE_SUFFIXES = ["ه", "ة"] as const;

const normalizeCountableStem = (token: string): string => {
  const base = stripArabicDefiniteArticle(token);
  const arabicStem = normalizeArabicStem(base);
  if (arabicStem !== null) return arabicStem;
  return normalizeEnglishStem(base);
};

const normalizeArabicStem = (base: string): string | null => {
  if (!/[\u0600-\u06FF]/.test(base)) return null;
  for (const suffix of ARABIC_DUAL_SUFFIXES) {
    if (base.length >= 5 && base.endsWith(suffix)) return base.slice(0, -suffix.length);
  }
  for (const suffix of ARABIC_FEMININE_SUFFIXES) {
    if (base.length >= 4 && base.endsWith(suffix)) return base.slice(0, -suffix.length);
  }
  return base;
};

const normalizeEnglishStem = (base: string): string => {
  if (base.length >= 5 && base.endsWith("ies")) {
    return `${base.slice(0, -3)}y`;
  }
  const esStem = normalizeEsSuffix(base);
  if (esStem !== null) return esStem;
  const plainStem = normalizePlainSuffix(base);
  if (plainStem !== null) return plainStem;
  return base;
};

const normalizeEsSuffix = (base: string): string | null =>
  base.length >= 4 && base.endsWith("es") && !base.endsWith("ss")
    ? base.slice(0, -2)
    : null;

const normalizePlainSuffix = (base: string): string | null =>
  base.length >= 4 && base.endsWith("s") && !base.endsWith("ss")
    ? base.slice(0, -1)
    : null;

const scoreQueryTokenAgainstCandidates = (
  qt: string,
  cTokens: readonly string[],
): number => {
  const qtStem = normalizeCountableStem(qt);
  const qtNoAl = stripArabicDefiniteArticle(qt);
  if (hasPrefixOrExactCandidate(qt, qtStem, qtNoAl, cTokens)) return 1;
  const maxDist = qtStem.length >= 5 ? 2 : 1;
  return hasFuzzyCandidate(qtStem, cTokens, maxDist) ? 0.75 : 0;
};

const hasPrefixOrExactCandidate = (
  qt: string,
  qtStem: string,
  qtNoAl: string,
  cTokens: readonly string[],
): boolean =>
  cTokens.some((candidate) =>
    hasDirectCandidateMatch(qt, candidate) ||
    hasNoArticleCandidateMatch(qtNoAl, candidate) ||
    hasStemCandidateMatch(qtStem, candidate),
  );

const hasDirectCandidateMatch = (query: string, candidate: string): boolean =>
  candidate === query || candidate.startsWith(query) || query.startsWith(candidate);

const hasNoArticleCandidateMatch = (
  queryNoAl: string,
  candidate: string,
): boolean => {
  const candidateNoAl = stripArabicDefiniteArticle(candidate);
  if (queryNoAl.length < 2 || candidateNoAl.length < 2) return false;
  return (
    candidateNoAl === queryNoAl ||
    candidateNoAl.startsWith(queryNoAl) ||
    queryNoAl.startsWith(candidateNoAl)
  );
};

const hasStemCandidateMatch = (
  queryStem: string,
  candidate: string,
): boolean => {
  const candidateStem = normalizeCountableStem(candidate);
  if (queryStem.length < 2 || candidateStem.length < 2) return false;
  return (
    candidateStem === queryStem ||
    candidateStem.startsWith(queryStem) ||
    queryStem.startsWith(candidateStem)
  );
};

const hasFuzzyCandidate = (
  qtStem: string,
  cTokens: readonly string[],
  maxDist: number,
): boolean =>
  cTokens.some(
    (ct) => levenshteinDistance(qtStem, normalizeCountableStem(ct), maxDist) <= maxDist,
  );

export const computeTokenOverlapScore = (
  queryNorm: string,
  candidateNorm: string,
): number => {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 0.98;
  const articleMatch = resolveArticleMatch(queryNorm, candidateNorm);
  if (articleMatch !== null) return articleMatch;
  const substringMatch = resolveSubstringMatch(queryNorm, candidateNorm);
  if (substringMatch !== null) return substringMatch;
  const stemMatch = resolveStemMatch(queryNorm, candidateNorm);
  if (stemMatch !== null) return stemMatch;
  return resolveTokenMatch(queryNorm, candidateNorm);
};

const resolveArticleMatch = (
  queryNorm: string,
  candidateNorm: string,
): number | null => {
  const qNoAl = queryNorm.split(/\s+/).map(stripArabicDefiniteArticle).join(" ");
  const cNoAl = candidateNorm.split(/\s+/).map(stripArabicDefiniteArticle).join(" ");
  return qNoAl === cNoAl ? 0.96 : null;
};

const resolveSubstringMatch = (
  queryNorm: string,
  candidateNorm: string,
): number | null => {
  if (candidateNorm.includes(queryNorm) && queryNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (queryNorm.length / candidateNorm.length) * 0.2);
  }
  if (queryNorm.includes(candidateNorm) && candidateNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (candidateNorm.length / queryNorm.length) * 0.2);
  }
  return null;
};

const resolveStemMatch = (
  queryNorm: string,
  candidateNorm: string,
): number | null => {
  const qStemNorm = queryNorm.split(/\s+/).map(normalizeCountableStem).join(" ");
  const cStemNorm = candidateNorm.split(/\s+/).map(normalizeCountableStem).join(" ");
  if (!qStemNorm || !cStemNorm) return null;
  if (qStemNorm === cStemNorm) return 0.94;
  if (cStemNorm.includes(qStemNorm) && qStemNorm.length >= 2) {
    return Math.min(0.9, 0.7 + (qStemNorm.length / cStemNorm.length) * 0.2);
  }
  if (qStemNorm.includes(cStemNorm) && cStemNorm.length >= 2) {
    return Math.min(0.9, 0.7 + (cStemNorm.length / qStemNorm.length) * 0.2);
  }
  return null;
};

const resolveTokenMatch = (
  queryNorm: string,
  candidateNorm: string,
): number => {
  const qTokens = queryNorm.split(/\s+/).filter((token) => token.length >= 2);
  const cTokens = candidateNorm.split(/\s+/).filter((token) => token.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;
  let matches = 0;
  for (const queryToken of qTokens) matches += scoreQueryTokenAgainstCandidates(queryToken, cTokens);
  if (matches === 0) return 0;
  return Math.min(0.86, (matches / Math.max(qTokens.length, cTokens.length)) * 0.85);
};

const toAlternative = (
  food: FoodItem,
  score: number,
): VoiceParsedAlternative => ({
  id: food.id,
  name: food.name,
  name_en: food.name_en,
  name_ar: food.name_ar,
  calories: food.calories,
  protein: food.protein,
  carbs: food.carbs,
  fat: food.fat,
  score,
  ...(food.measurements && food.measurements.length > 0
    ? { measurements: food.measurements }
    : {}),
});

const scoreSingleFood = (queryNorm: string, food: FoodItem): number => {
  let bestScore = 0;
  for (const candidate of getFoodCandidateNames(food)) {
    const score = computeTokenOverlapScore(queryNorm, normalizeForMatch(candidate));
    if (score > bestScore) {
      bestScore = score;
    }
  }
  return bestScore;
};

export interface ScoreQueryOptions {
  readonly maxAlternatives?: number;
  readonly parentContextId?: string;
  readonly subPartKey?: string;
  readonly preferredIds?: readonly string[];
}

export const scoreFoodAgainstQuery = (
  queryNorm: string,
  catalogFoods: readonly FoodItem[],
  options: ScoreQueryOptions = {},
): ScoreQueryResult => {
  if (!queryNorm || catalogFoods.length === 0) {
    return { best: null, alternatives: [] };
  }
  const maxAlternatives = getMaxAlternatives(options.maxAlternatives);
  const preferredSet = new Set(options.preferredIds ?? []);
  const parentTokenHints = buildParentTokenHints(catalogFoods, options.parentContextId);
  const subPartHint = buildSubPartHint(options.subPartKey);

  const scored = scoreCatalogFoods(queryNorm, catalogFoods, {
    preferredSet,
    parentTokenHints,
    subPartHint,
  });
  scored.sort(compareScoredFoods);
  const topMatch = scored[0] && scored[0].score >= 0.55 ? scored[0] : null;
  const altSource = topMatch
    ? scored.slice(1, 1 + maxAlternatives)
    : scored.slice(0, maxAlternatives);

  return {
    best: topMatch,
    alternatives: altSource.map(({ food, score }) => toAlternative(food, score)),
  };
};

const getMaxAlternatives = (requested?: number): number =>
  Math.max(1, Math.min(5, Math.floor(requested ?? 5)));

const buildSubPartHint = (subPartKey?: string): string =>
  subPartKey ? normalizeForMatch(subPartKey.replace(/_/g, " ")) : "";

const buildParentTokenHints = (
  catalogFoods: readonly FoodItem[],
  parentContextId?: string,
): Set<string> => {
  const hints = new Set<string>();
  if (!parentContextId) return hints;
  const parentFood = catalogFoods.find((food) => food.id === parentContextId);
  if (parentFood) {
    for (const candidate of getFoodCandidateNames(parentFood)) {
      const normalized = normalizeForMatch(candidate);
      if (normalized.length >= 2) hints.add(normalized);
    }
    return hints;
  }
  const cleaned = normalizeForMatch(
    parentContextId
      .replace(/^(?:local|usda|addon|custom|food|item)[-_]/i, "")
      .replace(/[-_]/g, " "),
  );
  for (const token of cleaned.split(/\s+/)) {
    if (token.length >= 2 && !/^\d+$/.test(token)) hints.add(token);
  }
  return hints;
};

const boostFoodScore = (
  baseScore: number,
  food: FoodItem,
  context: MatchBoostContext,
): number => {
  if (context.preferredSet.has(food.id)) {
    return baseScore > 0 ? Math.min(0.99, baseScore + 0.12) : 0.24;
  }
  if (context.parentTokenHints.size === 0 && !context.subPartHint) return baseScore;
  if (baseScore <= 0) return baseScore;
  const foodText = normalizeForMatch(
    `${food.id} ${getFoodCandidateNames(food).join(" ")}`,
  );
  let boosted = baseScore;
  if ([...context.parentTokenHints].some((hint) => foodText.includes(hint))) {
    boosted = Math.min(0.99, boosted + 0.08);
  }
  if (context.subPartHint && foodText.includes(context.subPartHint)) {
    boosted = Math.min(0.99, boosted + 0.1);
  }
  return boosted;
};

interface ScoredFood {
  food: FoodItem;
  score: number;
}

interface MatchBoostContext {
  preferredSet: ReadonlySet<string>;
  parentTokenHints: ReadonlySet<string>;
  subPartHint: string;
}

const scoreCatalogFoods = (
  queryNorm: string,
  catalogFoods: readonly FoodItem[],
  context: MatchBoostContext,
): ScoredFood[] => {
  const scored: ScoredFood[] = [];
  for (const food of catalogFoods) {
    const boosted = boostFoodScore(
      scoreSingleFood(queryNorm, food),
      food,
      context,
    );
    if (boosted >= 0.2) {
      scored.push({ food, score: Number(boosted.toFixed(2)) });
    }
  }
  return scored;
};

const compareScoredFoods = (left: ScoredFood, right: ScoredFood): number => {
  const scoreDifference = right.score - left.score;
  if (scoreDifference !== 0) return scoreDifference;
  const rankLeft = left.food.searchMetadata?.rank;
  const rankRight = right.food.searchMetadata?.rank;
  if (rankLeft === undefined) return rankRight === undefined ? 0 : 1;
  if (rankRight === undefined) return -1;
  return rankLeft - rankRight;
};
