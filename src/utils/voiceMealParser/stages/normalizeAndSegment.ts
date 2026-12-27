import { normalizeArabicText } from "../../foodSearchEngine";
import { escapeRegexLiteral } from "../locales/registry";
import type { VoiceParsedItem } from "../schemas/contracts";
import {
  DUAL_FORMS,
  MULTI_WORD_FILLERS,
  NEGATION_MARKERS,
  RANGE_CONNECTORS,
  SINGLE_WORD_FILLERS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
  WHOLE_NEGATION_PHRASES,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import {
  COMPOUND_FOOD_PROTECTED_PHRASES,
  CONJUNCTION_PUNCTUATION_REGEX,
  CONJUNCTION_WORDS_REGEX,
  DECIMAL_COMMA_REGEX,
  EASTERN_ARABIC_DIGIT_REGEX,
  EASTERN_ARABIC_DIGITS,
  NON_LETTER_OR_DIGIT_REGEX,
  STANDALONE_WAW_PREFIX_REGEX,
  STANDALONE_WAW_SPACE_REGEX,
  TATWEEL_REGEX,
  UNICODE_FRACTION_REGEX,
  UNICODE_FRACTIONS,
  WHITESPACE_RUN_REGEX,
} from "../tables/normalizationRules";

export const convertDigits = (text: string): string =>
  text
    .replace(TATWEEL_REGEX, "")
    .replace(
      EASTERN_ARABIC_DIGIT_REGEX,
      (ch) => EASTERN_ARABIC_DIGITS[ch] ?? ch,
    )
    .replace(UNICODE_FRACTION_REGEX, (ch) => UNICODE_FRACTIONS[ch] ?? ch)
    .replace(DECIMAL_COMMA_REGEX, "$1.$2");

const collapseElongatedChars = (text: string): string =>
  text.replace(/([\p{L}])\1{3,}/gu, "$1$1");

export const normalizeForMatch = (text: string): string =>
  normalizeArabicText(convertDigits(collapseElongatedChars(text)))
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/(\d)\s*([/-])\s*(\d)/g, "$1$2$3")
    .replace(NON_LETTER_OR_DIGIT_REGEX, " ")
    // Replace slashes/hyphens that are NOT between digits with spaces
    .replace(/(?<!\d)[/-]|[/-](?!\d)/g, " ")
    .replace(WHITESPACE_RUN_REGEX, " ")
    .trim();

export const normalizeIdentityKey = (item: VoiceParsedItem): string =>
  item.matched_meal_id ?? normalizeForMatch(item.raw_name);

const NORMALIZED_FILLER_REGEXES: readonly RegExp[] = MULTI_WORD_FILLERS.map(
  (phrase) => normalizeForMatch(phrase),
)
  .filter(Boolean)
  .sort((a, b) => b.length - a.length)
  .map((normPhrase) => new RegExp(`\\s${escapeRegexLiteral(normPhrase)}(?=\\s)`, "g"));

const WHOLE_NEGATION_NORMALIZED: ReadonlySet<string> = new Set(
  WHOLE_NEGATION_PHRASES.map((phrase) => normalizeForMatch(phrase)).filter(Boolean),
);

export const isWholeNegationTranscript = (text: string): boolean => {
  const norm = normalizeForMatch(text);
  if (!norm) return true;
  if (WHOLE_NEGATION_NORMALIZED.has(norm)) return true;
  for (const phrase of WHOLE_NEGATION_NORMALIZED) {
    if (phrase.length >= 6 && norm === phrase) return true;
  }
  return false;
};

const NEGATION_PATTERN_SOURCE = NEGATION_MARKERS.map((m) =>
  escapeRegexLiteral(normalizeForMatch(m)),
)
  .filter(Boolean)
  .join("|");

const NEGATION_SPLIT_REGEX = new RegExp(
  `(?:^|\\s)(${NEGATION_PATTERN_SOURCE})\\s+(.+)$`,
  "i",
);

const FRACTIONAL_EXCEPTION_TAIL_REGEX =
  /^(?:ربع|تلت|ثلث|نص|نصف|ثمن|شويه|شوية|شوي)(?:\s|$)/;

/**
 * Separates inline negation clauses like "coffee without sugar" or
 * "شاورما بدون مايونيز" so negated ingredients are never logged as consumed.
 */
export const extractNegationModifiers = (
  segment: string,
): { cleaned: string; excludedModifiers: string[] } => {
  const norm = normalizeForMatch(segment);
  if (!norm || !NEGATION_PATTERN_SOURCE) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const match = norm.match(NEGATION_SPLIT_REGEX);
  if (!match || match.index === undefined) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const marker = (match[1] ?? "").trim();
  const excludedRaw = (match[2] ?? "").trim();
  // Keep Arabic fractional subtraction ("تلاتة إلا ربع", "كوبين إلا تلت")
  if (marker === "الا" && FRACTIONAL_EXCEPTION_TAIL_REGEX.test(excludedRaw)) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const before = norm.slice(0, match.index).trim();
  // If the entire clause is only a negation (e.g. "ما أكلت شي"), drop it cleanly.
  if (!before) {
    return { cleaned: "", excludedModifiers: excludedRaw ? [excludedRaw] : [] };
  }
  const excludedModifiers = excludedRaw ? [excludedRaw] : [];
  return { cleaned: before, excludedModifiers };
};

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
  if (
    /^\d/.test(normRest) ||
    knownFirstTokens.has(normRest) ||
    normRest in WORD_QUANTITIES ||
    normRest in UNIT_KEYWORDS ||
    normRest in DUAL_FORMS
  ) {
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

const ARABIC_MIXED_FRACTION_TOKENS = new Set([
  "ونص",
  "ونصف",
  "وربع",
  "وتلت",
  "وثلث",
  "وتلات",
  "وثلاث",
]);

export const splitAttachedArabicWaw = (
  segment: string,
  knownFirstTokens: ReadonlySet<string>,
): string => {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return segment;

  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const normTok = normalizeForMatch(token);
    // Keep attached fraction suffixes like "كوبين ونص أرز", "كيلو وربع لحمة"
    // unless preceded by a food word and followed by a new unit (e.g. "تفاح ونص كيلو دجاج").
    if (i > 0 && ARABIC_MIXED_FRACTION_TOKENS.has(normTok)) {
      const prevNorm = normalizeForMatch(tokens[i - 1]);
      const nextNorm = i + 1 < tokens.length ? normalizeForMatch(tokens[i + 1]) : "";
      const prevIsFood =
        !(prevNorm in WORD_QUANTITIES) &&
        !(prevNorm in UNIT_KEYWORDS) &&
        !(prevNorm in DUAL_FORMS) &&
        !/^\d/.test(prevNorm);
      const nextIsUnit = nextNorm in UNIT_KEYWORDS || nextNorm in WORD_QUANTITIES;
      if (prevIsFood && nextIsUnit) {
        out.push("|", token.slice(1));
        continue;
      }
      out.push(token);
      continue;
    }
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

const MIXED_ENGLISH_AND_FRACTION_REGEX =
  /(\d+(?:\.\d+)?)\s+and\s+(a\s+)?(half|quarter|third|three\s+quarters?|two\s+thirds?)\b/gi;

const MIXED_ENGLISH_WORD_FRACTION_REGEX =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|a|an)\b\s+and\s+(a\s+)?(half|quarter|third|three\s+quarters?|two\s+thirds?)\b/gi;

const MIXED_ARABIC_WAW_FRACTION_REGEX =
  /(\d+(?:\.\d+)?|واحد|واحدة|واحده|اتنين|اثنين|اثنان|تنين|ثنتين|اثنتين|تلاتة|تلاته|ثلاثة|ثلاثه|تلات|ثلاث|اربعة|اربعه|اربع|خمسة|خمسه|خمس|ستة|سته|ست|سبعة|سبعه|سبع|تمنية|تمنيه|ثمانية|ثمانيه|ثماني|تسعة|تسعه|تسع|عشرة|عشره|عشر)\s+و\s+(نص|نصف|ربع|تلت|ثلث|تلات\s+ارباع|ثلاث\s+ارباع)/giu;

const TRAILING_ARABIC_FOOD_WAW_FRACTION_REGEX =
  /(\p{L}{2,})\s+و\s+(نص|نصف|ربع|تلت|ثلث)(?=\s*(?:$|[،,.]|\sو(?:\s|$)))/giu;

const RANGE_PRESERVE_REGEX =
  /(\d+(?:\.\d+)?)\s+(?:to|or|until|through|إلى|الى|أو|او|لحد)\s+(\d+(?:\.\d+)?)/gi;

const protectPhrases = (
  input: string,
): { text: string; restore: (s: string) => string } => {
  const replacements: [string, string][] = [];
  let text = input;

  // Protect mixed English fractions ("one and a half") from splitting on "and"
  text = text.replace(MIXED_ENGLISH_AND_FRACTION_REGEX, (match) => {
    const key = `__VP_FRAC_${replacements.length}__`;
    replacements.push([key, match]);
    return key;
  });
  text = text.replace(MIXED_ENGLISH_WORD_FRACTION_REGEX, (match) => {
    const key = `__VP_FRAC_${replacements.length}__`;
    replacements.push([key, match]);
    return key;
  });

  // Protect spaced Arabic mixed fractions ("خمسة و نص تفاحات") from splitting on "و"
  text = text.replace(MIXED_ARABIC_WAW_FRACTION_REGEX, (match) => {
    const key = `__VP_ARFRAC_${replacements.length}__`;
    replacements.push([key, match]);
    return key;
  });

  // Protect trailing Arabic food + و + fraction ("تفاحة و نص") when at end of clause
  text = text.replace(TRAILING_ARABIC_FOOD_WAW_FRACTION_REGEX, (match) => {
    const key = `__VP_ARFTR_${replacements.length}__`;
    replacements.push([key, match]);
    return key;
  });

  // Protect explicit numeric ranges ("150 to 200")
  text = text.replace(RANGE_PRESERVE_REGEX, (match) => {
    const key = `__VP_RNG_${replacements.length}__`;
    replacements.push([key, match]);
    return key;
  });

  // Protect compound dishes ("mac and cheese", "ورق عنب", etc.)
  for (const phrase of COMPOUND_FOOD_PROTECTED_PHRASES) {
    const re = new RegExp(escapeRegexLiteral(phrase), "gi");
    if (re.test(text)) {
      text = text.replace(re, (match) => {
        const key = `__VP_CMP_${replacements.length}__`;
        replacements.push([key, match]);
        return key;
      });
    }
  }

  return {
    text,
    restore: (s: string) => {
      let out = s;
      for (const [key, orig] of replacements) {
        out = out.split(key).join(orig);
      }
      return out;
    },
  };
};

export const splitByConjunctions = (
  text: string,
  knownFirstTokens: ReadonlySet<string>,
): string[] => {
  const converted = convertDigits(text);
  const { text: protectedText, restore } = protectPhrases(converted);

  const normalized = protectedText
    .replace(CONJUNCTION_PUNCTUATION_REGEX, " | ")
    .replace(CONJUNCTION_WORDS_REGEX, " | ")
    .replace(STANDALONE_WAW_PREFIX_REGEX, "$1 | ")
    .replace(STANDALONE_WAW_SPACE_REGEX, " | ");

  return normalized
    .split("|")
    .map((part) => restore(part.trim()))
    .flatMap((part) => splitAttachedArabicWaw(part.trim(), knownFirstTokens).split("|"))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

export type InlineSplitNumberCheck = (token: string) => boolean;

const MIXED_FRACTION_TAIL_WORDS = new Set([
  "half",
  "quarter",
  "quarters",
  "third",
  "thirds",
]);

const ARABIC_FRACTION_TAIL_WORDS = new Set([
  "نص",
  "نصف",
  "ربع",
  "تلت",
  "ثلث",
  "تلات",
  "ثلاث",
]);

const shouldSplitInlineAt = (
  tokens: readonly string[],
  index: number,
  cursor: number,
  isQtyOrCompact: InlineSplitNumberCheck,
  isNumeric: InlineSplitNumberCheck,
): boolean => {
  if (!isQtyOrCompact(tokens[index])) return false;

  const prev = tokens[index - 1];
  const curr = tokens[index];
  const next = tokens[index + 1];
  const prevIsNum = isNumeric(prev);
  const nextIsUnit = next in UNIT_KEYWORDS;
  const nextIsNum = isNumeric(next);

  // Don't split inside fractions like "1 1/2", ranges like "150 to 200g" / "2 الي 3",
  // Arabic fractional subtraction ("تلاته الا ربع"), spaced Arabic mixed fractions ("خمسة و نص"),
  // or mixed English fractions ("1 and a half")
  if (prevIsNum) return false;
  if (RANGE_CONNECTORS.has(prev) || prev === "الا") return false;
  if (prev === "و" && ARABIC_FRACTION_TAIL_WORDS.has(curr)) {
    return false;
  }
  if (prev === "and" && (curr === "a" || curr === "an" || MIXED_FRACTION_TAIL_WORDS.has(curr))) {
    return false;
  }
  if ((prev === "a" || prev === "an") && MIXED_FRACTION_TAIL_WORDS.has(curr)) {
    return false;
  }
  if (next && MIXED_FRACTION_TAIL_WORDS.has(next) && (curr === "a" || curr === "an" || curr === "three" || curr === "two")) {
    return false;
  }
  if (!nextIsUnit && !nextIsNum && prev in SIZE_MODIFIERS) {
    return true;
  }
  return !(prev in UNIT_KEYWORDS) && !nextIsUnit && !nextIsNum && index - cursor >= 2;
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
