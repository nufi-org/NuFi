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

const normalizeCountableStem = (token: string): string => {
  const base = stripArabicDefiniteArticle(token);
  // Arabic sound feminine plurals / duals / singular feminine endings
  if (/[\u0600-\u06FF]/.test(base)) {
    if (base.length >= 5 && (base.endsWith("ات") || base.endsWith("ين") || base.endsWith("ون"))) {
      return base.slice(0, -2);
    }
    if (base.length >= 4 && (base.endsWith("ه") || base.endsWith("ة"))) {
      return base.slice(0, -1);
    }
    return base;
  }
  // English plural suffixes
  if (base.length >= 5 && base.endsWith("ies")) {
    return `${base.slice(0, -3)}y`;
  }
  if (base.length >= 4 && base.endsWith("es") && !base.endsWith("ss")) {
    return base.slice(0, -2);
  }
  if (base.length >= 4 && base.endsWith("s") && !base.endsWith("ss")) {
    return base.slice(0, -1);
  }
  return base;
};

const scoreQueryTokenAgainstCandidates = (
  qt: string,
  cTokens: readonly string[],
): number => {
  const qtStem = normalizeCountableStem(qt);
  const qtNoAl = stripArabicDefiniteArticle(qt);
  const hasPrefixOrExact = cTokens.some((ct) => {
    const ctStem = normalizeCountableStem(ct);
    const ctNoAl = stripArabicDefiniteArticle(ct);
    return (
      ct === qt ||
      ct.startsWith(qt) ||
      qt.startsWith(ct) ||
      (qtNoAl.length >= 2 &&
        ctNoAl.length >= 2 &&
        (ctNoAl === qtNoAl || ctNoAl.startsWith(qtNoAl) || qtNoAl.startsWith(ctNoAl))) ||
      (qtStem.length >= 2 &&
        ctStem.length >= 2 &&
        (ctStem === qtStem || ctStem.startsWith(qtStem) || qtStem.startsWith(ctStem)))
    );
  });
  if (hasPrefixOrExact) return 1;

  const maxDist = qtStem.length >= 5 ? 2 : 1;
  const hasFuzzy = cTokens.some(
    (ct) => levenshteinDistance(qtStem, normalizeCountableStem(ct), maxDist) <= maxDist,
  );
  return hasFuzzy ? 0.75 : 0;
};

export const computeTokenOverlapScore = (
  queryNorm: string,
  candidateNorm: string,
): number => {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 0.98;
  const qNoAl = queryNorm.split(/\s+/).map(stripArabicDefiniteArticle).join(" ");
  const cNoAl = candidateNorm.split(/\s+/).map(stripArabicDefiniteArticle).join(" ");
  if (qNoAl === cNoAl) return 0.96;

  if (candidateNorm.includes(queryNorm) && queryNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (queryNorm.length / candidateNorm.length) * 0.2);
  }
  if (queryNorm.includes(candidateNorm) && candidateNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (candidateNorm.length / queryNorm.length) * 0.2);
  }

  const qStemNorm = queryNorm.split(/\s+/).map(normalizeCountableStem).join(" ");
  const cStemNorm = candidateNorm.split(/\s+/).map(normalizeCountableStem).join(" ");
  if (qStemNorm && cStemNorm) {
    if (qStemNorm === cStemNorm) return 0.94;
    if (cStemNorm.includes(qStemNorm) && qStemNorm.length >= 2) {
      return Math.min(0.9, 0.7 + (qStemNorm.length / cStemNorm.length) * 0.2);
    }
    if (qStemNorm.includes(cStemNorm) && cStemNorm.length >= 2) {
      return Math.min(0.9, 0.7 + (cStemNorm.length / qStemNorm.length) * 0.2);
    }
  }

  const qTokens = queryNorm.split(/\s+/).filter((t) => t.length >= 2);
  const cTokens = candidateNorm.split(/\s+/).filter((t) => t.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let matches = 0;
  for (const qt of qTokens) {
    matches += scoreQueryTokenAgainstCandidates(qt, cTokens);
  }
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

  const maxAlternatives = Math.max(
    1,
    Math.min(5, Math.floor(options.maxAlternatives ?? 5)),
  );
  const preferredSet = new Set(options.preferredIds ?? []);
  const parentFood = options.parentContextId
    ? catalogFoods.find((food) => food.id === options.parentContextId)
    : undefined;
  const parentTokenHints = new Set<string>();
  if (parentFood) {
    for (const candidate of getFoodCandidateNames(parentFood)) {
      const norm = normalizeForMatch(candidate);
      if (norm.length >= 2) parentTokenHints.add(norm);
    }
  } else if (options.parentContextId) {
    const cleaned = normalizeForMatch(
      options.parentContextId
        .replace(/^(?:local|usda|addon|custom|food|item)[-_]/i, "")
        .replace(/[-_]/g, " "),
    );
    for (const tok of cleaned.split(/\s+/)) {
      if (tok.length >= 2 && !/^\d+$/.test(tok)) {
        parentTokenHints.add(tok);
      }
    }
  }
  const subPartHint = options.subPartKey
    ? normalizeForMatch(options.subPartKey.replace(/_/g, " "))
    : "";

  const scored: { food: FoodItem; score: number }[] = [];
  for (const food of catalogFoods) {
    let bestScore = scoreSingleFood(queryNorm, food);
    const matchesPreferred = preferredSet.has(food.id);
    if (matchesPreferred && bestScore > 0) {
      bestScore = Math.min(0.99, bestScore + 0.12);
    } else if (matchesPreferred) {
      bestScore = 0.24;
    } else if (parentTokenHints.size > 0 || subPartHint) {
      const foodText = normalizeForMatch(
        `${food.id} ${getFoodCandidateNames(food).join(" ")}`,
      );
      if (
        bestScore > 0 &&
        Array.from(parentTokenHints).some((hint) => foodText.includes(hint))
      ) {
        bestScore = Math.min(0.99, bestScore + 0.08);
      }
      if (subPartHint && foodText.includes(subPartHint) && bestScore > 0) {
        bestScore = Math.min(0.99, bestScore + 0.1);
      }
    }

    if (bestScore >= 0.2) {
      scored.push({ food, score: Number(bestScore.toFixed(2)) });
    }
  }

  scored.sort((a, b) => {
    const scoreDifference = b.score - a.score;
    if (scoreDifference !== 0) return scoreDifference;
    const rankA = a.food.searchMetadata?.rank;
    const rankB = b.food.searchMetadata?.rank;
    if (rankA === undefined) return rankB === undefined ? 0 : 1;
    if (rankB === undefined) return -1;
    return rankA - rankB;
  });
  const topMatch = scored[0] && scored[0].score >= 0.55 ? scored[0] : null;
  const altSource = topMatch
    ? scored.slice(1, 1 + maxAlternatives)
    : scored.slice(0, maxAlternatives);

  return {
    best: topMatch,
    alternatives: altSource.map(({ food, score }) => toAlternative(food, score)),
  };
};
