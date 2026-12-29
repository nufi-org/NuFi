import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";

export interface VoiceReviewItemCardProps {
  item: VoiceParsedItem;
  idx: number;
  textAlign: "left" | "right";
  isExpanded?: boolean;
  isConfirmed?: boolean;
  isPendingDemotion?: boolean;
  needsReview?: boolean;
  isLowConfidence?: boolean;
  normalizedConfidence?: number;
  showMealChip?: boolean;
  availableMealSlots?: readonly FoodMealTime[];
  fallbackMealSlot?: FoodMealTime;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onManualSearch?: () => void;
  onToggleExpand?: () => void;
  onFocusItem?: () => void;
  onConfirmItem?: () => void;
  onUnconfirmItem?: () => void;
  onPickerOrEditActiveChange?: (active: boolean) => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
}
