import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  VoiceReviewChevronButton,
  VoiceReviewInlineCandidateList,
  VoiceReviewMealChip,
  VoiceReviewMealSlotPicker,
} from "./VoiceReviewItemControls";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";

interface VoiceUnmatchedItemCardProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
}

export const VoiceUnmatchedItemCard = ({
  card,
  props,
}: VoiceUnmatchedItemCardProps) => {
  const { t } = useTranslation();
  const {
    item,
    idx,
    textAlign,
    onToggleExpand,
    onRemoveItem,
    availableMealSlots,
    onManualSearch,
  } = props;
  const unmatchedTitle = t("voice.unmatchedItem", {
    title: t("voice.unmatchedTitle"),
    name: item.raw_name,
  });
  const toggleLabel = t(
    card.isExpanded ? "voice.collapseItem" : "voice.expandItem",
    { name: item.raw_name },
  );

  return (
    <View
      testID={`voice-unmatched-card-${idx}`}
      className="mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Text
              className="text-sm font-bold text-amber-900 dark:text-amber-200"
              style={{ textAlign }}
              numberOfLines={card.isExpanded ? undefined : 1}
            >
              {card.isExpanded ? unmatchedTitle : item.raw_name}
            </Text>
            <View
              testID={`voice-verify-badge-${idx}`}
              className="rounded-lg bg-amber-200/80 px-2 py-0.5 dark:bg-amber-900/70"
            >
              <Text className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                {t("voice.unmatchedShort")}
              </Text>
            </View>
            {card.isLowConfidence ? (
              <View
                testID={`voice-low-confidence-cue-${idx}`}
                className="rounded-lg bg-amber-100 px-1.5 py-0.5 dark:bg-amber-900/60"
              >
                <Text className="text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  {t("voice.lowConfidenceCue", { percent: card.confidencePercent })}
                </Text>
              </View>
            ) : null}
            <VoiceReviewMealChip
              idx={idx}
              canEditItemMeal={card.canEditItemMeal}
              resolvedItemMealSlot={card.resolvedItemMealSlot}
              mealPickerOpen={card.mealPickerOpen}
              matchedFood={card.matchedFood}
              item={item}
              onToggle={card.toggleMealPicker}
            />
          </View>
        </View>

        <View className="flex-row items-center gap-1">
          <VoiceReviewChevronButton
            idx={idx}
            isExpanded={card.isExpanded}
            label={toggleLabel}
            color="#b45309"
            onToggleExpand={onToggleExpand}
          />
          <TouchableOpacity
            testID={`voice-remove-item-${idx}`}
            onPress={() => onRemoveItem(idx)}
            accessibilityRole="button"
            accessibilityLabel={t("voice.removeItem")}
            className="p-1"
          >
            <Ionicons name="close-circle" size={18} color="#d97706" />
          </TouchableOpacity>
        </View>
      </View>

      <VoiceReviewMealSlotPicker
        idx={idx}
        visible={card.mealPickerVisible}
        availableMealSlots={availableMealSlots}
        resolvedItemMealSlot={card.resolvedItemMealSlot}
        textAlign={textAlign}
        onSelectSlot={card.handleSelectMealSlot}
      />

      {card.isExpanded ? (
        <VoiceReviewInlineCandidateList
          idx={idx}
          inlineCandidates={card.inlineCandidates}
          onManualSearch={onManualSearch}
          onSelectCandidate={card.handleSelectCandidate}
          onManualSearchPress={card.handleManualSearchPress}
          textAlign={textAlign}
          borderClass="border-amber-300 dark:border-amber-800"
          titleClass="text-amber-800 dark:text-amber-300"
        />
      ) : null}
    </View>
  );
};
