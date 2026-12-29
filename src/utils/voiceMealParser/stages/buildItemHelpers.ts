import type {
  InternalMatchDebugMeta,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import { getQuickOptionsForUnit } from "./extractQuantityAndUnit";
import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";
import { normalizeForMatch } from "./normalizeAndSegment";

export interface ConfidenceParams {
  hasMatch: boolean;
  matchScore: number | null;
  isDefaultQuantity: boolean;
  isSizeModifier: boolean;
  isRange: boolean;
  wasAmbiguous: boolean;
  wasSelfCorrected: boolean;
}

interface ConfidenceModifier {
  applies: (params: ConfidenceParams) => boolean;
  cap: number;
  reason: string;
}

const CONFIDENCE_MODIFIERS: readonly ConfidenceModifier[] = [
  { applies: (p) => p.isDefaultQuantity, cap: 0.72, reason: "default_quantity" },
  { applies: (p) => p.isSizeModifier, cap: 0.76, reason: "size_modifier" },
  { applies: (p) => p.isRange, cap: 0.74, reason: "numeric_range" },
  { applies: (p) => p.wasAmbiguous, cap: 0.65, reason: "ambiguous_inline_split" },
  { applies: (p) => p.wasSelfCorrected, cap: 0.7, reason: "self_corrected" },
];

export const computeItemMeta = (params: ConfidenceParams): InternalMatchDebugMeta => {
  const reasons: string[] = [
    params.hasMatch ? "matched_catalog" : "unmatched_segment",
  ];
  let confidence = params.hasMatch ? (params.matchScore ?? 0.75) : 0.25;
  for (const modifier of CONFIDENCE_MODIFIERS) {
    if (!modifier.applies(params)) continue;
    confidence = Math.min(confidence, modifier.cap);
    reasons.push(modifier.reason);
  }
  return {
    confidence: Number(Math.max(0.1, Math.min(0.99, confidence)).toFixed(2)),
    matchedBy: params.hasMatch ? "catalog" : "unmatched",
    reasons,
  };
};

const isValidNutritionNumber = (value: number): boolean =>
  Number.isFinite(value) && value >= 0;

export const hasValidNutritionData = (food: {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
} | null): boolean => {
  if (!food) return false;
  const values = [food.calories, food.protein, food.carbs, food.fat];
  return values.every(isValidNutritionNumber);
};

export const isMediumPortionDescription = (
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

export const resolveDefaultQuantity = (unit: VoiceMealUnit): number => {
  if (unit === "gram") return 100;
  return unit === "milliliter" ? 250 : 1;
};

export const shouldDefaultSize = (params: {
  hasExplicitQuantity: boolean;
  hasSizeTag: boolean;
  isSizeModifier: boolean;
  resolvedUnit: VoiceMealUnit;
  isMediumPortion: boolean;
}): boolean =>
  params.hasExplicitQuantity &&
  !params.hasSizeTag &&
  !params.isSizeModifier &&
  params.resolvedUnit === "piece" &&
  params.isMediumPortion;

export const shouldRequireVerification = (params: {
  nutritionValid: boolean;
  isDefaultQuantity: boolean;
  isRange: boolean;
  wasSelfCorrected: boolean;
  wasAmbiguous: boolean;
  isSizeModifier: boolean;
  hasClearCountableMatch: boolean;
  confidence: number;
}): boolean => {
  const flags = [
    !params.nutritionValid,
    params.isDefaultQuantity,
    params.isRange,
    params.wasSelfCorrected,
    params.wasAmbiguous,
    params.isSizeModifier,
    !params.hasClearCountableMatch && params.confidence < 0.8,
  ];
  return flags.some(Boolean);
};

export const hasClearCountableMatch = (params: {
  matched: boolean;
  nutritionValid: boolean;
  hasExplicitQuantity: boolean;
  resolvedUnit: VoiceMealUnit;
  isRange: boolean;
  wasSelfCorrected: boolean;
  wasAmbiguous: boolean;
  isSizeModifier: boolean;
  confidence: number;
}): boolean => {
  const checks = [
    !params.matched,
    !params.nutritionValid,
    !params.hasExplicitQuantity,
    params.resolvedUnit === "gram",
    params.isRange,
    params.wasSelfCorrected,
    params.wasAmbiguous,
    params.isSizeModifier,
    params.confidence < 0.8,
  ];
  return !checks.some(Boolean);
};

interface ItemAssemblyParams {
  rawFoodName: string;
  matchedFood: VoiceParsedItem["matched_food"];
  resolvedQuantity: number;
  resolvedUnit: VoiceMealUnit;
  isDefaultQuantity: boolean;
  meta: InternalMatchDebugMeta;
  alternatives: VoiceParsedItem["alternatives"];
  matchedPortion: VoiceParsedItem["matched_portion"];
  rawUnitToken?: string;
  sizeDefaulted: boolean;
  excludedModifiers?: string[];
  isRange: boolean;
  rangeMin?: number;
  rangeMax?: number;
  wasSelfCorrected: boolean;
  needsVerification: boolean;
}

const buildPortionAssemblyFields = (params: ItemAssemblyParams) => {
  const fields: Partial<VoiceParsedItem> = {};
  if (params.matchedPortion) {
    fields.matched_portion = params.matchedPortion;
    if (params.rawUnitToken) fields.raw_unit_text = params.rawUnitToken;
  }
  if (params.sizeDefaulted) {
    fields.size_defaulted = true;
    fields.resolved_size = "medium";
  }
  return fields;
};

const resolveQuantityRange = (params: ItemAssemblyParams) => {
  if (!params.isRange) return undefined;
  if (params.rangeMin === undefined) return undefined;
  if (params.rangeMax === undefined) return undefined;
  return { min: params.rangeMin, max: params.rangeMax };
};

const buildRangeAndModifierFields = (params: ItemAssemblyParams) => {
  const fields: Partial<VoiceParsedItem> = {};
  if (params.excludedModifiers) fields.excluded_modifiers = params.excludedModifiers;
  const range = resolveQuantityRange(params);
  if (range) fields.quantity_range = range;
  return fields;
};

export const assembleVoiceItem = (params: ItemAssemblyParams): VoiceParsedItem => ({
  raw_name: params.rawFoodName,
  matched_meal_id: params.matchedFood?.id ?? null,
  quantity: params.resolvedQuantity,
  unit: params.resolvedUnit,
  is_default_quantity: params.isDefaultQuantity,
  confidence: params.meta.confidence,
  quick_options: getQuickOptionsForUnit(params.resolvedUnit),
  alternatives: params.alternatives,
  matched_food: params.matchedFood,
  ...buildPortionAssemblyFields(params),
  ...buildRangeAndModifierFields(params),
  was_self_corrected: params.wasSelfCorrected,
  needs_verification: params.needsVerification,
});
