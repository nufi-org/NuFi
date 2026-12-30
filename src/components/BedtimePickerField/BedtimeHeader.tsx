import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

interface BedtimeHeaderProps {
  title: string;
  subtitle?: string;
  hasCustomValue: boolean;
  sourceBadgeText: string;
  isDark: boolean;
}

export const BedtimeHeader = ({
  title,
  subtitle,
  hasCustomValue,
  sourceBadgeText,
  isDark,
}: BedtimeHeaderProps) => {
  const badgeClassName = hasCustomValue
    ? "bg-indigo-100 dark:bg-indigo-950/70"
    : "bg-gray-100 dark:bg-zinc-800";
  const badgeTextClassName = hasCustomValue
    ? "text-indigo-800 dark:text-indigo-200"
    : "text-gray-600 dark:text-gray-300";
  return (
    <View className="w-full flex-row items-start justify-between gap-2">
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Ionicons
            name="moon-outline"
            size={16}
            color={isDark ? "#A5B4FC" : "#4338CA"}
          />
          <Text className="min-w-0 flex-1 text-sm font-extrabold text-gray-900 dark:text-white">
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View className={`max-w-[46%] shrink rounded-lg px-2 py-1 ${badgeClassName}`}>
        <Text className={`text-[11px] font-bold ${badgeTextClassName}`}>
          {sourceBadgeText}
        </Text>
      </View>
    </View>
  );
};
