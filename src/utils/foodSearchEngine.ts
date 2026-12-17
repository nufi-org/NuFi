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
  source?: "foundation" | "sr_legacy" | "fndds";
}

export interface SearchFoodResult extends SearchableFoodInput {
  score: number;
}

export interface FoodHabitSignal {
  totalCount: number;
  withinTimeWindowCount: number;
  sameMealOrderCount: number;
  exactContextCount: number;
  lastLoggedAtMs?: number;
}

export interface SearchQueryOptions {
  language?: string;
  page?: number;
  pageSize?: number;
  categoryId?: number;
  excludedCategoryIds?: number[];
  habitSignals?: Map<string, FoodHabitSignal> | Record<string, FoodHabitSignal>;
}

export interface SearchPaginatedResponse {
  data: SearchFoodResult[];
  page: number;
  pageSize: number;
  total: number;
  hasNextPage: boolean;
}

interface PreparedEntry {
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

interface VocabTokenMeta {
  token: string;
  folded: string;
  alStripped: string;
  isArabic: boolean;
}

export interface FoodSearchIndex {
  entries: PreparedEntry[];
  tokenList: string[];
  tokenMeta: VocabTokenMeta[];
  tokenToEntries: Map<string, number[]>;
  foldedToTokens: Map<string, string[]>;
  alStrippedToTokens: Map<string, string[]>;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

/**
 * Normalizes Arabic letters:
 * - removes tashkeel / diacritics & tatweel
 * - unifies أ، إ، آ، ٱ -> ا
 * - unifies ة -> ه
 * - unifies ى، ئ -> ي
 * - unifies ؤ -> و
 */
export function normalizeArabicText(input: string): string {
  if (!input) return "";
  return input
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_MAP[d] ?? d);
}

/**
 * Strips optional Arabic definite article "ال" from tokens of length >= 4
 * so both definite and indefinite forms match seamlessly.
 */
export function stripArabicDefiniteArticle(token: string): string {
  if (
    token.length >= 4 &&
    token.startsWith("ال") &&
    ARABIC_CHAR_RE.test(token)
  ) {
    return token.slice(2);
  }
  return token;
}

/**
 * Bilingual search normalizer across Arabic and English.
 */
export function normalizeSearchText(input: string): string {
  if (!input) return "";
  const arabicNorm = normalizeArabicText(input);
  return arabicNorm
    .toLowerCase()
    .replace(/['’`".,;:!?()[\]{}\\/_\-\u060C\u061B\u061F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Folds phonetically/visually similar letters in Arabic and English
 * so common spelling variations match tolerance rules cleanly.
 */
export function foldSimilarLetters(normalizedToken: string): string {
  if (!normalizedToken) return "";
  // Collapse consecutive duplicate chars first (e.g. چييي -> جي, chikkken -> chiken)
  let s = normalizedToken.replace(/(.)\1+/g, "$1");

  // Arabic similar letter folding
  s = s
    .replace(/ط/g, "ت")
    .replace(/ص/g, "س")
    .replace(/[ذظ]/g, "ز")
    .replace(/ض/g, "د")
    .replace(/ق/g, "ك")
    .replace(/ح/g, "ه");

  // English similar phonetic folding
  if (/[a-z]/.test(s)) {
    s = s
      .replace(/ph/g, "f")
      .replace(/ck/g, "k")
      .replace(/qu/g, "kw")
      .replace(/c([eiy])/g, "s$1")
      .replace(/c/g, "k")
      .replace(/z/g, "s");
  }

  return s;
}

/**
 * Bounded Optimal String Alignment (Damerau-Levenshtein) with transposition support
 * and row-minimum early termination.
 */
export function damerauLevenshtein(
  a: string,
  b: string,
  maxDistance = 3,
): number {
  if (a === b) return 0;
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDistance) return maxDistance + 1;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const d: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0),
  );

  for (let i = 0; i <= lenA; i++) d[i][0] = i;
  for (let j = 0; j <= lenB; j++) d[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDistance + 1;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDistance) {
      return maxDistance + 1;
    }
  }

  return d[lenA][lenB];
}

function tokenizeNormalized(text: string): string[] {
  if (!text) return [];
  return text.split(" ").filter((t) => t.length > 0);
}

/**
 * Builds an inverted token & phonetic index for sub-10ms fault-tolerant offline search.
 */
export function buildFoodSearchIndex(
  items: SearchableFoodInput[],
): FoodSearchIndex {
  const entries: PreparedEntry[] = new Array(items.length);
  const tokenToEntries = new Map<string, number[]>();

  const addTokenOccurrence = (token: string, entryIdx: number) => {
    const list = tokenToEntries.get(token);
    if (!list) {
      tokenToEntries.set(token, [entryIdx]);
    } else if (list[list.length - 1] !== entryIdx) {
      list.push(entryIdx);
    }
  };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const normEn = normalizeSearchText(item.name_en);
    const normAr = normalizeSearchText(item.name_ar);
    const rawAliases = item.aliases;
    const normAliases: string[] = [];
    if (rawAliases && rawAliases.length > 0) {
      for (let a = 0; a < rawAliases.length; a++) {
        const na = normalizeSearchText(rawAliases[a]);
        if (na) normAliases.push(na);
      }
    }

    const allTokens = new Set<string>();
    const extractFieldTokens = (text: string): string[] => {
      if (!text) return [];
      const tokens: string[] = [];
      let start = 0;
      const len = text.length;
      for (let pos = 0; pos <= len; pos++) {
        if (pos === len || text.charCodeAt(pos) === 32) {
          if (pos > start) {
            const tok = text.slice(start, pos);
            tokens.push(tok);
            if (!allTokens.has(tok)) {
              allTokens.add(tok);
              addTokenOccurrence(tok, i);
            }
          }
          start = pos + 1;
        }
      }
      return tokens;
    };

    const tokensEn = extractFieldTokens(normEn);
    const tokensAr = extractFieldTokens(normAr);
    const tokensAliases: string[][] = [];
    for (let a = 0; a < normAliases.length; a++) {
      tokensAliases.push(extractFieldTokens(normAliases[a]));
    }

    entries[i] = {
      index: i,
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

  const tokenList: string[] = [];
  const tokenMeta: VocabTokenMeta[] = [];
  const foldedToTokens = new Map<string, string[]>();
  const alStrippedToTokens = new Map<string, string[]>();

  for (const token of tokenToEntries.keys()) {
    tokenList.push(token);
    const isArabic = ARABIC_CHAR_RE.test(token);
    const alStripped = isArabic ? stripArabicDefiniteArticle(token) : token;
    const folded = foldSimilarLetters(alStripped);

    tokenMeta.push({
      token,
      folded,
      alStripped,
      isArabic,
    });

    if (folded) {
      let bucket = foldedToTokens.get(folded);
      if (!bucket) {
        bucket = [token];
        foldedToTokens.set(folded, bucket);
      } else {
        bucket.push(token);
      }
    }

    if (isArabic) {
      let alBucket = alStrippedToTokens.get(alStripped);
      if (!alBucket) {
        alBucket = [token];
        alStrippedToTokens.set(alStripped, alBucket);
      } else {
        alBucket.push(token);
      }
    }
  }

  return {
    entries,
    tokenList,
    tokenMeta,
    tokenToEntries,
    foldedToTokens,
    alStrippedToTokens,
  };
}

type TokenMatchTier = "exact" | "normalized" | "fuzzy";

// Higher numeric rank = higher match quality
const TIER_RANK: Record<TokenMatchTier, number> = {
  fuzzy: 1,
  normalized: 2,
  exact: 3,
};

function tokenMatchesFieldToken(
  fieldTok: string,
  qTok: string,
  qStripped: string,
  mode: TokenMatchTier,
  qFolded: string,
  sameScriptArabic: boolean,
): boolean {
  if (fieldTok === qTok) return true;
  if (
    qTok.length >= 3 &&
    (fieldTok === `${qTok}s` || `${fieldTok}s` === qTok)
  ) {
    return true;
  }
  if (mode === "exact") return false;

  const fieldStripped = stripArabicDefiniteArticle(fieldTok);
  if (fieldStripped === qStripped) return true;
  if (qTok.length >= 2 && fieldTok.startsWith(qTok)) return true;
  if (mode === "normalized") return false;

  if (qTok.length >= 3 && fieldTok.includes(qTok)) return true;
  if (foldSimilarLetters(fieldStripped) === qFolded) return true;
  if (qStripped.length >= 3) {
    const fieldArabic = ARABIC_CHAR_RE.test(fieldTok);
    if (sameScriptArabic === fieldArabic) {
      const maxDist =
        qStripped.length <= 3 ? 1 : qStripped.length <= 7 ? 2 : 3;
      if (damerauLevenshtein(qStripped, fieldStripped, maxDist) <= maxDist) {
        return true;
      }
    }
  }
  return false;
}

function doesTokensMatchInOrder(
  fieldTokens: string[],
  queryTokens: string[],
  queryMeta: { qStripped: string; qFolded: string; isArabic: boolean }[],
  mode: TokenMatchTier,
): boolean {
  if (fieldTokens.length < queryTokens.length) return false;
  let fi = 0;
  for (let qi = 0; qi < queryTokens.length; qi++) {
    const qTok = queryTokens[qi];
    const { qStripped, qFolded, isArabic } = queryMeta[qi];
    let matched = false;
    while (fi < fieldTokens.length) {
      if (
        tokenMatchesFieldToken(
          fieldTokens[fi],
          qTok,
          qStripped,
          mode,
          qFolded,
          isArabic,
        )
      ) {
        matched = true;
        fi += 1;
        break;
      }
      fi += 1;
    }
    if (!matched) return false;
  }
  return true;
}

function doesFieldContainAllTokens(
  fieldTokens: string[],
  queryTokens: string[],
  queryMeta: { qStripped: string; qFolded: string; isArabic: boolean }[],
  mode: TokenMatchTier,
): boolean {
  if (fieldTokens.length < queryTokens.length) return false;
  for (let qi = 0; qi < queryTokens.length; qi++) {
    const qTok = queryTokens[qi];
    const { qStripped, qFolded, isArabic } = queryMeta[qi];
    let found = false;
    for (let fi = 0; fi < fieldTokens.length; fi++) {
      if (
        tokenMatchesFieldToken(
          fieldTokens[fi],
          qTok,
          qStripped,
          mode,
          qFolded,
          isArabic,
        )
      ) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

function computeHabitBoost(
  foodId: string,
  habitSignals?: Map<string, FoodHabitSignal> | Record<string, FoodHabitSignal>,
): number {
  if (!habitSignals) return 0;
  const habit =
    habitSignals instanceof Map
      ? habitSignals.get(foodId)
      : habitSignals[foodId];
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

/**
 * Searches the indexed catalog with:
 * - Multi-word strict AND matching (order-independent)
 * - Per-word normalization (case, diacritics, أ/إ/آ->ا, ة->ه, ى->ي, optional "ال", plural s)
 * - Phonetic & Damerau-Levenshtein typo tolerance
 * - Ranked by exact/same-order > any-order > normalized/fuzzy, boosted by user eating frequency & context
 */
export function queryFoodSearchIndex(
  index: FoodSearchIndex,
  rawQuery: string,
  options: SearchQueryOptions = {},
): SearchPaginatedResponse {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.max(1, Math.min(100, Math.floor(options.pageSize ?? 20)));
  const categoryFilter = options.categoryId;
  const excludedList = options.excludedCategoryIds;
  const excludedSet =
    excludedList && excludedList.length > 0 ? new Set(excludedList) : null;

  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) {
    const filtered =
      categoryFilter !== undefined || excludedSet !== null
        ? index.entries.filter((e) => {
            if (
              categoryFilter !== undefined &&
              e.raw.categoryId !== categoryFilter
            ) {
              return false;
            }
            if (excludedSet && excludedSet.has(e.raw.categoryId)) {
              return false;
            }
            return true;
          })
        : index.entries;
    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize).map((e) => ({
      ...e.raw,
      score: e.raw.priority ?? 0,
    }));
    return {
      data: slice,
      page,
      pageSize,
      total,
      hasNextPage: start + slice.length < total,
    };
  }

  const rawQueryTokens = tokenizeNormalized(normQuery);
  const queryTokens: string[] = [];
  const seenQueryTokens = new Set<string>();
  for (const token of rawQueryTokens) {
    if (!seenQueryTokens.has(token)) {
      seenQueryTokens.add(token);
      queryTokens.push(token);
    }
  }

  const totalQueryTokens = queryTokens.length;
  const scoreByEntry = new Map<number, number>();
  const matchedTokenCount = new Map<number, number>();
  const minTokenTierByEntry = new Map<number, number>();

  const queryMeta = queryTokens.map((qTok) => {
    const isArabic = ARABIC_CHAR_RE.test(qTok);
    const qStripped = isArabic ? stripArabicDefiniteArticle(qTok) : qTok;
    const qFolded = foldSimilarLetters(qStripped);
    return { qStripped, qFolded, isArabic };
  });

  for (let qi = 0; qi < totalQueryTokens; qi++) {
    const qTok = queryTokens[qi];
    const { qStripped, qFolded, isArabic: sameScriptArabic } = queryMeta[qi];

    const perTokenBestWeight = new Map<number, number>();
    const perTokenBestTier = new Map<number, number>();

    const markCandidate = (
      entryIdx: number,
      weight: number,
      tier: TokenMatchTier,
    ) => {
      const existingWeight = perTokenBestWeight.get(entryIdx);
      if (existingWeight === undefined || weight > existingWeight) {
        perTokenBestWeight.set(entryIdx, weight);
      }
      const tierNum = TIER_RANK[tier];
      const existingTier = perTokenBestTier.get(entryIdx);
      if (existingTier === undefined || tierNum > existingTier) {
        perTokenBestTier.set(entryIdx, tierNum);
      }
    };

    // 1. Exact inverted token match
    const exactEntries = index.tokenToEntries.get(qTok);
    if (exactEntries) {
      for (const idx of exactEntries) {
        markCandidate(idx, 120, "exact");
      }
    }

    // 1b. Simple English singular/plural match (e.g. "apple" <-> "apples")
    if (!sameScriptArabic && qTok.length >= 3) {
      const pluralCandidate = `${qTok}s`;
      const pluralEntries = index.tokenToEntries.get(pluralCandidate);
      if (pluralEntries) {
        for (const idx of pluralEntries) {
          markCandidate(idx, 115, "exact");
        }
      }
      if (qTok.endsWith("s") && qTok.length >= 4) {
        const singularEntries = index.tokenToEntries.get(qTok.slice(0, -1));
        if (singularEntries) {
          for (const idx of singularEntries) {
            markCandidate(idx, 115, "exact");
          }
        }
      }
    }

    // 1c. Optional Arabic "ال" normalized exact match (e.g. "الدجاج" <-> "دجاج")
    if (sameScriptArabic) {
      const alMatches = index.alStrippedToTokens.get(qStripped);
      if (alMatches) {
        for (const vocabToken of alMatches) {
          if (vocabToken === qTok) continue;
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) {
              markCandidate(idx, 110, "normalized");
            }
          }
        }
      }
    }

    // 2. Prefix / substring match across vocabulary tokens
    if (qTok.length >= 2) {
      for (let m = 0; m < index.tokenMeta.length; m++) {
        const meta = index.tokenMeta[m];
        const vocabToken = meta.token;
        if (vocabToken === qTok) continue;
        if (vocabToken.startsWith(qTok)) {
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) {
              markCandidate(idx, 90, "normalized");
            }
          }
        } else if (qTok.length >= 3 && vocabToken.includes(qTok)) {
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) {
              markCandidate(idx, 60, "fuzzy");
            }
          }
        }
      }
    }

    // 3. Phonetic / similar-letter folded match (e.g. تفاحه vs تفاحة, بتنجان vs باذنجان)
    const foldedMatches = index.foldedToTokens.get(qFolded);
    if (foldedMatches) {
      for (const vocabToken of foldedMatches) {
        if (vocabToken === qTok) continue;
        const entries = index.tokenToEntries.get(vocabToken);
        if (entries) {
          for (const idx of entries) {
            markCandidate(idx, 78, "fuzzy");
          }
        }
      }
    }

    // 4. Damerau-Levenshtein typo tolerance on vocabulary tokens (handles typos in AR & EN)
    const maxDist = qStripped.length <= 3 ? 1 : qStripped.length <= 7 ? 2 : 3;
    if (qStripped.length >= 3) {
      for (let m = 0; m < index.tokenMeta.length; m++) {
        const meta = index.tokenMeta[m];
        if (meta.token === qTok) continue;
        if (sameScriptArabic !== meta.isArabic) continue;

        const targetTok = meta.alStripped;
        if (Math.abs(targetTok.length - qStripped.length) > maxDist) continue;

        const dist = damerauLevenshtein(qStripped, targetTok, maxDist);
        if (dist <= maxDist) {
          const weight = Math.max(15, 70 - dist * 20);
          const entries = index.tokenToEntries.get(meta.token);
          if (entries) {
            for (const idx of entries) {
              markCandidate(idx, weight, "fuzzy");
            }
          }
        } else if (targetTok.length >= qStripped.length && qFolded.length >= 3) {
          const distFolded = damerauLevenshtein(qFolded, meta.folded, 1);
          if (distFolded <= 1) {
            const entries = index.tokenToEntries.get(meta.token);
            if (entries) {
              for (const idx of entries) {
                markCandidate(idx, 40, "fuzzy");
              }
            }
          }
        }
      }
    }

    for (const [entryIdx, weight] of perTokenBestWeight.entries()) {
      scoreByEntry.set(entryIdx, (scoreByEntry.get(entryIdx) ?? 0) + weight);
      matchedTokenCount.set(entryIdx, (matchedTokenCount.get(entryIdx) ?? 0) + 1);
      const tokenTier = perTokenBestTier.get(entryIdx) ?? TIER_RANK.fuzzy;
      const prevMinTier = minTokenTierByEntry.get(entryIdx);
      minTokenTierByEntry.set(
        entryIdx,
        prevMinTier === undefined ? tokenTier : Math.min(prevMinTier, tokenTier),
      );
    }
  }

  // Filter & rank surviving candidates
  const scored: { entry: PreparedEntry; score: number }[] = [];

  for (const [entryIdx, baseScore] of scoreByEntry.entries()) {
    const hits = matchedTokenCount.get(entryIdx) ?? 0;
    // Strict AND matching: multi-word queries require ALL words to match
    if (hits < totalQueryTokens) {
      continue;
    }

    const entry = index.entries[entryIdx];
    if (
      (categoryFilter !== undefined &&
        entry.raw.categoryId !== categoryFilter) ||
      (excludedSet && excludedSet.has(entry.raw.categoryId))
    ) {
      continue;
    }

    const minTier = minTokenTierByEntry.get(entryIdx) ?? TIER_RANK.fuzzy;

    // Evaluate primary match quality tier (same-order vs any-order vs normalized/fuzzy)
    let tierScore = 0;
    let sameOrderBonus = 0;

    if (totalQueryTokens === 1) {
      if (minTier === TIER_RANK.exact) {
        tierScore = 2000;
      } else if (minTier === TIER_RANK.normalized) {
        tierScore = 700;
      } else {
        tierScore = 0;
      }
    } else {
      const sameOrderExactPrimary =
        doesTokensMatchInOrder(entry.tokensEn, queryTokens, queryMeta, "exact") ||
        doesTokensMatchInOrder(entry.tokensAr, queryTokens, queryMeta, "exact");
      const sameOrderExactAlias =
        !sameOrderExactPrimary &&
        entry.tokensAliases.some((aToks) =>
          doesTokensMatchInOrder(aToks, queryTokens, queryMeta, "exact"),
        );

      if (minTier === TIER_RANK.exact && (sameOrderExactPrimary || sameOrderExactAlias)) {
        tierScore = 2000;
        sameOrderBonus = sameOrderExactPrimary ? 120 : 40;
      } else if (minTier === TIER_RANK.exact) {
        // All query words matched exactly, in any order
        tierScore = 1400;
      } else if (minTier === TIER_RANK.normalized) {
        tierScore = 700;
        const sameOrderNorm =
          doesTokensMatchInOrder(
            entry.tokensEn,
            queryTokens,
            queryMeta,
            "normalized",
          ) ||
          doesTokensMatchInOrder(
            entry.tokensAr,
            queryTokens,
            queryMeta,
            "normalized",
          );
        if (sameOrderNorm) {
          sameOrderBonus = 150;
        }
      } else {
        tierScore = 0;
        const sameOrderFuzzy =
          doesTokensMatchInOrder(entry.tokensEn, queryTokens, queryMeta, "fuzzy") ||
          doesTokensMatchInOrder(entry.tokensAr, queryTokens, queryMeta, "fuzzy");
        if (sameOrderFuzzy) {
          sameOrderBonus = 100;
        }
      }

      // Intra-tier bonus if all words live together in the same primary field
      const samePrimaryField =
        doesFieldContainAllTokens(
          entry.tokensEn,
          queryTokens,
          queryMeta,
          "fuzzy",
        ) ||
        doesFieldContainAllTokens(
          entry.tokensAr,
          queryTokens,
          queryMeta,
          "fuzzy",
        );
      if (samePrimaryField) {
        sameOrderBonus += 80;
      }
    }

    let finalScore =
      tierScore + sameOrderBonus + baseScore + (entry.raw.priority ?? 0);

    // Exact / prefix / substring boost on primary AR or EN name (vs aliases/categories)
    if (entry.normEn === normQuery || entry.normAr === normQuery) {
      finalScore += 500;
    } else if (
      entry.normEn.startsWith(normQuery) ||
      entry.normAr.startsWith(normQuery)
    ) {
      finalScore += 280;
    } else if (
      entry.normEn.includes(normQuery) ||
      entry.normAr.includes(normQuery)
    ) {
      finalScore += 160;
    } else if (entry.normAliases.some((a) => a === normQuery)) {
      finalScore += 220;
    } else if (entry.normAliases.some((a) => a.includes(normQuery))) {
      finalScore += 120;
    }

    // Prefer primary food head-word (first word)
    const firstWordEn = entry.tokensEn[0] ?? "";
    const firstWordAr = entry.tokensAr[0] ?? "";
    if (
      queryTokens.some(
        (q) =>
          firstWordEn === q ||
          firstWordAr === q ||
          firstWordEn.startsWith(q) ||
          firstWordAr.startsWith(q),
      )
    ) {
      finalScore += 90;
    }

    // Gentle conciseness preference so plain "Eggplant, raw" precedes complex derivatives
    finalScore -= entry.nameLengthPenalty;

    // Source & ingredient-vs-dish ranking:
    // Foundation > SR Legacy on raw/basic or single-ingredient queries,
    // while FNDDS composite dishes surface naturally on meal/dish queries.
    const isExactMatch =
      entry.normEn === normQuery || entry.normAr === normQuery;
    const isExactOrPrefix =
      isExactMatch ||
      entry.normEn.startsWith(normQuery) ||
      entry.normAr.startsWith(normQuery);
    const isRawFood = entry.allTokens.has("raw") || entry.allTokens.has("نيء");

    if (entry.raw.source === "foundation") {
      if (isExactOrPrefix && isRawFood) {
        finalScore += 24;
      } else if (isExactOrPrefix || isRawFood) {
        finalScore += 14;
      } else {
        finalScore += 6;
      }
    } else if (entry.raw.source === "sr_legacy") {
      if (isExactOrPrefix && isRawFood) {
        finalScore += 14;
      } else if (isRawFood || (totalQueryTokens === 1 && isExactOrPrefix)) {
        finalScore += 8;
      } else {
        finalScore += 2;
      }
    } else if (entry.raw.source === "fndds") {
      if (totalQueryTokens === 1 && !isExactMatch) {
        finalScore -= 6;
      }
    }

    // Contextual habit boost (frequency + ±3h local time window + current meal order)
    finalScore += computeHabitBoost(entry.raw.id, options.habitSignals);

    scored.push({ entry, score: finalScore });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.index - b.entry.index);

  const total = scored.length;
  const start = (page - 1) * pageSize;
  const data = scored.slice(start, start + pageSize).map((s) => ({
    ...s.entry.raw,
    score: s.score,
  }));

  return {
    data,
    page,
    pageSize,
    total,
    hasNextPage: start + data.length < total,
  };
}
