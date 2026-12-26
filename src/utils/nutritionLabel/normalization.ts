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

const levenshteinDistance = (left: string, right: string): number => {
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

const similarity = (left: string, right: string): number => {
  const longest = Math.max(left.length, right.length);
  return longest === 0 ? 1 : 1 - levenshteinDistance(left, right) / longest;
};

const getFuzzyNutrientMatches = (
  text: string,
  ruleset: NutritionRuleset,
): { nutrient: NutrientRule; score: number; aliasLength: number }[] => {
  const words = text.split(" ").filter((word) => !/\d/.test(word));
  const bestByNutrient = new Map<
    string,
    { nutrient: NutrientRule; score: number; aliasLength: number }
  >();
  for (const nutrient of ruleset.nutrients) {
    for (const alias of nutrient.aliases) {
      const aliasWords = normalizeLabelText(alias).split(" ");
      if (aliasWords.join("").length < 4) continue;
      for (let index = 0; index <= words.length - aliasWords.length; index += 1) {
        const candidate = words.slice(index, index + aliasWords.length).join(" ");
        const score = similarity(candidate, aliasWords.join(" "));
        const previous = bestByNutrient.get(nutrient.id);
        if (!previous || score > previous.score) {
          bestByNutrient.set(nutrient.id, {
            nutrient,
            score,
            aliasLength: aliasWords.join(" ").length,
          });
        }
      }
    }
  }
  return [...bestByNutrient.values()].filter(({ score }) => score >= 0.78);
};

export const matchNutrient = (
  rawText: string,
  ruleset: NutritionRuleset,
): NutrientMatch => {
  const text = normalizeLabelText(rawText);
  const exactMatches = ruleset.nutrients.flatMap((nutrient) =>
    nutrient.aliases
      .map(normalizeLabelText)
      .filter((alias) => ` ${text} `.includes(` ${alias} `))
      .map((alias) => ({ nutrient, alias })),
  );
  if (exactMatches.length > 0) {
    const longestAliasLength = Math.max(
      ...exactMatches.map((match) => match.alias.length),
    );
    const winners = exactMatches.filter(
      (match) => match.alias.length === longestAliasLength,
    );
    const distinctWinners = [...new Set(winners.map(({ nutrient }) => nutrient))];
    if (distinctWinners.length === 1) {
      const winner = distinctWinners[0];
      const competingAlias = getFuzzyNutrientMatches(text, ruleset)
        .filter(
          ({ nutrient, score, aliasLength }) =>
            nutrient.id !== winner.id &&
            nutrient.collisionGroup === winner.collisionGroup &&
            aliasLength > longestAliasLength &&
            score >= 0.78,
        )
        .sort((left, right) => right.score - left.score)[0];
      if (
        competingAlias &&
        1 - competingAlias.score < 0.12 &&
        exactMatches.some(
          ({ nutrient }) => nutrient.collisionGroup === winner.collisionGroup,
        )
      ) {
        return {
          nutrient: null,
          ambiguous: true,
          candidates: [winner.id, competingAlias.nutrient.id],
        };
      }
      return { nutrient: winner, ambiguous: false, candidates: [] };
    }
    return {
      nutrient: null,
      ambiguous: true,
      candidates: distinctWinners.map(({ id }) => id),
    };
  }

  const scores = getFuzzyNutrientMatches(text, ruleset).sort(
    (left, right) => right.score - left.score,
  );
  const [best, second] = scores;
  if (!best || text.length < 5) {
    return { nutrient: null, ambiguous: false, candidates: [] };
  }
  if (
    second &&
    best.nutrient.collisionGroup === second.nutrient.collisionGroup &&
    best.score - second.score < 0.12
  ) {
    return {
      nutrient: null,
      ambiguous: true,
      candidates: [...new Set([best.nutrient.id, second.nutrient.id])],
    };
  }
  if (second && best.score - second.score < 0.06) {
    return {
      nutrient: null,
      ambiguous: true,
      candidates: [...new Set([best.nutrient.id, second.nutrient.id])],
    };
  }
  return { nutrient: best.nutrient, ambiguous: false, candidates: [] };
};

const OCR_DIGIT_CONFUSIONS: Record<string, string> = {
  O: "0",
  o: "0",
  S: "5",
  s: "5",
  I: "1",
  l: "1",
};

const normalizeNumericCharacters = (token: string): string =>
  token
    .replace(/[٠-٩]/g, (digit) => ARABIC_DIGITS[digit] ?? digit)
    .replace(/[OSsoIl]/g, (character) => OCR_DIGIT_CONFUSIONS[character] ?? character)
    .replace(/[٫٬]/g, (separator) => (separator === "٫" ? "." : ","))
    .replace(/[٪]/g, "%")
    .replace(/\s/g, "");

export const normalizeNumericToken = (
  rawToken: string,
  locale: string,
): ParsedNumericToken => {
  const normalized = normalizeNumericCharacters(rawToken);
  const withoutPercent = normalized.replace(/%$/, "");
  if (!/^[+-]?\d[\d.,]*$/.test(withoutPercent)) {
    return { value: null, normalized, ambiguous: true };
  }

  const normalizedLocale = locale.toLowerCase();
  const decimalSeparator =
    normalizedLocale.startsWith("de") ||
    normalizedLocale.startsWith("es") ||
    normalizedLocale.startsWith("it") ||
    normalizedLocale.startsWith("fr")
      ? ","
      : ".";
  const separators = [...withoutPercent.matchAll(/[.,]/g)].map(
    (match) => match.index,
  );
  if (separators.length === 0) {
    const value = Number(withoutPercent);
    return { value: Number.isFinite(value) ? value : null, normalized, ambiguous: false };
  }

  const uniqueSeparators = new Set([...withoutPercent].filter((char) => ".,".includes(char)));
  let canonical: string;
  if (uniqueSeparators.size === 2) {
    const lastSeparator = Math.max(...separators);
    canonical = [...withoutPercent]
      .map((character, index) => {
        if (character === "," || character === ".") {
          return index === lastSeparator ? "." : "";
        }
        return character;
      })
      .join("");
  } else {
    const separator = [...uniqueSeparators][0];
    const parts = withoutPercent.split(separator);
    const hasValidThousandsGroups =
      parts.length > 1 &&
      parts[0].length <= 3 &&
      parts[0].length > 0 &&
      parts.slice(1).every((part) => part.length === 3);
    const isDecimalLocaleSeparator = separator === decimalSeparator;
    const decimalDigits = parts.at(-1)?.length ?? 0;

    if (hasValidThousandsGroups && !isDecimalLocaleSeparator) {
      canonical = parts.join("");
    } else if (parts.length === 2 && decimalDigits > 0 && decimalDigits < 3) {
      if (!isDecimalLocaleSeparator) {
        return { value: null, normalized, ambiguous: true };
      }
      canonical = `${parts[0]}.${parts[1]}`;
    } else if (isDecimalLocaleSeparator && parts.length === 2 && decimalDigits === 3) {
      canonical = `${parts[0]}.${parts[1]}`;
    } else {
      return { value: null, normalized, ambiguous: true };
    }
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
