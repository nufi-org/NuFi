import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceHiddenCalorieSuggestion,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import type { VoiceErrorKind, VoiceFlowState } from "@/src/hooks/useVoiceFoodInput";

export interface VoicePreviewModalProps {
  visible: boolean;
  flowState: VoiceFlowState;
  spokenText: string;
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
  errorKind?: VoiceErrorKind | null;
  errorMessage?: string;
  permissionCanAskAgain?: boolean;
  isSaving?: boolean;
  editingTranscript?: boolean;
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedTimeLabel?: string;
  onChangeMealTime?: (mealTime: FoodMealTime) => void;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onSetEditingTranscript?: (editing: boolean) => void;
  onOpenTextInput?: () => void;
  onStopListening: () => void;
  onSkipPreview: (openEditor?: boolean) => void;
  onCancel: () => void;
  onRetry: () => void;
  onManualSearch: () => void;
  onReparseTranscript: (text: string) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (
    index: number,
    alternative: VoiceParsedAlternative,
  ) => void;
  onAddCompanionSuggestion?: (suggestion: VoiceHiddenCalorieSuggestion) => void;
  onApplyFollowUp?: (commandText: string) => Promise<boolean> | boolean;
  onRemoveItem: (index: number) => void;
  onConfirmSave: () => void;
}
