import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { STATUS_STYLE } from "./micronutrientCardModel";

export const MicronutrientCardHeader = ({ item, responsiveSize }: {
  item: MicronutrientAnalyzedItem;
  responsiveSize: (size: number, options: { min: number; max: number }) => number;
}) => {
  const { t } = useTranslation();
  const style = STATUS_STYLE[item.status];
  const cadenceKey =
    item.cadence === "daily"
      ? "nutritionSystem.micros.hub.cadenceDaily"
      : "nutritionSystem.micros.hub.cadenceWeekly";
  const categoryKey =
    item.category === "primary_exertion"
      ? "nutritionSystem.micros.hub.categoryExertion"
      : "nutritionSystem.micros.hub.categoryBaseline";
  return (
    <View className="flex-row items-start justify-between gap-2">
      <View className="flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-1.5">
          <Text className="text-sm font-extrabold text-gray-900 dark:text-white">
            {t(item.nameKey)}
          </Text>
          <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
            <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
              {t(cadenceKey)}
            </Text>
          </View>
        </View>
        <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
          {t(categoryKey)}
        </Text>
      </View>
      <View className={`flex-row items-center gap-1 rounded-xl px-2.5 py-1 ${style.pillClass}`}>
        <Ionicons
          name={style.icon}
          size={responsiveSize(14, { min: 12, max: 16 })}
          color={style.iconColor}
        />
        <Text className={`text-[11px] font-extrabold ${style.textClass}`}>
          {t(style.labelKey)}
        </Text>
      </View>
    </View>
  );
};
