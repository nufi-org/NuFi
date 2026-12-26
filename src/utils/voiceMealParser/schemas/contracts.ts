import type { FoodItem, FoodMeasurement } from "../../voiceMatcher";

export const VOICE_PREVIEW_DURATION_MS = 1000;

export type VoiceMealUnit =
  | "piece"
  | "gram"
  | "milliliter"
  | "ounce"
  | "slice"
  | "serving"
  | "cup"
  | "plate"
  | "bowl"
  | "tablespoon"
  | "teaspoon"
  | "scoop"
  | "bottle"
  | "can"
  | "pack";

export interface VoiceParsedAlternative {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  score: number;
  measurements?: readonly FoodMeasurement[];
}

export interface VoiceParsedItem {
  raw_name: string;
  matched_meal_id: string | null;
  quantity: number;
  unit: VoiceMealUnit;
  is_default_quantity: boolean;
  confidence: number;
  quick_options: number[];
  alternatives: VoiceParsedAlternative[];
  /** Attached real catalog food when matched_meal_id !== null */
  matched_food?: FoodItem | null;
  /** Matched real food portion/measurement from the app database when available */
  matched_portion?: FoodMeasurement | null;
  /** Original spoken unit label when matched to a specific portion */
  raw_unit_text?: string;
  /** Excluded/negated modifiers spoken alongside this item (e.g. "without sugar") */
  excluded_modifiers?: string[];
  /** Spoken numeric range bounds when resolved to a midpoint (e.g. "2 to 3 eggs") */
  quantity_range?: { min: number; max: number };
  /** True when the speaker revised this item in the same utterance */
  was_self_corrected?: boolean;
  /** True when quantity/binding should be verified by the user */
  needs_verification?: boolean;
}

export type VoiceParseStatus =
  | "ready_for_review"
  | "no_matches"
  | "empty_transcript";

export interface VoiceRepeatMealRequest {
  scope: "yesterday" | "usual";
  mealTime?:
    | "breakfast"
    | "lunch"
    | "dinner"
    | "snack"
    | "quick_meal"
    | "pre_workout"
    | "post_workout"
    | "drink";
}

export interface VoiceHiddenCalorieSuggestion {
  id: string;
  labelKey: string;
  food: FoodItem;
  quantity: number;
  unit: VoiceMealUnit;
}

export interface VoiceParseResult {
  transcript: string;
  preview_duration_ms: number;
  items: VoiceParsedItem[];
  unmatched_segments: string[];
  status: VoiceParseStatus;
  detected_meal_time?: VoiceRepeatMealRequest["mealTime"];
  repeat_meal_request?: VoiceRepeatMealRequest;
  hidden_suggestions?: VoiceHiddenCalorieSuggestion[];
}

export interface ExtractedQuantity {
  quantity: number;
  unit: VoiceMealUnit;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
  usedNumberWord?: boolean;
  hasFraction?: boolean;
  hasPluralToken?: boolean;
  sizeTag?: "small" | "medium" | "large" | "extra_large";
  portionHint?: string;
  rawUnitToken?: string;
  rangeMin?: number;
  rangeMax?: number;
  excludedModifiers?: string[];
  foodTokens: string[];
  hadLeadingQuantity: boolean;
  hadTrailingQuantity: boolean;
}

export type MatchedBySource = "catalog" | "unmatched";

export interface InternalMatchDebugMeta {
  confidence: number;
  matchedBy: MatchedBySource;
  reasons: readonly string[];
}

export interface BuiltVoiceItemResult {
  item: VoiceParsedItem;
  meta: InternalMatchDebugMeta;
}

export interface ScoreQueryResult {
  best: { food: FoodItem; score: number } | null;
  alternatives: VoiceParsedAlternative[];
}
