export const EASTERN_ARABIC_DIGITS: Readonly<Record<string, string>> = {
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
  "٫": ".",
  "٬": "",
};

export const EASTERN_ARABIC_DIGIT_REGEX = /[٠-٩٫٬]/g;
export const NON_LETTER_OR_DIGIT_REGEX = /[^\p{L}\p{N}.\s]/gu;
export const WHITESPACE_RUN_REGEX = /\s+/g;

export const COMPACT_UNIT_REGEX =
  /^(\d+(?:\.\d+)?)\s*(g|gr|gram|grams|kg|غ|جم|جرام|غرام|كيلو)$/i;

export const UNSIGNED_DECIMAL_REGEX = /^\d+(?:\.\d+)?$/;

export const CONJUNCTION_PUNCTUATION_REGEX = /[،,;؛+]/g;
export const CONJUNCTION_WORDS_REGEX =
  /\s+(?:وكمان|وبعدين|ومع|ثم|مع|and\s+also|and|with|plus)\s+/gi;
export const STANDALONE_WAW_PREFIX_REGEX = /(^|\s)و(?=\s|\d)/g;
export const STANDALONE_WAW_SPACE_REGEX = /\s+و\s+/g;

export const CORRECTION_MARKER_REGEX =
  /(?:^|\s)(?:لا\s+خليها|خليها|لا\s+قصدي|لا\s+اقصد|قصدي|اقصد|بدلا\s+من|بدل|sorry\s+i\s+mean|no\s+make\s+it|i\s+mean|make\s+it|actually|instead)(?=\s|$)/gi;

export const LEVENSHTEIN_MAX_TOKEN_LENGTH = 64;
