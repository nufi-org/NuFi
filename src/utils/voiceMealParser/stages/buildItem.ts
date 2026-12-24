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
} from "./extractQuantityAndUnit";
import { scoreFoodAgainstQuery } from "./matchAndScore";
import { normalizeForMatch } from "./normalizeAndSegment";

interface ConfidenceParams {
  hasMatch: boolean;
  matchScore: number | null;
  isDefaultQuantity: boolean;
  isSizeModifier: boolean;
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

export const buildItemWithMeta = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: {
    wasSelfCorrected?: boolean;
    wasAmbiguous?: boolean;
  } = {},
): BuiltVoiceItemResult | null => {
  if (!cleanedSegment) return null;

  const extracted = extractQuantityAndFood(cleanedSegment);
  const rawFoodName = extracted.foodTokens.join(" ").trim();
  if (!rawFoodName) return null;

  const { best, alternatives } = scoreFoodAgainstQuery(
    normalizeForMatch(rawFoodName),
    catalogFoods,
  );
  const matchedFood = best?.food ?? null;
  const hasExplicitQuantity = extracted.quantity > 0;
  const resolvedUnit: VoiceMealUnit =
    extracted.hasExplicitUnit || extracted.isSizeModifier
      ? extracted.unit
      : inferDefaultUnit(matchedFood, rawFoodName);

  const isDefaultQuantity = !hasExplicitQuantity;
  const resolvedQuantity = hasExplicitQuantity
    ? extracted.quantity
    : resolvedUnit === "gram"
      ? 100
      : 1;

  const meta = computeItemMeta({
    hasMatch: Boolean(matchedFood),
    matchScore: best?.score ?? null,
    isDefaultQuantity,
    isSizeModifier: extracted.isSizeModifier,
    wasAmbiguous: Boolean(options.wasAmbiguous),
    wasSelfCorrected: Boolean(options.wasSelfCorrected),
  });

  const needsVerification =
    isDefaultQuantity ||
    Boolean(options.wasSelfCorrected) ||
    Boolean(options.wasAmbiguous) ||
    extracted.isSizeModifier ||
    meta.confidence < 0.8;

  return {
    meta,
    item: {
      raw_name: rawFoodName,
      matched_meal_id: matchedFood?.id ?? null,
      quantity: resolvedQuantity,
      unit: resolvedUnit,
      is_default_quantity: isDefaultQuantity,
      confidence: meta.confidence,
      quick_options: getQuickOptionsForUnit(resolvedUnit),
      alternatives,
      matched_food: matchedFood,
      was_self_corrected: Boolean(options.wasSelfCorrected),
      needs_verification: needsVerification,
    },
  };
};

export const buildItemFromSegment = (
  cleanedSegment: string,
  catalogFoods: readonly FoodItem[],
  options: {
    wasSelfCorrected?: boolean;
    wasAmbiguous?: boolean;
  } = {},
): VoiceParsedItem | null =>
  buildItemWithMeta(cleanedSegment, catalogFoods, options)?.item ?? null;
