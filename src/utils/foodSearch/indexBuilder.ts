import { normalizeSearchText, prepareTokenMeta } from "./normalization";

export interface SearchableFoodInput {
  id: string;
  fdcId?: number;
  categoryId: number;
  name_en: string;
  name_ar: string;
  aliases: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  image?: string;
  priority?: number;
  source?: "foundation" | "sr_legacy" | "fndds" | "addon";
  itemType?: "food" | "drink";
}

export interface SearchFoodResult extends SearchableFoodInput {
  score: number;
}

export interface FoodSearchMetadata {
  rank?: number;
  score?: number;
  fromHistory?: boolean;
  historyTier?: 1 | 2 | 3;
  historyFrequency?: number;
}

export interface FoodHabitSignal {
  totalCount: number;
  withinTimeWindowCount: number;
  sameMealOrderCount: number;
  exactContextCount: number;
  lastLoggedAtMs?: number;
}

export interface FavoriteRankSignal {
  usageCount?: number;
  lastUsedAtMs?: number;
}

export interface SearchQueryOptions {
  language?: string;
  page?: number;
  pageSize?: number;
  offset?: number;
  categoryId?: number;
  excludedCategoryIds?: number[];
  excludedFoodIds?: string[] | Set<string>;
  filterPredicate?: (item: SearchableFoodInput) => boolean;
  habitSignals?: Map<string, FoodHabitSignal> | Record<string, FoodHabitSignal>;
  itemType?: "food" | "drink";
  favoriteKeys?: string[] | Set<string>;
  favoriteSignals?:
    | Map<string, FavoriteRankSignal>
    | Record<string, FavoriteRankSignal>;
}

export interface SearchPaginatedResponse {
  data: SearchFoodResult[];
  page: number;
  pageSize: number;
  total: number;
  hasNextPage: boolean;
}

export interface PreparedEntry {
  index: number;
  raw: SearchableFoodInput;
  normEn: string;
  normAr: string;
  normAliases: string[];
  tokensEn: string[];
  tokensAr: string[];
  tokensAliases: string[][];
  allTokens: Set<string>;
  nameLengthPenalty: number;
}

export interface VocabTokenMeta {
  token: string;
  folded: string;
  alStripped: string;
  isArabic: boolean;
}

export interface FoodSearchIndex {
  entries: PreparedEntry[];
  idToEntry: Map<string, PreparedEntry>;
  tokenList: string[];
  tokenMeta: VocabTokenMeta[];
  tokenToEntries: Map<string, number[]>;
  foldedToTokens: Map<string, string[]>;
  alStrippedToTokens: Map<string, string[]>;
}

function addTokenOccurrence(
  tokenToEntries: Map<string, number[]>,
  token: string,
  entryIdx: number,
): void {
  const list = tokenToEntries.get(token);
  if (!list) {
    tokenToEntries.set(token, [entryIdx]);
    return;
  }
  if (list[list.length - 1] !== entryIdx) {
    list.push(entryIdx);
  }
}

function pushToBucket(
  buckets: Map<string, string[]>,
  key: string,
  token: string,
): void {
  const existing = buckets.get(key);
  if (!existing) {
    buckets.set(key, [token]);
    return;
  }
  existing.push(token);
}

function extractFieldTokens(
  text: string,
  entryIdx: number,
  allTokens: Set<string>,
  tokenToEntries: Map<string, number[]>,
): string[] {
  if (!text) return [];
  const tokens: string[] = [];
  let start = 0;
  const len = text.length;

  for (let pos = 0; pos <= len; pos++) {
    if (pos !== len && text.charCodeAt(pos) !== 32) continue;
    if (pos > start) {
      const token = text.slice(start, pos);
      tokens.push(token);
      if (!allTokens.has(token)) {
        allTokens.add(token);
        addTokenOccurrence(tokenToEntries, token, entryIdx);
      }
    }
    start = pos + 1;
  }
  return tokens;
}

function prepareEntry(
  item: SearchableFoodInput,
  entryIdx: number,
  tokenToEntries: Map<string, number[]>,
): PreparedEntry {
  const normEn = normalizeSearchText(item.name_en);
  const normAr = normalizeSearchText(item.name_ar);
  const normAliases = (item.aliases ?? [])
    .map(normalizeSearchText)
    .filter(Boolean);

  const allTokens = new Set<string>();
  const tokensEn = extractFieldTokens(normEn, entryIdx, allTokens, tokenToEntries);
  const tokensAr = extractFieldTokens(normAr, entryIdx, allTokens, tokenToEntries);
  const tokensAliases = normAliases.map((alias) =>
    extractFieldTokens(alias, entryIdx, allTokens, tokenToEntries),
  );

  return {
    index: entryIdx,
    raw: item,
    normEn,
    normAr,
    normAliases,
    tokensEn,
    tokensAr,
    tokensAliases,
    allTokens,
    nameLengthPenalty: Math.min(normEn.length, 80) * 0.25,
  };
}

function buildVocabMaps(tokenToEntries: Map<string, number[]>): {
  tokenList: string[];
  tokenMeta: VocabTokenMeta[];
  foldedToTokens: Map<string, string[]>;
  alStrippedToTokens: Map<string, string[]>;
} {
  const tokenList: string[] = [];
  const tokenMeta: VocabTokenMeta[] = [];
  const foldedToTokens = new Map<string, string[]>();
  const alStrippedToTokens = new Map<string, string[]>();

  for (const token of tokenToEntries.keys()) {
    tokenList.push(token);
    const meta = prepareTokenMeta(token);
    tokenMeta.push({
      token: meta.token,
      folded: meta.folded,
      alStripped: meta.stripped,
      isArabic: meta.isArabic,
    });

    if (meta.folded) {
      pushToBucket(foldedToTokens, meta.folded, token);
    }
    if (meta.isArabic) {
      pushToBucket(alStrippedToTokens, meta.stripped, token);
    }
  }

  return { tokenList, tokenMeta, foldedToTokens, alStrippedToTokens };
}

export function buildFoodSearchIndex(
  items: SearchableFoodInput[],
): FoodSearchIndex {
  const entries: PreparedEntry[] = new Array<PreparedEntry>(items.length);
  const idToEntry = new Map<string, PreparedEntry>();
  const tokenToEntries = new Map<string, number[]>();

  for (let i = 0; i < items.length; i++) {
    const prepared = prepareEntry(items[i], i, tokenToEntries);
    entries[i] = prepared;
    if (!idToEntry.has(prepared.raw.id)) {
      idToEntry.set(prepared.raw.id, prepared);
    }
  }

  const vocab = buildVocabMaps(tokenToEntries);

  return {
    entries,
    idToEntry,
    tokenList: vocab.tokenList,
    tokenMeta: vocab.tokenMeta,
    tokenToEntries,
    foldedToTokens: vocab.foldedToTokens,
    alStrippedToTokens: vocab.alStrippedToTokens,
  };
}
