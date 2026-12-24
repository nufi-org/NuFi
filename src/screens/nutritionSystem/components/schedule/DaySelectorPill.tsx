import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import type { DayExertionTier, DayOfWeek } from "@/src/types/nutritionSystem";
import { isTrainingTier } from "./scheduleViewModel";

export interface DaySelectorPillProps {
  day: DayOfWeek;
  label: string;
  tier: DayExertionTier;
  active: boolean;
  onSelect: (day: DayOfWeek) => void;
}

export const DaySelectorPill = memo(function DaySelectorPill({
  day,
  label,
  tier,
  active,
  onSelect,
}: DaySelectorPillProps) {
  const dotClass = isTrainingTier(tier)
    ? active
      ? "bg-white dark:bg-black"
      : "bg-emerald-500"
    : tier === "light"
      ? "bg-sky-400"
      : "bg-gray-300 dark:bg-zinc-600";

  return (
    <Pressable
      testID={`schedule-day-pill-${day}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(day)}
      className={`min-w-[44px] flex-1 items-center rounded-xl border py-2 ${
        active
          ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
          : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
      }`}
    >
      <Text
        className={`text-xs font-bold ${
          active
            ? "text-white dark:text-black"
            : "text-gray-800 dark:text-gray-200"
        }`}
      >
        {label}
      </Text>
      <View className={`mt-1 h-1.5 w-1.5 rounded-full ${dotClass}`} />
    </Pressable>
  );
});
