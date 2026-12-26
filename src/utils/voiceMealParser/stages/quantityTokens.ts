import type { VoiceMealUnit } from "../schemas/contracts";
import {
  DUAL_FORMS,
  MULTIPLIER_SUFFIXES,
  QUANTITY_CONNECTORS,
  RANGE_CONNECTORS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import {
  matchCompoundFractionAt,
  parseCompactRange,
  parseCompactUnitNormalized,
  parseNumericTokenNormalized,
  parseSlashFraction,
} from "./quantityNumbers";
import { isPluralCountableNormalizedToken } from "./quantityRegistry";
import { matchMultiWordUnitAt } from "./portionScoring";

interface MutableExtractionState {
  quantity: number | null;
  unit: VoiceMealUnit | null;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
  usedNumberWord: boolean;
  hasFraction: boolean;
  hasPluralToken: boolean;
  sizeTag?: "small" | "medium" | "large" | "extra_large";
  portionHint?: string;
  rawUnitToken?: string;
  rangeMin?: number;
  rangeMax?: number;
  foodTokens: string[];
  hadLeadingQuantity: boolean;
  hadTrailingQuantity: boolean;
}

interface ExpandedNumber {
  value: number;
  nextIndex: number;
}

export const createMutableExtractionState = (): MutableExtractionState => ({
  quantity: null,
  unit: null,
  hasExplicitUnit: false,
  isSizeModifier: false,
  usedNumberWord: false,
  hasFraction: false,
  hasPluralToken: false,
  foodTokens: [],
  hadLeadingQuantity: false,
  hadTrailingQuantity: false,
});

const applyMultiplierAndRange = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
  initialValue: number,
): ExpandedNumber => {
  let nextIndex = index;
  let value = initialValue;
  const suffix = tokens[nextIndex + 1];
  if (suffix && suffix in MULTIPLIER_SUFFIXES) {
    value *= MULTIPLIER_SUFFIXES[suffix];
    nextIndex++;
  }

  const connector = tokens[nextIndex + 1];
  const upperToken = tokens[nextIndex + 2];
  if (connector && upperToken && RANGE_CONNECTORS.has(connector)) {
    const upper = parseNumericTokenNormalized(upperToken);
    if (upper !== null) {
      state.rangeMin = Math.min(value, upper);
      state.rangeMax = Math.max(value, upper);
      value = Number(((state.rangeMin + state.rangeMax) / 2).toFixed(2));
      nextIndex += 2;
    }
  }
  return { value, nextIndex };
};

const applyFractionOrCompoundNumber = (
  state: MutableExtractionState,
  tokens: readonly string[],
  initial: ExpandedNumber,
): ExpandedNumber => {
  const nextToken = tokens[initial.nextIndex + 1];
  if (!nextToken) return initial;

  const slashFraction = parseSlashFraction(nextToken);
  if (slashFraction !== null) {
    state.hasFraction = true;
    return {
      value: Number((initial.value + slashFraction).toFixed(3)),
      nextIndex: initial.nextIndex + 1,
    };
  }

  const compoundFraction = matchCompoundFractionAt(tokens, initial.nextIndex + 1);
  if (compoundFraction) {
    state.hasFraction = true;
    return {
      value:
        compoundFraction.mode === "subtract"
          ? Math.max(0.1, Number((initial.value - compoundFraction.delta).toFixed(3)))
          : Number((initial.value + compoundFraction.delta).toFixed(3)),
      nextIndex: initial.nextIndex + compoundFraction.length,
    };
  }

  const nextWordValue = parseNumericTokenNormalized(nextToken);
  if (
    nextWordValue !== null &&
    ((initial.value >= 20 &&
      initial.value < 100 &&
      nextWordValue > 0 &&
      nextWordValue < 10) ||
      (initial.value >= 100 && nextWordValue > 0 && nextWordValue < 100))
  ) {
    return {
      value: initial.value + nextWordValue,
      nextIndex: initial.nextIndex + 1,
    };
  }
  return initial;
};

const applyQuantityUnit = (
  state: MutableExtractionState,
  tokens: readonly string[],
  expanded: ExpandedNumber,
): number | null => {
  const unitIndex = expanded.nextIndex + 1;
  if (unitIndex >= tokens.length) return null;

  const multiWordUnit = matchMultiWordUnitAt(tokens, unitIndex);
  if (multiWordUnit) {
    const nextIndex = expanded.nextIndex + multiWordUnit.length;
    state.unit = multiWordUnit.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = multiWordUnit.rawPhrase;
    if (multiWordUnit.portionHint) state.portionHint = multiWordUnit.portionHint;
    state.quantity = expanded.value * (multiWordUnit.factor ?? 1);
    return nextIndex;
  }

  const unitToken = tokens[unitIndex];
  const unitInfo = UNIT_KEYWORDS[unitToken];
  if (!unitInfo) return null;
  state.unit = unitInfo.unit;
  state.hasExplicitUnit = true;
  state.rawUnitToken = unitToken;
  state.quantity = expanded.value * (unitInfo.factor ?? 1);
  return unitIndex;
};

const applyNumericQuantity = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
  parsedNumber: number,
): number => {
  if (index === 0) state.hadLeadingQuantity = true;
  if (index === tokens.length - 1) state.hadTrailingQuantity = true;

  const withRange = applyMultiplierAndRange(state, tokens, index, parsedNumber);
  const expanded = applyFractionOrCompoundNumber(state, tokens, withRange);
  const unitEnd = applyQuantityUnit(state, tokens, expanded);
  if (unitEnd !== null) {
    if (unitEnd === tokens.length - 1) state.hadTrailingQuantity = true;
    return unitEnd;
  }

  state.quantity = expanded.value;
  return expanded.nextIndex;
};

const applyLeadingConnector = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  if (
    state.quantity !== null &&
    state.foodTokens.length === 0 &&
    (QUANTITY_CONNECTORS.has(tokens[index]) ||
      tokens[index] === "a" ||
      tokens[index] === "an")
  ) {
    return index;
  }
  return null;
};

const applyTrailingFraction = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  const fraction = matchCompoundFractionAt(tokens, index);
  if (!fraction) return null;

  if (state.quantity !== null) {
    state.hasFraction = true;
    state.quantity =
      fraction.mode === "subtract"
        ? Math.max(0.1, Number((state.quantity - fraction.delta).toFixed(3)))
        : Number((state.quantity + fraction.delta).toFixed(3));
    return index + fraction.length - 1;
  }
  if (state.foodTokens.length === 0 || fraction.mode !== "add") return null;

  state.hasFraction = true;
  state.quantity = Number((1 + fraction.delta).toFixed(3));
  if (index + fraction.length - 1 === tokens.length - 1) {
    state.hadTrailingQuantity = true;
  }
  return index + fraction.length - 1;
};

const applyCompactQuantity = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  const token = tokens[index];
  const range = parseCompactRange(token);
  if (range) {
    state.rangeMin = range.min;
    state.rangeMax = range.max;
    return applyNumericQuantity(state, tokens, index, range.mid);
  }

  const compact = parseCompactUnitNormalized(token);
  if (!compact) return null;
  if (index === 0) state.hadLeadingQuantity = true;
  if (index === tokens.length - 1) state.hadTrailingQuantity = true;
  state.quantity = compact.quantity;
  state.unit = compact.unit;
  state.hasExplicitUnit = true;
  state.rawUnitToken = compact.rawUnitToken;
  return index;
};

const applyStandaloneUnitOrFraction = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  const multiWordUnit = matchMultiWordUnitAt(tokens, index);
  if (multiWordUnit) {
    if (state.quantity === null && multiWordUnit.unit !== "gram") {
      state.quantity = multiWordUnit.factor ?? 1;
    } else if (state.quantity === null && multiWordUnit.factor) {
      state.quantity = multiWordUnit.factor;
    }
    state.unit = multiWordUnit.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = multiWordUnit.rawPhrase;
    if (multiWordUnit.portionHint) state.portionHint = multiWordUnit.portionHint;
    return index + multiWordUnit.length - 1;
  }

  if (state.quantity !== null) return null;
  const fraction = matchCompoundFractionAt(tokens, index);
  if (!fraction || fraction.mode !== "add") return null;
  state.hasFraction = true;
  return applyNumericQuantity(
    state,
    tokens,
    index + fraction.length - 1,
    fraction.delta,
  );
};

const applyDualForm = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  const token = tokens[index];
  const dual = DUAL_FORMS[token];
  if (!dual) return null;
  state.quantity = dual.quantity ?? 2;
  state.unit = dual.unit;
  state.hasExplicitUnit = true;
  state.rawUnitToken = token;
  if (dual.portionHint) state.portionHint = dual.portionHint;
  if (dual.singular) state.foodTokens.push(dual.singular);
  return index;
};

const applySizeModifier = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number | null => {
  const size = SIZE_MODIFIERS[tokens[index]];
  if (!size) return null;
  state.sizeTag = size.sizeTag;
  if (state.quantity === null) {
    state.quantity = size.quantity;
    state.unit = size.unit;
    state.isSizeModifier = true;
  } else {
    state.isSizeModifier = true;
  }
  return index;
};

const applyNumberOrUnit = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number => {
  const token = tokens[index];
  const parsedNumber = parseNumericTokenNormalized(token);
  if (parsedNumber !== null) {
    if (parseSlashFraction(token) !== null) state.hasFraction = true;
    if (token in WORD_QUANTITIES) {
      state.usedNumberWord = true;
      if (WORD_QUANTITIES[token] < 1) state.hasFraction = true;
    }
    return applyNumericQuantity(state, tokens, index, parsedNumber);
  }

  const unitInfo = UNIT_KEYWORDS[token];
  if (unitInfo) {
    if (state.hasExplicitUnit) {
      state.foodTokens.push(token);
      if (isPluralCountableNormalizedToken(token)) state.hasPluralToken = true;
      return index;
    }
    if (state.quantity === null && unitInfo.unit !== "gram") {
      state.quantity = 1;
    } else if (state.quantity === null && unitInfo.factor) {
      state.quantity = unitInfo.factor;
    }
    state.unit = unitInfo.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = token;
    return index;
  }

  state.foodTokens.push(token);
  if (isPluralCountableNormalizedToken(token)) state.hasPluralToken = true;
  return index;
};

const TOKEN_HANDLERS = [
  applyLeadingConnector,
  applyTrailingFraction,
  applyCompactQuantity,
  applyStandaloneUnitOrFraction,
  applyDualForm,
  applySizeModifier,
] as const;

export const classifyAndApplyToken = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number => {
  for (const handler of TOKEN_HANDLERS) {
    const nextIndex = handler(state, tokens, index);
    if (nextIndex !== null) return nextIndex;
  }
  return applyNumberOrUnit(state, tokens, index);
};
