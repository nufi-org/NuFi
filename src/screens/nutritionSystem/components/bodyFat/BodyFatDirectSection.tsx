import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CircumferenceSiteReadings } from "@/src/types/nutritionSystem";
import { NumericField } from "../FormControls";

interface BodyFatDirectSectionProps {
  directBodyFatPct: number | null;
  waistReadings: CircumferenceSiteReadings;
  showWaistSecond: boolean;
  onDirectBodyFatPctChange: (value: number | null) => void;
  onToggleWaistVerify: () => void;
  onWaistReadingChange: (index: 0 | 1, value: number | null) => void;
}

export function BodyFatDirectSection({
  directBodyFatPct,
  waistReadings,
  showWaistSecond,
  onDirectBodyFatPctChange,
  onToggleWaistVerify,
  onWaistReadingChange,
}: BodyFatDirectSectionProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-3">
      <NumericField
        label={t("nutritionSystem.body.directBfLabel")}
        value={directBodyFatPct}
        decimal={true}
        min={3}
        max={65}
        placeholder="18.0"
        onChangeNumber={onDirectBodyFatPctChange}
      />

      <View className="gap-1.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="flex-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
            {t("nutritionSystem.body.directWaistLabel")}
          </Text>
          <Pressable
            onPress={onToggleWaistVerify}
            className="rounded-lg border border-gray-300 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Text className="text-[11px] font-semibold text-emerald-700 dark:text-lime-400">
              {showWaistSecond
                ? t("nutritionSystem.body.hideVerifyReading")
                : t("nutritionSystem.body.addVerifyReading")}
            </Text>
          </Pressable>
        </View>
        <View className="flex-row gap-2">
          <NumericField
            compact
            decimal
            value={waistReadings[0]}
            placeholder={t("nutritionSystem.body.readingPlaceholder", {
              num: 1,
            })}
            onChangeNumber={(val) => onWaistReadingChange(0, val)}
          />
          {showWaistSecond ? (
            <NumericField
              compact
              decimal
              value={waistReadings[1]}
              placeholder={t("nutritionSystem.body.readingPlaceholder", {
                num: 2,
              })}
              onChangeNumber={(val) => onWaistReadingChange(1, val)}
            />
          ) : null}
        </View>
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.body.directWaistHint")}
        </Text>
      </View>
    </View>
  );
}
