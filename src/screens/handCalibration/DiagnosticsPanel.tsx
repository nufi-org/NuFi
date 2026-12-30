import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { DiagnosticCheckItem } from "@/src/utils/handCalibration";

export interface DiagnosticsPanelProps {
  items: readonly DiagnosticCheckItem[];
  onRun: () => void;
}

const DIAGNOSTIC_STATUS_STYLES = {
  pass: {
    iconName: "checkmark-circle-outline",
    darkColor: "#34d399",
    lightColor: "#059669",
    statusKey: "statusPass",
    statusColorClass: "text-emerald-700 dark:text-emerald-400",
  },
  warn: {
    iconName: "alert-circle-outline",
    darkColor: "#fbbf24",
    lightColor: "#b45309",
    statusKey: "statusWarn",
    statusColorClass: "text-amber-700 dark:text-amber-400",
  },
  fail: {
    iconName: "close-circle-outline",
    darkColor: "#f87171",
    lightColor: "#dc2626",
    statusKey: "statusFail",
    statusColorClass: "text-red-700 dark:text-red-400",
  },
} as const;

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({
  items,
  onRun,
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  return (
    <View className="gap-4">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.diagnostics.title")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onRun}
          className="min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handCalibration.diagnostics.runButton")}
          </Text>
        </Pressable>
      </View>

      <View className="divide-y divide-neutral-200 overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
        {items.map((item) => {
          const style = DIAGNOSTIC_STATUS_STYLES[item.status];
          const iconColor = isDark ? style.darkColor : style.lightColor;

          return (
            <View
              key={item.code}
              className="flex-row items-center justify-between gap-3 px-4 py-3"
            >
              <View className="flex-1 flex-row items-center gap-2.5">
                <Ionicons name={style.iconName} size={18} color={iconColor} />
                <Text className="flex-1 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                  {t(`handCalibration.diagnostics.checks.${item.code}`)}
                </Text>
              </View>
              <View className="items-end">
                <Text
                  className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {item.valueLabel}
                </Text>
                <Text className={`text-[11px] ${style.statusColorClass}`}>
                  {t(`handCalibration.diagnostics.${style.statusKey}`)}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
};

export default DiagnosticsPanel;
