import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

interface VoiceReviewTriageSummaryProps {
  rowsCount: number;
  reviewCount: number;
  confirmedCount: number;
  textAlign: "left" | "right";
  onConfirmAll: () => void;
}

export const VoiceReviewTriageSummary = ({
  rowsCount,
  reviewCount,
  confirmedCount,
  textAlign,
  onConfirmAll,
}: VoiceReviewTriageSummaryProps) => {
  const { t } = useTranslation();
  if (rowsCount <= 0) return null;
  const hasCounts = reviewCount > 0 || confirmedCount > 0;
  if (!hasCounts) return null;

  return (
    <View
      testID="voice-triage-summary"
      className="mb-2 flex-row items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 dark:bg-zinc-800/70"
    >
      <View className="min-w-0 flex-1">
        <Text
          className="text-xs font-bold text-slate-700 dark:text-zinc-200"
          style={{ textAlign }}
        >
          {reviewCount > 0
            ? t("voice.needsReviewCount", { count: reviewCount })
            : t("voice.confirmedCount", { count: confirmedCount })}
        </Text>
        {reviewCount > 0 && rowsCount > 1 ? (
          <Text
            className="text-[11px] text-slate-500 dark:text-zinc-400"
            style={{ textAlign }}
          >
            {t("voice.reviewPriorityHint")}
          </Text>
        ) : null}
      </View>
      {reviewCount > 0 && rowsCount > 1 ? (
        <TouchableOpacity
          testID="voice-confirm-all-btn"
          accessibilityRole="button"
          onPress={onConfirmAll}
          className="rounded-xl bg-emerald-600 px-2.5 py-1"
        >
          <Text className="text-[11px] font-bold text-white">
            {t("voice.confirmAll")}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};
