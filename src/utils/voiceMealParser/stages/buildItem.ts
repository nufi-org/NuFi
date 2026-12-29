import type { FoodItem } from "../../voiceMatcher";
import type {
  BuiltVoiceItemResult,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import {
  extractQuantityAndFood,
  inferDefaultUnit,
  matchFoodPortion,
} from "./extractQuantityAndUnit";
import { scoreFoodAgainstQuery } from "./matchAndScore";
import { normalizeForMatch } from "./normalizeAndSegment";
import {
  assembleVoiceItem,
  computeItemMeta,
  hasClearCountableMatch,
  hasValidNutritionData,
  isMediumPortionDescription,
  resolveDefaultQuantity,
  shouldDefaultSize,
  shouldRequireVerification,
} from "./buildItemHelpers";

export { hasValidNutritionData } from "./buildItemHelpers";

export interface BuildItemOptions {
  wasSelfCorrected?: boolean;
  wasAmbiguous?: boolean;
  excludedModifiers?: readonly string[];
  maxAlternatives?: number;
  parentContextId?: string;
  subPartKey?: string;
}

const resolveUnitAndPortion = (params: {
  extracted: ReturnType<typeof extractQuantityAndFood>;
  matchedFood: FoodItem | null;
  rawFoodName: string;
}) => {
  const { extracted, matchedFood, rawFoodName } = params;
  const fallbackUnit: VoiceMealUnit =
    extracted.hasExplicitUnit || extracted.isSizeModifier
      ? extracted.unit
      : inferDefaultUnit(matchedFood, rawFoodName, extracted);
  const portionMatch = matchFoodPortion(matchedFood, extracted, fallbackUnit);
  return {
    matchedPortion: portionMatch.portion,
    resolvedUnit: portionMatch.resolvedUnit ?? fallbackUnit,
  };
};

const resolveMatchedFood = (params: {
  normalizedQuery: string;
  catalogFoods: readonly FoodItem[];
  options: BuildItemOptions;
}) => {
  const { normalizedQuery, catalogFoods, options } = params;
  const { best, alternatives } = scoreFoodAgainstQuery(normalizedQuery, catalogFoods, {
    maxAlternatives: options.maxAlternatives,
    parentContextId: options.parentContextId,
    subPartKey: options.subPartKey,
  });
  return { best, alternatives, matchedFood: best?.food ?? null };
};

const resolveItemFlags = (params: {
  extracted: ReturnType<typeof extractQuantityAndFood>;
  options: BuildItemOptions;
  resolvedUnit: VoiceMealUnit;
  matchedPortion: VoiceParsedItem["matched_portion"];
  matchedFood: FoodItem | null;
  meta: ReturnType<typeof computeItemMeta>;
}) => {
  const { extracted, options, resolvedUnit, matchedPortion, matchedFood, meta } = params;
  const hasExplicitQuantity = extracted.quantity > 0;
  const isDefaultQuantity = !hasExplicitQuantity;
  const isRange =
    extracted.rangeMin !== undefined && extracted.rangeMax !== undefined;
  const sizeDefaulted = shouldDefaultSize({
    hasExplicitQuantity,
    hasSizeTag: Boolean(extracted.sizeTag),
    isSizeModifier: extracted.isSizeModifier,
    resolvedUnit,
    isMediumPortion: isMediumPortionDescription(matchedPortion),
  });
  const nutritionValid = hasValidNutritionData(matchedFood);
  const clearCountable = hasClearCountableMatch({
    matched: Boolean(matchedFood),
    nutritionValid,
    hasExplicitQuantity,
    resolvedUnit,
    isRange,
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
    wasAmbiguous: Boolean(options.wasAmbiguous),
    isSizeModifier: extracted.isSizeModifier,
    confidence: meta.confidence,
  });
  const needsVerification = shouldRequireVerification({
    nutritionValid,
    isDefaultQuantity,
    isRange,
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
    wasAmbiguous: Boolean(options.wasAmbiguous),
    isSizeModifier: extracted.isSizeModifier,
    hasClearCountableMatch: clearCountable,
    confidence: meta.confidence,
  });
  return {
    hasExplicitQuantity,
    isDefaultQuantity,
    isRange,
    sizeDefaulted,
    needsVerification,
  };
};

export const buildItemWithMeta = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: BuildItemOptions = {},
): BuiltVoiceItemResult | null => {
  if (!cleanedSegment) return null;
  const extracted = extractQuantityAndFood(cleanedSegment);
  const rawFoodName = extracted.foodTokens.join(" ").trim();
  if (!rawFoodName) return null;

  const { best, alternatives, matchedFood } = resolveMatchedFood({
    normalizedQuery: normalizeForMatch(rawFoodName),
    catalogFoods,
    options,
  });
  const { matchedPortion, resolvedUnit } = resolveUnitAndPortion({
    extracted,
    matchedFood,
    rawFoodName,
  });
  const hasExplicitQuantity = extracted.quantity > 0;
  const resolvedQuantity = hasExplicitQuantity
    ? extracted.quantity
    : resolveDefaultQuantity(resolvedUnit);
  const isRange = extracted.rangeMin !== undefined && extracted.rangeMax !== undefined;
  const meta = computeItemMeta({
    hasMatch: Boolean(matchedFood),
    matchScore: best?.score ?? null,
    isDefaultQuantity: !hasExplicitQuantity,
    isSizeModifier: extracted.isSizeModifier,
    isRange,
    wasAmbiguous: Boolean(options.wasAmbiguous),
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
  });
  const flags = resolveItemFlags({
    extracted,
    options,
    resolvedUnit,
    matchedPortion,
    matchedFood,
    meta,
  });
  const excludedModifiers =
    options.excludedModifiers && options.excludedModifiers.length > 0
      ? [...options.excludedModifiers]
      : undefined;

  const item = assembleVoiceItem({
    rawFoodName,
    matchedFood,
    resolvedQuantity,
    resolvedUnit,
    isDefaultQuantity: flags.isDefaultQuantity,
    meta,
    alternatives,
    matchedPortion,
    rawUnitToken: extracted.rawUnitToken,
    sizeDefaulted: flags.sizeDefaulted,
    excludedModifiers,
    isRange: flags.isRange,
    rangeMin: extracted.rangeMin,
    rangeMax: extracted.rangeMax,
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
    needsVerification: flags.needsVerification,
  });
  return { meta, item };
};

export const buildItemFromSegment = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: BuildItemOptions = {},
): VoiceParsedItem | null =>
  buildItemWithMeta(cleanedSegment, catalogFoods, options)?.item ?? null;
