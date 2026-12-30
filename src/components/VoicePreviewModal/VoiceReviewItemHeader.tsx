import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  VoiceReviewChevronButton,
  VoiceReviewMealChip,
} from "./VoiceReviewItemControls";
import { VoiceReviewItemBadges } from "./VoiceReviewItemBadges";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";
import type { VoiceReviewItemPresentation } from "./voiceReviewItemModel";

interface VoiceReviewItemHeaderProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
  toggleLabel: string;
}

export const VoiceReviewItemHeader = ({
  card,
  props,
  presentation,
  toggleLabel,
}: VoiceReviewItemHeaderProps) => {
  const { idx, item, textAlign } = props;
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View className="min-w-0 flex-1">
        <VoiceReviewItemTitle
          card={card}
          idx={idx}
          item={item}
          matchedFood={card.matchedFood}
          textAlign={textAlign}
          presentation={presentation}
        />
        {!card.isExpanded ? (
          <VoiceReviewCompactMacros
            idx={idx}
            textAlign={textAlign}
            presentation={presentation}
          />
        ) : null}
      </View>
      <VoiceReviewItemActions
        idx={idx}
        isExpanded={card.isExpanded}
        toggleLabel={toggleLabel}
        onToggleExpand={props.onToggleExpand}
        onRemoveItem={props.onRemoveItem}
      />
    </View>
  );
};

interface VoiceReviewItemTitleProps {
  card: VoiceReviewItemCardController;
  idx: number;
  item: VoiceReviewItemCardProps["item"];
  matchedFood: VoiceReviewItemCardController["matchedFood"];
  textAlign: "left" | "right";
  presentation: VoiceReviewItemPresentation;
}

const VoiceReviewItemTitle = ({
  card,
  idx,
  item,
  matchedFood,
  textAlign,
  presentation,
}: VoiceReviewItemTitleProps) => (
  <View className="flex-row items-center justify-between gap-2">
    <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
      <Text
        className="text-sm font-bold text-slate-900 dark:text-zinc-100"
        style={{ textAlign }}
        numberOfLines={card.isExpanded ? undefined : 1}
      >
        {presentation.displayName}
      </Text>
      <VoiceReviewItemBadges
        idx={idx}
        isConfirmed={card.isConfirmed}
        isPendingDemotion={card.isPendingDemotion}
        isLowConfidence={card.isLowConfidence}
        showVerify={card.showVerify}
        confidencePercent={card.confidencePercent}
      />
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
);

interface VoiceReviewCompactMacrosProps {
  idx: number;
  textAlign: "left" | "right";
  presentation: VoiceReviewItemPresentation;
}

const VoiceReviewCompactMacros = ({
  idx,
  textAlign,
  presentation,
}: VoiceReviewCompactMacrosProps) => {
  const { t } = useTranslation();
  return (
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
  );
};

interface VoiceReviewItemActionsProps {
  idx: number;
  isExpanded: boolean;
  toggleLabel: string;
  onToggleExpand?: () => void;
  onRemoveItem: (index: number) => void;
}

const VoiceReviewItemActions = ({
  idx,
  isExpanded,
  toggleLabel,
  onToggleExpand,
  onRemoveItem,
}: VoiceReviewItemActionsProps) => {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-1">
      <VoiceReviewChevronButton
        idx={idx}
        isExpanded={isExpanded}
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
  );
};
