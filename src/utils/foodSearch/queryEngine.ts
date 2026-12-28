import { computeHabitBoost } from "./historyMatcher";
import type {
  FavoriteRankSignal,
  FoodSearchIndex,
  PreparedEntry,
  SearchFoodResult,
  SearchPaginatedResponse,
  SearchQueryOptions,
  SearchableFoodInput,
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

export const FAVORITE_RELEVANCE_FLOOR = 90;
export const FAVORITE_BOOST = {
  base: 55,
  usage: 30,
  recency: 25,
} as const;

export type SearchItemType = "food" | "drink";

export const inferSearchItemType = (
  item: Pick<SearchableFoodInput, "id" | "categoryId" | "itemType">,
): SearchItemType => {
  if (item.itemType === "drink" || item.itemType === "food") return item.itemType;
  if (item.id.startsWith("custom-drink-")) return "drink";
  if (item.id.startsWith("custom-meal-")) return "food";
  return item.categoryId === 14 ? "drink" : "food";
};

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

function matchesEntryFilters(entry: PreparedEntry, filter: FilterConfig): boolean {
  if (filter.excludedFoodIds?.has(entry.raw.id)) return false;
  if (
    filter.itemType !== undefined &&
    inferSearchItemType(entry.raw) !== filter.itemType
  ) {
    return false;
  }
  if (filter.categoryId !== undefined && entry.raw.categoryId !== filter.categoryId) {
    return false;
  }
  if (filter.excludedCategories?.has(entry.raw.categoryId)) return false;
  if (filter.filterPredicate && !filter.filterPredicate(entry.raw)) return false;
  return true;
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
    ? index.entries.filter((entry) => matchesEntryFilters(entry, filter))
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

function markTokenCandidate(
  tracker: CandidateTokenTracker,
  entryIdx: number,
  weight: number,
  tier: TokenMatchTier,
): void {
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

function markEntriesForVocabToken(
  index: FoodSearchIndex,
  tracker: CandidateTokenTracker,
  vocabToken: string,
  weight: number,
  tier: TokenMatchTier,
): void {
  const entries = index.tokenToEntries.get(vocabToken);
  if (!entries) return;
  for (const idx of entries) {
    markTokenCandidate(tracker, idx, weight, tier);
  }
}

function collectDirectCandidates(
  index: FoodSearchIndex,
  tracker: CandidateTokenTracker,
  qTok: string,
  meta: QueryTokenMeta,
): void {
  const w = SCORING_WEIGHTS.candidate;
  markEntriesForVocabToken(index, tracker, qTok, w.exact, "exact");

  if (!meta.isArabic && qTok.length >= 3) {
    markEntriesForVocabToken(index, tracker, `${qTok}s`, w.pluralSingular, "exact");
    if (qTok.endsWith("s") && qTok.length >= 4) {
      markEntriesForVocabToken(
        index,
        tracker,
        qTok.slice(0, -1),
        w.pluralSingular,
        "exact",
      );
    }
  }

  if (meta.isArabic) {
    const alMatches = index.alStrippedToTokens.get(meta.qStripped);
    if (alMatches) {
      for (const vocabToken of alMatches) {
        if (vocabToken === qTok) continue;
        markEntriesForVocabToken(index, tracker, vocabToken, w.alStripped, "normalized");
      }
    }
  }
}

function collectPatternAndPhoneticCandidates(
  index: FoodSearchIndex,
  tracker: CandidateTokenTracker,
  qTok: string,
  meta: QueryTokenMeta,
): void {
  const w = SCORING_WEIGHTS.candidate;

  if (qTok.length >= 2) {
    for (const vocabMeta of index.tokenMeta) {
      const vocabToken = vocabMeta.token;
      if (vocabToken === qTok) continue;
      if (vocabToken.startsWith(qTok)) {
        markEntriesForVocabToken(index, tracker, vocabToken, w.prefix, "normalized");
      } else if (qTok.length >= 3 && vocabToken.includes(qTok)) {
        markEntriesForVocabToken(index, tracker, vocabToken, w.substring, "fuzzy");
      }
    }
  }

  const foldedMatches = index.foldedToTokens.get(meta.qFolded);
  if (!foldedMatches) return;
  for (const vocabToken of foldedMatches) {
    if (vocabToken === qTok) continue;
    markEntriesForVocabToken(index, tracker, vocabToken, w.foldedExact, "fuzzy");
  }
}

function collectFuzzyDistanceCandidates(
  index: FoodSearchIndex,
  tracker: CandidateTokenTracker,
  qTok: string,
  meta: QueryTokenMeta,
): void {
  if (meta.qStripped.length < 3) return;
  const w = SCORING_WEIGHTS.candidate;
  const maxDist = computeQueryMaxDistance(meta.qStripped.length);

  for (const vocabMeta of index.tokenMeta) {
    if (vocabMeta.token === qTok) continue;
    if (meta.isArabic !== vocabMeta.isArabic) continue;

    const targetTok = vocabMeta.alStripped;
    if (Math.abs(targetTok.length - meta.qStripped.length) > maxDist) continue;

    const dist = damerauLevenshtein(meta.qStripped, targetTok, maxDist);
    if (dist <= maxDist) {
      const weight = Math.max(w.editFloor, w.editBase - dist * w.editPerDist);
      markEntriesForVocabToken(index, tracker, vocabMeta.token, weight, "fuzzy");
      continue;
    }

    const canCheckFolded =
      targetTok.length >= meta.qStripped.length && meta.qFolded.length >= 3;
    if (!canCheckFolded) continue;

    const distFolded = damerauLevenshtein(meta.qFolded, vocabMeta.folded, 1);
    if (distFolded <= 1) {
      markEntriesForVocabToken(index, tracker, vocabMeta.token, w.foldedEdit, "fuzzy");
    }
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

    collectDirectCandidates(index, tracker, qTok, meta);
    collectPatternAndPhoneticCandidates(index, tracker, qTok, meta);
    collectFuzzyDistanceCandidates(index, tracker, qTok, meta);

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
    doesTokensMatchInOrder(entry.tokensEn, queryTokens, queryMeta, mode) ||
    doesTokensMatchInOrder(entry.tokensAr, queryTokens, queryMeta, mode)
  );
}

function computeTierAndOrderScore(
  entry: PreparedEntry,
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  minTier: number,
): number {
  if (queryTokens.length === 1) {
    return computeSingleTokenTierScore(minTier);
  }

  const tw = SCORING_WEIGHTS.tier;
  const ob = SCORING_WEIGHTS.orderBonus;
  const samePrimaryField =
    doesFieldContainAllTokens(entry.tokensEn, queryTokens, queryMeta, "fuzzy") ||
    doesFieldContainAllTokens(entry.tokensAr, queryTokens, queryMeta, "fuzzy");
  const primaryFieldBonus = samePrimaryField ? ob.samePrimaryField : 0;

  if (minTier === TIER_RANK.exact) {
    const primaryExact = hasSameOrderInPrimaryFields(
      entry,
      queryTokens,
      queryMeta,
      "exact",
    );
    if (primaryExact) return tw.exactSameOrder + ob.exactPrimary + primaryFieldBonus;
    const aliasExact = entry.tokensAliases.some((aToks) =>
      doesTokensMatchInOrder(aToks, queryTokens, queryMeta, "exact"),
    );
    if (aliasExact) return tw.exactSameOrder + ob.exactAlias + primaryFieldBonus;
    return tw.exactAnyOrder + primaryFieldBonus;
  }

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
}

function computeFieldAffinityBoost(
  entry: PreparedEntry,
  normQuery: string,
  queryTokens: readonly string[],
): number {
  const w = SCORING_WEIGHTS.fieldAffinity;
  let boost = 0;

  if (entry.normEn === normQuery || entry.normAr === normQuery) {
    boost += w.primaryExact;
  } else if (entry.normEn.startsWith(normQuery) || entry.normAr.startsWith(normQuery)) {
    boost += w.primaryPrefix;
  } else if (entry.normEn.includes(normQuery) || entry.normAr.includes(normQuery)) {
    boost += w.primarySubstring;
  } else if (entry.normAliases.some((alias) => alias === normQuery)) {
    boost += w.aliasExact;
  } else if (entry.normAliases.some((alias) => alias.includes(normQuery))) {
    boost += w.aliasSubstring;
  }

  const firstWordEn = entry.tokensEn[0] ?? "";
  const firstWordAr = entry.tokensAr[0] ?? "";
  const matchesHeadWord = queryTokens.some(
    (q) =>
      firstWordEn === q ||
      firstWordAr === q ||
      firstWordEn.startsWith(q) ||
      firstWordAr.startsWith(q),
  );
  if (matchesHeadWord) {
    boost += w.headWord;
  }

  return boost;
}

function computeSourceBoost(
  entry: PreparedEntry,
  normQuery: string,
  totalQueryTokens: number,
): number {
  const source = entry.raw.source;
  if (!source) return 0;

  const w = SCORING_WEIGHTS.source;
  const isExactMatch = entry.normEn === normQuery || entry.normAr === normQuery;
  const isExactOrPrefix =
    isExactMatch ||
    entry.normEn.startsWith(normQuery) ||
    entry.normAr.startsWith(normQuery);
  const isRawFood = entry.allTokens.has("raw") || entry.allTokens.has("نيء");

  if (source === "foundation") {
    if (isExactOrPrefix && isRawFood) return w.foundationExactRaw;
    if (isExactOrPrefix || isRawFood) return w.foundationPartialOrRaw;
    return w.foundationOther;
  }

  if (source === "sr_legacy") {
    if (isExactOrPrefix && isRawFood) return w.srLegacyExactRaw;
    if (isRawFood || (totalQueryTokens === 1 && isExactOrPrefix)) {
      return w.srLegacyPartialOrRaw;
    }
    return w.srLegacyOther;
  }

  if (source === "addon") {
    if (isExactOrPrefix) return w.addonExact;
    return w.addonPartial;
  }

  return totalQueryTokens === 1 && !isExactMatch ? w.fnddsSingleNonExact : 0;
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

function buildFavoriteRankingContext(
  index: FoodSearchIndex,
  options: SearchQueryOptions,
): FavoriteRankingContext {
  const keys = resolveFavoriteKeySet(options.favoriteKeys);
  const maxUsageByType: Record<SearchItemType, number> = {
    food: 0,
    drink: 0,
  };
  const maxRecencyByType: Record<SearchItemType, number> = {
    food: 0,
    drink: 0,
  };
  if (keys) {
    for (const entry of index.entries) {
      const itemType = inferSearchItemType(entry.raw);
      if (options.itemType && itemType !== options.itemType) continue;
      const key = `${itemType}:${entry.raw.id}`;
      if (!keys.has(key)) continue;
      const signal = readFavoriteSignal(options.favoriteSignals, key);
      if (!signal) continue;
      const usage =
        typeof signal.usageCount === "number" &&
        Number.isFinite(signal.usageCount) &&
        signal.usageCount > 0
          ? signal.usageCount
          : 0;
      const recency =
        typeof signal.lastUsedAtMs === "number" &&
        Number.isFinite(signal.lastUsedAtMs) &&
        signal.lastUsedAtMs > 0
          ? signal.lastUsedAtMs
          : 0;
      if (usage > maxUsageByType[itemType]) maxUsageByType[itemType] = usage;
      if (recency > maxRecencyByType[itemType]) maxRecencyByType[itemType] = recency;
    }
  }
  return { keys, signals: options.favoriteSignals, maxUsageByType, maxRecencyByType };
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
  const signal = readFavoriteSignal(ctx.signals, key);
  const maxUsage = ctx.maxUsageByType[itemType];
  const maxRecency = ctx.maxRecencyByType[itemType];
  const usage =
    signal &&
    typeof signal.usageCount === "number" &&
    Number.isFinite(signal.usageCount) &&
    signal.usageCount > 0
      ? signal.usageCount
      : 0;
  const recency =
    signal &&
    typeof signal.lastUsedAtMs === "number" &&
    Number.isFinite(signal.lastUsedAtMs) &&
    signal.lastUsedAtMs > 0
      ? signal.lastUsedAtMs
      : 0;
  const usageRatio = maxUsage > 0 ? usage / maxUsage : 0;
  const recencyRatio = maxRecency > 0 ? recency / maxRecency : 0;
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
    if (!matchesEntryFilters(entry, filter)) continue;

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
