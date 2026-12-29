import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BEDTIME_PRESETS } from "./bedtimeModel";

interface BedtimePresetsProps {
  testIDPrefix: string;
  displayedHHMM: string;
  onSelectPreset: (preset: string) => void;
}

export const BedtimePresets = ({
  testIDPrefix,
  displayedHHMM,
  onSelectPreset,
}: BedtimePresetsProps) => {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5">
      <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
        {t("nutritionSystem.bedtime.presetsLabel")}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {BEDTIME_PRESETS.map((preset) => {
          const isSelected = displayedHHMM === preset;
          const buttonClassName = isSelected
            ? "border-indigo-600 bg-indigo-600 dark:border-indigo-500 dark:bg-indigo-500"
            : "border-gray-200 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800";
          const textClassName = isSelected
            ? "text-white"
            : "text-gray-700 dark:text-gray-200";
          return (
            <Pressable
              key={preset}
              testID={`${testIDPrefix}-preset-${preset.replace(":", "")}`}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelectPreset(preset)}
              className={`rounded-lg border px-2.5 py-1.5 ${buttonClassName}`}
            >
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className={`text-xs font-bold ${textClassName}`}
              >
                {preset}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};
