import type { FoodItem } from "../../voiceMatcher";
import type {
  ScoreQueryResult,
  VoiceParsedAlternative,
} from "../schemas/contracts";
import { normalizeForMatch } from "./normalizeAndSegment";
import {
  buildKnownFoodFirstTokens,
  getFoodCandidateNames,
  levenshteinDistance,
  scoreQueryTokenAgainstCandidates,
  stripArabicDefiniteArticle,
  normalizeCountableStem,
} from "./matchNormalization";

export {
  buildKnownFoodFirstTokens,
  getFoodCandidateNames,
  levenshteinDistance,
};

export const computeTokenOverlapScore = (
  queryNorm: string,
  candidateNorm: string,
): number => {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 0.98;
  const articleMatch = resolveArticleMatch({ queryNorm, candidateNorm });
  if (articleMatch !== null) return articleMatch;
  const substringMatch = resolveSubstringMatch({ queryNorm, candidateNorm });
  if (substringMatch !== null) return substringMatch;
  const stemMatch = resolveStemMatch({ queryNorm, candidateNorm });
  if (stemMatch !== null) return stemMatch;
  return resolveTokenMatch({ queryNorm, candidateNorm });
};

const resolveArticleMatch = (options: {
  queryNorm: string;
  candidateNorm: string;
}): number | null => {
  const { queryNorm, candidateNorm } = options;
  const qNoAl = queryNorm
    .split(/\s+/)
    .map((token) => stripArabicDefiniteArticle({ token }))
    .join(" ");
  const cNoAl = candidateNorm
    .split(/\s+/)
    .map((token) => stripArabicDefiniteArticle({ token }))
    .join(" ");
  return qNoAl === cNoAl ? 0.96 : null;
};

const resolveSubstringMatch = (options: {
  queryNorm: string;
  candidateNorm: string;
}): number | null => {
  const { queryNorm, candidateNorm } = options;
  if (candidateNorm.includes(queryNorm) && queryNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (queryNorm.length / candidateNorm.length) * 0.2);
  }
  if (queryNorm.includes(candidateNorm) && candidateNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (candidateNorm.length / queryNorm.length) * 0.2);
  }
  return null;
};

const resolveStemMatch = (options: {
  queryNorm: string;
  candidateNorm: string;
}): number | null => {
  const { queryNorm, candidateNorm } = options;
  const qStemNorm = queryNorm
    .split(/\s+/)
    .map((token) => normalizeCountableStem({ token }))
    .join(" ");
  const cStemNorm = candidateNorm
    .split(/\s+/)
    .map((token) => normalizeCountableStem({ token }))
    .join(" ");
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

const resolveTokenMatch = (options: {
  queryNorm: string;
  candidateNorm: string;
}): number => {
  const { queryNorm, candidateNorm } = options;
  const qTokens = queryNorm.split(/\s+/).filter((token) => token.length >= 2);
  const cTokens = candidateNorm
    .split(/\s+/)
    .filter((token) => token.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;
  let matches = 0;
  for (const queryToken of qTokens) {
    matches += scoreQueryTokenAgainstCandidates({
      queryToken,
      candidateTokens: cTokens,
    });
  }
  if (matches === 0) return 0;
  return Math.min(
    0.86,
    (matches / Math.max(qTokens.length, cTokens.length)) * 0.85,
  );
};

const toAlternative = (options: {
  food: FoodItem;
  score: number;
}): VoiceParsedAlternative => {
  const { food, score } = options;
  return {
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
  };
};

const scoreSingleFood = (options: {
  queryNorm: string;
  food: FoodItem;
}): number => {
  const { queryNorm, food } = options;
  let bestScore = 0;
  for (const candidate of getFoodCandidateNames(food)) {
    const score = computeTokenOverlapScore(
      queryNorm,
      normalizeForMatch(candidate),
    );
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
  const maxAlternatives = getMaxAlternatives({
    requested: options.maxAlternatives,
  });
  const preferredSet = new Set(options.preferredIds ?? []);
  const parentTokenHints = buildParentTokenHints({
    catalogFoods,
    parentContextId: options.parentContextId,
  });
  const subPartHint = buildSubPartHint({ subPartKey: options.subPartKey });

  const scored = scoreCatalogFoods({
    queryNorm,
    catalogFoods,
    context: { preferredSet, parentTokenHints, subPartHint },
  });
  scored.sort(compareScoredFoods);
  const topMatch =
    scored[0] && scored[0].score >= 0.55 ? scored[0] : null;
  const altSource = topMatch
    ? scored.slice(1, 1 + maxAlternatives)
    : scored.slice(0, maxAlternatives);

  return {
    best: topMatch,
    alternatives: altSource.map(({ food, score }) =>
      toAlternative({ food, score }),
    ),
  };
};

const getMaxAlternatives = (options: { requested?: number }): number =>
  Math.max(1, Math.min(5, Math.floor(options.requested ?? 5)));

const buildSubPartHint = (options: { subPartKey?: string }): string =>
  options.subPartKey
    ? normalizeForMatch(options.subPartKey.replace(/_/g, " "))
    : "";

const addParentFoodHints = (options: {
  parentFood: FoodItem;
  hints: Set<string>;
}): void => {
  const { parentFood, hints } = options;
  for (const candidate of getFoodCandidateNames(parentFood)) {
    const normalized = normalizeForMatch(candidate);
    if (normalized.length >= 2) hints.add(normalized);
  }
};

const addParentIdHints = (options: {
  parentContextId: string;
  hints: Set<string>;
}): void => {
  const cleaned = normalizeForMatch(
    options.parentContextId
      .replace(/^(?:local|usda|addon|custom|food|item)[-_]/i, "")
      .replace(/[-_]/g, " "),
  );
  for (const token of cleaned.split(/\s+/)) {
    if (token.length >= 2 && !/^\d+$/.test(token)) {
      options.hints.add(token);
    }
  }
};

const buildParentTokenHints = (options: {
  catalogFoods: readonly FoodItem[];
  parentContextId?: string;
}): Set<string> => {
  const { catalogFoods, parentContextId } = options;
  const hints = new Set<string>();
  if (!parentContextId) return hints;
  const parentFood = catalogFoods.find(
    (food) => food.id === parentContextId,
  );
  if (parentFood) {
    addParentFoodHints({ parentFood, hints });
    return hints;
  }
  addParentIdHints({ parentContextId, hints });
  return hints;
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

const resolvePreferredBoost = (options: {
  baseScore: number;
  isPreferred: boolean;
}): number | null => {
  const { baseScore, isPreferred } = options;
  if (!isPreferred) return null;
  return baseScore > 0 ? Math.min(0.99, baseScore + 0.12) : 0.24;
};

const buildFoodText = (food: FoodItem): string =>
  normalizeForMatch(`${food.id} ${getFoodCandidateNames(food).join(" ")}`);

const hasParentHint = (options: {
  foodText: string;
  parentTokenHints: ReadonlySet<string>;
}): boolean => {
  for (const hint of options.parentTokenHints) {
    if (options.foodText.includes(hint)) return true;
  }
  return false;
};

const hasSubPartMatch = (options: {
  foodText: string;
  subPartHint: string;
}): boolean => {
  if (!options.subPartHint) return false;
  return options.foodText.includes(options.subPartHint);
};

const applyContextBoost = (options: {
  baseScore: number;
  food: FoodItem;
  context: MatchBoostContext;
}): number => {
  const { baseScore, food, context } = options;
  const hasContextHints =
    context.parentTokenHints.size > 0 || Boolean(context.subPartHint);
  if (!hasContextHints) return baseScore;
  if (baseScore <= 0) return baseScore;
  const foodText = buildFoodText(food);
  let boosted = baseScore;
  if (hasParentHint({ foodText, parentTokenHints: context.parentTokenHints })) {
    boosted = Math.min(0.99, boosted + 0.08);
  }
  if (hasSubPartMatch({ foodText, subPartHint: context.subPartHint })) {
    boosted = Math.min(0.99, boosted + 0.1);
  }
  return boosted;
};

const boostFoodScore = (options: {
  baseScore: number;
  food: FoodItem;
  context: MatchBoostContext;
}): number => {
  const preferredBoost = resolvePreferredBoost({
    baseScore: options.baseScore,
    isPreferred: options.context.preferredSet.has(options.food.id),
  });
  if (preferredBoost !== null) return preferredBoost;
  return applyContextBoost(options);
};

const scoreCatalogFoods = (options: {
  queryNorm: string;
  catalogFoods: readonly FoodItem[];
  context: MatchBoostContext;
}): ScoredFood[] => {
  const { queryNorm, catalogFoods, context } = options;
  const scored: ScoredFood[] = [];
  for (const food of catalogFoods) {
    const boosted = boostFoodScore({
      baseScore: scoreSingleFood({ queryNorm, food }),
      food,
      context,
    });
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
