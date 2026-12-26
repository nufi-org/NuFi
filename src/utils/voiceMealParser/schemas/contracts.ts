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

export type VoiceTimeOfDayPeriod =
  | "dawn"
  | "morning"
  | "noon"
  | "midday"
  | "afternoon"
  | "evening"
  | "night";

export interface VoiceTimeClock {
  hour: number;
  minute: number;
}

export interface VoiceConfiguredMealSlot {
  id: string;
  order?: number;
  semanticKey?: string;
  semanticType?: string;
  label?: string;
  aliases?: readonly string[];
}

export interface VoiceParsedItem {
  /** Optional stable identifier retained across candidate swaps and async updates */
  item_id?: string;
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
  /** Canonical meal slot ID attached to this item (supports multi-meal utterances) */
  meal_slot?: string;
  /** True when the user manually changed this item's meal slot */
  is_meal_slot_manual?: boolean;
  /** Parent catalog item ID when this item was disambiguated as a sub-part */
  parent_context_id?: string;
  /** Normalized sub-part key (e.g. "egg_white", "egg_yolk") */
  sub_part_key?: string;
  /** True when resolved via bidirectional context binding from a sibling token */
  resolved_from_context?: boolean;
  /** True when size was omitted on a clear countable item and defaulted to medium */
  size_defaulted?: boolean;
  /** Resolved size modifier when explicitly spoken or defaulted */
  resolved_size?: "small" | "medium" | "large" | "extra_large";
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
  /** Ordered unique canonical meal slot IDs detected across the utterance */
  detected_meal_times?: string[];
  /** Independently extracted time-of-day period (never clobbers meal slot) */
  detected_time_of_day?: VoiceTimeOfDayPeriod;
  /** Independently extracted clock time when explicitly spoken */
  detected_time_clock?: VoiceTimeClock;
  /** Raw matched time-of-day phrase/cue */
  detected_time_label?: string;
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
