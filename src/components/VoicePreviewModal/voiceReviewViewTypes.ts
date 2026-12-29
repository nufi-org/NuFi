import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceHiddenCalorieSuggestion,
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import type { VoiceTotals } from "./voicePreviewModel";

export interface VoiceReviewViewProps {
  reviewSessionKey?: string;
  spokenText: string;
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedMealTimes?: readonly string[];
  detectedTimeLabel?: string;
  editingTranscript: boolean;
  isSaving: boolean;
  items: VoiceParsedItem[];
  matchedCount: number;
  totals: VoiceTotals;
  draftTranscript: string;
  canUndo: boolean;
  canRedo: boolean;
  validationError: "empty" | "too_long" | null;
  confirmDiscardOpen: boolean;
  hiddenSuggestions?: VoiceHiddenCalorieSuggestion[];
  isRepeatMeal?: boolean;
  textAlign: "left" | "right";
  onSetEditingTranscript?: (editing: boolean) => void;
  onChangeMealTime?: (mealTime: FoodMealTime) => void;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onManualSearch?: () => void;
  onChangeDraft: (text: string) => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
  onReparse: () => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  onCancel: () => void;
  onConfirmDiscard: () => void;
  onDismissDiscard: () => void;
  onConfirmSave: () => void;
}
