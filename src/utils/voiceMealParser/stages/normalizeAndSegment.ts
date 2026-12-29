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
  replaceStandaloneWawSpaces,
  TATWEEL_REGEX,
  UNICODE_FRACTION_REGEX,
  UNICODE_FRACTIONS,
  WHITESPACE_RUN_REGEX,
} from "../tables/normalizationRules";

export const convertDigits = (...args: [text: string]): string => {
  const [text] = args;
  return text
    .replace(TATWEEL_REGEX, "")
    .replace(
      EASTERN_ARABIC_DIGIT_REGEX,
      (ch) => EASTERN_ARABIC_DIGITS[ch] ?? ch,
    )
    .replace(UNICODE_FRACTION_REGEX, (ch) => UNICODE_FRACTIONS[ch] ?? ch)
    .replace(DECIMAL_COMMA_REGEX, "$1.$2");
};

const collapseElongatedChars = ({ text }: { text: string }): string =>
  text.replace(/([\p{L}])\1{3,}/gu, "$1$1");

export const normalizeForMatch = (...args: [text: string]): string => {
  const [text] = args;
  return normalizeArabicText(
    convertDigits(collapseElongatedChars({ text })),
  )
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/(\d)\s*([/-])\s*(\d)/g, "$1$2$3")
    .replace(NON_LETTER_OR_DIGIT_REGEX, " ")
    // Replace slashes/hyphens that are NOT between digits with spaces
    .replace(/(?<!\d)[/-]|[/-](?!\d)/g, " ")
    .replace(WHITESPACE_RUN_REGEX, " ")
    .trim();
};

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

export const isWholeNegationTranscript = (...args: [text: string]): boolean => {
  const [text] = args;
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
const buildExcludedModifiers = ({
  excludedRaw,
}: {
  excludedRaw: string;
}): string[] => (excludedRaw ? [excludedRaw] : []);

const isFractionalSubtraction = ({
  marker,
  excludedRaw,
}: {
  marker: string;
  excludedRaw: string;
}): boolean => {
  if (marker !== "الا") return false;
  return FRACTIONAL_EXCEPTION_TAIL_REGEX.test(excludedRaw);
};

type ExtractNegationResult = { cleaned: string; excludedModifiers: string[] };

export const extractNegationModifiers = (
  ...args: [segment: string]
): ExtractNegationResult => {
  const [segment] = args;
  const norm = normalizeForMatch(segment);
  if (!norm) {
    return { cleaned: segment, excludedModifiers: [] };
  }
  if (!NEGATION_PATTERN_SOURCE) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const match = norm.match(NEGATION_SPLIT_REGEX);
  if (!match) {
    return { cleaned: segment, excludedModifiers: [] };
  }
  if (match.index === undefined) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const marker = (match[1] ?? "").trim();
  const excludedRaw = (match[2] ?? "").trim();
  // Keep Arabic fractional subtraction ("تلاتة إلا ربع", "كوبين إلا تلت")
  if (isFractionalSubtraction({ marker, excludedRaw })) {
    return { cleaned: segment, excludedModifiers: [] };
  }

  const before = norm.slice(0, match.index).trim();
  // If the entire clause is only a negation (e.g. "ما أكلت شي"), drop it cleanly.
  if (!before) {
    return {
      cleaned: "",
      excludedModifiers: buildExcludedModifiers({ excludedRaw }),
    };
  }
  return {
    cleaned: before,
    excludedModifiers: buildExcludedModifiers({ excludedRaw }),
  };
};

export const stripFillers = (...args: [segment: string]): string => {
  const [segment] = args;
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

const isKnownWawHeadToken = ({
  normRest,
  knownFirstTokens,
}: {
  normRest: string;
  knownFirstTokens: ReadonlySet<string>;
}): boolean => {
  if (/^\d/.test(normRest)) return true;
  if (knownFirstTokens.has(normRest)) return true;
  if (normRest in WORD_QUANTITIES) return true;
  if (normRest in UNIT_KEYWORDS) return true;
  return normRest in DUAL_FORMS;
};

const stripArabicAl = ({ normRest }: { normRest: string }): string => {
  if (!normRest.startsWith("ال")) return normRest;
  if (normRest.length < 4) return normRest;
  return normRest.slice(2);
};

const hasKnownFeminineBase = ({
  normRest,
  knownFirstTokens,
}: {
  normRest: string;
  knownFirstTokens: ReadonlySet<string>;
}): boolean => {
  if (!normRest.endsWith("ه")) {
    if (!normRest.endsWith("ة")) return false;
  }
  return knownFirstTokens.has(normRest.slice(0, -1));
};

const isKnownAttachedWawSuffix = ({
  normRest,
  knownFirstTokens,
}: {
  normRest: string;
  knownFirstTokens: ReadonlySet<string>;
}): boolean => {
  if (isKnownWawHeadToken({ normRest, knownFirstTokens })) return true;
  const withoutAl = stripArabicAl({ normRest });
  if (knownFirstTokens.has(withoutAl)) return true;
  return hasKnownFeminineBase({ normRest, knownFirstTokens });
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

const isFoodLikeToken = ({ norm }: { norm: string }): boolean => {
  if (norm in WORD_QUANTITIES) return false;
  if (norm in UNIT_KEYWORDS) return false;
  if (norm in DUAL_FORMS) return false;
  return !/^\d/.test(norm);
};

const isUnitOrQuantityToken = ({ norm }: { norm: string }): boolean => {
  if (norm in UNIT_KEYWORDS) return true;
  return norm in WORD_QUANTITIES;
};

const resolveMixedFractionToken = ({
  tokens,
  index,
  token,
  normTok,
}: {
  tokens: readonly string[];
  index: number;
  token: string;
  normTok: string;
}): string[] => {
  const prevNorm = normalizeForMatch(tokens[index - 1]);
  const nextToken = index + 1 < tokens.length ? tokens[index + 1] : "";
  const nextNorm = nextToken ? normalizeForMatch(nextToken) : "";
  const prevIsFood = isFoodLikeToken({ norm: prevNorm });
  const nextIsUnit = isUnitOrQuantityToken({ norm: nextNorm });
  if (prevIsFood && nextIsUnit) return ["|", token.slice(1)];
  if (ARABIC_MIXED_FRACTION_TOKENS.has(normTok)) return [token];
  return [token];
};

const isAttachedWawToken = ({
  index,
  token,
}: {
  index: number;
  token: string;
}): boolean => {
  if (index <= 0) return false;
  if (!token.startsWith("و")) return false;
  return token.length >= 3;
};

const resolveAttachedWawToken = ({
  tokens,
  index,
  token,
  knownFirstTokens,
}: {
  tokens: readonly string[];
  index: number;
  token: string;
  knownFirstTokens: ReadonlySet<string>;
}): string[] => {
  const normTok = normalizeForMatch(token);
  if (index > 0 && ARABIC_MIXED_FRACTION_TOKENS.has(normTok)) {
    return resolveMixedFractionToken({ tokens, index, token, normTok });
  }
  if (!isAttachedWawToken({ index, token })) return [token];
  const rest = token.slice(1);
  if (
    isKnownAttachedWawSuffix({
      normRest: normalizeForMatch(rest),
      knownFirstTokens,
    })
  ) {
    return ["|", rest];
  }
  return [token];
};

export const splitAttachedArabicWaw = (
  ...args: [segment: string, knownFirstTokens: ReadonlySet<string>]
): string => {
  const [segment, knownFirstTokens] = args;
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return segment;

  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    out.push(...resolveAttachedWawToken({ tokens, index: i, token, knownFirstTokens }));
  }
  return out.join(" ");
};
const MIXED_ENGLISH_AND_FRACTION_REGEX =
  /(\d{1,64}(?:\.\d{1,64})?)\s{1,32}and\s{1,32}(a\s{1,32})?(half|quarter|third|three\s{1,32}quarters?|two\s{1,32}thirds?)\b/gi;

const MIXED_ENGLISH_WORD_FRACTION_REGEX =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|a|an)\b\s+and\s+(a\s+)?(half|quarter|third|three\s+quarters?|two\s+thirds?)\b/gi;

const MIXED_ARABIC_WAW_FRACTION_REGEX =
  /(\d{1,64}(?:\.\d{1,64})?|واحد|واحدة|واحده|اتنين|اثنين|اثنان|تنين|ثنتين|اثنتين|تلاتة|تلاته|ثلاثة|ثلاثه|تلات|ثلاث|اربعة|اربعه|اربع|خمسة|خمسه|خمس|ستة|سته|ست|سبعة|سبعه|سبع|تمنية|تمنيه|ثمانية|ثمانيه|ثماني|تسعة|تسعه|تسع|عشرة|عشره|عشر)\s{1,32}و\s{1,32}(نص|نصف|ربع|تلت|ثلث|تلات\s{1,32}ارباع|ثلاث\s{1,32}ارباع)/giu;

const TRAILING_ARABIC_FOOD_WAW_FRACTION_REGEX =
  /(\p{L}{2,64})\s{1,32}و\s{1,32}(نص|نصف|ربع|تلت|ثلث)(?=\s{0,32}(?:$|[،,.]|\sو(?:\s|$)))/giu;

const RANGE_PRESERVE_REGEX =
  /(\d{1,64}(?:\.\d{1,64})?)\s{1,32}(?:to|or|until|through|إلى|الى|أو|او|لحد)\s{1,32}(\d{1,64}(?:\.\d{1,64})?)/gi;

const protectPhrases = ({
  input,
}: {
  input: string;
}): { text: string; restore: (s: string) => string } => {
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
  ...args: [text: string, knownFirstTokens: ReadonlySet<string>]
): string[] => {
  const [text, knownFirstTokens] = args;
  const converted = convertDigits(text);
  const { text: protectedText, restore } = protectPhrases({ input: converted });

  const normalized = replaceStandaloneWawSpaces(
    protectedText
      .replace(CONJUNCTION_PUNCTUATION_REGEX, " | ")
      .replace(CONJUNCTION_WORDS_REGEX, " | ")
      .replace(STANDALONE_WAW_PREFIX_REGEX, "$1 | "),
  );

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

const ENGLISH_ARTICLE_WORDS = new Set(["a", "an"]);
const ENGLISH_MIXED_FRACTION_HEADS = new Set(["a", "an", "three", "two"]);

const isMixedFractionBlockedContext = ({
  prev,
  curr,
  next,
}: {
  prev: string;
  curr: string;
  next: string;
}): boolean => {
  if (prev === "و") return ARABIC_FRACTION_TAIL_WORDS.has(curr);
  if (prev === "and") {
    if (ENGLISH_ARTICLE_WORDS.has(curr)) return true;
    return MIXED_FRACTION_TAIL_WORDS.has(curr);
  }
  if (ENGLISH_ARTICLE_WORDS.has(prev)) {
    return MIXED_FRACTION_TAIL_WORDS.has(curr);
  }
  if (!next) return false;
  if (!MIXED_FRACTION_TAIL_WORDS.has(next)) return false;
  return ENGLISH_MIXED_FRACTION_HEADS.has(curr);
};
const isInlineSplitBlocked = ({
  prev,
  curr,
  next,
  isNumeric,
}: {
  prev: string;
  curr: string;
  next: string;
  isNumeric: InlineSplitNumberCheck;
}): boolean => {
  if (isNumeric(prev)) return true;
  if (RANGE_CONNECTORS.has(prev)) return true;
  if (prev === "الا") return true;
  if (isMixedFractionBlockedContext({ prev, curr, next })) return true;
  return false;
};

const shouldSplitSizeModifier = ({
  prev,
  next,
  isNumeric,
}: {
  prev: string;
  next: string;
  isNumeric: InlineSplitNumberCheck;
}): boolean => {
  if (next in UNIT_KEYWORDS) return false;
  if (isNumeric(next)) return false;
  return prev in SIZE_MODIFIERS;
};

const shouldSplitInlineFallback = ({
  prev,
  next,
  index,
  cursor,
  isNumeric,
}: {
  prev: string;
  next: string;
  index: number;
  cursor: number;
  isNumeric: InlineSplitNumberCheck;
}): boolean => {
  if (shouldSplitSizeModifier({ prev, next, isNumeric })) return true;
  if (prev in UNIT_KEYWORDS) return false;
  if (next in UNIT_KEYWORDS) return false;
  if (isNumeric(next)) return false;
  return index - cursor >= 2;
};

const shouldSplitInlineAt = ({
  tokens,
  index,
  cursor,
  isQtyOrCompact,
  isNumeric,
}: {
  tokens: readonly string[];
  index: number;
  cursor: number;
  isQtyOrCompact: InlineSplitNumberCheck;
  isNumeric: InlineSplitNumberCheck;
}): boolean => {
  const curr = tokens[index];
  if (!isQtyOrCompact(curr)) return false;
  const prev = tokens[index - 1];
  const next = tokens[index + 1];
  if (isInlineSplitBlocked({ prev, curr, next, isNumeric })) return false;
  return shouldSplitInlineFallback({ prev, next, index, cursor, isNumeric });
};
export const splitInlineMultiFoodWithNumber = (
  ...args: [
    segment: string,
    isQtyOrCompact: InlineSplitNumberCheck,
    isNumeric: InlineSplitNumberCheck,
  ]
): { parts: string[]; wasAmbiguous: boolean } => {
  const [segment, isQtyOrCompact, isNumeric] = args;
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    return { parts: [segment], wasAmbiguous: false };
  }

  const parts: string[] = [];
  let cursor = 0;
  let wasAmbiguous = false;

  for (let i = 1; i < tokens.length - 1; i++) {
    if (
      shouldSplitInlineAt({
        tokens,
        index: i,
        cursor,
        isQtyOrCompact,
        isNumeric,
      })
    ) {
      parts.push(tokens.slice(cursor, i).join(" "));
      cursor = i;
      wasAmbiguous = true;
    }
  }

  parts.push(tokens.slice(cursor).join(" "));
  return { parts: parts.filter(Boolean), wasAmbiguous };
};
