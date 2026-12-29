import type { FoodHabitSignal } from "./indexBuilder";
import {
  ARABIC_CHAR_RE,
  TIER_RANK,
  buildQueryTokenMeta,
  dedupeTokens,
  foldSimilarLetters,
  normalizeSearchText,
  prepareTokenMeta,
  tokenizeNormalized,
  type PreparedTokenMeta,
  type QueryTokenMeta,
  type TokenMatchTier,
} from "./normalization";
import {
  damerauLevenshtein,
  isEnglishPluralPair,
  isOrderedSubsequence,
  matchTokensInSequence,
} from "./similarity";

export interface HistoryItemMatchResult {
  tier: TokenMatchTier;
  relevanceScore: number;
  sameOrder: boolean;
}

export interface HistoryFoodItemInput {
  name?: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
}

export interface HistoryMatchContext {
  field: PreparedTokenMeta;
  query: PreparedTokenMeta;
}

interface HistoryTokenScore {
  tier: TokenMatchTier;
  weight: number;
}

interface DistanceBandRule {
  distance: number;
  matchUpTo?: boolean;
  minMaxLen: number;
  weight: number;
  maxRatio?: number;
  qualifies: (
    query: string,
    field: string,
    maxLen: number,
  ) => boolean;
}

const MAX_EDIT_RATIO = 0.45;

const RAW_DISTANCE_RULES: readonly DistanceBandRule[] = [
  {
    distance: 1,
    minMaxLen: 0,
    weight: 65,
    qualifies: () => true,
  },
  {
    distance: 2,
    minMaxLen: 5,
    weight: 48,
    qualifies: (query, field) =>
      query.length >= 5 ||
      query[0] === field[0] ||
      isOrderedSubsequence(query, field),
  },
  {
    distance: 3,
    minMaxLen: 7,
    weight: 32,
    maxRatio: MAX_EDIT_RATIO,
    qualifies: (query, field) =>
      query.length >= 6 ||
      (query[0] === field[0] && isOrderedSubsequence(query, field)),
  },
  {
    distance: 4,
    minMaxLen: 9,
    weight: 22,
    maxRatio: MAX_EDIT_RATIO,
    qualifies: (query) => query.length >= 7,
  },
];

const FOLDED_DISTANCE_RULES: readonly DistanceBandRule[] = [
  {
    distance: 1,
    matchUpTo: true,
    minMaxLen: 4,
    weight: 52,
    qualifies: () => true,
  },
  {
    distance: 2,
    minMaxLen: 5,
    weight: 36,
    maxRatio: MAX_EDIT_RATIO,
    qualifies: (query, field) =>
      query.length >= 5 ||
      (query[0] === field[0] && isOrderedSubsequence(query, field)),
  },
  {
    distance: 3,
    minMaxLen: 8,
    weight: 24,
    maxRatio: MAX_EDIT_RATIO,
    qualifies: (query) => query.length >= 6,
  },
];

const TIER_BASE_BONUS: Readonly<Record<TokenMatchTier, number>> = {
  exact: 600,
  normalized: 450,
  fuzzy: 0,
};

function computeHistoryMaxDistance(length: number): number {
  if (length <= 3) return 1;
  if (length <= 7) return 3;
  return 4;
}

function evaluateDistanceRules(
  dist: number,
  query: string,
  field: string,
  rules: readonly DistanceBandRule[],
): HistoryTokenScore | null {
  const maxLen = Math.max(query.length, field.length);
  for (const rule of rules) {
    const distanceMatches = rule.matchUpTo
      ? dist <= rule.distance
      : dist === rule.distance;
    if (!distanceMatches) continue;
    if (maxLen < rule.minMaxLen) continue;
    if (rule.maxRatio !== undefined && rule.distance / maxLen > rule.maxRatio) {
      continue;
    }
    if (rule.qualifies(query, field, maxLen)) {
      return { tier: "fuzzy", weight: rule.weight };
    }
  }
  return null;
}

type HistoryMatchResolver = (
  ctx: HistoryMatchContext,
) => HistoryTokenScore | null;

const DIRECT_MATCH_RESOLVERS: readonly HistoryMatchResolver[] = [
  ({ field, query }) =>
    field.token === query.token ? { tier: "exact", weight: 120 } : null,
  ({ field, query }) =>
    !query.isArabic && isEnglishPluralPair(query.token, field.token)
      ? { tier: "exact", weight: 115 }
      : null,
  ({ field, query }) =>
    field.stripped === query.stripped
      ? { tier: "normalized", weight: 110 }
      : null,
  ({ field, query }) =>
    query.token.length >= 2 && field.token.startsWith(query.token)
      ? { tier: "normalized", weight: 95 }
      : null,
  ({ field, query }) =>
    query.stripped.length >= 2 &&
    field.stripped.startsWith(query.stripped)
      ? { tier: "normalized", weight: 92 }
      : null,
];

function matchExactOrNormalized(ctx: HistoryMatchContext): HistoryTokenScore | null {
  for (const resolver of DIRECT_MATCH_RESOLVERS) {
    const match = resolver(ctx);
    if (match) return match;
  }
  return null;
}

function matchSubstringOrFolded(ctx: HistoryMatchContext): HistoryTokenScore | null {
  const { field, query } = ctx;
  const hasSubstringMatch =
    query.token.length >= 3 &&
    (field.token.includes(query.token) || field.stripped.includes(query.stripped));
  if (hasSubstringMatch) {
    return { tier: "fuzzy", weight: 80 };
  }
  const hasReversePrefix =
    field.stripped.length >= 4 &&
    query.stripped.startsWith(field.stripped) &&
    query.stripped.length - field.stripped.length <= 3;
  if (hasReversePrefix) {
    return { tier: "fuzzy", weight: 85 };
  }
  if (field.folded === query.folded) {
    return { tier: "fuzzy", weight: 82 };
  }
  return null;
}

function matchRawEditDistance(ctx: HistoryMatchContext): HistoryTokenScore | null {
  const { field, query } = ctx;
  const maxDist = computeHistoryMaxDistance(query.stripped.length);
  if (Math.abs(field.stripped.length - query.stripped.length) > maxDist) {
    return null;
  }
  const dist = damerauLevenshtein(query.stripped, field.stripped, maxDist);
  if (dist > maxDist) return null;
  return evaluateDistanceRules(dist, query.stripped, field.stripped, RAW_DISTANCE_RULES);
}

function matchFoldedEditDistance(ctx: HistoryMatchContext): HistoryTokenScore | null {
  const { field, query } = ctx;
  if (query.folded.length < 3) return null;
  const maxFoldedDist = query.folded.length <= 6 ? 2 : 3;
  if (Math.abs(field.folded.length - query.folded.length) > maxFoldedDist) {
    return null;
  }
  const fDist = damerauLevenshtein(query.folded, field.folded, maxFoldedDist);
  if (fDist > maxFoldedDist) return null;
  return evaluateDistanceRules(fDist, query.folded, field.folded, FOLDED_DISTANCE_RULES);
}

export function matchHistoryToken(ctx: HistoryMatchContext): HistoryTokenScore | null {
  const direct = matchExactOrNormalized(ctx);
  if (direct) return direct;

  const soft = matchSubstringOrFolded(ctx);
  if (soft) return soft;

  if (ctx.query.isArabic !== ctx.field.isArabic || ctx.query.stripped.length < 3) {
    return null;
  }

  return matchRawEditDistance(ctx) ?? matchFoldedEditDistance(ctx);
}

export function doesHistoryTokensMatchInOrder(
  fieldTokens: readonly string[],
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
): boolean {
  return matchTokensInSequence({
    fieldTokens,
    queryTokens,
    queryMeta,
    ordered: true,
    matchesToken: (fieldTok, qTok, meta) =>
      matchHistoryToken({
        field: prepareTokenMeta(fieldTok),
        query: {
          token: qTok,
          stripped: meta.qStripped,
          folded: meta.qFolded,
          isArabic: meta.isArabic,
        },
      }) !== null,
  });
}

export function computeHabitBoost(
  foodId: string,
  habitSignals?: Map<string, FoodHabitSignal> | Record<string, FoodHabitSignal>,
): number {
  if (!habitSignals) return 0;
  const habit =
    habitSignals instanceof Map ? habitSignals.get(foodId) : habitSignals[foodId];
  if (!habit || habit.totalCount <= 0) return 0;

  const frequencyScore = Math.min(habit.totalCount * 6, 36);
  const timeWindowScore =
    habit.withinTimeWindowCount > 0
      ? 24 + Math.min(habit.withinTimeWindowCount * 8, 32)
      : 0;
  const mealOrderScore =
    habit.sameMealOrderCount > 0
      ? 24 + Math.min(habit.sameMealOrderCount * 8, 32)
      : 0;
  const dualContextScore =
    habit.exactContextCount > 0
      ? 20 + Math.min(habit.exactContextCount * 6, 24)
      : 0;

  return frequencyScore + timeWindowScore + mealOrderScore + dualContextScore;
}

interface PreparedHistoryFields {
  normEn: string;
  normAr: string;
  normName: string;
  normAliases: string[];
  tokensEn: string[];
  tokensAr: string[];
  tokensName: string[];
  tokensAliases: string[][];
  uniqueFieldMeta: PreparedTokenMeta[];
}

function prepareHistoryFields(item: HistoryFoodItemInput): PreparedHistoryFields {
  const normEn = normalizeSearchText(item.name_en ?? "");
  const normAr = normalizeSearchText(item.name_ar ?? "");
  const normName = normalizeSearchText(item.name ?? "");
  const normAliases = (item.aliases ?? [])
    .map(normalizeSearchText)
    .filter(Boolean);

  const tokensEn = tokenizeNormalized(normEn);
  const tokensAr = tokenizeNormalized(normAr);
  const tokensName = tokenizeNormalized(normName);
  const tokensAliases = normAliases.map(tokenizeNormalized);

  const uniqueTokens = new Set<string>([
    ...tokensEn,
    ...tokensAr,
    ...tokensName,
    ...tokensAliases.flat(),
  ]);

  return {
    normEn,
    normAr,
    normName,
    normAliases,
    tokensEn,
    tokensAr,
    tokensName,
    tokensAliases,
    uniqueFieldMeta: Array.from(uniqueTokens, prepareTokenMeta),
  };
}

function findBestFieldMatchForQueryToken(
  fieldMetas: readonly PreparedTokenMeta[],
  query: PreparedTokenMeta,
): { tierNum: number; weight: number } | null {
  let bestWeight = -1;
  let bestTierNum = 0;

  for (const field of fieldMetas) {
    const match = matchHistoryToken({ field, query });
    if (!match) continue;
    const tierNum = TIER_RANK[match.tier];
    const isBetter =
      tierNum > bestTierNum || (tierNum === bestTierNum && match.weight > bestWeight);
    if (isBetter) {
      bestTierNum = tierNum;
      bestWeight = match.weight;
    }
  }

  return bestWeight < 0 ? null : { tierNum: bestTierNum, weight: bestWeight };
}

function matchAllHistoryTokens(
  fieldMetas: readonly PreparedTokenMeta[],
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
): { baseWeight: number; minTierNum: number } | null {
  let minTierNum = TIER_RANK.exact;
  let baseWeight = 0;

  for (let qi = 0; qi < queryTokens.length; qi++) {
    const meta = queryMeta[qi];
    const best = findBestFieldMatchForQueryToken(fieldMetas, {
      token: queryTokens[qi],
      stripped: meta.qStripped,
      folded: meta.qFolded,
      isArabic: meta.isArabic,
    });
    if (!best) return null;
    baseWeight += best.weight;
    if (best.tierNum < minTierNum) {
      minTierNum = best.tierNum;
    }
  }

  return { baseWeight, minTierNum };
}

const isCompoundContained = ({
  qNoSpaces,
  fJoined,
}: {
  qNoSpaces: string;
  fJoined: string;
}): boolean => {
  const contained =
    fJoined.includes(qNoSpaces) || qNoSpaces.includes(fJoined);
  if (!contained) return false;
  return Math.min(fJoined.length, qNoSpaces.length) >= 5;
};

const isCompoundFuzzyCandidate = ({
  qNoSpaces,
  qArabic,
  fJoined,
}: {
  qNoSpaces: string;
  qArabic: boolean;
  fJoined: string;
}): boolean => {
  const checks = [
    qArabic === ARABIC_CHAR_RE.test(fJoined),
    qNoSpaces.length >= 6,
    Math.abs(fJoined.length - qNoSpaces.length) <= 2,
  ];
  return checks.every(Boolean);
};

const isCompoundFuzzyMatch = ({
  qJoinedFolded,
  fJoined,
}: {
  qJoinedFolded: string;
  fJoined: string;
}): boolean => {
  const fJoinedFolded = foldSimilarLetters(fJoined);
  const maxLen = Math.max(qJoinedFolded.length, fJoinedFolded.length);
  const dist = damerauLevenshtein(qJoinedFolded, fJoinedFolded, 2);
  return dist <= 2 && dist / maxLen <= 0.25;
};

function matchJoinedCompoundField(
  normQuery: string,
  fields: PreparedHistoryFields,
): { baseWeight: number; minTierNum: number } | null {
  const qNoSpaces = normQuery.replace(/\s+/g, "");
  if (qNoSpaces.length < 5) return null;

  const joinedFields = [
    fields.normEn,
    fields.normAr,
    fields.normName,
    ...fields.normAliases,
  ]
    .map((text) => text.replace(/\s+/g, ""))
    .filter(Boolean);
  const hasContainedMatch = joinedFields.some((fJoined) =>
    isCompoundContained({ qNoSpaces, fJoined }),
  );
  if (hasContainedMatch) {
    return { baseWeight: 70, minTierNum: TIER_RANK.fuzzy };
  }
  const qJoinedFolded = foldSimilarLetters(qNoSpaces);
  const qArabic = ARABIC_CHAR_RE.test(qNoSpaces);
  const hasFuzzyMatch = joinedFields.some((fJoined) => {
    if (!isCompoundFuzzyCandidate({ qNoSpaces, qArabic, fJoined })) {
      return false;
    }
    return isCompoundFuzzyMatch({ qJoinedFolded, fJoined });
  });
  if (!hasFuzzyMatch) return null;
  return { baseWeight: 55, minTierNum: TIER_RANK.fuzzy };
}

function resolveTierFromRank(minTierNum: number): TokenMatchTier {
  if (minTierNum === TIER_RANK.exact) return "exact";
  if (minTierNum === TIER_RANK.normalized) return "normalized";
  return "fuzzy";
}

function computePrimaryNameBoost(
  normQuery: string,
  fields: PreparedHistoryFields,
): number {
  const names = [fields.normEn, fields.normAr, fields.normName];
  if (names.some((name) => name === normQuery)) return 180;
  if (names.some((name) => name.startsWith(normQuery))) return 100;
  if (names.some((name) => name.includes(normQuery))) return 55;
  return 0;
}

function checkHistorySameOrder(
  fields: PreparedHistoryFields,
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
): boolean {
  if (queryTokens.length <= 1) return true;
  const candidateTokenLists = [
    fields.tokensEn,
    fields.tokensAr,
    fields.tokensName,
    ...fields.tokensAliases,
  ];
  return candidateTokenLists.some((tokens) =>
    doesHistoryTokensMatchInOrder(tokens, queryTokens, queryMeta),
  );
}

export function matchHistoryFoodItem(
  item: HistoryFoodItemInput,
  rawQuery: string,
): HistoryItemMatchResult | null {
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return null;

  const queryTokens = dedupeTokens(tokenizeNormalized(normQuery));
  if (queryTokens.length === 0) return null;

  const fields = prepareHistoryFields(item);
  const queryMeta = buildQueryTokenMeta(queryTokens);

  const matched =
    matchAllHistoryTokens(fields.uniqueFieldMeta, queryTokens, queryMeta) ??
    matchJoinedCompoundField(normQuery, fields);
  if (!matched) return null;

  const tier = resolveTierFromRank(matched.minTierNum);
  const sameOrder = checkHistorySameOrder(fields, queryTokens, queryMeta);
  const orderBonus = sameOrder && queryTokens.length > 1 ? 40 : 0;
  const relevanceScore =
    matched.baseWeight +
    TIER_BASE_BONUS[tier] +
    computePrimaryNameBoost(normQuery, fields) +
    orderBonus;

  return { tier, relevanceScore, sameOrder };
}
