import { memo, type ReactNode } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DirectionalSwitch } from "./DirectionalSwitch";

export const SectionCard = memo(function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <View className="gap-0.5">
        <Text className="text-base font-bold text-gray-900 dark:text-white">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
});

type BannerTone = "warning" | "info" | "success";

const BANNER_STYLES: Record<
  BannerTone,
  {
    container: string;
    text: string;
    icon: string;
    iconName:
      | "warning-outline"
      | "checkmark-circle-outline"
      | "information-circle-outline";
  }
> = {
  warning: {
    container:
      "border-amber-300 bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/40",
    text: "text-amber-900 dark:text-amber-200",
    icon: "#D97706",
    iconName: "warning-outline",
  },
  success: {
    container:
      "border-emerald-300 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40",
    text: "text-emerald-900 dark:text-emerald-200",
    icon: "#059669",
    iconName: "checkmark-circle-outline",
  },
  info: {
    container:
      "border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40",
    text: "text-sky-900 dark:text-sky-200",
    icon: "#0284C7",
    iconName: "information-circle-outline",
  },
};

export const NoticeBanner = memo(function NoticeBanner({
  tone = "info",
  title,
  body,
}: {
  tone?: BannerTone;
  title?: string;
  body: string;
}) {
  const styles = BANNER_STYLES[tone];
  return (
    <View
      accessibilityRole={tone === "warning" ? "alert" : undefined}
      className={`flex-row items-start gap-2.5 rounded-xl border p-3 ${styles.container}`}
    >
      <View className="mt-0.5">
        <Ionicons name={styles.iconName} size={18} color={styles.icon} />
      </View>
      <View className="flex-1 gap-0.5">
        {title ? (
          <Text className={`text-xs font-bold ${styles.text}`}>{title}</Text>
        ) : null}
        <Text className={`text-xs leading-4 ${styles.text}`}>{body}</Text>
      </View>
    </View>
  );
});

export const SwitchRow = memo(function SwitchRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3 py-1">
      <Text className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
        {label}
      </Text>
      <DirectionalSwitch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#D1D5DB", true: "#10B981" }}
      />
    </View>
  );
});

export const MetricRow = memo(function MetricRow({
  label,
  value,
  highlight = false,
  isLast = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  isLast?: boolean;
}) {
  return (
    <View
      className={`flex-row items-center justify-between py-1.5 ${
        isLast ? "" : "border-b border-gray-200/70 dark:border-zinc-800"
      }`}
    >
      <Text className="flex-1 text-xs text-gray-600 dark:text-gray-300">
        {label}
      </Text>
      <Text
        style={{ fontVariant: ["tabular-nums"] }}
        className={`text-xs font-bold ${
          highlight
            ? "text-emerald-700 dark:text-lime-400"
            : "text-gray-900 dark:text-white"
        }`}
      >
        {value}
      </Text>
    </View>
  );
});
