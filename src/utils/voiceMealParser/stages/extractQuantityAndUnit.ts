import type { FoodItem } from "../../voiceMatcher";
import type {
  ExtractedQuantity,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import {
  COUNTABLE_HINT_TOKENS,
  UNIT_QUICK_OPTIONS,
  WEIGHT_DEFAULT_IDS,
  WEIGHT_HINT_TOKENS,
} from "../tables/lexicons";
import { OUNCE_TO_GRAMS } from "../tables/quantityRegistry";
import { createMutableExtractionState, classifyAndApplyToken } from "./quantityTokens";
import {
  isPluralCountableNormalizedToken,
  mapMeasurementTypeToVoiceUnit,
} from "./quantityRegistry";
import {
  selectDefaultPiecePortion,
  selectDefaultServingPortion,
} from "./portionScoring";
import { normalizeForMatch } from "./normalizeAndSegment";

export { parseCompactUnit, parseNumericToken } from "./quantityNumbers";
export { isPluralCountableToken, mapMeasurementTypeToVoiceUnit } from "./quantityRegistry";
export { matchFoodPortion } from "./portionScoring";

export const getQuickOptionsForUnit = (unit: VoiceMealUnit): number[] => [
  ...(UNIT_QUICK_OPTIONS[unit] ?? UNIT_QUICK_OPTIONS.serving),
];

type VoiceItemMultiplierFields = Pick<
  VoiceParsedItem,
  "quantity" | "unit" | "matched_portion"
>;
type ExtractionHint = Pick<
  ExtractedQuantity,
  | "hasExplicitUnit"
  | "isSizeModifier"
  | "unit"
  | "usedNumberWord"
  | "hasFraction"
  | "hasPluralToken"
>;
type ExtractionState = ReturnType<typeof createMutableExtractionState>;

const resolveSafeQuantity = ({
  quantity,
}: {
  quantity: number;
}): number => {
  if (!Number.isFinite(quantity)) return 1;
  if (quantity <= 0) return 1;
  return quantity;
};

const resolveMatchedPortionGrams = ({
  item,
}: {
  item: VoiceItemMultiplierFields;
}): number | null => {
  const portion = item.matched_portion;
  if (!portion) return null;
  const grams = portion.unit;
  if (typeof grams !== "number") return null;
  if (!Number.isFinite(grams)) return null;
  if (grams <= 0) return null;
  return grams;
};

const resolveUnitMultiplier = ({
  quantity,
  unit,
}: {
  quantity: number;
  unit: VoiceItemMultiplierFields["unit"];
}): number => {
  if (unit === "gram" || unit === "milliliter") return quantity / 100;
  if (unit === "ounce") return (quantity * OUNCE_TO_GRAMS) / 100;
  return quantity;
};

export const computeVoiceItemMultiplier = (
  item: VoiceItemMultiplierFields,
): number => {
  const safeQuantity = resolveSafeQuantity({ quantity: item.quantity });
  const portionGrams = resolveMatchedPortionGrams({ item });
  if (portionGrams !== null) return (safeQuantity * portionGrams) / 100;
  return resolveUnitMultiplier({ quantity: safeQuantity, unit: item.unit });
};

const resolveExplicitUnit = ({
  extracted,
}: {
  extracted?: ExtractionHint;
}): VoiceMealUnit | null => {
  if (!extracted) return null;
  if (extracted.hasExplicitUnit) return extracted.unit;
  if (extracted.isSizeModifier) return extracted.unit;
  return null;
};

const resolveWeightDefaultUnit = ({
  food,
}: {
  food: FoodItem | null;
}): VoiceMealUnit | null => {
  if (!food) return null;
  return WEIGHT_DEFAULT_IDS.has(food.id) ? "gram" : null;
};

const tokenizeHintName = ({
  rawName,
}: {
  rawName: string;
}): string[] => normalizeForMatch(rawName).split(/\s+/).filter(Boolean);

const hasWeightHintToken = ({ tokens }: { tokens: readonly string[] }) =>
  tokens.some((token) => WEIGHT_HINT_TOKENS.has(token));

const hasCountableTokenHint = ({ tokens }: { tokens: readonly string[] }) =>
  tokens.some((token) => COUNTABLE_HINT_TOKENS.has(token));

const hasPluralTokenHint = ({ tokens }: { tokens: readonly string[] }) =>
  tokens.some((token) => isPluralCountableNormalizedToken(token));

const hasCountableNumberFlags = ({
  extracted,
}: {
  extracted?: ExtractionHint;
}): boolean => {
  if (!extracted) return false;
  if (extracted.usedNumberWord) return true;
  if (extracted.hasFraction) return true;
  return extracted.hasPluralToken === true;
};

const resolveTokenHintUnit = ({
  tokens,
  extracted,
}: {
  tokens: readonly string[];
  extracted?: ExtractionHint;
}): VoiceMealUnit | null => {
  if (hasWeightHintToken({ tokens })) return "gram";
  if (hasCountableTokenHint({ tokens })) return "piece";
  if (hasPluralTokenHint({ tokens })) return "piece";
  if (hasCountableNumberFlags({ extracted })) return "piece";
  return null;
};

const resolveFoodMeasurementUnit = ({
  food,
}: {
  food: FoodItem | null;
}): VoiceMealUnit | null => {
  if (!food?.measurements?.length) return null;
  if (selectDefaultPiecePortion(food.measurements)) return "piece";
  const servingPortion = selectDefaultServingPortion(food.measurements);
  if (!servingPortion) return null;
  return mapMeasurementTypeToVoiceUnit(servingPortion.type);
};

export const inferDefaultUnit = (
  food: FoodItem | null,
  rawName: string,
  extracted?: ExtractionHint,
): VoiceMealUnit => {
  const explicitUnit = resolveExplicitUnit({ extracted });
  if (explicitUnit) return explicitUnit;
  const weightDefault = resolveWeightDefaultUnit({ food });
  if (weightDefault) return weightDefault;
  const tokenHint = resolveTokenHintUnit({
    tokens: tokenizeHintName({ rawName }),
    extracted,
  });
  if (tokenHint) return tokenHint;
  const measurementUnit = resolveFoodMeasurementUnit({ food });
  if (measurementUnit) return measurementUnit;
  return food ? "gram" : "piece";
};

const toOptionalTrue = ({
  value,
}: {
  value: boolean;
}): true | undefined => (value ? true : undefined);

const compactDefinedFields = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;

const buildExtractedQuantity = ({
  state,
}: {
  state: ExtractionState;
}): ExtractedQuantity => ({
  quantity: state.quantity ?? 0,
  unit: state.unit ?? "piece",
  hasExplicitUnit: state.hasExplicitUnit,
  isSizeModifier: state.isSizeModifier,
  ...compactDefinedFields({
    usedNumberWord: toOptionalTrue({ value: state.usedNumberWord }),
    hasFraction: toOptionalTrue({ value: state.hasFraction }),
    hasPluralToken: toOptionalTrue({ value: state.hasPluralToken }),
    sizeTag: state.sizeTag,
    portionHint: state.portionHint,
    rawUnitToken: state.rawUnitToken,
    rangeMin: state.rangeMin,
    rangeMax: state.rangeMax,
  }),
  foodTokens: state.foodTokens,
  hadLeadingQuantity: state.hadLeadingQuantity,
  hadTrailingQuantity: state.hadTrailingQuantity,
});

export const extractQuantityAndFood = (rawSegment: string): ExtractedQuantity => {
  const normalizedSegment = normalizeForMatch(rawSegment);
  const tokens = normalizedSegment ? normalizedSegment.split(/\s+/) : [];
  const state = createMutableExtractionState();

  let index = 0;
  while (index < tokens.length) {
    const lastConsumedIndex = classifyAndApplyToken(state, tokens, index);
    index = lastConsumedIndex + 1;
  }

  return buildExtractedQuantity({ state });
};
