import type { MealTime } from "@/src/screens/home/types";

export type VoiceFlowState =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "transcript_preview"
  | "review_cards"
  | "error_fallback";

export type VoiceErrorKind =
  | "permission_denied"
  | "https_required"
  | "no_mic_found"
  | "network"
  | "no_speech"
  | "recording_error"
  | "no_matches"
  | "save_error";

export interface VoiceUndoState {
  mealId: string;
  itemCount: number;
  status: "saved" | "undone";
}

export interface UseVoiceFoodInputOptions {
  enabled?: boolean;
  targetMealTime?: MealTime;
  preserveTimestampOnExit?: boolean;
  onSaved?: () => void;
  onManualSearch?: () => void;
}
