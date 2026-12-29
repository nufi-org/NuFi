import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import {
  formatVolumeNumber,
  type WaterDisplayUnit,
} from "../waterLoggingLogic";

interface ScaleTick {
  ratio: number;
  ml: number;
}

export function HeroScaleRuler({
  scaleTicks,
  unit,
  heroVesselId,
  capacityMl,
}: {
  scaleTicks: ScaleTick[];
  unit: WaterDisplayUnit;
  heroVesselId: string;
  capacityMl: number;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="add-water-scale-ticks"
      accessibilityLabel={t("home.addWater.labels.scaleLabel")}
      className="mt-2.5 w-full px-2"
    >
      <View className="h-0.5 w-full rounded-full bg-sky-100 dark:bg-zinc-800" />
      <View className="flex-row items-start justify-between">
        {scaleTicks.map((tick, index) => (
          <View
            key={`${heroVesselId}-${capacityMl}-${unit}-${tick.ratio}`}
            testID={`add-water-scale-tick-${index}`}
            className="items-center"
          >
            <View className="h-2 w-0.5 rounded-full bg-sky-400/80 dark:bg-sky-500/80" />
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="mt-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400"
            >
              {formatVolumeNumber(tick.ml, unit)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
