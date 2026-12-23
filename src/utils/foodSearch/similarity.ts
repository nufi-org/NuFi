import {
  ARABIC_CHAR_RE,
  foldSimilarLetters,
  stripArabicDefiniteArticle,
  type QueryTokenMeta,
  type TokenMatchTier,
} from "./normalization";

function computeCellDistance(
  matrix: number[][],
  a: string,
  b: string,
  i: number,
  j: number,
): number {
  const cost = a[i - 1] === b[j - 1] ? 0 : 1;
  let distance = Math.min(
    matrix[i - 1][j] + 1,
    matrix[i][j - 1] + 1,
    matrix[i - 1][j - 1] + cost,
  );
  const canTranspose =
    i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
  if (canTranspose) {
    distance = Math.min(distance, matrix[i - 2][j - 2] + 1);
  }
  return distance;
}

function createDistanceMatrix(lenA: number, lenB: number): number[][] {
  const matrix: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0),
  );
  for (let i = 0; i <= lenA; i++) matrix[i][0] = i;
  for (let j = 0; j <= lenB; j++) matrix[0][j] = j;
  return matrix;
}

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

  const matrix = createDistanceMatrix(lenA, lenB);

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDistance + 1;
    for (let j = 1; j <= lenB; j++) {
      const value = computeCellDistance(matrix, a, b, i, j);
      matrix[i][j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
  }

  return matrix[lenA][lenB];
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

export function tokenMatchesFieldToken(ctx: TokenMatchContext): boolean {
  const { fieldTok, qTok, qStripped, qFolded, mode, sameScriptArabic } = ctx;

  if (fieldTok === qTok) return true;
  if (isEnglishPluralPair(qTok, fieldTok)) return true;
  if (mode === "exact") return false;

  const fieldStripped = stripArabicDefiniteArticle(fieldTok);
  if (fieldStripped === qStripped) return true;
  if (qTok.length >= 2 && fieldTok.startsWith(qTok)) return true;
  if (mode === "normalized") return false;

  if (qTok.length >= 3 && fieldTok.includes(qTok)) return true;
  if (foldSimilarLetters(fieldStripped) === qFolded) return true;
  if (qStripped.length < 3) return false;

  const fieldArabic = ARABIC_CHAR_RE.test(fieldTok);
  if (sameScriptArabic !== fieldArabic) return false;

  const maxDist = computeQueryMaxDistance(qStripped.length);
  return damerauLevenshtein(qStripped, fieldStripped, maxDist) <= maxDist;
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
    const matchIdx = findMatchingTokenIndex(fieldTokens, startIdx, (ft) =>
      matchesToken(ft, qTok, meta),
    );
    if (matchIdx < 0) return false;
    if (ordered) {
      cursor = matchIdx + 1;
    }
  }
  return true;
}

function findMatchingTokenIndex(
  tokens: readonly string[],
  startIdx: number,
  predicate: (token: string) => boolean,
): number {
  for (let i = startIdx; i < tokens.length; i++) {
    if (predicate(tokens[i])) return i;
  }
  return -1;
}

function matchWithTierMode(
  fieldTokens: readonly string[],
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  mode: TokenMatchTier,
  ordered: boolean,
): boolean {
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

export function doesTokensMatchInOrder(
  fieldTokens: readonly string[],
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  mode: TokenMatchTier,
): boolean {
  return matchWithTierMode(fieldTokens, queryTokens, queryMeta, mode, true);
}

export function doesFieldContainAllTokens(
  fieldTokens: readonly string[],
  queryTokens: readonly string[],
  queryMeta: readonly QueryTokenMeta[],
  mode: TokenMatchTier,
): boolean {
  return matchWithTierMode(fieldTokens, queryTokens, queryMeta, mode, false);
}
