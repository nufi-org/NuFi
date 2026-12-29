import type { FoodItem } from "./voiceMatcher";
import {
  getQuickOptionsForUnit,
  matchFoodPortion,
  type VoiceMealUnit,
  type VoiceParsedItem,
} from "./voiceMealParser";
import { normalizeVoiceConfidence } from "./voiceTriageConfidence";

const MEASUREMENT_UNITS = new Set<VoiceMealUnit>([
  "piece",
  "cup",
  "slice",
  "plate",
  "bowl",
  "tablespoon",
  "teaspoon",
  "milliliter",
  "ounce",
  "scoop",
  "bottle",
  "can",
  "pack",
  "serving",
]);

const mapMeasurementTypeToUnit = (
  measurementType: string | undefined,
): VoiceMealUnit => {
  const mapped = measurementType?.toLowerCase();
  if (mapped === "gram" || mapped === "g") return "gram";
  if (mapped && MEASUREMENT_UNITS.has(mapped as VoiceMealUnit)) {
    return mapped as VoiceMealUnit;
  }
  return "serving";
};

const resolveCandidateWithoutMeasurements = (params: {
  quantity: number;
  unit: VoiceMealUnit;
  previousUnit: VoiceMealUnit;
  hasValidQty: boolean;
  itemQuantity: number;
}): {
  quantity: number;
  unit: VoiceMealUnit;
  portion: VoiceParsedItem["matched_portion"];
} => {
  const { quantity, unit, previousUnit, hasValidQty, itemQuantity } = params;
  if (previousUnit !== "gram") return { quantity, unit, portion: undefined };
  return {
    quantity: hasValidQty ? itemQuantity : 100,
    unit,
    portion: undefined,
  };
};

const adjustCandidateQuantityForUnit = (
  quantity: number,
  unit: VoiceMealUnit,
  previousUnit: VoiceMealUnit,
): number => {
  if (unit === "gram" && previousUnit !== "gram") return 100;
  if (previousUnit === "gram" && unit !== "gram") return 1;
  return quantity;
};

const resolveCandidatePortion = (
  resolvedFood: FoodItem,
  item: VoiceParsedItem,
  previousUnit: VoiceMealUnit,
  hasValidQty: boolean,
): {
  quantity: number;
  unit: VoiceMealUnit;
  portion: VoiceParsedItem["matched_portion"];
} => {
  let quantity = hasValidQty ? item.quantity : 1;
  let unit = previousUnit;
  let portion = undefined as VoiceParsedItem["matched_portion"];
  const measurements = resolvedFood.measurements ?? [];
  if (measurements.length === 0) {
    return resolveCandidateWithoutMeasurements({
      quantity,
      unit,
      previousUnit,
      hasValidQty,
      itemQuantity: item.quantity,
    });
  }
  const match = matchFoodPortion(
    resolvedFood,
    {
      quantity,
      unit: previousUnit,
      hasExplicitUnit: previousUnit !== "gram",
      isSizeModifier: false,
      foodTokens: [],
      hadLeadingQuantity: false,
      hadTrailingQuantity: false,
    },
    previousUnit,
  );
  if (match.portion) {
    portion = match.portion;
    unit = match.resolvedUnit ?? previousUnit;
    return { quantity, unit, portion };
  }
  const fallback =
    measurements.find((measurement) => measurement.type === "piece") ??
    measurements[0];
  if (!fallback) return { quantity, unit, portion };
  portion = fallback;
  unit = mapMeasurementTypeToUnit(fallback.type);
  quantity = adjustCandidateQuantityForUnit(quantity, unit, previousUnit);
  return { quantity, unit, portion };
};

const hasValidResolvedNutrition = (food: FoodItem): boolean =>
  Number.isFinite(food.calories) &&
  food.calories >= 0 &&
  Number.isFinite(food.protein) &&
  food.protein >= 0 &&
  Number.isFinite(food.carbs) &&
  food.carbs >= 0 &&
  Number.isFinite(food.fat) &&
  food.fat >= 0;

/**
 * Swaps an item's matched food while preserving valid quantity & meal-slot metadata
 * and safely falling back to the new food's default unit/size when incompatible.
 */
export const swapVoiceItemCandidate = (
  item: VoiceParsedItem,
  resolvedFood: FoodItem,
): VoiceParsedItem => {
  const hasValidQty = Number.isFinite(item.quantity) && item.quantity > 0;
  const previousUnit: VoiceMealUnit = item.unit;
  const resolvedPortion = resolveCandidatePortion(
    resolvedFood,
    item,
    previousUnit,
    hasValidQty,
  );
  const nutritionValid = hasValidResolvedNutrition(resolvedFood);

  return {
    ...item,
    matched_meal_id: resolvedFood.id,
    matched_food: resolvedFood,
    quantity: resolvedPortion.quantity,
    unit: resolvedPortion.unit,
    quick_options: getQuickOptionsForUnit(resolvedPortion.unit),
    matched_portion: resolvedPortion.portion,
    confidence: Math.max(normalizeVoiceConfidence(item.confidence), 0.85),
    needs_verification: !nutritionValid || item.is_default_quantity,
    ...(item.meal_slot ? { meal_slot: item.meal_slot } : {}),
    ...(item.is_meal_slot_manual ? { is_meal_slot_manual: true } : {}),
  };
};
