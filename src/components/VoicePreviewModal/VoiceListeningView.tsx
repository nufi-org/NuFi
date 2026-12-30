import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

export const VoiceListeningView = ({
  spokenText,
  targetMealLabel,
  textAlign,
  onCancel,
  onStopListening,
  onOpenTextInput,
}: {
  spokenText: string;
  targetMealLabel?: string;
  textAlign: "left" | "right";
  onCancel: () => void;
  onStopListening: () => void;
  onOpenTextInput?: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <View testID="voice-state-listening" className="items-center py-2">
      <View className="mb-3 h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/60">
        <Ionicons name="mic" size={32} color="#dc2626" />
      </View>
      <Text className="text-lg font-bold text-slate-900 dark:text-zinc-100">
        {t("voice.listening")}
      </Text>
      {targetMealLabel ? (
        <Text
          testID="voice-listening-target-meal-label"
          className="mt-0.5 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-400"
        >
          {t("home.addMeal.ADDING_TO_MEAL", { meal: targetMealLabel })}
        </Text>
      ) : null}
      <Text className="mt-1 text-center text-xs text-slate-500 dark:text-zinc-400">
        {t("voice.listeningHint")}
      </Text>

      {spokenText ? (
        <View className="mt-4 w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 dark:bg-zinc-800">
          <Text
            accessibilityLiveRegion="polite"
            className="text-sm font-medium text-slate-800 dark:text-zinc-100"
            style={{ textAlign }}
          >
            {spokenText}
          </Text>
        </View>
      ) : null}

      <View className="mt-5 w-full gap-2">
        <View className="flex-row gap-2.5">
          <TouchableOpacity
            testID="voice-cancel-btn"
            accessibilityRole="button"
            onPress={onCancel}
            className="flex-1 items-center rounded-2xl bg-slate-100 py-3 dark:bg-zinc-800"
          >
            <Text className="font-semibold text-slate-700 dark:text-zinc-200">
              {t("voice.cancel")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="voice-stop-btn"
            accessibilityRole="button"
            onPress={onStopListening}
            className="flex-1 items-center rounded-2xl bg-red-600 py-3"
          >
            <Text className="font-semibold text-white">
              {t("voice.stopListening")}
            </Text>
          </TouchableOpacity>
        </View>
        {onOpenTextInput ? (
          <TouchableOpacity
            testID="voice-type-quietly-btn"
            accessibilityRole="button"
            onPress={onOpenTextInput}
            className="w-full flex-row items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Ionicons name="create-outline" size={16} color="#059669" />
            <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {t("voice.typeQuietly")}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};
