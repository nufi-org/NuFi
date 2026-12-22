import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { DiagnosticCheckItem } from "@/src/utils/handCalibration";

export interface DiagnosticsPanelProps {
  items: readonly DiagnosticCheckItem[];
  onRun: () => void;
}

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
          const iconName =
            item.status === "pass"
              ? "checkmark-circle-outline"
              : item.status === "warn"
                ? "alert-circle-outline"
                : "close-circle-outline";
          const iconColor =
            item.status === "pass"
              ? isDark
                ? "#34d399"
                : "#059669"
              : item.status === "warn"
                ? isDark
                  ? "#fbbf24"
                  : "#b45309"
                : isDark
                  ? "#f87171"
                  : "#dc2626";
          const statusKey =
            item.status === "pass"
              ? "statusPass"
              : item.status === "warn"
                ? "statusWarn"
                : "statusFail";
          const statusColorClass =
            item.status === "pass"
              ? "text-emerald-700 dark:text-emerald-400"
              : item.status === "warn"
                ? "text-amber-700 dark:text-amber-400"
                : "text-red-700 dark:text-red-400";

          return (
            <View
              key={item.code}
              className="flex-row items-center justify-between gap-3 px-4 py-3"
            >
              <View className="flex-1 flex-row items-center gap-2.5">
                <Ionicons name={iconName} size={18} color={iconColor} />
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
                <Text className={`text-[11px] ${statusColorClass}`}>
                  {t(`handCalibration.diagnostics.${statusKey}`)}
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
