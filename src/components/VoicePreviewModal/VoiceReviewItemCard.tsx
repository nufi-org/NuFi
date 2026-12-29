import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import {
  VoiceReviewChevronButton,
  VoiceReviewMealChip,
  VoiceReviewMealSlotPicker,
} from "./VoiceReviewItemControls";
import { VoiceReviewItemDetails } from "./VoiceReviewItemDetails";
import { VoiceUnmatchedItemCard } from "./VoiceUnmatchedItemCard";
import { buildVoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import { useVoiceReviewItemCard } from "./useVoiceReviewItemCard";

export type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";

export const VoiceReviewItemCard = (props: VoiceReviewItemCardProps) => {
  const { t, i18n } = useTranslation();
  const card = useVoiceReviewItemCard(props);
  const { item, idx, textAlign, onToggleExpand, onRemoveItem, availableMealSlots } = props;
  const matchedFood = card.matchedFood;

  if (!item.matched_meal_id || !matchedFood) {
    return <VoiceUnmatchedItemCard card={card} props={props} />;
  }

  const presentation = buildVoiceReviewItemPresentation({
    item,
    matchedFood,
    showVerify: card.showVerify,
    t,
    language: i18n.language,
  });
  const toggleLabel = t(
    card.isExpanded ? "voice.collapseItem" : "voice.expandItem",
    { name: presentation.displayName },
  );
  const cardContainerClass =
    card.showVerify && !card.isConfirmed
      ? "mb-2.5 rounded-2xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/50 dark:bg-amber-950/20"
      : "mb-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30";

  return (
    <View testID={`voice-meal-card-${idx}`} className={cardContainerClass}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
              <Text
                className="text-sm font-bold text-slate-900 dark:text-zinc-100"
                style={{ textAlign }}
                numberOfLines={card.isExpanded ? undefined : 1}
              >
                {presentation.displayName}
              </Text>
              {card.isConfirmed || card.isPendingDemotion ? (
                <View
                  testID={`voice-confirmed-badge-${idx}`}
                  className="rounded-lg bg-emerald-100 px-2 py-0.5 dark:bg-emerald-900/60"
                >
                  <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                    {t("voice.confirmedBadge")}
                  </Text>
                </View>
              ) : null}
              {!card.isConfirmed && card.isLowConfidence ? (
                <View
                  testID={`voice-low-confidence-cue-${idx}`}
                  className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
                >
                  <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    {t("voice.lowConfidenceCue", { percent: card.confidencePercent })}
                  </Text>
                </View>
              ) : null}
              {!card.isConfirmed && card.showVerify ? (
                <View
                  testID={`voice-verify-badge-${idx}`}
                  className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
                >
                  <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    {t("voice.verifyBadge")}
                  </Text>
                </View>
              ) : null}
              <VoiceReviewMealChip
                idx={idx}
                canEditItemMeal={card.canEditItemMeal}
                resolvedItemMealSlot={card.resolvedItemMealSlot}
                mealPickerOpen={card.mealPickerOpen}
                matchedFood={matchedFood}
                item={item}
                onToggle={card.toggleMealPicker}
              />
            </View>

            <View className="rounded-xl bg-white px-2.5 py-1 dark:bg-zinc-900">
              <Text
                testID={`voice-card-qty-${idx}`}
                style={{ fontVariant: ["tabular-nums"], writingDirection: "ltr" }}
                className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
              >
                {presentation.qtyLabel}
              </Text>
            </View>
          </View>

          {!card.isExpanded ? (
            <Text
              testID={`voice-compact-macros-${idx}`}
              style={{ fontVariant: ["tabular-nums"], textAlign }}
              className="mt-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300"
              numberOfLines={1}
            >
              {t("voice.compactMacrosLine", {
                calories: presentation.caloriesLabel,
                macros: presentation.macrosSummaryLabel,
              })}
            </Text>
          ) : null}
        </View>

        <View className="flex-row items-center gap-1">
          <VoiceReviewChevronButton
            idx={idx}
            isExpanded={card.isExpanded}
            label={toggleLabel}
            onToggleExpand={onToggleExpand}
          />
          <TouchableOpacity
            testID={`voice-remove-item-${idx}`}
            onPress={() => onRemoveItem(idx)}
            accessibilityRole="button"
            accessibilityLabel={t("voice.removeItem")}
            className="p-0.5"
          >
            <Ionicons name="close-circle-outline" size={19} color="#64748b" />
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
        <VoiceReviewItemDetails
          card={card}
          props={props}
          presentation={presentation}
        />
      ) : null}
    </View>
  );
};
