import { useMemo, useState } from "react";
import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import type { VoiceParsedAlternative } from "@/src/utils/voiceMealParser";
import { shouldShowVerifyBadge } from "./voicePreviewModel";
import { resolveVoiceReviewPortionOptions } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import {
  VOICE_LOW_CONFIDENCE_THRESHOLD,
  normalizeVoiceConfidence,
  rankInlineCandidates,
} from "./voiceTriageModel";

function resolveVoiceReviewItemDerived(props: VoiceReviewItemCardProps) {
  const {
    item,
    isExpanded: isExpandedProp,
    isConfirmed: isConfirmedProp,
    isPendingDemotion: isPendingDemotionProp,
    needsReview: needsReviewProp,
    isLowConfidence: isLowConfidenceProp,
    normalizedConfidence: normalizedConfidenceProp,
    showMealChip = false,
    availableMealSlots,
    fallbackMealSlot,
    onChangeItemMealSlot,
  } = props;
  const isConfirmed = isConfirmedProp ?? false;
  const normalizedConfidence =
    normalizedConfidenceProp ?? normalizeVoiceConfidence(item.confidence);
  const isLowConfidence =
    isLowConfidenceProp ?? normalizedConfidence < VOICE_LOW_CONFIDENCE_THRESHOLD;
  const resolvedItemMealSlot = item.meal_slot ?? fallbackMealSlot;
  return {
    isExpanded: isExpandedProp ?? true,
    isConfirmed,
    isPendingDemotion: isPendingDemotionProp ?? false,
    matchedFood: item.matched_food ?? null,
    normalizedConfidence,
    isLowConfidence,
    showVerify: needsReviewProp ?? (!isConfirmed && shouldShowVerifyBadge(item)),
    confidencePercent: Math.round(normalizedConfidence * 100),
    resolvedItemMealSlot,
    canEditItemMeal: Boolean(
      showMealChip &&
        resolvedItemMealSlot &&
        onChangeItemMealSlot &&
        availableMealSlots &&
        availableMealSlots.length > 0,
    ),
  };
}

function createVoiceReviewItemHandlers(params: {
  props: VoiceReviewItemCardProps;
  swapPickerOpen: boolean;
  mealPickerOpen: boolean;
  setSwapPickerOpen: (open: boolean) => void;
  setMealPickerOpen: (open: boolean) => void;
}) {
  const {
    item,
    idx,
    onChangeItemMealSlot,
    onManualSearch,
    onFocusItem,
    onPickerOrEditActiveChange,
    onSelectAlternative,
  } = params.props;
  const { swapPickerOpen, mealPickerOpen, setSwapPickerOpen, setMealPickerOpen } = params;
  const setSwapOpenWithGuard = (open: boolean) => {
    setSwapPickerOpen(open);
    if (open) setMealPickerOpen(false);
    onPickerOrEditActiveChange?.(open);
  };
  const setMealOpenWithGuard = (open: boolean) => {
    setMealPickerOpen(open);
    if (open) setSwapPickerOpen(false);
    onPickerOrEditActiveChange?.(open);
  };
  return {
    toggleSwapPicker: () => setSwapOpenWithGuard(!swapPickerOpen),
    toggleMealPicker: () => setMealOpenWithGuard(!mealPickerOpen),
    handleSelectCandidate: (alt: VoiceParsedAlternative) => {
      onFocusItem?.();
      onSelectAlternative(idx, alt);
      setSwapPickerOpen(false);
      onPickerOrEditActiveChange?.(false);
    },
    handleSelectMealSlot: (slot: FoodMealTime) => {
      onFocusItem?.();
      onChangeItemMealSlot?.(idx, slot);
      setMealPickerOpen(false);
      onPickerOrEditActiveChange?.(false);
    },
    handleManualSearchPress: () => {
      setSwapPickerOpen(false);
      onPickerOrEditActiveChange?.(false);
      onManualSearch?.();
      void item;
    },
  };
}

export const useVoiceReviewItemCard = (props: VoiceReviewItemCardProps) => {
  const { item, availableMealSlots, onChangeItemMealSlot, onManualSearch } = props;
  const derived = resolveVoiceReviewItemDerived(props);
  const {
    isExpanded,
    isConfirmed,
    isPendingDemotion,
    matchedFood,
    normalizedConfidence,
    isLowConfidence,
    showVerify,
    confidencePercent,
    resolvedItemMealSlot,
    canEditItemMeal,
  } = derived;
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [mealPickerOpen, setMealPickerOpen] = useState(false);
  const inlineCandidates = useMemo(() => rankInlineCandidates(item, 5), [item]);
  const portionOptions = useMemo<FoodMeasurement[]>(
    () => resolveVoiceReviewPortionOptions(item.matched_portion, matchedFood),
    [item.matched_portion, matchedFood],
  );
  const shouldShowInlineCandidatePicker =
    (inlineCandidates.length > 0 || Boolean(onManualSearch)) &&
    (swapPickerOpen || (isLowConfidence && !isConfirmed));
  const handlers = createVoiceReviewItemHandlers({
    props,
    swapPickerOpen,
    mealPickerOpen,
    setSwapPickerOpen,
    setMealPickerOpen,
  });
  const { toggleSwapPicker, toggleMealPicker, handleSelectCandidate, handleSelectMealSlot, handleManualSearchPress } = handlers;
  const mealPickerVisible = Boolean(mealPickerOpen && availableMealSlots && onChangeItemMealSlot);

  return {
    isExpanded,
    isConfirmed,
    isPendingDemotion,
    matchedFood,
    swapPickerOpen,
    mealPickerOpen,
    normalizedConfidence,
    isLowConfidence,
    showVerify,
    confidencePercent,
    inlineCandidates,
    portionOptions,
    resolvedItemMealSlot,
    canEditItemMeal,
    mealPickerVisible,
    shouldShowInlineCandidatePicker,
    toggleSwapPicker,
    toggleMealPicker,
    handleSelectCandidate,
    handleSelectMealSlot,
    handleManualSearchPress,
  };
};

export type VoiceReviewItemCardController = ReturnType<
  typeof useVoiceReviewItemCard
>;
