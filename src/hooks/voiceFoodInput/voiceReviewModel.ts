import {
  resolveMealSlotOverrideUpdate,
  resolveTimeOverrideUpdate,
  type VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import {
  inferMealTimeFromDate,
  normalizeFoodMealTime,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";
import type { MealTime } from "@/src/screens/home/types";

export const hasMatchedVoiceItems = (
  items: VoiceParseResult["items"],
): boolean =>
  items.some((item) => Boolean(item.matched_meal_id && item.matched_food));

export const resolveBaseMealSlot = ({
  effectiveOverrideMeal,
  targetMealTime,
  detectedMealTime,
  submitDate,
}: {
  effectiveOverrideMeal: { slot: FoodMealTime } | null;
  targetMealTime?: MealTime;
  detectedMealTime?: string;
  submitDate: Date;
}): FoodMealTime => {
  if (effectiveOverrideMeal) return effectiveOverrideMeal.slot;
  if (targetMealTime && targetMealTime !== "supplements") {
    return normalizeFoodMealTime(targetMealTime);
  }
  if (detectedMealTime) return normalizeFoodMealTime(detectedMealTime);
  return inferMealTimeFromDate(submitDate);
};

export const resolveSelectedMealSlotState = ({
  effectiveOverrideMeal,
  targetMealTime,
  detectedMealTime,
  submitDate,
}: {
  effectiveOverrideMeal: { slot: FoodMealTime; sourceDetected?: string } | null;
  targetMealTime?: MealTime;
  detectedMealTime?: string;
  submitDate: Date;
}) => {
  const baseSlot = resolveBaseMealSlot({
    effectiveOverrideMeal,
    targetMealTime,
    detectedMealTime,
    submitDate,
  });
  const hasNewDetectedSlot = Boolean(
    effectiveOverrideMeal &&
      detectedMealTime &&
      detectedMealTime !== effectiveOverrideMeal.sourceDetected,
  );
  return resolveMealSlotOverrideUpdate({
    currentSlotId: baseSlot,
    isManuallyOverridden: Boolean(effectiveOverrideMeal),
    nextDetectedSlotId:
      effectiveOverrideMeal && !hasNewDetectedSlot
        ? undefined
        : detectedMealTime,
  });
};

export const resolveTimeOverrideState = ({
  effectiveOverrideTime,
  detectedTimeLabel,
}: {
  effectiveOverrideTime: { time: string; sourceDetected?: string } | null;
  detectedTimeLabel?: string;
}) => {
  const hasNewDetectedTime = Boolean(
    effectiveOverrideTime &&
      detectedTimeLabel &&
      detectedTimeLabel !== effectiveOverrideTime.sourceDetected,
  );
  return resolveTimeOverrideUpdate({
    currentTime: effectiveOverrideTime?.time,
    isManuallyOverridden: Boolean(effectiveOverrideTime),
    nextTime:
      effectiveOverrideTime && !hasNewDetectedTime
        ? undefined
        : detectedTimeLabel,
  });
};

export const resolveExplicitSelectedMealTime = ({
  effectiveOverrideMeal,
  selectedMealTime,
  targetMealTime,
  detectedMealTime,
}: {
  effectiveOverrideMeal: unknown;
  selectedMealTime: FoodMealTime;
  targetMealTime?: MealTime;
  detectedMealTime?: string;
}): FoodMealTime | undefined => {
  if (effectiveOverrideMeal) return selectedMealTime;
  if (!targetMealTime && detectedMealTime) {
    return normalizeFoodMealTime(detectedMealTime);
  }
  return undefined;
};

export const buildDefaultVoiceParseResult = (
  transcript: string,
  items: VoiceParseResult["items"],
  previewDurationMs: number,
): VoiceParseResult => ({
  transcript,
  preview_duration_ms: previewDurationMs,
  items,
  unmatched_segments: [],
  status: "ready_for_review",
});

export const buildFollowUpParseResult = ({
  previous,
  fallbackTranscript,
  items,
  hiddenSuggestions,
  previewDurationMs,
}: {
  previous: VoiceParseResult | null;
  fallbackTranscript: string;
  items: VoiceParseResult["items"];
  hiddenSuggestions: VoiceParseResult["hidden_suggestions"];
  previewDurationMs: number;
}): VoiceParseResult => ({
  ...(previous ?? buildDefaultVoiceParseResult(fallbackTranscript, items, previewDurationMs)),
  items,
  unmatched_segments: items
    .filter((it) => it.matched_meal_id === null)
    .map((it) => it.raw_name),
  hidden_suggestions: hiddenSuggestions,
});
