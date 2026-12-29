import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import type { WaterDisplayUnit } from "../waterLoggingLogic";

const WATER_DROP_ICON = require("@/src/assets/icons/water_drop.png");

export function TopBar({
  unit,
  unitLabel,
  onSelectUnit,
}: {
  unit: WaterDisplayUnit;
  unitLabel: string;
  onSelectUnit: (nextUnit: WaterDisplayUnit) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="z-20 flex-row items-center justify-between gap-2 pb-2">
      <View className="flex-row items-center gap-2">
        <Image
          source={WATER_DROP_ICON}
          style={{ width: 18, height: 18 }}
          resizeMode="contain"
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <ConsumedAtChip testID="add-water-consumed-at-chip" />
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("home.addWater.units.toggleA11y")}
        className="flex-row rounded-full bg-slate-100 p-0.5 dark:bg-zinc-900"
      >
        {(["ml", "oz"] as WaterDisplayUnit[]).map((candidate) => {
          const selected = unit === candidate;
          return (
            <Pressable
              key={candidate}
              testID={`add-water-unit-${candidate}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onSelectUnit(candidate)}
              className={`rounded-full px-3 py-1.5 ${
                selected ? "bg-sky-600 dark:bg-sky-500" : "bg-transparent"
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  selected
                    ? "text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {t(`home.addWater.units.${candidate}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
