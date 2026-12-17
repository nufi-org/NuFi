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

export interface SearchQueryOptions {
  language?: string;
  page?: number;
  pageSize?: number;
  categoryId?: number;
  excludedCategoryIds?: number[];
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
  allTokens: Set<string>;
  nameLengthPenalty: number;
}

export interface FoodSearchIndex {
  entries: PreparedEntry[];
  tokenList: string[];
  tokenToEntries: Map<string, number[]>;
  foldedToTokens: Map<string, string[]>;
}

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
 * Bilingual search normalizer across Arabic and English.
 */
export function normalizeSearchText(input: string): string {
  if (!input) return "";
  const arabicNorm = normalizeArabicText(input);
  return arabicNorm
    .toLowerCase()
    .replace(/['’`".,;:!?()[\]{}\\/_-]+/g, " ")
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
    let list = tokenToEntries.get(token);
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
    const addTokensFrom = (text: string) => {
      if (!text) return;
      let start = 0;
      const len = text.length;
      for (let pos = 0; pos <= len; pos++) {
        if (pos === len || text.charCodeAt(pos) === 32) {
          if (pos > start) {
            const tok = text.slice(start, pos);
            if (!allTokens.has(tok)) {
              allTokens.add(tok);
              addTokenOccurrence(tok, i);
            }
          }
          start = pos + 1;
        }
      }
    };

    addTokensFrom(normEn);
    addTokensFrom(normAr);
    for (let a = 0; a < normAliases.length; a++) {
      addTokensFrom(normAliases[a]);
    }

    entries[i] = {
      index: i,
      raw: item,
      normEn,
      normAr,
      normAliases,
      allTokens,
      nameLengthPenalty: Math.min(normEn.length, 80) * 0.25,
    };
  }

  const tokenList: string[] = [];
  const foldedToTokens = new Map<string, string[]>();
  for (const token of tokenToEntries.keys()) {
    tokenList.push(token);
    const folded = foldSimilarLetters(token);
    if (folded) {
      let bucket = foldedToTokens.get(folded);
      if (!bucket) {
        bucket = [token];
        foldedToTokens.set(folded, bucket);
      } else {
        bucket.push(token);
      }
    }
  }

  return {
    entries,
    tokenList,
    tokenToEntries,
    foldedToTokens,
  };
}

/**
 * Searches the indexed catalog with Arabic letter normalization, colloquial alias matching,
 * similar-letter folding, and Damerau-Levenshtein typo tolerance.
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

  const queryTokens = tokenizeNormalized(normQuery);
  const scoreByEntry = new Map<number, number>();
  const matchedTokenCount = new Map<number, number>();

  const addScore = (entryIdx: number, delta: number, tokenHit = false) => {
    const prev = scoreByEntry.get(entryIdx) ?? 0;
    scoreByEntry.set(entryIdx, prev + delta);
    if (tokenHit) {
      matchedTokenCount.set(entryIdx, (matchedTokenCount.get(entryIdx) ?? 0) + 1);
    }
  };

  for (const qTok of queryTokens) {
    const perTokenBest = new Map<number, number>();
    const markCandidate = (entryIdx: number, weight: number) => {
      const existing = perTokenBest.get(entryIdx);
      if (existing === undefined || weight > existing) {
        perTokenBest.set(entryIdx, weight);
      }
    };

    // 1. Exact inverted token match
    const exactEntries = index.tokenToEntries.get(qTok);
    if (exactEntries) {
      for (const idx of exactEntries) {
        markCandidate(idx, 120);
      }
    }

    // 2. Prefix / substring match across vocabulary tokens
    if (qTok.length >= 2) {
      for (const vocabToken of index.tokenList) {
        if (vocabToken === qTok) continue;
        if (vocabToken.startsWith(qTok)) {
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) markCandidate(idx, 80);
          }
        } else if (qTok.length >= 3 && vocabToken.includes(qTok)) {
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) markCandidate(idx, 55);
          }
        }
      }
    }

    // 3. Phonetic / similar-letter folded match (e.g. تفاحه vs تفاحة, بتنجان vs باذنجان)
    const foldedQ = foldSimilarLetters(qTok);
    const foldedMatches = index.foldedToTokens.get(foldedQ);
    if (foldedMatches) {
      for (const vocabToken of foldedMatches) {
        const entries = index.tokenToEntries.get(vocabToken);
        if (entries) {
          for (const idx of entries) markCandidate(idx, 75);
        }
      }
    }

    // 4. Damerau-Levenshtein typo tolerance on vocabulary tokens (handles typos in AR & EN)
    const maxDist = qTok.length <= 3 ? 1 : qTok.length <= 7 ? 2 : 3;
    if (qTok.length >= 3) {
      const sameScriptArabic = /[\u0600-\u06FF]/.test(qTok);
      for (const vocabToken of index.tokenList) {
        if (vocabToken === qTok) continue;
        if (Math.abs(vocabToken.length - qTok.length) > maxDist) continue;
        // Skip comparing Arabic query token against English vocabulary and vice-versa
        const vocabIsArabic = /[\u0600-\u06FF]/.test(vocabToken);
        if (sameScriptArabic !== vocabIsArabic) continue;

        const dist = damerauLevenshtein(qTok, vocabToken, maxDist);
        if (dist <= maxDist) {
          const weight = Math.max(15, 65 - dist * 20);
          const entries = index.tokenToEntries.get(vocabToken);
          if (entries) {
            for (const idx of entries) markCandidate(idx, weight);
          }
        } else if (vocabToken.length >= qTok.length && foldedQ.length >= 3) {
          const distFolded = damerauLevenshtein(
            foldedQ,
            foldSimilarLetters(vocabToken),
            1,
          );
          if (distFolded <= 1) {
            const entries = index.tokenToEntries.get(vocabToken);
            if (entries) {
              for (const idx of entries) markCandidate(idx, 40);
            }
          }
        }
      }
    }

    for (const [entryIdx, weight] of perTokenBest.entries()) {
      addScore(entryIdx, weight, true);
    }
  }

  // Refine scores using full phrase & primary-name bonuses
  const scored: { entry: PreparedEntry; score: number }[] = [];
  const totalQueryTokens = queryTokens.length;

  for (const [entryIdx, baseScore] of scoreByEntry.entries()) {
    const entry = index.entries[entryIdx];
    if (
      (categoryFilter !== undefined &&
        entry.raw.categoryId !== categoryFilter) ||
      (excludedSet && excludedSet.has(entry.raw.categoryId))
    ) {
      continue;
    }

    let finalScore = baseScore + (entry.raw.priority ?? 0);
    const hits = matchedTokenCount.get(entryIdx) ?? 0;

    // Bonus for matching all query tokens
    if (hits === totalQueryTokens && totalQueryTokens > 1) {
      finalScore += 180;
    }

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

    // Prefer primary food head-word (first comma clause)
    const firstClauseEn = entry.normEn.split(" ")[0] ?? "";
    const firstClauseAr = entry.normAr.split(" ")[0] ?? "";
    if (
      queryTokens.some(
        (q) =>
          firstClauseEn === q ||
          firstClauseAr === q ||
          firstClauseEn.startsWith(q) ||
          firstClauseAr.startsWith(q),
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
      // On single-ingredient queries where the item isn't an exact match for the query,
      // nudge composite dishes slightly below plain raw/basic ingredients.
      if (totalQueryTokens === 1 && !isExactMatch) {
        finalScore -= 6;
      }
    }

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
