import type { NutrientRule, NutritionRuleset } from "./rulesets/v1";

export interface NutrientMatch {
  nutrient: NutrientRule | null;
  ambiguous: boolean;
  candidates: string[];
}

export interface ParsedNumericToken {
  value: number | null;
  normalized: string;
  ambiguous: boolean;
}

interface FuzzyNutrientMatch {
  nutrient: NutrientRule;
  score: number;
  aliasLength: number;
}

const ARABIC_DIGITS: Record<string, string> = {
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

const DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
const DIRECTION_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export const normalizeLabelText = (value: string): string =>
  value
    .normalize("NFKC")
    .replace(DIRECTION_MARKS, "")
    .replace(DIACRITICS, "")
    .replace(/[٠-٩]/g, (digit) => ARABIC_DIGITS[digit] ?? digit)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

const levenshteinDistance = ({
  left,
  right,
}: {
  left: string;
  right: string;
}): number => {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] +
          (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
};

const similarity = ({
  left,
  right,
}: {
  left: string;
  right: string;
}): number => {
  const longest = Math.max(left.length, right.length);
  return longest === 0
    ? 1
    : 1 - levenshteinDistance({ left, right }) / longest;
};

interface AliasWindowScore {
  score: number;
  aliasLength: number;
}

const scoreAliasWindows = ({
  words,
  normalizedAlias,
}: {
  words: string[];
  normalizedAlias: string;
}): AliasWindowScore | null => {
  if (normalizedAlias.length < 4) return null;
  const aliasWords = normalizedAlias.split(" ");
  const windowCount = words.length - aliasWords.length + 1;
  if (windowCount <= 0) return null;
  let bestScore = -1;
  for (let index = 0; index < windowCount; index += 1) {
    const candidate = words.slice(index, index + aliasWords.length).join(" ");
    const score = similarity({ left: candidate, right: normalizedAlias });
    if (score > bestScore) bestScore = score;
  }
  return { score: bestScore, aliasLength: normalizedAlias.length };
};

const findBestAliasForNutrient = (
  nutrient: NutrientRule,
  words: string[],
): FuzzyNutrientMatch | null => {
  let best: FuzzyNutrientMatch | null = null;
  for (const alias of nutrient.aliases) {
    const normalizedAlias = normalizeLabelText(alias);
    const aliasScore = scoreAliasWindows({ words, normalizedAlias });
    if (!aliasScore) continue;
    if (!best || aliasScore.score > best.score) {
      best = { nutrient, ...aliasScore };
    }
  }
  return best;
};

const getFuzzyNutrientMatches = ({
  text,
  ruleset,
}: {
  text: string;
  ruleset: NutritionRuleset;
}): FuzzyNutrientMatch[] => {
  const words = text.split(" ").filter((word) => !/\d/.test(word));
  const matches: FuzzyNutrientMatch[] = [];
  for (const nutrient of ruleset.nutrients) {
    const best = findBestAliasForNutrient(nutrient, words);
    if (best) matches.push(best);
  }
  return matches.filter(({ score }) => score >= 0.78);
};

interface ExactNutrientMatch {
  nutrient: NutrientRule;
  alias: string;
}

const getExactNutrientMatches = ({
  text,
  ruleset,
}: {
  text: string;
  ruleset: NutritionRuleset;
}): ExactNutrientMatch[] =>
  ruleset.nutrients.flatMap((nutrient) =>
    nutrient.aliases
      .map(normalizeLabelText)
      .filter((alias) => ` ${text} `.includes(` ${alias} `))
      .map((alias) => ({ nutrient, alias })),
  );

const isCompetingAlias = ({
  match,
  winner,
  longestAliasLength,
}: {
  match: FuzzyNutrientMatch;
  winner: NutrientRule;
  longestAliasLength: number;
}): boolean => {
  if (match.nutrient.id === winner.id) return false;
  if (match.nutrient.collisionGroup !== winner.collisionGroup) return false;
  if (match.aliasLength <= longestAliasLength) return false;
  return match.score >= 0.78;
};

interface FindCompetingAliasParams {
  text: string;
  ruleset: NutritionRuleset;
  exactMatches: ExactNutrientMatch[];
  winner: NutrientRule;
  longestAliasLength: number;
}

const findCompetingAliasId = ({
  text,
  ruleset,
  exactMatches,
  winner,
  longestAliasLength,
}: FindCompetingAliasParams): string | null => {
  const competingAlias = getFuzzyNutrientMatches({ text, ruleset })
    .filter((match) =>
      isCompetingAlias({ match, winner, longestAliasLength }),
    )
    .sort((left, right) => right.score - left.score)[0];
  if (!competingAlias) return null;
  if (1 - competingAlias.score >= 0.12) return null;
  const hasCollisionPeer = exactMatches.some(
    ({ nutrient }) => nutrient.collisionGroup === winner.collisionGroup,
  );
  if (!hasCollisionPeer) return null;
  return competingAlias.nutrient.id;
};

const resolveExactMatch = ({
  text,
  ruleset,
  exactMatches,
}: {
  text: string;
  ruleset: NutritionRuleset;
  exactMatches: ExactNutrientMatch[];
}): NutrientMatch => {
  const longestAliasLength = Math.max(
    ...exactMatches.map((match) => match.alias.length),
  );
  const winners = exactMatches.filter(
    (match) => match.alias.length === longestAliasLength,
  );
  const distinctWinners = [...new Set(winners.map(({ nutrient }) => nutrient))];
  if (distinctWinners.length !== 1) {
    return {
      nutrient: null,
      ambiguous: true,
      candidates: distinctWinners.map(({ id }) => id),
    };
  }
  const winner = distinctWinners[0];
  const competingId = findCompetingAliasId({
    text,
    ruleset,
    exactMatches,
    winner,
    longestAliasLength,
  });
  if (competingId) {
    return {
      nutrient: null,
      ambiguous: true,
      candidates: [winner.id, competingId],
    };
  }
  return { nutrient: winner, ambiguous: false, candidates: [] };
};

const isFuzzyAmbiguous = (
  best: FuzzyNutrientMatch,
  second: FuzzyNutrientMatch | undefined,
): boolean => {
  if (!second) return false;
  const scoreDifference = best.score - second.score;
  const sameCollisionGroup =
    best.nutrient.collisionGroup === second.nutrient.collisionGroup;
  if (sameCollisionGroup && scoreDifference < 0.12) return true;
  return scoreDifference < 0.06;
};

const resolveFuzzyMatch = ({
  text,
  ruleset,
}: {
  text: string;
  ruleset: NutritionRuleset;
}): NutrientMatch => {
  const [best, second] = getFuzzyNutrientMatches({ text, ruleset }).sort(
    (left, right) => right.score - left.score,
  );
  if (!best) return { nutrient: null, ambiguous: false, candidates: [] };
  if (text.length < 5) return { nutrient: null, ambiguous: false, candidates: [] };
  if (isFuzzyAmbiguous(best, second)) {
    const candidateIds = [best.nutrient.id, second?.nutrient.id];
    return {
      nutrient: null,
      ambiguous: true,
      candidates: [...new Set(candidateIds.filter((id): id is string => Boolean(id)))],
    };
  }
  return { nutrient: best.nutrient, ambiguous: false, candidates: [] };
};

export const matchNutrient = (
  rawText: string,
  ruleset: NutritionRuleset,
): NutrientMatch => {
  const text = normalizeLabelText(rawText);
  const exactMatches = getExactNutrientMatches({ text, ruleset });
  if (exactMatches.length > 0) {
    return resolveExactMatch({ text, ruleset, exactMatches });
  }
  return resolveFuzzyMatch({ text, ruleset });
};

const OCR_DIGIT_CONFUSIONS: Record<string, string> = {
  O: "0",
  o: "0",
  S: "5",
  s: "5",
  I: "1",
  l: "1",
};

const normalizeNumericCharacters = ({ token }: { token: string }): string =>
  token
    .replace(/[٠-٩]/g, (digit) => ARABIC_DIGITS[digit] ?? digit)
    .replace(/[OSsoIl]/g, (character) => OCR_DIGIT_CONFUSIONS[character] ?? character)
    .replace(/[٫٬]/g, (separator) => (separator === "٫" ? "." : ","))
    .replace(/٪/g, "%")
    .replace(/\s/g, "");

const DECIMAL_COMMA_LOCALES = ["de", "es", "it", "fr"];

const resolveDecimalSeparator = ({ locale }: { locale: string }): string => {
  const normalizedLocale = locale.toLowerCase();
  return DECIMAL_COMMA_LOCALES.some((prefix) =>
    normalizedLocale.startsWith(prefix),
  )
    ? ","
    : ".";
};

const canonicalizeTwoSeparators = ({
  value,
  separators,
}: {
  value: string;
  separators: number[];
}): string => {
  const lastSeparator = Math.max(...separators);
  return [...value]
    .map((character, index) => {
      if (character === "," || character === ".") {
        return index === lastSeparator ? "." : "";
      }
      return character;
    })
    .join("");
};

const hasValidThousandsGroups = (parts: string[]): boolean => {
  if (parts.length <= 1) return false;
  if (parts[0].length > 3) return false;
  if (parts[0].length <= 0) return false;
  return parts.slice(1).every((part) => part.length === 3);
};

const joinDecimalParts = (parts: string[]): string =>
  `${parts[0]}.${parts[1]}`;

const hasShortDecimalPart = ({
  decimalDigits,
}: {
  decimalDigits: number;
}): boolean => decimalDigits > 0 && decimalDigits < 3;

const resolveDecimalParts = ({
  parts,
  isDecimalLocaleSeparator,
}: {
  parts: string[];
  isDecimalLocaleSeparator: boolean;
}): string | null => {
  if (parts.length !== 2) return null;
  const decimalDigits = parts.at(-1)?.length ?? 0;
  if (hasShortDecimalPart({ decimalDigits })) {
    return isDecimalLocaleSeparator ? joinDecimalParts(parts) : null;
  }
  if (isDecimalLocaleSeparator && decimalDigits === 3) {
    return joinDecimalParts(parts);
  }
  return null;
};

const resolveSingleSeparatorCanonical = ({
  value,
  separator,
  decimalSeparator,
}: {
  value: string;
  separator: string;
  decimalSeparator: string;
}): string | null => {
  const parts = value.split(separator);
  const isDecimalLocaleSeparator = separator === decimalSeparator;
  if (hasValidThousandsGroups(parts) && !isDecimalLocaleSeparator) {
    return parts.join("");
  }
  return resolveDecimalParts({ parts, isDecimalLocaleSeparator });
};

export const normalizeNumericToken = (
  rawToken: string,
  locale: string,
): ParsedNumericToken => {
  const normalized = normalizeNumericCharacters({ token: rawToken });
  const withoutPercent = normalized.replace(/%$/, "");
  if (!/^[+-]?\d[\d.,]*$/.test(withoutPercent)) {
    return { value: null, normalized, ambiguous: true };
  }
  const decimalSeparator = resolveDecimalSeparator({ locale });
  const separators = [...withoutPercent.matchAll(/[.,]/g)].map(
    (match) => match.index,
  );
  if (separators.length === 0) {
    const value = Number(withoutPercent);
    return {
      value: Number.isFinite(value) ? value : null,
      normalized,
      ambiguous: false,
    };
  }
  const uniqueSeparators = new Set(
    [...withoutPercent].filter((char) => ".,".includes(char)),
  );
  const canonical =
    uniqueSeparators.size === 2
      ? canonicalizeTwoSeparators({
          value: withoutPercent,
          separators,
        })
      : resolveSingleSeparatorCanonical({
          value: withoutPercent,
          separator: [...uniqueSeparators][0],
          decimalSeparator,
        });
  if (canonical === null) {
    return { value: null, normalized, ambiguous: true };
  }
  const value = Number(canonical);
  return {
    value: Number.isFinite(value) ? value : null,
    normalized,
    ambiguous: !Number.isFinite(value),
  };
};

export const normalizeUnit = (
  rawUnit: string,
  ruleset: NutritionRuleset,
): string | null => ruleset.units[normalizeLabelText(rawUnit).replace(/\s/g, "")] ?? null;
