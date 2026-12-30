import React from "react";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  getMealTimeMeta,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { FoodItem } from "@/src/utils/voiceMatcher";
import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import { getMealSlotShortLabel } from "./voiceMealSlotOptions";

interface VoiceReviewChevronButtonProps {
  idx: number;
  isExpanded: boolean;
  label: string;
  color?: string;
  onToggleExpand?: () => void;
}

export const VoiceReviewChevronButton = ({
  idx,
  isExpanded,
  label,
  color = "#64748b",
  onToggleExpand,
}: VoiceReviewChevronButtonProps) => {
  const { t } = useTranslation();
  if (!onToggleExpand) return null;
  return (
    <TouchableOpacity
      testID={`voice-item-toggle-${idx}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
      accessibilityLabel={label}
      accessibilityHint={t("voice.toggleDetailsHint")}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      onPress={() => onToggleExpand()}
      className="h-9 w-9 items-center justify-center rounded-xl bg-white/70 dark:bg-zinc-900/70"
    >
      <View
        testID={`voice-chevron-${idx}`}
        style={[
          { transform: [{ rotate: isExpanded ? "0deg" : "180deg" }] },
          Platform.OS === "web"
            ? ({ transitionProperty: "transform", transitionDuration: "180ms" } as never)
            : undefined,
        ]}
      >
        <Ionicons name="chevron-up" size={16} color={color} />
      </View>
    </TouchableOpacity>
  );
};

interface VoiceReviewMealChipProps {
  idx: number;
  canEditItemMeal: boolean;
  resolvedItemMealSlot?: string;
  mealPickerOpen: boolean;
  matchedFood: FoodItem | null;
  item: VoiceParsedItem;
  onToggle: () => void;
}

export const VoiceReviewMealChip = ({
  idx,
  canEditItemMeal,
  resolvedItemMealSlot,
  mealPickerOpen,
  matchedFood,
  item,
  onToggle,
}: VoiceReviewMealChipProps) => {
  const { t, i18n } = useTranslation();
  if (!canEditItemMeal || !resolvedItemMealSlot) return null;
  const chipLabel = getMealSlotShortLabel(resolvedItemMealSlot, t);
  return (
    <TouchableOpacity
      testID={`voice-item-meal-chip-${idx}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: mealPickerOpen }}
      accessibilityLabel={t("voice.changeItemMealLabel", {
        name: matchedFood
          ? localizeFoodDisplayName(matchedFood, i18n.language)
          : item.raw_name,
      })}
      accessibilityHint={t("voice.changeItemMealHint")}
      onPress={onToggle}
      className="flex-row items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <Ionicons name="restaurant-outline" size={11} color="#0f766e" />
      <Text className="text-[10px] font-semibold text-teal-800 dark:text-teal-300">
        {chipLabel}
      </Text>
    </TouchableOpacity>
  );
};

interface VoiceReviewMealSlotPickerProps {
  idx: number;
  visible: boolean;
  availableMealSlots?: readonly FoodMealTime[];
  resolvedItemMealSlot?: string;
  textAlign: "left" | "right";
  onSelectSlot: (slot: FoodMealTime) => void;
}

export const VoiceReviewMealSlotPicker = ({
  idx,
  visible,
  availableMealSlots,
  resolvedItemMealSlot,
  textAlign,
  onSelectSlot,
}: VoiceReviewMealSlotPickerProps) => {
  const { t } = useTranslation();
  if (!visible || !availableMealSlots) {
    return null;
  }
  return (
    <View
      testID={`voice-item-meal-picker-${idx}`}
      className="mt-2 rounded-xl border border-teal-200 bg-white/90 p-2 dark:border-teal-900/60 dark:bg-zinc-900"
    >
      <Text
        className="mb-1.5 text-[11px] font-semibold text-teal-900 dark:text-teal-200"
        style={{ textAlign }}
      >
        {t("voice.itemMealPickerTitle")}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {availableMealSlots.map((slot) => {
          const meta = getMealTimeMeta(slot);
          const selected = resolvedItemMealSlot === slot;
          return (
            <TouchableOpacity
              key={`${idx}-meal-${slot}`}
              testID={`voice-item-meal-option-${idx}-${slot}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onSelectSlot(slot)}
              className={`flex-row items-center gap-1 rounded-lg border px-2 py-1 ${
                selected
                  ? "border-teal-600 bg-teal-600"
                  : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
              }`}
            >
              <Ionicons
                name={meta.iconName}
                size={11}
                color={selected ? "#ffffff" : meta.accentColor}
              />
              <Text
                className={`text-[11px] font-semibold ${
                  selected ? "text-white" : "text-slate-700 dark:text-zinc-200"
                }`}
              >
                {t(meta.shortNameKey)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

interface VoiceReviewInlineCandidateListProps {
  idx: number;
  inlineCandidates: VoiceParsedAlternative[];
  onManualSearch?: () => void;
  onSelectCandidate: (alt: VoiceParsedAlternative) => void;
  onManualSearchPress: () => void;
  textAlign: "left" | "right";
  borderClass: string;
  titleClass: string;
}

export const VoiceReviewInlineCandidateList = ({
  idx,
  inlineCandidates,
  onManualSearch,
  onSelectCandidate,
  onManualSearchPress,
  textAlign,
  borderClass,
  titleClass,
}: VoiceReviewInlineCandidateListProps) => {
  const { t, i18n } = useTranslation();
  if (inlineCandidates.length === 0 && !onManualSearch) return null;
  return (
    <View
      testID={`voice-candidate-picker-${idx}`}
      className="mt-2 rounded-xl border border-amber-200/80 bg-white/80 p-2 dark:border-amber-900/50 dark:bg-zinc-900/80"
    >
      {inlineCandidates.length > 0 ? (
        <>
          <Text
            className={`mb-1.5 text-xs font-medium ${titleClass}`}
            style={{ textAlign }}
          >
            {t("voice.candidateMatchesTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {inlineCandidates.map((alt) => (
              <TouchableOpacity
                key={alt.id}
                testID={`voice-alt-${idx}-${alt.id}`}
                accessibilityRole="button"
                onPress={() => onSelectCandidate(alt)}
                className={`rounded-xl border bg-white px-2.5 py-1.5 dark:bg-zinc-900 ${borderClass}`}
              >
                <Text className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                  {localizeFoodDisplayName(alt, i18n.language)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}
      {onManualSearch ? (
        <TouchableOpacity
          testID={`voice-manual-search-${idx}`}
          accessibilityRole="button"
          onPress={onManualSearchPress}
          className="mt-2 self-start flex-row items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 dark:bg-zinc-800"
        >
          <Ionicons name="search-outline" size={12} color="#334155" />
          <Text className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.manualSearchFallback")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};
