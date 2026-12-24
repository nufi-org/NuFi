import { normalizeArabicText } from "../../foodSearchEngine";
import type { VoiceParsedItem } from "../schemas/contracts";
import {
  MULTI_WORD_FILLERS,
  SINGLE_WORD_FILLERS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
} from "../tables/lexicons";
import {
  CONJUNCTION_PUNCTUATION_REGEX,
  CONJUNCTION_WORDS_REGEX,
  EASTERN_ARABIC_DIGIT_REGEX,
  EASTERN_ARABIC_DIGITS,
  NON_LETTER_OR_DIGIT_REGEX,
  STANDALONE_WAW_PREFIX_REGEX,
  STANDALONE_WAW_SPACE_REGEX,
  WHITESPACE_RUN_REGEX,
} from "../tables/normalizationRules";

export const convertDigits = (text: string): string =>
  text.replace(
    EASTERN_ARABIC_DIGIT_REGEX,
    (ch) => EASTERN_ARABIC_DIGITS[ch] ?? ch,
  );

export const normalizeForMatch = (text: string): string =>
  normalizeArabicText(convertDigits(text))
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(NON_LETTER_OR_DIGIT_REGEX, " ")
    .replace(WHITESPACE_RUN_REGEX, " ")
    .trim();

export const normalizeIdentityKey = (item: VoiceParsedItem): string =>
  item.matched_meal_id ?? normalizeForMatch(item.raw_name);

const NORMALIZED_FILLER_REGEXES: readonly RegExp[] = MULTI_WORD_FILLERS.map(
  (phrase) => normalizeForMatch(phrase),
)
  .filter(Boolean)
  .map((normPhrase) => {
    const escaped = normPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\s${escaped}(?=\\s)`, "g");
  });

export const stripFillers = (segment: string): string => {
  let cleaned = ` ${normalizeForMatch(segment)} `;
  for (const fillerRegex of NORMALIZED_FILLER_REGEXES) {
    fillerRegex.lastIndex = 0;
    cleaned = cleaned.replace(fillerRegex, " ");
  }

  return cleaned
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !SINGLE_WORD_FILLERS.has(tok))
    .join(" ")
    .trim();
};

const isKnownAttachedWawSuffix = (
  normRest: string,
  knownFirstTokens: ReadonlySet<string>,
): boolean => {
  if (/^\d/.test(normRest) || knownFirstTokens.has(normRest)) {
    return true;
  }
  const withoutAl =
    normRest.startsWith("ال") && normRest.length >= 4
      ? normRest.slice(2)
      : normRest;
  if (knownFirstTokens.has(withoutAl)) {
    return true;
  }
  const hasFeminineEnding = normRest.endsWith("ه") || normRest.endsWith("ة");
  return hasFeminineEnding && knownFirstTokens.has(normRest.slice(0, -1));
};

export const splitAttachedArabicWaw = (
  segment: string,
  knownFirstTokens: ReadonlySet<string>,
): string => {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return segment;

  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (i > 0 && token.startsWith("و") && token.length >= 3) {
      const rest = token.slice(1);
      if (isKnownAttachedWawSuffix(normalizeForMatch(rest), knownFirstTokens)) {
        out.push("|", rest);
        continue;
      }
    }
    out.push(token);
  }
  return out.join(" ");
};

export const splitByConjunctions = (
  text: string,
  knownFirstTokens: ReadonlySet<string>,
): string[] => {
  // Preserve "ورق عنب", "وجبة", etc. Split standalone conjunctions and attached "و<food/qty>"
  const normalized = convertDigits(text)
    .replace(CONJUNCTION_PUNCTUATION_REGEX, " | ")
    .replace(CONJUNCTION_WORDS_REGEX, " | ")
    .replace(STANDALONE_WAW_PREFIX_REGEX, "$1 | ")
    .replace(STANDALONE_WAW_SPACE_REGEX, " | ");

  return normalized
    .split("|")
    .flatMap((part) => splitAttachedArabicWaw(part.trim(), knownFirstTokens).split("|"))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

export type InlineSplitNumberCheck = (token: string) => boolean;

const shouldSplitInlineAt = (
  tokens: readonly string[],
  index: number,
  cursor: number,
  isQtyOrCompact: InlineSplitNumberCheck,
  isNumeric: InlineSplitNumberCheck,
): boolean => {
  if (!isQtyOrCompact(tokens[index])) return false;

  const prev = tokens[index - 1];
  const next = tokens[index + 1];
  const prevIsNum = isNumeric(prev);
  const nextIsUnit = next in UNIT_KEYWORDS;
  const nextIsNum = isNumeric(next);

  if (!prevIsNum && !nextIsUnit && !nextIsNum && prev in SIZE_MODIFIERS) {
    return true;
  }
  return !prevIsNum && !(prev in UNIT_KEYWORDS) && !nextIsUnit && index - cursor >= 2;
};

export const splitInlineMultiFoodWithNumber = (
  segment: string,
  isQtyOrCompact: InlineSplitNumberCheck,
  isNumeric: InlineSplitNumberCheck,
): { parts: string[]; wasAmbiguous: boolean } => {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    return { parts: [segment], wasAmbiguous: false };
  }

  const parts: string[] = [];
  let cursor = 0;
  let wasAmbiguous = false;

  for (let i = 1; i < tokens.length - 1; i++) {
    if (shouldSplitInlineAt(tokens, i, cursor, isQtyOrCompact, isNumeric)) {
      parts.push(tokens.slice(cursor, i).join(" "));
      cursor = i;
      wasAmbiguous = true;
    }
  }

  parts.push(tokens.slice(cursor).join(" "));
  return { parts: parts.filter(Boolean), wasAmbiguous };
};
