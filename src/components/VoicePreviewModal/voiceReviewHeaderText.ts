import type { TFunction } from "i18next";
import type { FoodMealTime } from "@/src/screens/addMeal/selectionUtils";
import { getMealTimeMeta } from "@/src/screens/addMeal/selectionUtils";
import { getMealSlotShortLabel } from "./voiceMealSlotOptions";

export function resolveVoiceReviewHeaderMealText(params: {
  t: TFunction;
  activeMealSlots: readonly string[];
  hasMultipleMeals: boolean;
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedTimeLabel?: string;
}): string | undefined {
  const { t, activeMealSlots, hasMultipleMeals, targetMealLabel, selectedMealTime, detectedTimeLabel } = params;
  if (targetMealLabel) {
    return buildMealAndTimeText(t, targetMealLabel, detectedTimeLabel);
  }
  if (hasMultipleMeals) {
    const joined = activeMealSlots
      .map((slot) => getMealSlotShortLabel(slot, t))
      .join(t("voice.multiMealSeparator"));
    return buildMealAndTimeText(t, joined, detectedTimeLabel);
  }
  if (!selectedMealTime) return undefined;
  const selectedMeta = getMealTimeMeta(selectedMealTime);
  return buildMealAndTimeText(t, t(selectedMeta.shortNameKey), detectedTimeLabel);
}

function buildMealAndTimeText(
  t: TFunction,
  mealLabel: string,
  detectedTimeLabel?: string,
): string {
  const addingText = t("home.addMeal.ADDING_TO_MEAL", { meal: mealLabel });
  if (!detectedTimeLabel) return addingText;
  return `${addingText}${t("voice.multiMealSeparator")}${detectedTimeLabel}`;
}
