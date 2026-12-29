import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { VoiceReviewMealSlotPicker } from "./VoiceReviewItemControls";
import { VoiceReviewItemDetails } from "./VoiceReviewItemDetails";
import { VoiceReviewItemHeader } from "./VoiceReviewItemHeader";
import { VoiceUnmatchedItemCard } from "./VoiceUnmatchedItemCard";
import { buildVoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import { useVoiceReviewItemCard } from "./useVoiceReviewItemCard";

export type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";

const resolveCardContainerClass = (
  showVerify: boolean,
  isConfirmed: boolean,
): string =>
  showVerify && !isConfirmed
    ? "mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/50 dark:bg-amber-950/20"
    : "mb-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30";

export const VoiceReviewItemCard = (props: VoiceReviewItemCardProps) => {
  const { t, i18n } = useTranslation();
  const card = useVoiceReviewItemCard(props);
  const { item, idx, textAlign, availableMealSlots } = props;
  if (!item.matched_meal_id || !card.matchedFood) {
    return <VoiceUnmatchedItemCard card={card} props={props} />;
  }
  const presentation = buildVoiceReviewItemPresentation({
    item,
    matchedFood: card.matchedFood,
    showVerify: card.showVerify,
    t,
    language: i18n.language,
  });
  const toggleLabel = t(
    card.isExpanded ? "voice.collapseItem" : "voice.expandItem",
    { name: presentation.displayName },
  );

  return (
    <View
      testID={`voice-meal-card-${idx}`}
      className={resolveCardContainerClass(card.showVerify, card.isConfirmed)}
    >
      <VoiceReviewItemHeader
        card={card}
        props={props}
        presentation={presentation}
        toggleLabel={toggleLabel}
      />
      <VoiceReviewMealSlotPicker
        idx={idx}
        visible={card.mealPickerVisible}
        availableMealSlots={availableMealSlots}
        resolvedItemMealSlot={card.resolvedItemMealSlot}
        textAlign={textAlign}
        onSelectSlot={card.handleSelectMealSlot}
      />
      {card.isExpanded ? (
        <VoiceReviewItemDetails
          card={card}
          props={props}
          presentation={presentation}
        />
      ) : null}
    </View>
  );
};
