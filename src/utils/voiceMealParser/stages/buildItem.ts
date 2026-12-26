import type { FoodItem } from "../../voiceMatcher";
import type {
  BuiltVoiceItemResult,
  InternalMatchDebugMeta,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import {
  extractQuantityAndFood,
  getQuickOptionsForUnit,
  inferDefaultUnit,
  matchFoodPortion,
} from "./extractQuantityAndUnit";
import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";
import { scoreFoodAgainstQuery } from "./matchAndScore";
import { normalizeForMatch } from "./normalizeAndSegment";

interface ConfidenceParams {
  hasMatch: boolean;
  matchScore: number | null;
  isDefaultQuantity: boolean;
  isSizeModifier: boolean;
  isRange: boolean;
  wasAmbiguous: boolean;
  wasSelfCorrected: boolean;
}

const computeItemMeta = (params: ConfidenceParams): InternalMatchDebugMeta => {
  const reasons: string[] = [];
  let confidence = params.hasMatch ? (params.matchScore ?? 0.75) : 0.25;
  reasons.push(params.hasMatch ? "matched_catalog" : "unmatched_segment");

  if (params.isDefaultQuantity) {
    confidence = Math.min(confidence, 0.72);
    reasons.push("default_quantity");
  }
  if (params.isSizeModifier) {
    confidence = Math.min(confidence, 0.76);
    reasons.push("size_modifier");
  }
  if (params.isRange) {
    confidence = Math.min(confidence, 0.74);
    reasons.push("numeric_range");
  }
  if (params.wasAmbiguous) {
    confidence = Math.min(confidence, 0.65);
    reasons.push("ambiguous_inline_split");
  }
  if (params.wasSelfCorrected) {
    confidence = Math.min(confidence, 0.7);
    reasons.push("self_corrected");
  }

  return {
    confidence: Number(Math.max(0.1, Math.min(0.99, confidence)).toFixed(2)),
    matchedBy: params.hasMatch ? "catalog" : "unmatched",
    reasons,
  };
};

export const hasValidNutritionData = (food: FoodItem | null): boolean => {
  if (!food) return false;
  return (
    Number.isFinite(food.calories) &&
    food.calories >= 0 &&
    Number.isFinite(food.protein) &&
    food.protein >= 0 &&
    Number.isFinite(food.carbs) &&
    food.carbs >= 0 &&
    Number.isFinite(food.fat) &&
    food.fat >= 0
  );
};

const isMediumPortionDescription = (
  portion: VoiceParsedItem["matched_portion"] | undefined,
): boolean => {
  if (!portion) return false;
  const desc = normalizeForMatch(
    `${portion.description ?? ""} ${portion.description_en ?? ""} ${portion.description_ar ?? ""}`,
  );
  if (!desc) return false;
  const mediumAliases = mergeVoiceLocalePacks().sizeAliasesForPortionMatch.medium ?? [];
  return mediumAliases.some((alias) => {
    const normAlias = normalizeForMatch(alias);
    if (!normAlias) return false;
    const re = new RegExp(`(?:^|\\s)${escapeRegexLiteral(normAlias)}(?:\\s|$)`);
    return re.test(desc);
  });
};

export interface BuildItemOptions {
  wasSelfCorrected?: boolean;
  wasAmbiguous?: boolean;
  excludedModifiers?: readonly string[];
  maxAlternatives?: number;
  parentContextId?: string;
  subPartKey?: string;
}

export const buildItemWithMeta = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: BuildItemOptions = {},
): BuiltVoiceItemResult | null => {
  if (!cleanedSegment) return null;

  const extracted = extractQuantityAndFood(cleanedSegment);
  const rawFoodName = extracted.foodTokens.join(" ").trim();
  if (!rawFoodName) return null;

  const { best, alternatives } = scoreFoodAgainstQuery(
    normalizeForMatch(rawFoodName),
    catalogFoods,
    {
      maxAlternatives: options.maxAlternatives,
      parentContextId: options.parentContextId,
      subPartKey: options.subPartKey,
    },
  );
  const matchedFood = best?.food ?? null;
  const hasExplicitQuantity = extracted.quantity > 0;
  const fallbackUnit: VoiceMealUnit =
    extracted.hasExplicitUnit || extracted.isSizeModifier
      ? extracted.unit
      : inferDefaultUnit(matchedFood, rawFoodName, extracted);
  const portionMatch = matchFoodPortion(matchedFood, extracted, fallbackUnit);
  const matchedPortion = portionMatch.portion;

  const resolvedUnit: VoiceMealUnit =
    portionMatch.resolvedUnit ?? fallbackUnit;

  const isDefaultQuantity = !hasExplicitQuantity;
  const resolvedQuantity = hasExplicitQuantity
    ? extracted.quantity
    : resolvedUnit === "gram"
      ? 100
      : resolvedUnit === "milliliter"
        ? 250
        : 1;

  const isRange =
    extracted.rangeMin !== undefined && extracted.rangeMax !== undefined;

  const sizeDefaulted =
    hasExplicitQuantity &&
    !extracted.sizeTag &&
    !extracted.isSizeModifier &&
    resolvedUnit === "piece" &&
    isMediumPortionDescription(matchedPortion);

  const meta = computeItemMeta({
    hasMatch: Boolean(matchedFood),
    matchScore: best?.score ?? null,
    isDefaultQuantity,
    isSizeModifier: extracted.isSizeModifier,
    isRange,
    wasAmbiguous: Boolean(options.wasAmbiguous),
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
  });

  const nutritionValid = hasValidNutritionData(matchedFood);
  const hasClearCountableMatch =
    Boolean(matchedFood) &&
    nutritionValid &&
    hasExplicitQuantity &&
    resolvedUnit !== "gram" &&
    !isRange &&
    !options.wasSelfCorrected &&
    !options.wasAmbiguous &&
    !extracted.isSizeModifier &&
    meta.confidence >= 0.8;

  const needsVerification =
    !nutritionValid ||
    isDefaultQuantity ||
    isRange ||
    Boolean(options.wasSelfCorrected) ||
    Boolean(options.wasAmbiguous) ||
    extracted.isSizeModifier ||
    (!hasClearCountableMatch && meta.confidence < 0.8);

  const excludedModifiers =
    options.excludedModifiers && options.excludedModifiers.length > 0
      ? [...options.excludedModifiers]
      : undefined;

  const item: VoiceParsedItem = {
    raw_name: rawFoodName,
    matched_meal_id: matchedFood?.id ?? null,
    quantity: resolvedQuantity,
    unit: resolvedUnit,
    is_default_quantity: isDefaultQuantity,
    confidence: meta.confidence,
    quick_options: getQuickOptionsForUnit(resolvedUnit),
    alternatives,
    matched_food: matchedFood,
    ...(matchedPortion ? { matched_portion: matchedPortion } : {}),
    ...(matchedPortion && extracted.rawUnitToken
      ? { raw_unit_text: extracted.rawUnitToken }
      : {}),
    ...(sizeDefaulted ? { size_defaulted: true, resolved_size: "medium" as const } : {}),
    ...(excludedModifiers ? { excluded_modifiers: excludedModifiers } : {}),
    ...(isRange && extracted.rangeMin !== undefined && extracted.rangeMax !== undefined
      ? { quantity_range: { min: extracted.rangeMin, max: extracted.rangeMax } }
      : {}),
    was_self_corrected: Boolean(options.wasSelfCorrected),
    needs_verification: needsVerification,
  };

  return { meta, item };
};

export const buildItemFromSegment = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: BuildItemOptions = {},
): VoiceParsedItem | null =>
  buildItemWithMeta(cleanedSegment, catalogFoods, options)?.item ?? null;
