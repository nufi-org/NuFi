import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

interface VoiceReviewEmptyStateProps {
  onManualSearch?: () => void;
}

export const VoiceReviewEmptyState = ({
  onManualSearch,
}: VoiceReviewEmptyStateProps) => {
  const { t } = useTranslation();
  return (
    <View
      testID="voice-empty-review-state"
      className="mb-3 items-center rounded-2xl border border-slate-200 bg-slate-50 px-4 py-5 dark:border-zinc-700 dark:bg-zinc-800/60"
    >
      <Ionicons name="search-outline" size={24} color="#64748b" />
      <Text className="mt-2 text-center text-sm font-bold text-slate-800 dark:text-zinc-100">
        {t("voice.emptyReviewTitle")}
      </Text>
      <Text className="mt-1 text-center text-xs text-slate-500 dark:text-zinc-400">
        {t("voice.emptyReviewMessage")}
      </Text>
      {onManualSearch ? (
        <TouchableOpacity
          testID="voice-empty-manual-search-btn"
          accessibilityRole="button"
          onPress={onManualSearch}
          className="mt-3 rounded-xl bg-emerald-600 px-4 py-2"
        >
          <Text className="text-xs font-bold text-white">
            {t("voice.manualSearchFallback")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};
