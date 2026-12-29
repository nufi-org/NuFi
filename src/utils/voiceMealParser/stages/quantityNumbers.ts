import type { VoiceMealUnit } from "../schemas/contracts";
import {
  COMPOUND_FRACTIONS,
  UNIT_KEYWORDS,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import {
  COMPACT_RANGE_REGEX,
  COMPACT_UNIT_REGEX,
  SLASH_FRACTION_REGEX,
  UNSIGNED_DECIMAL_REGEX,
} from "../tables/normalizationRules";
import { convertDigits } from "./normalizeAndSegment";

const isPositiveFiniteNumber = (value: number): boolean =>
  Number.isFinite(value) && value > 0;

export const parseSlashFraction = (token: string): number | null => {
  const match = token.match(SLASH_FRACTION_REGEX);
  if (!match) return null;
  const num = Number(match[1]);
  const den = Number(match[2]);
  if (!isPositiveFiniteNumber(num)) return null;
  if (!isPositiveFiniteNumber(den)) return null;
  return Number((num / den).toFixed(3));
};

export const parseCompactRange = (
  token: string,
): { min: number; max: number; mid: number } | null => {
  const match = token.match(COMPACT_RANGE_REGEX);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!isPositiveFiniteNumber(a)) return null;
  if (!isPositiveFiniteNumber(b)) return null;
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  return { min, max, mid: Number(((min + max) / 2).toFixed(2)) };
};

export const parseNumericTokenNormalized = (token: string): number | null => {
  const compactUnit = token.match(COMPACT_UNIT_REGEX);
  if (compactUnit) return Number(compactUnit[1]);

  const range = parseCompactRange(token);
  if (range) return range.mid;

  const fraction = parseSlashFraction(token);
  if (fraction !== null) return fraction;

  if (UNSIGNED_DECIMAL_REGEX.test(token)) {
    const number = Number(token);
    return Number.isFinite(number) && number > 0 ? number : null;
  }
  return token in WORD_QUANTITIES ? WORD_QUANTITIES[token] : null;
};

export const parseNumericToken = (token: string): number | null =>
  parseNumericTokenNormalized(convertDigits(token).trim());

export const parseCompactUnitNormalized = (
  token: string,
): { quantity: number; unit: VoiceMealUnit; rawUnitToken?: string } | null => {
  const match = token.match(COMPACT_UNIT_REGEX);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number) || number <= 0) return null;

  const rawUnit = match[2].toLocaleLowerCase();
  const unitInfo = UNIT_KEYWORDS[rawUnit];
  if (!unitInfo) return null;
  return {
    quantity: number * (unitInfo.factor ?? 1),
    unit: unitInfo.unit,
    rawUnitToken: rawUnit,
  };
};

export const parseCompactUnit = (
  token: string,
): { quantity: number; unit: VoiceMealUnit; rawUnitToken?: string } | null =>
  parseCompactUnitNormalized(convertDigits(token).trim());

export const matchCompoundFractionAt = (
  tokens: readonly string[],
  index: number,
): { length: number; delta: number; mode: "add" | "subtract" } | null => {
  for (const rule of COMPOUND_FRACTIONS) {
    const length = rule.words.length;
    if (index + length > tokens.length) continue;
    if (tokens.slice(index, index + length).join(" ") !== rule.words.join(" ")) {
      continue;
    }
    return { length, delta: rule.delta, mode: rule.mode ?? "add" };
  }
  return null;
};
