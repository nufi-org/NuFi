import type { FoodItem } from "../../voiceMatcher";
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

const addNormalizedKeys = (options: {
  target: Set<string>;
  keys: Iterable<string>;
}): void => {
  const { target, keys } = options;
  for (const key of keys) {
    target.add(normalizeForMatch(key));
  }
};

export const buildKnownFoodFirstTokens = (
  catalogFoods: readonly FoodItem[],
): Set<string> => {
  const known = new Set<string>();
  const lexiconKeys = [
    ...Object.keys(WORD_QUANTITIES),
    ...Object.keys(DUAL_FORMS),
    ...Object.keys(UNIT_KEYWORDS),
    ...Object.keys(SIZE_MODIFIERS),
    ...COUNTABLE_HINT_TOKENS,
    ...WEIGHT_HINT_TOKENS,
  ];
  addNormalizedKeys({ target: known, keys: lexiconKeys });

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

const clampToken = (options: { raw: string }): string =>
  options.raw.length > LEVENSHTEIN_MAX_TOKEN_LENGTH
    ? options.raw.slice(0, LEVENSHTEIN_MAX_TOKEN_LENGTH)
    : options.raw;

export const levenshteinDistance = (
  rawA: string,
  rawB: string,
  maxDistance?: number,
): number => {
  const a = clampToken({ raw: rawA });
  const b = clampToken({ raw: rawB });

  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const lengthDelta = Math.abs(a.length - b.length);
  if (maxDistance !== undefined && lengthDelta > maxDistance) {
    return maxDistance + 1;
  }
  return computeBoundedLevenshtein({ a, b });
};

const computeBoundedLevenshtein = (options: {
  a: string;
  b: string;
}): number => {
  const { a, b } = options;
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

export const stripArabicDefiniteArticle = (options: { token: string }): string =>
  options.token.startsWith("ال") && options.token.length >= 4
    ? options.token.slice(2)
    : options.token;

const ARABIC_STEM_SUFFIXES = [
  { suffix: "ات", minLength: 5 },
  { suffix: "ين", minLength: 5 },
  { suffix: "ون", minLength: 5 },
  { suffix: "ه", minLength: 4 },
  { suffix: "ة", minLength: 4 },
] as const;

const findArabicStemSuffix = (options: { base: string }) =>
  ARABIC_STEM_SUFFIXES.find(
    ({ suffix, minLength }) =>
      options.base.length >= minLength && options.base.endsWith(suffix),
  );

export const normalizeCountableStem = (options: { token: string }): string => {
  const base = stripArabicDefiniteArticle({ token: options.token });
  const arabicStem = normalizeArabicStem({ base });
  if (arabicStem !== null) return arabicStem;
  return normalizeEnglishStem({ base });
};

const normalizeArabicStem = (options: { base: string }): string | null => {
  const { base } = options;
  if (!/[\u0600-\u06FF]/.test(base)) return null;
  const match = findArabicStemSuffix({ base });
  if (!match) return base;
  return base.slice(0, -match.suffix.length);
};

const normalizeEnglishStem = (options: { base: string }): string => {
  const { base } = options;
  if (base.length >= 5 && base.endsWith("ies")) {
    return `${base.slice(0, -3)}y`;
  }
  const esStem = normalizeEsSuffix({ base });
  if (esStem !== null) return esStem;
  const plainStem = normalizePlainSuffix({ base });
  if (plainStem !== null) return plainStem;
  return base;
};

const normalizeEsSuffix = (options: { base: string }): string | null =>
  options.base.length >= 4 && options.base.endsWith("es") && !options.base.endsWith("ss")
    ? options.base.slice(0, -2)
    : null;

const normalizePlainSuffix = (options: { base: string }): string | null =>
  options.base.length >= 4 && options.base.endsWith("s") && !options.base.endsWith("ss")
    ? options.base.slice(0, -1)
    : null;

export const scoreQueryTokenAgainstCandidates = (options: {
  queryToken: string;
  candidateTokens: readonly string[];
}): number => {
  const { queryToken, candidateTokens } = options;
  const queryStem = normalizeCountableStem({ token: queryToken });
  const queryNoAl = stripArabicDefiniteArticle({ token: queryToken });
  if (
    hasPrefixOrExactCandidate({
      queryToken,
      queryStem,
      queryNoAl,
      candidateTokens,
    })
  ) {
    return 1;
  }
  const maxDist = queryStem.length >= 5 ? 2 : 1;
  return hasFuzzyCandidate({ queryStem, candidateTokens, maxDist }) ? 0.75 : 0;
};

const hasPrefixOrExactCandidate = (options: {
  queryToken: string;
  queryStem: string;
  queryNoAl: string;
  candidateTokens: readonly string[];
}): boolean => {
  const { queryToken, queryStem, queryNoAl, candidateTokens } = options;
  return candidateTokens.some(
    (candidate) =>
      hasDirectCandidateMatch({ query: queryToken, candidate }) ||
      hasNoArticleCandidateMatch({ queryNoAl, candidate }) ||
      hasStemCandidateMatch({ queryStem, candidate }),
  );
};

const matchesCandidateAffix = (options: {
  query: string;
  candidate: string;
}): boolean => {
  const { query, candidate } = options;
  if (candidate === query) return true;
  if (candidate.startsWith(query)) return true;
  return query.startsWith(candidate);
};

const hasDirectCandidateMatch = (options: {
  query: string;
  candidate: string;
}): boolean => matchesCandidateAffix(options);

const hasNoArticleCandidateMatch = (options: {
  queryNoAl: string;
  candidate: string;
}): boolean => {
  const { queryNoAl, candidate } = options;
  const candidateNoAl = stripArabicDefiniteArticle({ token: candidate });
  if (queryNoAl.length < 2 || candidateNoAl.length < 2) return false;
  return matchesCandidateAffix({ query: queryNoAl, candidate: candidateNoAl });
};

const hasStemCandidateMatch = (options: {
  queryStem: string;
  candidate: string;
}): boolean => {
  const { queryStem, candidate } = options;
  const candidateStem = normalizeCountableStem({ token: candidate });
  if (queryStem.length < 2 || candidateStem.length < 2) return false;
  return matchesCandidateAffix({
    query: queryStem,
    candidate: candidateStem,
  });
};

const hasFuzzyCandidate = (options: {
  queryStem: string;
  candidateTokens: readonly string[];
  maxDist: number;
}): boolean => {
  const { queryStem, candidateTokens, maxDist } = options;
  return candidateTokens.some((candidateToken) => {
    const candidateStem = normalizeCountableStem({ token: candidateToken });
    return levenshteinDistance(queryStem, candidateStem, maxDist) <= maxDist;
  });
};
