import React from "react";
import { Pressable, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { VOICE_PREVIEW_DURATION_MS } from "@/src/utils/voiceMealParser";

export const VoiceTranscriptPreviewView = ({
  spokenText,
  targetMealLabel,
  textAlign,
  isDark,
  onCancel,
  onSkipPreview,
}: {
  spokenText: string;
  targetMealLabel?: string;
  textAlign: "left" | "right";
  isDark: boolean;
  onCancel: () => void;
  onSkipPreview: (openEditor?: boolean) => void;
}) => {
  const { t } = useTranslation();

  return (
    <Pressable
      testID="voice-state-transcript-preview"
      onPress={() => onSkipPreview(false)}
      className="py-1"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <View className="h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950/70">
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={18}
              color={isDark ? "#60a5fa" : "#2563eb"}
            />
          </View>
          <View className="min-w-0 flex-1">
            <Text
              className="text-base font-bold text-slate-900 dark:text-zinc-100"
              style={{ textAlign }}
            >
              {t("voice.previewTitle")}
            </Text>
            {targetMealLabel ? (
              <Text
                testID="voice-preview-target-meal-label"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                style={{ textAlign }}
              >
                {t("home.addMeal.ADDING_TO_MEAL", { meal: targetMealLabel })}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          style={{ writingDirection: "ltr", fontVariant: ["tabular-nums"] }}
          className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400"
        >
          {t("voice.previewDuration", { ms: VOICE_PREVIEW_DURATION_MS })}
        </Text>
      </View>

      <View className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3.5 dark:border-blue-900/70 dark:bg-blue-950/40">
        <Text
          testID="voice-preview-transcript"
          accessibilityLiveRegion="polite"
          className="text-base font-semibold text-slate-900 dark:text-zinc-100"
          style={{ textAlign }}
        >
          {spokenText}
        </Text>
      </View>

      <Text className="mt-2.5 text-center text-xs text-slate-500 dark:text-zinc-400">
        {t("voice.previewHint")}
      </Text>

      <View className="mt-4 flex-row gap-2">
        <TouchableOpacity
          testID="voice-preview-cancel-btn"
          accessibilityRole="button"
          onPress={onCancel}
          className="flex-1 items-center rounded-2xl bg-slate-100 py-2.5 dark:bg-zinc-800"
        >
          <Text className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.cancel")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="voice-preview-edit-btn"
          accessibilityRole="button"
          onPress={() => onSkipPreview(true)}
          className="flex-1 items-center rounded-2xl bg-blue-50 py-2.5 dark:bg-blue-950/70"
        >
          <Text className="text-sm font-semibold text-blue-700 dark:text-blue-300">
            {t("voice.edit")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="voice-preview-skip-btn"
          accessibilityRole="button"
          onPress={() => onSkipPreview(false)}
          className="flex-1 items-center rounded-2xl bg-emerald-600 py-2.5"
        >
          <Text className="text-sm font-semibold text-white">
            {t("voice.skip")}
          </Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  );
};
