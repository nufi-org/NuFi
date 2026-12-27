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

export const computeVoiceItemMultiplier = (
  item: Pick<VoiceParsedItem, "quantity" | "unit" | "matched_portion">,
): number => {
  const safeQty =
    Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  const portionGrams = item.matched_portion?.unit;

  if (
    item.matched_portion &&
    typeof portionGrams === "number" &&
    Number.isFinite(portionGrams) &&
    portionGrams > 0
  ) {
    return (safeQty * portionGrams) / 100;
  }
  if (item.unit === "gram" || item.unit === "milliliter") return safeQty / 100;
  if (item.unit === "ounce") return (safeQty * OUNCE_TO_GRAMS) / 100;
  return safeQty;
};

export const inferDefaultUnit = (
  food: FoodItem | null,
  rawName: string,
  extracted?: Pick<
    ExtractedQuantity,
    | "hasExplicitUnit"
    | "isSizeModifier"
    | "unit"
    | "usedNumberWord"
    | "hasFraction"
    | "hasPluralToken"
  >,
): VoiceMealUnit => {
  if (extracted?.hasExplicitUnit || extracted?.isSizeModifier) {
    return extracted.unit;
  }
  if (food && WEIGHT_DEFAULT_IDS.has(food.id)) return "gram";

  const tokens = normalizeForMatch(rawName).split(/\s+/).filter(Boolean);
  if (tokens.some((token) => WEIGHT_HINT_TOKENS.has(token))) return "gram";

  if (
    tokens.some(
      (token) =>
        COUNTABLE_HINT_TOKENS.has(token) ||
        isPluralCountableNormalizedToken(token),
    ) ||
    extracted?.usedNumberWord ||
    extracted?.hasFraction ||
    extracted?.hasPluralToken
  ) {
    return "piece";
  }

  if (food?.measurements?.length) {
    if (selectDefaultPiecePortion(food.measurements)) return "piece";
    const servingPortion = selectDefaultServingPortion(food.measurements);
    if (servingPortion) return mapMeasurementTypeToVoiceUnit(servingPortion.type);
  }
  return food ? "gram" : "piece";
};

export const extractQuantityAndFood = (rawSegment: string): ExtractedQuantity => {
  const normalizedSegment = normalizeForMatch(rawSegment);
  const tokens = normalizedSegment ? normalizedSegment.split(/\s+/) : [];
  const state = createMutableExtractionState();

  let index = 0;
  while (index < tokens.length) {
    const lastConsumedIndex = classifyAndApplyToken(state, tokens, index);
    index = lastConsumedIndex + 1;
  }

  return {
    quantity: state.quantity ?? 0,
    unit: state.unit ?? "piece",
    hasExplicitUnit: state.hasExplicitUnit,
    isSizeModifier: state.isSizeModifier,
    ...(state.usedNumberWord ? { usedNumberWord: true } : {}),
    ...(state.hasFraction ? { hasFraction: true } : {}),
    ...(state.hasPluralToken ? { hasPluralToken: true } : {}),
    ...(state.sizeTag ? { sizeTag: state.sizeTag } : {}),
    ...(state.portionHint ? { portionHint: state.portionHint } : {}),
    ...(state.rawUnitToken ? { rawUnitToken: state.rawUnitToken } : {}),
    ...(state.rangeMin !== undefined ? { rangeMin: state.rangeMin } : {}),
    ...(state.rangeMax !== undefined ? { rangeMax: state.rangeMax } : {}),
    foodTokens: state.foodTokens,
    hadLeadingQuantity: state.hadLeadingQuantity,
    hadTrailingQuantity: state.hadTrailingQuantity,
  };
};
