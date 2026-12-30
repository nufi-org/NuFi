import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { TREND_ICON, formatSignedDelta, isWeeklyEvaluated } from "./micronutrientCardModel";

const resolveDeltaClass = (item: MicronutrientAnalyzedItem, isCritical: boolean): string => {
  if (item.status === "optimal") return "text-emerald-700 dark:text-emerald-300";
  if (isCritical) return "text-rose-700 dark:text-rose-300";
  return "text-amber-700 dark:text-amber-300";
};

const IntakeSummary = ({ item, unitLabel }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
}) => {
  const { t } = useTranslation();
  const labelKey = isWeeklyEvaluated(item)
    ? "nutritionSystem.micros.hub.evaluatedWeeklyLabel"
    : "nutritionSystem.micros.hub.todayIntakeLabel";
  const valueContent =
    item.evaluatedIntake !== null
      ? t("nutritionSystem.micros.hub.valueWithTarget", {
          actual: item.evaluatedIntake,
          target: item.personalizedTarget,
          unit: unitLabel,
        })
      : t("nutritionSystem.micros.hub.noIntakeWithTarget", {
          target: item.personalizedTarget,
          unit: unitLabel,
        });
  return (
    <View className="gap-0.5">
      <Text className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
        {t(labelKey)}
      </Text>
      <Text className="font-mono text-sm font-extrabold tabular-nums text-gray-900 dark:text-white">
        {valueContent}
      </Text>
      {item.targetShiftReasonKey ? (
        <Text
          testID={`micro-shift-reason-${item.id}`}
          className="mt-0.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300"
        >
          {t(item.targetShiftReasonKey, item.targetShiftParams ?? {})}
        </Text>
      ) : null}
    </View>
  );
};

const DeltaSummary = ({ item, unitLabel, isCritical }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
  isCritical: boolean;
}) => {
  const { t } = useTranslation();
  const trend = TREND_ICON[item.trendDirection];
  return (
    <View className="items-end gap-0.5">
      {item.delta !== null ? (
        <Text className={`text-xs font-extrabold tabular-nums ${resolveDeltaClass(item, isCritical)}`}>
          {formatSignedDelta(item.delta, item.deltaPct, unitLabel)}
        </Text>
      ) : (
        <Text className="text-xs font-semibold text-gray-400 dark:text-gray-500">
          {t("nutritionSystem.micros.hub.noDeltaLabel")}
        </Text>
      )}
      {item.evaluatedIntake !== null ? (
        <View className="flex-row items-center gap-1">
          <Ionicons name={trend.icon} size={12} color={trend.color} />
          <Text className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
            {t(trend.key)}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

export const MicronutrientCardMetrics = ({ item, unitLabel, isCritical }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
  isCritical: boolean;
}) => (
  <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2 dark:bg-zinc-950/70">
    <IntakeSummary item={item} unitLabel={unitLabel} />
    <DeltaSummary item={item} unitLabel={unitLabel} isCritical={isCritical} />
  </View>
);
