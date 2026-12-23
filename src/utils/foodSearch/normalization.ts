export type TokenMatchTier = "exact" | "normalized" | "fuzzy";

export const TIER_RANK: Readonly<Record<TokenMatchTier, number>> = {
  fuzzy: 1,
  normalized: 2,
  exact: 3,
};

export interface PreparedTokenMeta {
  token: string;
  stripped: string;
  folded: string;
  isArabic: boolean;
}

export interface QueryTokenMeta {
  qStripped: string;
  qFolded: string;
  isArabic: boolean;
}

export const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;
const LATIN_CHAR_RE = /[a-z]/;
const SEARCH_PUNCT_RE = /['’`".,;:!?()[\]{}\\/_\-\u060C\u061B\u061F]+/g;
const COLLAPSE_SPACE_RE = /\s+/g;
const CONSECUTIVE_DUP_RE = /(.)\1+/g;
const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ARABIC_INDIC_DIGIT_RE = /[٠-٩]/g;

const ARABIC_INDIC_MAP: Readonly<Record<string, string>> = {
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

interface ReplacementRule {
  pattern: RegExp;
  replacement: string;
}

const ARABIC_NORMALIZATION_RULES: readonly ReplacementRule[] = [
  { pattern: ARABIC_DIACRITICS_RE, replacement: "" },
  { pattern: /[أإآٱ]/g, replacement: "ا" },
  { pattern: /ة/g, replacement: "ه" },
  { pattern: /[ىئ]/g, replacement: "ي" },
  { pattern: /ؤ/g, replacement: "و" },
];

const ARABIC_FOLDING_RULES: readonly ReplacementRule[] = [
  { pattern: /ط/g, replacement: "ت" },
  { pattern: /ص/g, replacement: "س" },
  { pattern: /[ذظ]/g, replacement: "ز" },
  { pattern: /ض/g, replacement: "د" },
  { pattern: /ق/g, replacement: "ك" },
  { pattern: /ح/g, replacement: "ه" },
];

const ENGLISH_FOLDING_RULES: readonly ReplacementRule[] = [
  { pattern: /ph/g, replacement: "f" },
  { pattern: /ck/g, replacement: "k" },
  { pattern: /qu/g, replacement: "kw" },
  { pattern: /c([eiy])/g, replacement: "s$1" },
  { pattern: /c/g, replacement: "k" },
  { pattern: /z/g, replacement: "s" },
];

interface DefinitePrefixRule {
  prefix: string;
  minLength: number;
  matchesScript: (token: string) => boolean;
}

const DEFINITE_PREFIX_RULES: readonly DefinitePrefixRule[] = [
  {
    prefix: "ال",
    minLength: 4,
    matchesScript: (token) => ARABIC_CHAR_RE.test(token),
  },
];

function applyRules(input: string, rules: readonly ReplacementRule[]): string {
  let result = input;
  for (const rule of rules) {
    result = result.replace(rule.pattern, rule.replacement);
  }
  return result;
}

export function normalizeArabicText(input: string): string {
  if (!input) return "";
  return applyRules(input, ARABIC_NORMALIZATION_RULES).replace(
    ARABIC_INDIC_DIGIT_RE,
    (digit) => ARABIC_INDIC_MAP[digit] ?? digit,
  );
}

export function stripArabicDefiniteArticle(token: string): string {
  if (!token) return "";
  for (const rule of DEFINITE_PREFIX_RULES) {
    if (token.length < rule.minLength) continue;
    if (!token.startsWith(rule.prefix)) continue;
    if (!rule.matchesScript(token)) continue;
    return token.slice(rule.prefix.length);
  }
  return token;
}

export function normalizeSearchText(input: string): string {
  if (!input) return "";
  return normalizeArabicText(input)
    .toLowerCase()
    .replace(SEARCH_PUNCT_RE, " ")
    .replace(COLLAPSE_SPACE_RE, " ")
    .trim();
}

export function foldSimilarLetters(normalizedToken: string): string {
  if (!normalizedToken) return "";
  const collapsed = normalizedToken.replace(CONSECUTIVE_DUP_RE, "$1");
  const arabicFolded = applyRules(collapsed, ARABIC_FOLDING_RULES);
  if (!LATIN_CHAR_RE.test(arabicFolded)) {
    return arabicFolded;
  }
  return applyRules(arabicFolded, ENGLISH_FOLDING_RULES);
}

export function tokenizeNormalized(text: string): string[] {
  if (!text) return [];
  return text.split(" ").filter((token) => token.length > 0);
}

export function dedupeTokens(tokens: readonly string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    unique.push(token);
  }
  return unique;
}

export function prepareTokenMeta(token: string): PreparedTokenMeta {
  const isArabic = ARABIC_CHAR_RE.test(token);
  const stripped = isArabic ? stripArabicDefiniteArticle(token) : token;
  const folded = foldSimilarLetters(stripped);
  return { token, stripped, folded, isArabic };
}

export function buildQueryTokenMeta(queryTokens: readonly string[]): QueryTokenMeta[] {
  return queryTokens.map((qTok) => {
    const meta = prepareTokenMeta(qTok);
    return {
      qStripped: meta.stripped,
      qFolded: meta.folded,
      isArabic: meta.isArabic,
    };
  });
}
