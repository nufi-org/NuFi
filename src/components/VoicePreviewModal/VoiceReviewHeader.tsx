import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import {
  getMealTimeMeta,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";
import { VOICE_SELECTABLE_MEAL_SLOTS } from "./voiceMealSlotOptions";

interface VoiceReviewHeaderProps {
  targetMealLabel?: string;
  selectedMealTime?: FoodMealTime;
  detectedTimeLabel?: string;
  editingTranscript: boolean;
  isSaving: boolean;
  isRepeatMeal?: boolean;
  textAlign: "left" | "right";
  headerMealAndTimeText?: string;
  onSetEditingTranscript?: (editing: boolean) => void;
  onChangeMealTime?: (mealTime: FoodMealTime) => void;
}

export const VoiceReviewHeader = ({
  targetMealLabel,
  selectedMealTime,
  detectedTimeLabel,
  editingTranscript,
  isSaving,
  isRepeatMeal,
  textAlign,
  headerMealAndTimeText,
  onSetEditingTranscript,
  onChangeMealTime,
}: VoiceReviewHeaderProps) => {
  const { t } = useTranslation();

  return (
    <>
      <View className="flex-row items-center justify-between pb-2">
        <View className="min-w-0 flex-1 pe-2">
          <Text
            className="text-lg font-bold text-slate-900 dark:text-zinc-100"
            style={{ textAlign }}
          >
            {t("voice.analysisTitle")}
          </Text>
          {headerMealAndTimeText ? (
            <Text
              testID="voice-target-meal-label"
              className="mt-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              style={{ textAlign }}
            >
              {headerMealAndTimeText}
            </Text>
          ) : detectedTimeLabel ? (
            <Text
              testID="voice-detected-time-label"
              className="mt-0.5 text-xs font-semibold text-sky-700 dark:text-sky-400"
              style={{ textAlign }}
            >
              {detectedTimeLabel}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          testID="voice-toggle-edit-transcript-btn"
          accessibilityRole="button"
          onPress={() => onSetEditingTranscript?.(!editingTranscript)}
          className="rounded-xl bg-slate-100 px-2.5 py-1.5 dark:bg-zinc-800"
        >
          <Text className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.edit")}
          </Text>
        </TouchableOpacity>
      </View>

      <View className="mb-2.5">
        <ConsumedAtChip
          variant="form"
          disabled={isSaving}
          testID="voice-consumed-at-chip"
        />
      </View>

      {onChangeMealTime && !targetMealLabel ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mb-2.5 shrink-0"
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ gap: 6, alignItems: "center", paddingVertical: 2 }}
        >
          {VOICE_SELECTABLE_MEAL_SLOTS.map((slot) => {
            const meta = getMealTimeMeta(slot);
            const isSelected = selectedMealTime === slot;
            return (
              <TouchableOpacity
                key={slot}
                testID={`voice-meal-slot-${slot}`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => onChangeMealTime(slot)}
                className={`flex-row items-center gap-1 rounded-xl border px-2.5 py-1 ${
                  isSelected
                    ? "border-emerald-600 bg-emerald-600"
                    : "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
                }`}
              >
                <Ionicons
                  name={meta.iconName}
                  size={13}
                  color={isSelected ? "#ffffff" : meta.accentColor}
                />
                <Text
                  className={`text-xs font-semibold ${
                    isSelected
                      ? "text-white"
                      : "text-slate-700 dark:text-zinc-200"
                  }`}
                >
                  {t(meta.shortNameKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {isRepeatMeal ? (
        <View
          testID="voice-repeat-hint"
          className="mb-2.5 rounded-xl bg-sky-50 px-3 py-1.5 dark:bg-sky-950/40"
        >
          <Text
            className="text-xs font-medium text-sky-800 dark:text-sky-200"
            style={{ textAlign }}
          >
            {t("voice.repeatLoadedHint")}
          </Text>
        </View>
      ) : null}
    </>
  );
};
