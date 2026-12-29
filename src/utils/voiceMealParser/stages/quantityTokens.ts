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

interface TokenContext {
  state: MutableExtractionState;
  tokens: readonly string[];
  index: number;
}

interface ExpandedTokenContext {
  state: MutableExtractionState;
  tokens: readonly string[];
  expanded: ExpandedNumber;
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

const resolveMultiplierFactor = ({
  suffix,
}: {
  suffix: string | undefined;
}): number | null => {
  if (!suffix) return null;
  if (!(suffix in MULTIPLIER_SUFFIXES)) return null;
  return MULTIPLIER_SUFFIXES[suffix];
};

const parseRangeUpperValue = ({
  connector,
  upperToken,
}: {
  connector: string | undefined;
  upperToken: string | undefined;
}): number | null => {
  if (!connector) return null;
  if (!upperToken) return null;
  if (!RANGE_CONNECTORS.has(connector)) return null;
  return parseNumericTokenNormalized(upperToken);
};

const applyMultiplierAndRange = ({
  state,
  tokens,
  index,
  initialValue,
}: {
  state: MutableExtractionState;
  tokens: readonly string[];
  index: number;
  initialValue: number;
}): ExpandedNumber => {
  let nextIndex = index;
  let value = initialValue;
  const factor = resolveMultiplierFactor({ suffix: tokens[nextIndex + 1] });
  if (factor !== null) {
    value *= factor;
    nextIndex++;
  }

  const upper = parseRangeUpperValue({
    connector: tokens[nextIndex + 1],
    upperToken: tokens[nextIndex + 2],
  });
  if (upper !== null) {
    state.rangeMin = Math.min(value, upper);
    state.rangeMax = Math.max(value, upper);
    value = Number(((state.rangeMin + state.rangeMax) / 2).toFixed(2));
    nextIndex += 2;
  }
  return { value, nextIndex };
};

const combineFractionValue = ({
  base,
  delta,
  mode,
}: {
  base: number;
  delta: number;
  mode: "add" | "subtract";
}): number =>
  mode === "subtract"
    ? Math.max(0.1, Number((base - delta).toFixed(3)))
    : Number((base + delta).toFixed(3));

const isCompoundWordNumberPair = ({
  initialValue,
  nextWordValue,
}: {
  initialValue: number;
  nextWordValue: number | null;
}): boolean => {
  if (nextWordValue === null) return false;
  if (initialValue >= 20 && initialValue < 100) {
    if (nextWordValue <= 0) return false;
    return nextWordValue < 10;
  }
  if (initialValue < 100) return false;
  if (nextWordValue <= 0) return false;
  return nextWordValue < 100;
};

const applyFractionOrCompoundNumber = ({
  state,
  tokens,
  initial,
}: {
  state: MutableExtractionState;
  tokens: readonly string[];
  initial: ExpandedNumber;
}): ExpandedNumber => {
  const nextToken = tokens[initial.nextIndex + 1];
  if (!nextToken) return initial;

  const slashFraction = parseSlashFraction(nextToken);
  if (slashFraction !== null) {
    state.hasFraction = true;
    return {
      value: combineFractionValue({
        base: initial.value,
        delta: slashFraction,
        mode: "add",
      }),
      nextIndex: initial.nextIndex + 1,
    };
  }

  const compoundFraction = matchCompoundFractionAt(tokens, initial.nextIndex + 1);
  if (compoundFraction) {
    state.hasFraction = true;
    return {
      value: combineFractionValue({
        base: initial.value,
        delta: compoundFraction.delta,
        mode: compoundFraction.mode,
      }),
      nextIndex: initial.nextIndex + compoundFraction.length,
    };
  }

  const nextWordValue = parseNumericTokenNormalized(nextToken);
  if (
    isCompoundWordNumberPair({
      initialValue: initial.value,
      nextWordValue,
    })
  ) {
    return {
      value: initial.value + nextWordValue!,
      nextIndex: initial.nextIndex + 1,
    };
  }
  return initial;
};
const applyMultiWordUnitMetadata = ({
  state,
  multiWordUnit,
}: {
  state: MutableExtractionState;
  multiWordUnit: NonNullable<ReturnType<typeof matchMultiWordUnitAt>>;
}): void => {
  state.unit = multiWordUnit.unit;
  state.hasExplicitUnit = true;
  state.rawUnitToken = multiWordUnit.rawPhrase;
  if (multiWordUnit.portionHint) state.portionHint = multiWordUnit.portionHint;
};

const applyQuantityUnit = ({
  state,
  tokens,
  expanded,
}: {
  state: MutableExtractionState;
  tokens: readonly string[];
  expanded: ExpandedNumber;
}): number | null => {
  const unitIndex = expanded.nextIndex + 1;
  if (unitIndex >= tokens.length) return null;

  const multiWordUnit = matchMultiWordUnitAt(tokens, unitIndex);
  if (multiWordUnit) {
    const nextIndex = expanded.nextIndex + multiWordUnit.length;
    applyMultiWordUnitMetadata({ state, multiWordUnit });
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

const applyNumericQuantity = ({
  state,
  tokens,
  index,
  parsedNumber,
}: {
  state: MutableExtractionState;
  tokens: readonly string[];
  index: number;
  parsedNumber: number;
}): number => {
  if (index === 0) state.hadLeadingQuantity = true;
  if (index === tokens.length - 1) state.hadTrailingQuantity = true;

  const withRange = applyMultiplierAndRange({
    state,
    tokens,
    index,
    initialValue: parsedNumber,
  });
  const expanded = applyFractionOrCompoundNumber({
    state,
    tokens,
    initial: withRange,
  });
  const unitEnd = applyQuantityUnit({ state, tokens, expanded });
  if (unitEnd !== null) {
    if (unitEnd === tokens.length - 1) state.hadTrailingQuantity = true;
    return unitEnd;
  }

  state.quantity = expanded.value;
  return expanded.nextIndex;
};

const isConnectorArticleToken = ({
  token,
}: {
  token: string;
}): boolean => {
  if (QUANTITY_CONNECTORS.has(token)) return true;
  if (token === "a") return true;
  return token === "an";
};

const applyLeadingConnector = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
  if (state.quantity === null) return null;
  if (state.foodTokens.length !== 0) return null;
  if (!isConnectorArticleToken({ token: tokens[index] })) return null;
  return index;
};
const applyTrailingFraction = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
  const fraction = matchCompoundFractionAt(tokens, index);
  if (!fraction) return null;

  if (state.quantity !== null) {
    state.hasFraction = true;
    state.quantity = combineFractionValue({
      base: state.quantity,
      delta: fraction.delta,
      mode: fraction.mode,
    });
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

const applyCompactQuantity = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
  const token = tokens[index];
  const range = parseCompactRange(token);
  if (range) {
    state.rangeMin = range.min;
    state.rangeMax = range.max;
    return applyNumericQuantity({
      state,
      tokens,
      index,
      parsedNumber: range.mid,
    });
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

const assignStandaloneMultiWordQuantity = ({
  state,
  multiWordUnit,
}: {
  state: MutableExtractionState;
  multiWordUnit: NonNullable<ReturnType<typeof matchMultiWordUnitAt>>;
}): void => {
  if (state.quantity !== null) return;
  if (multiWordUnit.unit !== "gram") {
    state.quantity = multiWordUnit.factor ?? 1;
    return;
  }
  if (multiWordUnit.factor) state.quantity = multiWordUnit.factor;
};

const applyStandaloneUnitOrFraction = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
  const multiWordUnit = matchMultiWordUnitAt(tokens, index);
  if (multiWordUnit) {
    assignStandaloneMultiWordQuantity({ state, multiWordUnit });
    applyMultiWordUnitMetadata({ state, multiWordUnit });
    return index + multiWordUnit.length - 1;
  }

  if (state.quantity !== null) return null;
  const fraction = matchCompoundFractionAt(tokens, index);
  if (!fraction) return null;
  if (fraction.mode !== "add") return null;
  state.hasFraction = true;
  return applyNumericQuantity({
    state,
    tokens,
    index: index + fraction.length - 1,
    parsedNumber: fraction.delta,
  });
};
const applyDualForm = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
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

const applySizeModifier = ({
  state,
  tokens,
  index,
}: TokenContext): number | null => {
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

const applyParsedNumberToken = ({
  state,
  tokens,
  index,
  token,
  parsedNumber,
}: TokenContext & { token: string; parsedNumber: number }): number => {
  if (parseSlashFraction(token) !== null) state.hasFraction = true;
  if (token in WORD_QUANTITIES) {
    state.usedNumberWord = true;
    if (WORD_QUANTITIES[token] < 1) state.hasFraction = true;
  }
  return applyNumericQuantity({ state, tokens, index, parsedNumber });
};

const applyExplicitUnitQuantity = ({
  state,
  unitInfo,
}: {
  state: MutableExtractionState;
  unitInfo: NonNullable<(typeof UNIT_KEYWORDS)[string]>;
}): void => {
  if (state.quantity !== null) return;
  if (unitInfo.unit !== "gram") {
    state.quantity = 1;
    return;
  }
  if (unitInfo.factor) state.quantity = unitInfo.factor;
};

const applyUnitKeywordToken = ({
  state,
  index,
  token,
  unitInfo,
}: TokenContext & {
  token: string;
  unitInfo: NonNullable<(typeof UNIT_KEYWORDS)[string]>;
}): number => {
  if (state.hasExplicitUnit) {
    state.foodTokens.push(token);
    if (isPluralCountableNormalizedToken(token)) state.hasPluralToken = true;
    return index;
  }
  applyExplicitUnitQuantity({ state, unitInfo });
  state.unit = unitInfo.unit;
  state.hasExplicitUnit = true;
  state.rawUnitToken = token;
  return index;
};

const applyFoodToken = ({
  state,
  token,
}: {
  state: MutableExtractionState;
  token: string;
}): void => {
  state.foodTokens.push(token);
  if (isPluralCountableNormalizedToken(token)) state.hasPluralToken = true;
};

const applyNumberOrUnit = ({
  state,
  tokens,
  index,
}: TokenContext): number => {
  const token = tokens[index];
  const parsedNumber = parseNumericTokenNormalized(token);
  if (parsedNumber !== null) {
    return applyParsedNumberToken({
      state,
      tokens,
      index,
      token,
      parsedNumber,
    });
  }

  const unitInfo = UNIT_KEYWORDS[token];
  if (unitInfo) {
    return applyUnitKeywordToken({ state, tokens, index, token, unitInfo });
  }

  applyFoodToken({ state, token });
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
  ...args: [
    state: MutableExtractionState,
    tokens: readonly string[],
    index: number,
  ]
): number => {
  const [state, tokens, index] = args;
  const context: TokenContext = { state, tokens, index };
  for (const handler of TOKEN_HANDLERS) {
    const nextIndex = handler(context);
    if (nextIndex !== null) return nextIndex;
  }
  return applyNumberOrUnit(context);
};