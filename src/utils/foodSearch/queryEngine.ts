import { computeHabitBoost } from "./historyMatcher";
import type {
  FavoriteRankSignal,
  FoodSearchIndex,
  PreparedEntry,
  SearchFoodResult,
  SearchPaginatedResponse,
  SearchQueryOptions,
} from "./indexBuilder";
import {
  TIER_RANK,
  buildQueryTokenMeta,
  dedupeTokens,
  normalizeSearchText,
  tokenizeNormalized,
  type QueryTokenMeta,
  type TokenMatchTier,
} from "./normalization";
import {
  computeQueryMaxDistance,
  damerauLevenshtein,
  doesFieldContainAllTokens,
  doesTokensMatchInOrder,
} from "./similarity";
import {
  getSearchIndexAuxiliary,
  inferSearchItemType,
  type SearchItemType,
} from "./searchIndexAuxiliary";

export const FAVORITE_RELEVANCE_FLOOR = 90;
export const FAVORITE_BOOST = {
  base: 55,
  usage: 30,
  recency: 25,
} as const;

export { inferSearchItemType };
export type { SearchItemType };

export const SCORING_WEIGHTS = {
  candidate: {
    exact: 120,
    pluralSingular: 115,
    alStripped: 110,
    prefix: 90,
    foldedExact: 78,
    substring: 60,
    editBase: 70,
    editPerDist: 20,
    editFloor: 15,
    foldedEdit: 40,
  },
  tier: {
    exactSameOrder: 2000,
    exactAnyOrder: 1400,
    normalized: 700,
    fuzzy: 0,
  },
  orderBonus: {
    exactPrimary: 120,
    exactAlias: 40,
    normalizedSameOrder: 150,
    fuzzySameOrder: 100,
    samePrimaryField: 80,
  },
  fieldAffinity: {
    primaryExact: 500,
    primaryPrefix: 280,
    primarySubstring: 160,
    aliasExact: 220,
    aliasSubstring: 120,
    headWord: 90,
  },
  source: {
    foundationExactRaw: 24,
    foundationPartialOrRaw: 14,
    foundationOther: 6,
    srLegacyExactRaw: 14,
    srLegacyPartialOrRaw: 8,
    srLegacyOther: 2,
    fnddsSingleNonExact: -6,
    addonExact: 10,
    addonPartial: 4,
    addonOther: 0,
  },
} as const;

type TokenMetaList = FoodSearchIndex["tokenMeta"];

interface PaginationState {
  page: number;
  pageSize: number;
  start: number;
}

interface FilterConfig {
  categoryId?: number;
  itemType?: SearchItemType;
  excludedCategories: Set<number> | null;
  excludedFoodIds: ReadonlySet<string> | null;
  filterPredicate?: SearchQueryOptions["filterPredicate"];
  hasAnyFilter: boolean;
}

interface CandidateTokenTracker {
  bestWeight: Map<number, number>;
  bestTier: Map<number, number>;
}

interface CandidateAggregation {
  scoreByEntry: Map<number, number>;
  matchedTokenCount: Map<number, number>;
  minTokenTierByEntry: Map<number, number>;
}

interface QueryScoringContext {
  normQuery: string;
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  options: SearchQueryOptions;
}

function normalizePagination(options: SearchQueryOptions): PaginationState {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const rawPageSize = options.pageSize;
  const pageSize =
    rawPageSize === 0
      ? 0
      : Math.max(1, Math.min(100, Math.floor(rawPageSize ?? 20)));
  const start =
    options.offset !== undefined
      ? Math.max(0, Math.floor(options.offset))
      : (page - 1) * pageSize;
  return { page, pageSize, start };
}

function resolveExcludedFoodIds(
  input?: string[] | Set<string>,
): ReadonlySet<string> | null {
  if (!input) return null;
  if (input instanceof Set) return input.size > 0 ? input : null;
  return input.length > 0 ? new Set(input) : null;
}

function createFilterConfig(options: SearchQueryOptions): FilterConfig {
  const excludedCategories =
    options.excludedCategoryIds && options.excludedCategoryIds.length > 0
      ? new Set(options.excludedCategoryIds)
      : null;
  const excludedFoodIds = resolveExcludedFoodIds(options.excludedFoodIds);
  const categoryId = options.categoryId;
  const filterPredicate = options.filterPredicate;
  const hasAnyFilter =
    categoryId !== undefined ||
    options.itemType !== undefined ||
    excludedCategories !== null ||
    excludedFoodIds !== null ||
    filterPredicate !== undefined;

  return {
    categoryId,
    itemType: options.itemType,
    excludedCategories,
    excludedFoodIds,
    filterPredicate,
    hasAnyFilter,
  };
}

const matchesItemTypeFilter = ({
  entry,
  filter,
}: {
  entry: PreparedEntry;
  filter: FilterConfig;
}): boolean => {
  if (filter.itemType === undefined) return true;
  return inferSearchItemType(entry.raw) === filter.itemType;
};

const matchesCategoryFilter = ({
  entry,
  filter,
}: {
  entry: PreparedEntry;
  filter: FilterConfig;
}): boolean => {
  if (filter.categoryId === undefined) return true;
  return entry.raw.categoryId === filter.categoryId;
};

const matchesPredicateFilter = ({
  entry,
  filter,
}: {
  entry: PreparedEntry;
  filter: FilterConfig;
}): boolean => {
  if (!filter.filterPredicate) return true;
  return filter.filterPredicate(entry.raw);
};

function matchesEntryFilters({
  entry,
  filter,
}: {
  entry: PreparedEntry;
  filter: FilterConfig;
}): boolean {
  if (filter.excludedFoodIds?.has(entry.raw.id)) return false;
  if (!matchesItemTypeFilter({ entry, filter })) return false;
  if (!matchesCategoryFilter({ entry, filter })) return false;
  if (filter.excludedCategories?.has(entry.raw.categoryId)) return false;
  return matchesPredicateFilter({ entry, filter });
}

function paginateResults<T>(
  items: readonly T[],
  pagination: PaginationState,
  mapItem: (item: T) => SearchFoodResult,
): SearchPaginatedResponse {
  const total = items.length;
  const data =
    pagination.pageSize > 0
      ? items
          .slice(pagination.start, pagination.start + pagination.pageSize)
          .map(mapItem)
      : [];

  return {
    data,
    page: pagination.page,
    pageSize: pagination.pageSize,
    total,
    hasNextPage: pagination.start + data.length < total,
  };
}

function browseEmptyQuery(
  index: FoodSearchIndex,
  pagination: PaginationState,
  filter: FilterConfig,
  favoriteContext: FavoriteRankingContext,
): SearchPaginatedResponse {
  const filtered = filter.hasAnyFilter
    ? index.entries.filter((entry) =>
        matchesEntryFilters({ entry, filter }),
      )
    : index.entries;
  const hasFavoriteBoost =
    favoriteContext.keys !== null &&
    filtered.some((entry) =>
      favoriteContext.keys!.has(
        `${inferSearchItemType(entry.raw)}:${entry.raw.id}`,
      ),
    );
  if (!hasFavoriteBoost) {
    return paginateResults(filtered, pagination, (entry) => ({
      ...entry.raw,
      score: entry.raw.priority ?? 0,
    }));
  }
  const scored = filtered
    .map((entry) => {
      const base = entry.raw.priority ?? 0;
      const boost = computeFavoriteBoost(
        entry,
        Number.POSITIVE_INFINITY,
        favoriteContext,
      );
      return { entry, score: base + boost };
    })
    .sort((a, b) => b.score - a.score || a.entry.index - b.entry.index);
  return paginateResults(scored, pagination, (item) => ({
    ...item.entry.raw,
    score: item.score,
  }));
}

function markTokenCandidate({
  tracker,
  entryIdx,
  weight,
  tier,
}: {
  tracker: CandidateTokenTracker;
  entryIdx: number;
  weight: number;
  tier: TokenMatchTier;
}): void {
  const existingWeight = tracker.bestWeight.get(entryIdx);
  if (existingWeight === undefined || weight > existingWeight) {
    tracker.bestWeight.set(entryIdx, weight);
  }
  const tierNum = TIER_RANK[tier];
  const existingTier = tracker.bestTier.get(entryIdx);
  if (existingTier === undefined || tierNum > existingTier) {
    tracker.bestTier.set(entryIdx, tierNum);
  }
}

function markEntriesForVocabToken({
  index,
  tracker,
  vocabToken,
  weight,
  tier,
}: {
  index: FoodSearchIndex;
  tracker: CandidateTokenTracker;
  vocabToken: string;
  weight: number;
  tier: TokenMatchTier;
}): void {
  const entries = index.tokenToEntries.get(vocabToken);
  if (!entries) return;
  for (const idx of entries) {
    markTokenCandidate({ tracker, entryIdx: idx, weight, tier });
  }
}

interface CandidateCollectionArgs {
  index: FoodSearchIndex;
  tracker: CandidateTokenTracker;
  qTok: string;
  meta: QueryTokenMeta;
}

function collectPluralCandidates({
  index,
  tracker,
  qTok,
  meta,
}: CandidateCollectionArgs): void {
  if (meta.isArabic) return;
  if (qTok.length < 3) return;
  const weight = SCORING_WEIGHTS.candidate.pluralSingular;
  markEntriesForVocabToken({
    index,
    tracker,
    vocabToken: `${qTok}s`,
    weight,
    tier: "exact",
  });
  if (!qTok.endsWith("s")) return;
  if (qTok.length < 4) return;
  markEntriesForVocabToken({
    index,
    tracker,
    vocabToken: qTok.slice(0, -1),
    weight,
    tier: "exact",
  });
}

function collectArabicStrippedCandidates({
  index,
  tracker,
  qTok,
  meta,
}: CandidateCollectionArgs): void {
  if (!meta.isArabic) return;
  const alMatches = index.alStrippedToTokens.get(meta.qStripped);
  if (!alMatches) return;
  const weight = SCORING_WEIGHTS.candidate.alStripped;
  for (const vocabToken of alMatches) {
    if (vocabToken === qTok) continue;
    markEntriesForVocabToken({
      index,
      tracker,
      vocabToken,
      weight,
      tier: "normalized",
    });
  }
}

function collectDirectCandidates(args: CandidateCollectionArgs): void {
  markEntriesForVocabToken({
    index: args.index,
    tracker: args.tracker,
    vocabToken: args.qTok,
    weight: SCORING_WEIGHTS.candidate.exact,
    tier: "exact",
  });
  collectPluralCandidates(args);
  collectArabicStrippedCandidates(args);
}

function findTokenLowerBound(
  sorted: TokenMetaList,
  qTok: string,
): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle].token < qTok) low = middle + 1;
    else high = middle;
  }
  return low;
}

function markPrefixMatches(options: {
  index: FoodSearchIndex;
  tracker: CandidateTokenTracker;
  sorted: TokenMetaList;
  qTok: string;
  startIndex: number;
}): void {
  const { index, tracker, sorted, qTok, startIndex } = options;
  for (let i = startIndex; i < sorted.length; i += 1) {
    const vocabToken = sorted[i].token;
    if (!vocabToken.startsWith(qTok)) break;
    if (vocabToken === qTok) continue;
    markEntriesForVocabToken({
      index,
      tracker,
      vocabToken,
      weight: SCORING_WEIGHTS.candidate.prefix,
      tier: "normalized",
    });
  }
}

function markSubstringMatches(options: {
  index: FoodSearchIndex;
  tracker: CandidateTokenTracker;
  qTok: string;
  bucket: TokenMetaList;
}): void {
  const { index, tracker, qTok, bucket } = options;
  for (const vocabMeta of bucket) {
    const vocabToken = vocabMeta.token;
    if (vocabToken === qTok) continue;
    if (vocabToken.startsWith(qTok)) continue;
    if (!vocabToken.includes(qTok)) continue;
    markEntriesForVocabToken({
      index,
      tracker,
      vocabToken,
      weight: SCORING_WEIGHTS.candidate.substring,
      tier: "fuzzy",
    });
  }
}

function collectPrefixCandidates({
  index,
  tracker,
  qTok,
}: Pick<CandidateCollectionArgs, "index" | "tracker" | "qTok">): void {
  if (qTok.length < 2) return;
  const auxiliary = getSearchIndexAuxiliary(index);
  const startIndex = findTokenLowerBound(auxiliary.sortedTokenMeta, qTok);
  markPrefixMatches({
    index,
    tracker,
    sorted: auxiliary.sortedTokenMeta,
    qTok,
    startIndex,
  });
  if (qTok.length < 3) return;
  const bucket = auxiliary.substringBuckets.get(qTok.slice(0, 3));
  if (!bucket) return;
  markSubstringMatches({ index, tracker, qTok, bucket });
}

function collectPatternAndPhoneticCandidates(
  args: CandidateCollectionArgs,
): void {
  collectPrefixCandidates(args);
  const foldedMatches = args.index.foldedToTokens.get(args.meta.qFolded);
  if (!foldedMatches) return;
  const weight = SCORING_WEIGHTS.candidate.foldedExact;
  for (const vocabToken of foldedMatches) {
    if (vocabToken === args.qTok) continue;
    markEntriesForVocabToken({
      index: args.index,
      tracker: args.tracker,
      vocabToken,
      weight,
      tier: "fuzzy",
    });
  }
}

function markFuzzyCandidate(
  args: CandidateCollectionArgs,
  vocabToken: string,
  weight: number,
): void {
  markEntriesForVocabToken({
    index: args.index,
    tracker: args.tracker,
    vocabToken,
    weight,
    tier: "fuzzy",
  });
}

function collectFoldedFuzzyCandidate(
  args: CandidateCollectionArgs,
  vocabMeta: { token: string; folded: string; alStripped: string },
  queryLength: number,
  editWeights: typeof SCORING_WEIGHTS.candidate,
): void {
  const { meta } = args;
  if (meta.qFolded.length < 3) return;
  if (vocabMeta.alStripped.length < queryLength) return;
  const foldedDist = damerauLevenshtein(meta.qFolded, vocabMeta.folded, 1);
  if (foldedDist > 1) return;
  markFuzzyCandidate(args, vocabMeta.token, editWeights.foldedEdit);
}

function collectBucketFuzzyCandidates(params: {
  args: CandidateCollectionArgs;
  bucket: Iterable<{ token: string; folded: string; alStripped: string; isArabic: boolean }>;
  queryLength: number;
  maxDist: number;
  editWeights: typeof SCORING_WEIGHTS.candidate;
}): void {
  const { args, bucket, queryLength, maxDist, editWeights } = params;
  const { qTok, meta } = args;
  for (const vocabMeta of bucket) {
    if (vocabMeta.token === qTok) continue;
    if (meta.isArabic !== vocabMeta.isArabic) continue;
    const targetTok = vocabMeta.alStripped;
    if (Math.abs(targetTok.length - queryLength) > maxDist) continue;
    const dist = damerauLevenshtein(meta.qStripped, targetTok, maxDist);
    if (dist <= maxDist) {
      const weight = Math.max(
        editWeights.editFloor,
        editWeights.editBase - dist * editWeights.editPerDist,
      );
      markFuzzyCandidate(args, vocabMeta.token, weight);
      continue;
    }
    collectFoldedFuzzyCandidate(args, vocabMeta, queryLength, editWeights);
  }
}

function collectFuzzyDistanceCandidates(args: CandidateCollectionArgs): void {
  const queryLength = args.meta.qStripped.length;
  if (queryLength < 3) return;
  const maxDist = computeQueryMaxDistance(queryLength);
  const auxiliary = getSearchIndexAuxiliary(args.index);
  const scriptKey = args.meta.isArabic ? "ar" : "latin";
  const editWeights = SCORING_WEIGHTS.candidate;
  for (
    let candidateLength = Math.max(1, queryLength - maxDist);
    candidateLength <= queryLength + maxDist;
    candidateLength += 1
  ) {
    const bucket = auxiliary.fuzzyBucketsByScriptLength.get(
      `${scriptKey}:${candidateLength}`,
    );
    if (!bucket) continue;
    collectBucketFuzzyCandidates({
      args,
      bucket,
      queryLength,
      maxDist,
      editWeights,
    });
  }
}

function aggregateCandidates(
  index: FoodSearchIndex,
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
): CandidateAggregation {
  const scoreByEntry = new Map<number, number>();
  const matchedTokenCount = new Map<number, number>();
  const minTokenTierByEntry = new Map<number, number>();

  for (let qi = 0; qi < queryTokens.length; qi++) {
    const qTok = queryTokens[qi];
    const meta = queryMeta[qi];
    const tracker: CandidateTokenTracker = {
      bestWeight: new Map<number, number>(),
      bestTier: new Map<number, number>(),
    };

    const args: CandidateCollectionArgs = { index, tracker, qTok, meta };
    collectDirectCandidates(args);
    collectPatternAndPhoneticCandidates(args);
    collectFuzzyDistanceCandidates(args);

    for (const [entryIdx, weight] of tracker.bestWeight.entries()) {
      scoreByEntry.set(entryIdx, (scoreByEntry.get(entryIdx) ?? 0) + weight);
      matchedTokenCount.set(entryIdx, (matchedTokenCount.get(entryIdx) ?? 0) + 1);
      const tokenTier = tracker.bestTier.get(entryIdx) ?? TIER_RANK.fuzzy;
      const prevMinTier = minTokenTierByEntry.get(entryIdx);
      minTokenTierByEntry.set(
        entryIdx,
        prevMinTier === undefined ? tokenTier : Math.min(prevMinTier, tokenTier),
      );
    }
  }

  return { scoreByEntry, matchedTokenCount, minTokenTierByEntry };
}
function computeSingleTokenTierScore(minTier: number): number {
  if (minTier === TIER_RANK.exact) return SCORING_WEIGHTS.tier.exactSameOrder;
  if (minTier === TIER_RANK.normalized) return SCORING_WEIGHTS.tier.normalized;
  return SCORING_WEIGHTS.tier.fuzzy;
}

function hasSameOrderInPrimaryFields(
  entry: PreparedEntry,
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  mode: TokenMatchTier,
): boolean {
  return (
    doesTokensMatchInOrder({
      fieldTokens: entry.tokensEn,
      queryTokens,
      queryMeta,
      mode,
    }) ||
    doesTokensMatchInOrder({
      fieldTokens: entry.tokensAr,
      queryTokens,
      queryMeta,
      mode,
    })
  );
}

const computeSamePrimaryFieldBonus = ({
  entry,
  queryTokens,
  queryMeta,
}: {
  entry: PreparedEntry;
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
}): number => {
  const samePrimaryField =
    doesFieldContainAllTokens({
      fieldTokens: entry.tokensEn,
      queryTokens,
      queryMeta,
      mode: "fuzzy",
    }) ||
    doesFieldContainAllTokens({
      fieldTokens: entry.tokensAr,
      queryTokens,
      queryMeta,
      mode: "fuzzy",
    });
  if (!samePrimaryField) return 0;
  return SCORING_WEIGHTS.orderBonus.samePrimaryField;
};

const computeExactTierScore = ({
  entry,
  queryTokens,
  queryMeta,
  primaryFieldBonus,
}: {
  entry: PreparedEntry;
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  primaryFieldBonus: number;
}): number => {
  const tw = SCORING_WEIGHTS.tier;
  const ob = SCORING_WEIGHTS.orderBonus;
  const primaryExact = hasSameOrderInPrimaryFields(
    entry,
    queryTokens,
    queryMeta,
    "exact",
  );
  if (primaryExact) {
    return tw.exactSameOrder + ob.exactPrimary + primaryFieldBonus;
  }
  const aliasExact = entry.tokensAliases.some((aToks) =>
    doesTokensMatchInOrder({
      fieldTokens: aToks,
      queryTokens,
      queryMeta,
      mode: "exact",
    }),
  );
  if (aliasExact) {
    return tw.exactSameOrder + ob.exactAlias + primaryFieldBonus;
  }
  return tw.exactAnyOrder + primaryFieldBonus;
};

const computeOrderedTierScore = ({
  entry,
  queryTokens,
  queryMeta,
  minTier,
  primaryFieldBonus,
}: {
  entry: PreparedEntry;
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  minTier: number;
  primaryFieldBonus: number;
}): number => {
  const tw = SCORING_WEIGHTS.tier;
  const ob = SCORING_WEIGHTS.orderBonus;
  if (minTier === TIER_RANK.normalized) {
    const bonus = hasSameOrderInPrimaryFields(
      entry,
      queryTokens,
      queryMeta,
      "normalized",
    )
      ? ob.normalizedSameOrder
      : 0;
    return tw.normalized + bonus + primaryFieldBonus;
  }
  const fuzzyBonus = hasSameOrderInPrimaryFields(
    entry,
    queryTokens,
    queryMeta,
    "fuzzy",
  )
    ? ob.fuzzySameOrder
    : 0;
  return tw.fuzzy + fuzzyBonus + primaryFieldBonus;
};

function computeTierAndOrderScore(
  entry: PreparedEntry,
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  minTier: number,
): number {
  if (queryTokens.length === 1) {
    return computeSingleTokenTierScore(minTier);
  }
  const primaryFieldBonus = computeSamePrimaryFieldBonus({
    entry,
    queryTokens,
    queryMeta,
  });
  if (minTier === TIER_RANK.exact) {
    return computeExactTierScore({
      entry,
      queryTokens,
      queryMeta,
      primaryFieldBonus,
    });
  }
  return computeOrderedTierScore({
    entry,
    queryTokens,
    queryMeta,
    minTier,
    primaryFieldBonus,
  });
}
const computePrimaryAffinityBoost = ({
  entry,
  normQuery,
}: {
  entry: PreparedEntry;
  normQuery: string;
}): number => {
  const w = SCORING_WEIGHTS.fieldAffinity;
  if (entry.normEn === normQuery || entry.normAr === normQuery) {
    return w.primaryExact;
  }
  if (
    entry.normEn.startsWith(normQuery) ||
    entry.normAr.startsWith(normQuery)
  ) {
    return w.primaryPrefix;
  }
  if (entry.normEn.includes(normQuery) || entry.normAr.includes(normQuery)) {
    return w.primarySubstring;
  }
  return 0;
};

const computeAliasAffinityBoost = ({
  entry,
  normQuery,
}: {
  entry: PreparedEntry;
  normQuery: string;
}): number => {
  const w = SCORING_WEIGHTS.fieldAffinity;
  if (entry.normAliases.some((alias) => alias === normQuery)) {
    return w.aliasExact;
  }
  if (entry.normAliases.some((alias) => alias.includes(normQuery))) {
    return w.aliasSubstring;
  }
  return 0;
};

const matchesHeadWord = ({
  entry,
  queryTokens,
}: {
  entry: PreparedEntry;
  queryTokens: readonly string[];
}): boolean => {
  const firstWordEn = entry.tokensEn[0] ?? "";
  const firstWordAr = entry.tokensAr[0] ?? "";
  return queryTokens.some(
    (q) =>
      firstWordEn === q ||
      firstWordAr === q ||
      firstWordEn.startsWith(q) ||
      firstWordAr.startsWith(q),
  );
};

function computeFieldAffinityBoost(
  entry: PreparedEntry,
  normQuery: string,
  queryTokens: readonly string[],
): number {
  const primary = computePrimaryAffinityBoost({ entry, normQuery });
  const alias =
    primary > 0 ? 0 : computeAliasAffinityBoost({ entry, normQuery });
  const head =
    matchesHeadWord({ entry, queryTokens })
      ? SCORING_WEIGHTS.fieldAffinity.headWord
      : 0;
  return primary + alias + head;
}

const resolveSourceBoostFlags = ({
  entry,
  normQuery,
}: {
  entry: PreparedEntry;
  normQuery: string;
}): {
  isExactMatch: boolean;
  isExactOrPrefix: boolean;
  isRawFood: boolean;
} => {
  const isExactMatch = entry.normEn === normQuery || entry.normAr === normQuery;
  const isExactOrPrefix =
    isExactMatch ||
    entry.normEn.startsWith(normQuery) ||
    entry.normAr.startsWith(normQuery);
  const isRawFood = entry.allTokens.has("raw") || entry.allTokens.has("نيء");
  return { isExactMatch, isExactOrPrefix, isRawFood };
};

const computeFoundationSourceBoost = ({
  isExactOrPrefix,
  isRawFood,
}: {
  isExactOrPrefix: boolean;
  isRawFood: boolean;
}): number => {
  const w = SCORING_WEIGHTS.source;
  if (isExactOrPrefix && isRawFood) return w.foundationExactRaw;
  if (isExactOrPrefix || isRawFood) return w.foundationPartialOrRaw;
  return w.foundationOther;
};

const computeSrLegacySourceBoost = ({
  isExactOrPrefix,
  isRawFood,
  totalQueryTokens,
}: {
  isExactOrPrefix: boolean;
  isRawFood: boolean;
  totalQueryTokens: number;
}): number => {
  const w = SCORING_WEIGHTS.source;
  if (isExactOrPrefix && isRawFood) return w.srLegacyExactRaw;
  if (isRawFood) return w.srLegacyPartialOrRaw;
  if (totalQueryTokens !== 1) return w.srLegacyOther;
  if (isExactOrPrefix) return w.srLegacyPartialOrRaw;
  return w.srLegacyOther;
};

const computeAddonSourceBoost = ({
  isExactOrPrefix,
}: {
  isExactOrPrefix: boolean;
}): number => {
  const w = SCORING_WEIGHTS.source;
  if (isExactOrPrefix) return w.addonExact;
  return w.addonPartial;
};

const computeDefaultSourceBoost = ({
  isExactMatch,
  totalQueryTokens,
}: {
  isExactMatch: boolean;
  totalQueryTokens: number;
}): number => {
  if (totalQueryTokens !== 1) return 0;
  if (isExactMatch) return 0;
  return SCORING_WEIGHTS.source.fnddsSingleNonExact;
};

function computeSourceBoost(
  entry: PreparedEntry,
  normQuery: string,
  totalQueryTokens: number,
): number {
  const source = entry.raw.source;
  if (!source) return 0;
  const flags = resolveSourceBoostFlags({ entry, normQuery });
  if (source === "foundation") {
    return computeFoundationSourceBoost(flags);
  }
  if (source === "sr_legacy") {
    return computeSrLegacySourceBoost({ ...flags, totalQueryTokens });
  }
  if (source === "addon") {
    return computeAddonSourceBoost(flags);
  }
  return computeDefaultSourceBoost({
    isExactMatch: flags.isExactMatch,
    totalQueryTokens,
  });
}
const resolveFavoriteKeySet = (
  input?: string[] | Set<string>,
): Set<string> | null => {
  if (!input) return null;
  if (input instanceof Set) return input.size > 0 ? input : null;
  return input.length > 0 ? new Set(input) : null;
};

const readFavoriteSignal = (
  signals: SearchQueryOptions["favoriteSignals"],
  key: string,
): FavoriteRankSignal | undefined => {
  if (!signals) return undefined;
  if (signals instanceof Map) return signals.get(key);
  return (signals as Record<string, FavoriteRankSignal>)[key];
};

interface FavoriteRankingContext {
  keys: Set<string> | null;
  signals: SearchQueryOptions["favoriteSignals"];
  maxUsageByType: Record<SearchItemType, number>;
  maxRecencyByType: Record<SearchItemType, number>;
}

const readPositiveFavoriteMetric = ({
  value,
}: {
  value: unknown;
}): number => {
  if (typeof value !== "number") return 0;
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  return value;
};

const readFavoriteMetrics = ({
  signal,
}: {
  signal: FavoriteRankSignal | undefined;
}): { usage: number; recency: number } => {
  if (!signal) return { usage: 0, recency: 0 };
  return {
    usage: readPositiveFavoriteMetric({ value: signal.usageCount }),
    recency: readPositiveFavoriteMetric({ value: signal.lastUsedAtMs }),
  };
};

const updateFavoriteMaxima = ({
  itemType,
  metrics,
  maxUsageByType,
  maxRecencyByType,
}: {
  itemType: SearchItemType;
  metrics: { usage: number; recency: number };
  maxUsageByType: Record<SearchItemType, number>;
  maxRecencyByType: Record<SearchItemType, number>;
}): void => {
  if (metrics.usage > maxUsageByType[itemType]) {
    maxUsageByType[itemType] = metrics.usage;
  }
  if (metrics.recency > maxRecencyByType[itemType]) {
    maxRecencyByType[itemType] = metrics.recency;
  }
};

const buildFavoriteMaxima = ({
  index,
  keys,
  signals,
  itemTypeFilter,
}: {
  index: FoodSearchIndex;
  keys: Set<string>;
  signals: SearchQueryOptions["favoriteSignals"];
  itemTypeFilter?: SearchItemType;
}): {
  maxUsageByType: Record<SearchItemType, number>;
  maxRecencyByType: Record<SearchItemType, number>;
} => {
  const maxUsageByType: Record<SearchItemType, number> = { food: 0, drink: 0 };
  const maxRecencyByType: Record<SearchItemType, number> = { food: 0, drink: 0 };
  const entryKeyTypes = getSearchIndexAuxiliary(index).entryKeyTypes;
  for (const key of keys) {
    const itemType = entryKeyTypes.get(key);
    if (!itemType) continue;
    if (itemTypeFilter && itemType !== itemTypeFilter) continue;
    const signal = readFavoriteSignal(signals, key);
    updateFavoriteMaxima({
      itemType,
      metrics: readFavoriteMetrics({ signal }),
      maxUsageByType,
      maxRecencyByType,
    });
  }
  return { maxUsageByType, maxRecencyByType };
};

function buildFavoriteRankingContext(
  index: FoodSearchIndex,
  options: SearchQueryOptions,
): FavoriteRankingContext {
  const keys = resolveFavoriteKeySet(options.favoriteKeys);
  const maxima = keys
    ? buildFavoriteMaxima({
        index,
        keys,
        signals: options.favoriteSignals,
        itemTypeFilter: options.itemType,
      })
    : {
        maxUsageByType: { food: 0, drink: 0 },
        maxRecencyByType: { food: 0, drink: 0 },
      };
  return {
    keys,
    signals: options.favoriteSignals,
    ...maxima,
  };
}

function computeFavoriteBoost(
  entry: PreparedEntry,
  relevanceScore: number,
  ctx: FavoriteRankingContext,
): number {
  if (!ctx.keys) return 0;
  if (relevanceScore < FAVORITE_RELEVANCE_FLOOR) return 0;
  const itemType = inferSearchItemType(entry.raw);
  const key = `${itemType}:${entry.raw.id}`;
  if (!ctx.keys.has(key)) return 0;
  const metrics = readFavoriteMetrics({
    signal: readFavoriteSignal(ctx.signals, key),
  });
  const maxUsage = ctx.maxUsageByType[itemType];
  const maxRecency = ctx.maxRecencyByType[itemType];
  const usageRatio = maxUsage > 0 ? metrics.usage / maxUsage : 0;
  const recencyRatio = maxRecency > 0 ? metrics.recency / maxRecency : 0;
  return (
    FAVORITE_BOOST.base +
    usageRatio * FAVORITE_BOOST.usage +
    recencyRatio * FAVORITE_BOOST.recency
  );
}
function scoreCandidateEntry(
  entry: PreparedEntry,
  baseScore: number,
  minTier: number,
  ctx: QueryScoringContext,
): number {
  const tierAndOrder = computeTierAndOrderScore(
    entry,
    ctx.queryTokens,
    ctx.queryMeta,
    minTier,
  );
  const affinity = computeFieldAffinityBoost(entry, ctx.normQuery, ctx.queryTokens);
  const sourceBoost = computeSourceBoost(
    entry,
    ctx.normQuery,
    ctx.queryTokens.length,
  );
  const habitBoost = computeHabitBoost(entry.raw.id, ctx.options.habitSignals);

  return (
    tierAndOrder +
    baseScore +
    (entry.raw.priority ?? 0) +
    affinity -
    entry.nameLengthPenalty +
    sourceBoost +
    habitBoost
  );
}

export function queryFoodSearchIndex(
  index: FoodSearchIndex,
  rawQuery: string,
  options: SearchQueryOptions = {},
): SearchPaginatedResponse {
  const pagination = normalizePagination(options);
  const filter = createFilterConfig(options);
  const normQuery = normalizeSearchText(rawQuery);
  const favoriteContext = buildFavoriteRankingContext(index, options);
  if (!normQuery) {
    return browseEmptyQuery(index, pagination, filter, favoriteContext);
  }

  const queryTokens = dedupeTokens(tokenizeNormalized(normQuery));
  const queryMeta = buildQueryTokenMeta(queryTokens);
  const aggregation = aggregateCandidates(index, queryTokens, queryMeta);
  const ctx: QueryScoringContext = { normQuery, queryTokens, queryMeta, options };

  const scored: { entry: PreparedEntry; score: number }[] = [];
  for (const [entryIdx, baseScore] of aggregation.scoreByEntry.entries()) {
    const hits = aggregation.matchedTokenCount.get(entryIdx) ?? 0;
    if (hits < queryTokens.length) continue;

    const entry = index.entries[entryIdx];
    if (!matchesEntryFilters({ entry, filter })) continue;

    const minTier = aggregation.minTokenTierByEntry.get(entryIdx) ?? TIER_RANK.fuzzy;
    const relevanceScore = scoreCandidateEntry(entry, baseScore, minTier, ctx);
    const favoriteBoost = computeFavoriteBoost(
      entry,
      relevanceScore,
      favoriteContext,
    );
    scored.push({
      entry,
      score: relevanceScore + favoriteBoost,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.index - b.entry.index);
  return paginateResults(scored, pagination, (item) => ({
    ...item.entry.raw,
    score: item.score,
  }));
}
