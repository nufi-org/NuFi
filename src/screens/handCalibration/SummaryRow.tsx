import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { TFunction } from "i18next";
import type { HandCalibrationSession } from "@/src/types/handCalibration";

export const SummaryRow: React.FC<{
  label: string;
  value: string;
  emphasize?: boolean;
}> = ({ label, value, emphasize }) => (
  <View className="flex-row items-center justify-between px-4 py-3">
    <Text className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
      {label}
    </Text>
    <Text
      className={`text-xs font-semibold ${
        emphasize
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-neutral-900 dark:text-neutral-100"
      }`}
      style={{ fontVariant: ["tabular-nums"] }}
    >
      {value}
    </Text>
  </View>
);

const REVIEW_BANNER_STYLES = {
  recheck: {
    containerClass:
      "border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/30",
    iconName: "alert-circle-outline",
    darkColor: "#fbbf24",
    lightColor: "#b45309",
    titleClass: "text-amber-800 dark:text-amber-300",
    titleKey: "handCalibration.profile.needsRecalibrationStatus",
  },
  ready: {
    containerClass:
      "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/30",
    iconName: "checkmark-circle-outline",
    darkColor: "#34d399",
    lightColor: "#059669",
    titleClass: "text-emerald-800 dark:text-emerald-300",
    titleKey: "handCalibration.flow.reviewReadyTitle",
  },
} as const;

const CalibrationReviewBanner: React.FC<{
  needsRecheck: boolean;
  isDark: boolean;
  t: TFunction;
}> = ({ needsRecheck, isDark, t }) => {
  const style = needsRecheck
    ? REVIEW_BANNER_STYLES.recheck
    : REVIEW_BANNER_STYLES.ready;
  return (
    <View className={`gap-1.5 rounded-2xl border p-4 ${style.containerClass}`}>
      <View className="flex-row items-center gap-2">
        <Ionicons
          name={style.iconName}
          size={20}
          color={isDark ? style.darkColor : style.lightColor}
        />
        <Text className={`text-sm font-semibold ${style.titleClass}`}>
          {t(style.titleKey)}
        </Text>
      </View>
      <Text className="text-xs text-neutral-700 dark:text-neutral-300">
        {t("handCalibration.flow.reviewSummaryHint")}
      </Text>
    </View>
  );
};

export const CalibrationReviewStep: React.FC<{
  session: HandCalibrationSession;
  needsRecheck: boolean;
  isDark: boolean;
  onOpenAdvancedProfile: () => void;
  t: TFunction;
}> = ({ session, needsRecheck, isDark, onOpenAdvancedProfile, t }) => (
  <View className="gap-4">
    <CalibrationReviewBanner
      needsRecheck={needsRecheck}
      isDark={isDark}
      t={t}
    />

    <View className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
      <SummaryRow
        label={t("handCalibration.measurement.steps.palm")}
        value={t("handCalibration.calibration.cardSizeReadout", {
          w: session.handMetrics.palm.widthMm.toFixed(1),
          h: session.handMetrics.palm.lengthMm.toFixed(1),
        })}
      />
      <SummaryRow
        label={t("handCalibration.measurement.steps.fist")}
        value={t("handCalibration.calibration.cardSizeReadout", {
          w: session.handMetrics.fist.widthMm.toFixed(1),
          h: session.handMetrics.fist.lengthMm.toFixed(1),
        })}
      />
      <SummaryRow
        label={t("handCalibration.measurement.steps.thumb")}
        value={t("handCalibration.measurement.mmValue", {
          val: session.handMetrics.thumb.lengthMm.toFixed(1),
        })}
      />
      <SummaryRow
        label={t("handCalibration.measurement.steps.cuppedHand")}
        value={`${session.handMetrics.cuppedHand.lowerMm.toFixed(0)}–${session.handMetrics.cuppedHand.upperMm.toFixed(0)} ${t("handCalibration.common.unitsMm")}`}
        emphasize
      />
      <SummaryRow
        label={t("handCalibration.flow.screenMethodLabel")}
        value={t(
          `handCalibration.methods.${session.screenCalibration.method}`,
        )}
      />
    </View>

    <Pressable
      accessibilityRole="button"
      onPress={onOpenAdvancedProfile}
      className="min-h-[44px] flex-row items-center justify-center gap-2 rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
    >
      <Ionicons
        name="options-outline"
        size={16}
        color={isDark ? "#d4d4d4" : "#404040"}
      />
      <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
        {t("handCalibration.flow.openAdvancedProfile")}
      </Text>
    </Pressable>
  </View>
);
