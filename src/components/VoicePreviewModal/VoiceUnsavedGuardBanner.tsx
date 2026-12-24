import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

export const VoiceUnsavedGuardBanner = ({
  onDismissDiscard,
  onConfirmDiscard,
}: {
  onDismissDiscard: () => void;
  onConfirmDiscard: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <View
      testID="voice-unsaved-guard"
      accessibilityLiveRegion="polite"
      className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
    >
      <Text className="text-xs font-bold text-amber-900 dark:text-amber-200">
        {t("voice.unsavedChangesTitle")}
      </Text>
      <View className="mt-2 flex-row gap-2">
        <TouchableOpacity
          testID="voice-unsaved-keep-btn"
          accessibilityRole="button"
          onPress={onDismissDiscard}
          className="flex-1 items-center rounded-xl bg-white py-1.5 dark:bg-zinc-900"
        >
          <Text className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.unsavedChangesKeep")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="voice-unsaved-discard-btn"
          accessibilityRole="button"
          onPress={onConfirmDiscard}
          className="flex-1 items-center rounded-xl bg-rose-600 py-1.5"
        >
          <Text className="text-xs font-bold text-white">
            {t("voice.unsavedChangesDiscard")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};
