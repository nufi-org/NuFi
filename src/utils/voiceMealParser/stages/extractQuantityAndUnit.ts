import type { FoodItem } from "../../voiceMatcher";
import type {
  ExtractedQuantity,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import {
  COUNTABLE_HINT_TOKENS,
  DUAL_FORMS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
  UNIT_QUICK_OPTIONS,
  WEIGHT_DEFAULT_IDS,
  WEIGHT_HINT_TOKENS,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import {
  COMPACT_UNIT_REGEX,
  UNSIGNED_DECIMAL_REGEX,
} from "../tables/normalizationRules";
import { convertDigits } from "./normalizeAndSegment";

export const getQuickOptionsForUnit = (unit: VoiceMealUnit): number[] => [
  ...(UNIT_QUICK_OPTIONS[unit] ?? UNIT_QUICK_OPTIONS.serving),
];

export const computeVoiceItemMultiplier = (
  item: Pick<VoiceParsedItem, "quantity" | "unit">,
): number => {
  const safeQty =
    Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  return item.unit === "gram" ? safeQty / 100 : safeQty;
};

export const parseNumericToken = (token: string): number | null => {
  const clean = convertDigits(token).trim();
  const compactGram = clean.match(COMPACT_UNIT_REGEX);
  if (compactGram) {
    return Number(compactGram[1]);
  }
  if (UNSIGNED_DECIMAL_REGEX.test(clean)) {
    const num = Number(clean);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return clean in WORD_QUANTITIES ? WORD_QUANTITIES[clean] : null;
};

export const parseCompactUnit = (
  token: string,
): { quantity: number; unit: VoiceMealUnit } | null => {
  const match = convertDigits(token).trim().match(COMPACT_UNIT_REGEX);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unitInfo = UNIT_KEYWORDS[match[2].toLocaleLowerCase()];
  if (!unitInfo) return null;
  return {
    quantity: num * (unitInfo.factor ?? 1),
    unit: unitInfo.unit,
  };
};

export const inferDefaultUnit = (
  food: FoodItem | null,
  rawName: string,
): VoiceMealUnit => {
  if (food && WEIGHT_DEFAULT_IDS.has(food.id)) {
    return "gram";
  }
  const tokens = rawName.split(/\s+/);
  if (tokens.some((t) => WEIGHT_HINT_TOKENS.has(t))) {
    return "gram";
  }
  if (tokens.some((t) => COUNTABLE_HINT_TOKENS.has(t))) {
    return "piece";
  }
  return food ? "gram" : "piece";
};

interface MutableExtractionState {
  quantity: number | null;
  unit: VoiceMealUnit | null;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
  foodTokens: string[];
  hadLeadingQuantity: boolean;
  hadTrailingQuantity: boolean;
}

const applyNumericQuantity = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
  parsedNum: number,
): number => {
  if (index === 0) state.hadLeadingQuantity = true;
  if (index === tokens.length - 1) state.hadTrailingQuantity = true;

  let nextIndex = index;
  const nextToken = index + 1 < tokens.length ? tokens[index + 1] : null;
  const nextUnit = nextToken && nextToken in UNIT_KEYWORDS ? UNIT_KEYWORDS[nextToken] : undefined;

  if (nextUnit) {
    nextIndex += 1;
    if (nextIndex === tokens.length - 1) state.hadTrailingQuantity = true;
    state.unit = nextUnit.unit;
    state.hasExplicitUnit = true;
  }

  state.quantity = parsedNum * (nextUnit?.factor ?? 1);
  return nextIndex;
};

const classifyAndApplyToken = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number => {
  const token = tokens[index];

  const compact = parseCompactUnit(token);
  if (compact) {
    if (index === 0) state.hadLeadingQuantity = true;
    if (index === tokens.length - 1) state.hadTrailingQuantity = true;
    state.quantity = compact.quantity;
    state.unit = compact.unit;
    state.hasExplicitUnit = true;
    return index;
  }

  if (token in DUAL_FORMS) {
    const dual = DUAL_FORMS[token];
    state.quantity = 2;
    state.unit = dual.unit;
    state.hasExplicitUnit = true;
    if (dual.singular) state.foodTokens.push(dual.singular);
    return index;
  }

  if (token in SIZE_MODIFIERS && state.quantity === null) {
    const size = SIZE_MODIFIERS[token];
    state.quantity = size.quantity;
    state.unit = size.unit;
    state.isSizeModifier = true;
    return index;
  }

  const parsedNum = parseNumericToken(token);
  if (parsedNum !== null) {
    return applyNumericQuantity(state, tokens, index, parsedNum);
  }

  if (token in UNIT_KEYWORDS) {
    const unitInfo = UNIT_KEYWORDS[token];
    if (state.quantity === null && unitInfo.unit !== "gram") {
      state.quantity = 1;
    }
    state.unit = unitInfo.unit;
    state.hasExplicitUnit = true;
    return index;
  }

  state.foodTokens.push(token);
  return index;
};

export const extractQuantityAndFood = (rawSegment: string): ExtractedQuantity => {
  const tokens = rawSegment.split(/\s+/).filter(Boolean);
  const state: MutableExtractionState = {
    quantity: null,
    unit: null,
    hasExplicitUnit: false,
    isSizeModifier: false,
    foodTokens: [],
    hadLeadingQuantity: false,
    hadTrailingQuantity: false,
  };

  for (let i = 0; i < tokens.length; i++) {
    i = classifyAndApplyToken(state, tokens, i);
  }

  return {
    quantity: state.quantity ?? 0,
    unit: state.unit ?? "piece",
    hasExplicitUnit: state.hasExplicitUnit,
    isSizeModifier: state.isSizeModifier,
    foodTokens: state.foodTokens,
    hadLeadingQuantity: state.hadLeadingQuantity,
    hadTrailingQuantity: state.hadTrailingQuantity,
  };
};
