import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";

const DEFAULT_LEXICON = mergeVoiceLocalePacks();

export const EASTERN_ARABIC_DIGITS: Readonly<Record<string, string>> =
  DEFAULT_LEXICON.digitMap;

export const UNICODE_FRACTIONS: Readonly<Record<string, string>> = {
  "¼": " 0.25 ",
  "½": " 0.5 ",
  "¾": " 0.75 ",
  "⅓": " 0.33 ",
  "⅔": " 0.67 ",
  "⅛": " 0.125 ",
  "⅜": " 0.375 ",
  "⅝": " 0.625 ",
  "⅞": " 0.875 ",
};

export const UNICODE_FRACTION_REGEX = /[¼½¾⅓⅔⅛⅜⅝⅞]/g;
export const EASTERN_ARABIC_DIGIT_REGEX = /[٠-٩۰-۹٫٬]/g;
export const TATWEEL_REGEX = /ـ+/g;
export const DECIMAL_COMMA_REGEX = /(\d),(\d)/g;
export const NON_LETTER_OR_DIGIT_REGEX = /[^\p{L}\p{N}./\-\s]/gu;
export const WHITESPACE_RUN_REGEX = /\s+/g;

export const COMPACT_UNIT_REGEX =
  /^(\d+(?:\.\d+)?)\s*(g|gr|gm|gms|gram|grams|kg|kilo|ml|mls|cc|l|liter|liters|litre|litres|oz|ounce|ounces|lb|lbs|tbsp|tbs|tsp|cup|cups|pc|pcs|piece|pieces|slice|slices|scoop|scoops|can|cans|bottle|bottles|pack|packs|غ|ج|جم|جرام|غرام|كيلو|كجم|كغ|مل|ملل|مليلتر|ملليلتر|لتر|اونصة|اونصه|اوقية|وقية|رطل)$/i;

export const UNSIGNED_DECIMAL_REGEX = /^\d+(?:\.\d+)?$/;
export const SLASH_FRACTION_REGEX = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/;
export const COMPACT_RANGE_REGEX = /^(\d+(?:\.\d+)?)\s*[-–—~]\s*(\d+(?:\.\d+)?)$/;

export const CONJUNCTION_PUNCTUATION_REGEX = /[،,;؛+•\n—–]+|\.(?=\s|$)/g;

export const CONJUNCTION_WORDS_REGEX = new RegExp(
  `\\s+(?:${DEFAULT_LEXICON.conjunctionWords.map(escapeRegexLiteral).join("|")})\\s+`,
  "gi",
);

export const STANDALONE_WAW_PREFIX_REGEX = /(^|\s)و(?=\s|\d)/g;
const isWhitespace = (char: string): boolean => /\s/.test(char);

const scanWhitespaceEnd = (text: string, start: number): number => {
  let end = start;
  while (end < text.length && isWhitespace(text[end])) end += 1;
  return end;
};

const consumeWhitespaceRun = (
  text: string,
  start: number,
  chunks: string[],
): number => {
  const leadingEnd = scanWhitespaceEnd(text, start);
  if (text[leadingEnd] !== "و") {
    chunks.push(text.slice(start, leadingEnd));
    return leadingEnd;
  }
  const trailingEnd = scanWhitespaceEnd(text, leadingEnd + 1);
  if (trailingEnd === leadingEnd + 1) {
    chunks.push(text.slice(start, leadingEnd + 1));
    return leadingEnd + 1;
  }
  chunks.push(" | ");
  return trailingEnd;
};

export const replaceStandaloneWawSpaces = (text: string): string => {
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (isWhitespace(text[cursor])) {
      cursor = consumeWhitespaceRun(text, cursor, chunks);
    } else {
      chunks.push(text[cursor]);
      cursor += 1;
    }
  }
  return chunks.join("");
};

export const CORRECTION_MARKER_REGEX = new RegExp(
  `(?:^|\\s)(?:${DEFAULT_LEXICON.correctionMarkers.map(escapeRegexLiteral).join("|")})(?=\\s|$)`,
  "gi",
);

export const LEVENSHTEIN_MAX_TOKEN_LENGTH = 64;
export const MAX_TRANSCRIPT_CHARS = 2500;
export const MAX_PARSED_SEGMENTS = 40;

export const COMPOUND_FOOD_PROTECTED_PHRASES: readonly string[] = [
  "mac and cheese",
  "macaroni and cheese",
  "peanut butter and jelly",
  "pb and j",
  "fish and chips",
  "bread and butter",
  "chips and salsa",
  "chips and dip",
  "rice and beans",
  "salt and pepper",
  "cookies and cream",
  "sweet and sour",
  "oil and vinegar",
  "ورق عنب",
  "رز بلبن",
  "ارز بلبن",
  "سمك وبطاطس",
  "خبز وزبدة",
  "فول وفلافل",
  "بيض وطماطم",
  "شاي بحليب",
  "شاي بلبن",
];
