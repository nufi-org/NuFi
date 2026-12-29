import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { CircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";

interface BedtimeSummaryProps {
  testIDPrefix: string;
  resolvedSchedule: CircadianSchedule;
  hasCustomValue: boolean;
  resetLabel?: string;
  onReset: () => void;
}

export const BedtimeSummary = ({
  testIDPrefix,
  resolvedSchedule,
  hasCustomValue,
  resetLabel,
  onReset,
}: BedtimeSummaryProps) => {
  const { t } = useTranslation();
  return (
    <View className="w-full flex-row flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50/70 px-3 py-2 dark:bg-indigo-950/30">
      <Text className="min-w-0 flex-1 text-[11px] font-semibold leading-4 text-indigo-900 dark:text-indigo-200">
        {t("nutritionSystem.bedtime.resolvedPreview", {
          bedtime: resolvedSchedule.bedLocalTime,
          eveningStart: resolvedSchedule.eveningStartLocalTime,
          lastMeal: resolvedSchedule.lastMealCutoffLocalTime,
          tier: t(
            `aiRecommendation.scenarios.circadianTier.${resolvedSchedule.tier}`,
          ),
        })}
      </Text>
      {hasCustomValue && resetLabel ? (
        <Pressable
          testID={`${testIDPrefix}-reset`}
          accessibilityRole="button"
          onPress={onReset}
          className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 active:opacity-80 dark:border-indigo-800 dark:bg-zinc-900"
        >
          <Text className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
            {resetLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};
