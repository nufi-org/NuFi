import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

interface VoiceReviewItemBadgesProps {
  idx: number;
  isConfirmed: boolean;
  isPendingDemotion: boolean;
  isLowConfidence: boolean;
  showVerify: boolean;
  confidencePercent: number;
}

export const VoiceReviewItemBadges = ({
  idx,
  isConfirmed,
  isPendingDemotion,
  isLowConfidence,
  showVerify,
  confidencePercent,
}: VoiceReviewItemBadgesProps) => {
  const { t } = useTranslation();
  return (
    <>
      {isConfirmed || isPendingDemotion ? (
        <View
          testID={`voice-confirmed-badge-${idx}`}
          className="rounded-lg bg-emerald-100 px-2 py-0.5 dark:bg-emerald-900/60"
        >
          <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
            {t("voice.confirmedBadge")}
          </Text>
        </View>
      ) : null}
      {!isConfirmed && isLowConfidence ? (
        <View
          testID={`voice-low-confidence-cue-${idx}`}
          className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
        >
          <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
            {t("voice.lowConfidenceCue", { percent: confidencePercent })}
          </Text>
        </View>
      ) : null}
      {!isConfirmed && showVerify ? (
        <View
          testID={`voice-verify-badge-${idx}`}
          className="rounded-lg bg-amber-100 px-2 py-0.5 dark:bg-amber-900/60"
        >
          <Text className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
            {t("voice.verifyBadge")}
          </Text>
        </View>
      ) : null}
    </>
  );
};
