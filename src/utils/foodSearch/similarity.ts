import {
  ARABIC_CHAR_RE,
  foldSimilarLetters,
  stripArabicDefiniteArticle,
  type QueryTokenMeta,
  type TokenMatchTier,
} from "./normalization";

const fillDamerauRow = (params: {
  rowIndex: number;
  aRowChar: string;
  aPrevChar: string;
  b: string;
  previousRow: number[];
  twoRowsBack: number[] | null;
  currentRow: number[];
}): number => {
  const { rowIndex, aRowChar, aPrevChar, b, previousRow, twoRowsBack, currentRow } = params;
  currentRow[0] = rowIndex;
  if (b.length === 0) return rowIndex;
  const firstCost = aRowChar === b[0] ? 0 : 1;
  const firstValue = Math.min(
    previousRow[1] + 1,
    rowIndex,
    previousRow[0] + firstCost,
  );
  currentRow[1] = firstValue;
  let rowMin = Math.min(rowIndex, firstValue);
  for (let column = 2; column <= b.length; column++) {
    const cost = aRowChar === b[column - 1] ? 0 : 1;
    const insertion = previousRow[column] + 1;
    const deletion = currentRow[column - 1] + 1;
    const substitution = previousRow[column - 1] + cost;
    let value = Math.min(insertion, deletion, substitution);
    if (twoRowsBack) {
      const canTranspose =
        aRowChar === b[column - 2] && aPrevChar === b[column - 1];
      if (canTranspose) {
        value = Math.min(value, twoRowsBack[column - 2] + 1);
      }
    }
    currentRow[column] = value;
    rowMin = Math.min(rowMin, value);
  }
  return rowMin;
};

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

  let twoRowsBack: number[] | null = null;
  let previousRow = Array.from({ length: lenB + 1 }, (_, index) => index);
  let currentRow = new Array<number>(lenB + 1);

  for (let row = 1; row <= lenA; row++) {
    const aRowChar = a[row - 1];
    const aPrevChar = row > 1 ? a[row - 2] : "";
    const rowMin = fillDamerauRow({
      rowIndex: row,
      aRowChar,
      aPrevChar,
      b,
      previousRow,
      twoRowsBack,
      currentRow,
    });
    if (rowMin > maxDistance) return maxDistance + 1;
    twoRowsBack = previousRow;
    previousRow = currentRow;
    currentRow = new Array<number>(lenB + 1);
  }
  return previousRow[lenB];
}

export function isOrderedSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true;
  if (needle.length > haystack.length) return false;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) {
      ni += 1;
    }
  }
  return ni === needle.length;
}

export function computeQueryMaxDistance(length: number): number {
  if (length <= 3) return 1;
  if (length <= 7) return 2;
  return 3;
}

export function isEnglishPluralPair(first: string, second: string): boolean {
  return first.length >= 3 && (second === `${first}s` || `${second}s` === first);
}

export interface TokenMatchContext {
  fieldTok: string;
  qTok: string;
  qStripped: string;
  qFolded: string;
  mode: TokenMatchTier;
  sameScriptArabic: boolean;
}

const matchesExactTokenRules = ({ fieldTok, qTok }: TokenMatchContext): boolean => {
  if (fieldTok === qTok) return true;
  return isEnglishPluralPair(qTok, fieldTok);
};

const matchesPrefixRules = (options: {
  ctx: TokenMatchContext;
  fieldStripped: string;
}): boolean => {
  const { ctx, fieldStripped } = options;
  if (fieldStripped === ctx.qStripped) return true;
  return ctx.qTok.length >= 2 && ctx.fieldTok.startsWith(ctx.qTok);
};

const matchesContainsRules = (options: {
  ctx: TokenMatchContext;
  fieldStripped: string;
}): boolean => {
  const { ctx, fieldStripped } = options;
  if (ctx.qTok.length >= 3 && ctx.fieldTok.includes(ctx.qTok)) return true;
  return foldSimilarLetters(fieldStripped) === ctx.qFolded;
};

const matchesFuzzyTokenRule = (options: {
  ctx: TokenMatchContext;
  fieldStripped: string;
}): boolean => {
  const { ctx, fieldStripped } = options;
  const fieldArabic = ARABIC_CHAR_RE.test(ctx.fieldTok);
  if (ctx.sameScriptArabic !== fieldArabic) return false;
  const maxDist = computeQueryMaxDistance(ctx.qStripped.length);
  return damerauLevenshtein(ctx.qStripped, fieldStripped, maxDist) <= maxDist;
};

export function tokenMatchesFieldToken(ctx: TokenMatchContext): boolean {
  if (matchesExactTokenRules(ctx)) return true;
  if (ctx.mode === "exact") return false;

  const fieldStripped = stripArabicDefiniteArticle(ctx.fieldTok);
  if (matchesPrefixRules({ ctx, fieldStripped })) return true;
  if (ctx.mode === "normalized") return false;

  if (matchesContainsRules({ ctx, fieldStripped })) return true;
  if (ctx.qStripped.length < 3) return false;
  return matchesFuzzyTokenRule({ ctx, fieldStripped });
}

export interface SequenceMatchOptions {
  fieldTokens: readonly string[];
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  ordered: boolean;
  matchesToken: (fieldTok: string, qTok: string, meta: QueryTokenMeta) => boolean;
}

export function matchTokensInSequence(options: SequenceMatchOptions): boolean {
  const { fieldTokens, queryTokens, queryMeta, ordered, matchesToken } = options;
  if (fieldTokens.length < queryTokens.length) return false;

  let cursor = 0;
  for (let qi = 0; qi < queryTokens.length; qi++) {
    const qTok = queryTokens[qi];
    const meta = queryMeta[qi];
    const startIdx = ordered ? cursor : 0;
    const matchIdx = findMatchingTokenIndex({
      tokens: fieldTokens,
      startIndex: startIdx,
      predicate: (ft) => matchesToken(ft, qTok, meta),
    });
    if (matchIdx < 0) return false;
    if (ordered) {
      cursor = matchIdx + 1;
    }
  }
  return true;
}

function findMatchingTokenIndex(params: {
  tokens: readonly string[];
  startIndex: number;
  predicate: (token: string) => boolean;
}): number {
  const { tokens, startIndex, predicate } = params;
  for (let i = startIndex; i < tokens.length; i++) {
    if (predicate(tokens[i])) return i;
  }
  return -1;
}

function matchWithTierMode(options: {
  fieldTokens: readonly string[];
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  mode: TokenMatchTier;
  ordered: boolean;
}): boolean {
  const { fieldTokens, queryTokens, queryMeta, mode, ordered } = options;
  return matchTokensInSequence({
    fieldTokens,
    queryTokens,
    queryMeta,
    ordered,
    matchesToken: (fieldTok, qTok, meta) =>
      tokenMatchesFieldToken({
        fieldTok,
        qTok,
        qStripped: meta.qStripped,
        qFolded: meta.qFolded,
        mode,
        sameScriptArabic: meta.isArabic,
      }),
  });
}

export interface TierMatchRequest {
  fieldTokens: readonly string[];
  queryTokens: readonly string[];
  queryMeta: readonly QueryTokenMeta[];
  mode: TokenMatchTier;
}

const createOrderedTokenMatcher = (options: { ordered: boolean }) => {
  const { ordered } = options;
  return (request: TierMatchRequest): boolean =>
    matchWithTierMode({ ...request, ordered });
};

export const doesTokensMatchInOrder = createOrderedTokenMatcher({
  ordered: true,
});

export const doesFieldContainAllTokens = createOrderedTokenMatcher({
  ordered: false,
});
