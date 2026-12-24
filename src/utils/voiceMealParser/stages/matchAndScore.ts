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
  food.name,
  ...(food.name_en ? [food.name_en] : []),
  ...(food.name_ar ? [food.name_ar] : []),
  ...(CATALOG_ALIASES[food.id] ?? []),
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

const scoreQueryTokenAgainstCandidates = (
  qt: string,
  cTokens: readonly string[],
): number => {
  const hasPrefixOrExact = cTokens.some(
    (ct) => ct === qt || ct.startsWith(qt) || qt.startsWith(ct),
  );
  if (hasPrefixOrExact) return 1;

  const maxDist = qt.length >= 5 ? 2 : 1;
  const hasFuzzy = cTokens.some(
    (ct) => levenshteinDistance(qt, ct, maxDist) <= maxDist,
  );
  return hasFuzzy ? 0.75 : 0;
};

export const computeTokenOverlapScore = (
  queryNorm: string,
  candidateNorm: string,
): number => {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 0.98;
  if (candidateNorm.includes(queryNorm) && queryNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (queryNorm.length / candidateNorm.length) * 0.2);
  }
  if (queryNorm.includes(candidateNorm) && candidateNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (candidateNorm.length / queryNorm.length) * 0.2);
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

export const scoreFoodAgainstQuery = (
  queryNorm: string,
  catalogFoods: readonly FoodItem[],
): ScoreQueryResult => {
  if (!queryNorm || catalogFoods.length === 0) {
    return { best: null, alternatives: [] };
  }

  const scored: { food: FoodItem; score: number }[] = [];
  for (const food of catalogFoods) {
    const bestScore = scoreSingleFood(queryNorm, food);
    if (bestScore >= 0.28) {
      scored.push({ food, score: Number(bestScore.toFixed(2)) });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topMatch = scored[0] && scored[0].score >= 0.55 ? scored[0] : null;
  const altSource = topMatch ? scored.slice(1, 4) : scored.slice(0, 3);

  return {
    best: topMatch,
    alternatives: altSource.map(({ food, score }) => toAlternative(food, score)),
  };
};
