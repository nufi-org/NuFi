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

export const useVoiceReviewItemCard = (props: VoiceReviewItemCardProps) => {
  const {
    item,
    idx,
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
    onManualSearch,
    onFocusItem,
    onPickerOrEditActiveChange,
    onSelectAlternative,
  } = props;

  const isExpanded = isExpandedProp ?? true;
  const isConfirmed = isConfirmedProp ?? false;
  const isPendingDemotion = isPendingDemotionProp ?? false;

  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [mealPickerOpen, setMealPickerOpen] = useState(false);

  const matchedFood = item.matched_food ?? null;
  const normalizedConfidence =
    normalizedConfidenceProp ?? normalizeVoiceConfidence(item.confidence);
  const isLowConfidence =
    isLowConfidenceProp ??
    normalizedConfidence < VOICE_LOW_CONFIDENCE_THRESHOLD;
  const showVerify =
    needsReviewProp ?? (!isConfirmed && shouldShowVerifyBadge(item));
  const confidencePercent = Math.round(normalizedConfidence * 100);

  const inlineCandidates = useMemo(
    () => rankInlineCandidates(item, 5),
    [item],
  );

  const resolvedItemMealSlot = item.meal_slot ?? fallbackMealSlot;
  const canEditItemMeal = Boolean(
    showMealChip &&
      resolvedItemMealSlot &&
      onChangeItemMealSlot &&
      availableMealSlots &&
      availableMealSlots.length > 0,
  );

  const shouldShowInlineCandidatePicker =
    (inlineCandidates.length > 0 || Boolean(onManualSearch)) &&
    (swapPickerOpen || (isLowConfidence && !isConfirmed));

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

  const handleSelectCandidate = (alt: VoiceParsedAlternative) => {
    onFocusItem?.();
    onSelectAlternative(idx, alt);
    setSwapPickerOpen(false);
    onPickerOrEditActiveChange?.(false);
  };

  const handleSelectMealSlot = (slot: FoodMealTime) => {
    onFocusItem?.();
    onChangeItemMealSlot?.(idx, slot);
    setMealPickerOpen(false);
    onPickerOrEditActiveChange?.(false);
  };

  const handleManualSearchPress = () => {
    setSwapPickerOpen(false);
    onPickerOrEditActiveChange?.(false);
    onManualSearch?.();
  };

  const toggleSwapPicker = () => setSwapOpenWithGuard(!swapPickerOpen);
  const toggleMealPicker = () => setMealOpenWithGuard(!mealPickerOpen);
  const mealPickerVisible = Boolean(
    mealPickerOpen && availableMealSlots && onChangeItemMealSlot,
  );

  const portionOptions = useMemo<FoodMeasurement[]>(
    () =>
      resolveVoiceReviewPortionOptions(item.matched_portion, matchedFood),
    [item.matched_portion, matchedFood],
  );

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
