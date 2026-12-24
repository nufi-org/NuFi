import type { FoodItem } from "../../voiceMatcher";

export const VOICE_PREVIEW_DURATION_MS = 1000;

export type VoiceMealUnit =
  | "piece"
  | "gram"
  | "serving"
  | "cup"
  | "plate"
  | "bowl"
  | "tablespoon";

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
  /** True when the speaker revised this item in the same utterance */
  was_self_corrected?: boolean;
  /** True when quantity/binding should be verified by the user */
  needs_verification?: boolean;
}

export type VoiceParseStatus =
  | "ready_for_review"
  | "no_matches"
  | "empty_transcript";

export interface VoiceParseResult {
  transcript: string;
  preview_duration_ms: number;
  items: VoiceParsedItem[];
  unmatched_segments: string[];
  status: VoiceParseStatus;
}

export interface ExtractedQuantity {
  quantity: number;
  unit: VoiceMealUnit;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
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
