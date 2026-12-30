import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import {
  computeGaugeModel,
  resolveUlLabelKey,
  resolveUlLabelParams,
} from "./micronutrientCardModel";

const GaugeBars = ({ item, gauge }: {
  item: MicronutrientAnalyzedItem;
  gauge: ReturnType<typeof computeGaugeModel>;
}) => (
  <View className="relative h-2.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
    {gauge.fillRatio > 0 ? (
      <View
        style={{ width: `${Math.round(gauge.fillRatio * 100)}%` }}
        className={`h-full rounded-full ${STATUS_STYLE_BAR[item.status]}`}
      />
    ) : null}
    <View
      style={{ left: `${Math.round(gauge.targetPinRatio * 100)}%` }}
      className="absolute bottom-0 top-0 w-0.5 bg-gray-900 dark:bg-white"
    />
    {gauge.ulPinRatio !== null ? (
      <View
        style={{ left: `${Math.round(gauge.ulPinRatio * 100)}%` }}
        className="absolute bottom-0 top-0 w-0.5 bg-rose-600 dark:bg-rose-400"
      />
    ) : null}
  </View>
);

const STATUS_STYLE_BAR: Record<MicronutrientAnalyzedItem["status"], string> = {
  optimal: "bg-emerald-500",
  attention_low: "bg-amber-500",
  attention_high: "bg-amber-500",
  critical_low: "bg-rose-500",
  critical_high: "bg-rose-500",
  no_data: "bg-gray-300 dark:bg-zinc-700",
};

const IntakeFooterText = ({ item, unitLabel }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
}) => {
  const { t } = useTranslation();
  if (item.todayIntake !== null && item.weeklyAverageIntake !== null) {
    return (
      <>
        {t("nutritionSystem.micros.hub.todayAndWeeklyRow", {
          today: item.todayIntake,
          weekly: item.weeklyAverageIntake,
          unit: unitLabel,
        })}
      </>
    );
  }
  return (
    <>
      {t("nutritionSystem.micros.driLabel", {
        type: item.driType,
        val: item.baseDri,
        unit: unitLabel,
      })}
    </>
  );
};

export const MicronutrientCardGauge = ({ item, unitLabel, expanded, isDark }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
  expanded: boolean;
  isDark: boolean;
}) => {
  const { t } = useTranslation();
  const gauge = computeGaugeModel(item);
  return (
    <View className="gap-1">
      <GaugeBars item={item} gauge={gauge} />
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="text-[11px] font-medium tabular-nums text-gray-600 dark:text-gray-300">
          <IntakeFooterText item={item} unitLabel={unitLabel} />
        </Text>
        <View className="flex-row items-center gap-1">
          <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
            {t(resolveUlLabelKey(item), resolveUlLabelParams(item, unitLabel))}
          </Text>
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={14}
            color={isDark ? "#9CA3AF" : "#6B7280"}
          />
        </View>
      </View>
    </View>
  );
};
