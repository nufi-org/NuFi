import React from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

export const VoicePermissionRequestView = ({
  onCancel,
  onOpenTextInput,
}: {
  onCancel: () => void;
  onOpenTextInput?: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <View
      testID="voice-state-requesting-permission"
      accessibilityLiveRegion="polite"
      className="items-center py-2"
    >
      <View className="mb-3 h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60">
        <Ionicons name="mic-outline" size={30} color="#059669" />
      </View>
      <Text className="text-center text-base font-bold text-slate-900 dark:text-zinc-100">
        {t("voice.requestingPermissionTitle")}
      </Text>
      <Text className="mt-1.5 text-center text-sm text-slate-600 dark:text-zinc-300">
        {t("voice.requestingPermissionMessage")}
      </Text>
      <ActivityIndicator
        className="mt-4"
        size="small"
        color="#059669"
      />
      <View className="mt-5 w-full gap-2">
        {onOpenTextInput ? (
          <TouchableOpacity
            testID="voice-type-quietly-btn"
            accessibilityRole="button"
            onPress={onOpenTextInput}
            className="w-full flex-row items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Ionicons name="create-outline" size={16} color="#059669" />
            <Text className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              {t("voice.typeQuietly")}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          testID="voice-permission-cancel-btn"
          accessibilityRole="button"
          onPress={onCancel}
          className="w-full items-center rounded-2xl bg-slate-100 py-3 dark:bg-zinc-800"
        >
          <Text className="text-sm font-semibold text-slate-700 dark:text-zinc-200">
            {t("voice.cancel")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};
