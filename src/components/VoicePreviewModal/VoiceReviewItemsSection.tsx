import React from "react";
import { ScrollView } from "react-native";
import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import type { VoiceTriageRow } from "./voiceTriageModel";
import { VOICE_SELECTABLE_MEAL_SLOTS } from "./voiceMealSlotOptions";
import { VoiceReviewEmptyState } from "./VoiceReviewEmptyState";
import { VoiceReviewItemCard } from "./VoiceReviewItemCard";

interface VoiceReviewItemsSectionProps {
  rows: VoiceTriageRow[];
  items: VoiceParsedItem[];
  editingTranscript: boolean;
  hasMultipleMeals: boolean;
  textAlign: "left" | "right";
  selectedMealTime?: FoodMealTime;
  onChangeItemMealSlot?: (index: number, mealSlot: FoodMealTime) => void;
  onManualSearch?: () => void;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onSwitchPortion?: (index: number, measurement: FoodMeasurement) => void;
  onSelectAlternative: (index: number, alt: VoiceParsedAlternative) => void;
  onToggleExpand: (key: string) => void;
  onFocusItem: (key: string) => void;
  onConfirmItem: (key: string) => void;
  onUnconfirmItem: (key: string) => void;
  onPickerOrEditActiveChange: (key: string | null) => void;
}

export const VoiceReviewItemsSection = ({
  rows,
  items,
  editingTranscript,
  hasMultipleMeals,
  textAlign,
  selectedMealTime,
  onChangeItemMealSlot,
  onManualSearch,
  onRemoveItem,
  onUpdateQuantity,
  onSwitchPortion,
  onSelectAlternative,
  onToggleExpand,
  onFocusItem,
  onConfirmItem,
  onUnconfirmItem,
  onPickerOrEditActiveChange,
}: VoiceReviewItemsSectionProps) => {
  if (items.length === 0 && !editingTranscript) {
    return <VoiceReviewEmptyState onManualSearch={onManualSearch} />;
  }
  return (
    <ScrollView
      className="mb-2.5"
      style={{ maxHeight: 300, flexShrink: 1 }}
      showsVerticalScrollIndicator={false}
    >
      {rows.map((row) => (
        <VoiceReviewItemCard
          key={row.key}
          item={row.item}
          idx={row.originalIndex}
          textAlign={textAlign}
          isExpanded={row.isExpanded}
          isConfirmed={row.isConfirmed}
          isPendingDemotion={row.isPendingDemotion}
          needsReview={row.needsReview}
          isLowConfidence={row.isLowConfidence}
          normalizedConfidence={row.normalizedConfidence}
          showMealChip={Boolean(
            onChangeItemMealSlot && (hasMultipleMeals || row.item.meal_slot),
          )}
          availableMealSlots={VOICE_SELECTABLE_MEAL_SLOTS}
          fallbackMealSlot={selectedMealTime}
          onChangeItemMealSlot={onChangeItemMealSlot}
          onManualSearch={onManualSearch}
          onToggleExpand={() => onToggleExpand(row.key)}
          onFocusItem={() => onFocusItem(row.key)}
          onConfirmItem={() => onConfirmItem(row.key)}
          onUnconfirmItem={() => onUnconfirmItem(row.key)}
          onPickerOrEditActiveChange={(active) =>
            onPickerOrEditActiveChange(active ? row.key : null)
          }
          onRemoveItem={onRemoveItem}
          onUpdateQuantity={onUpdateQuantity}
          onSwitchPortion={onSwitchPortion}
          onSelectAlternative={onSelectAlternative}
        />
      ))}
    </ScrollView>
  );
};
