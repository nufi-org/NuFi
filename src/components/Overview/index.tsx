import { Text, View } from "react-native";
import ChartCircle from "../ChartCircle";
import ChartLine from "../ChartLine";
import useMeals from "@/src/query/hooks/useMeals";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import { Food } from "@/src/screens/home/types";
import useMe from "@/src/query/hooks/useMe";
import { cn } from "@/src/utils/cn";
import { IconColors } from "@/src/constants/Colors";
import { useTranslation } from "react-i18next";
import { translateText } from "@/src/i18n";

type OverviewProps = {
  startDate: string;
  endDate: string;
};

const Overview = ({ startDate, endDate }: OverviewProps) => {
  const { t } = useTranslation();
  const { meals } = useMeals({
    startDate,
    endDate,
  });

  const { me } = useMe();

  const totalCalories = calculateTotalCalories(meals as Record<string, Food[]>);

  const total = me?.nutritionalNeed?.calories || 2400;
  const consumedCalories = totalCalories.total.energy;
  const macroNutrients = {
    carbs: totalCalories.total.carbs || 0,
    protein: totalCalories.total.protein || 0,
    fat: totalCalories.total.fat || 0,
  };

  const maximumNutrients = {
    carbs: me?.nutritionalNeed?.carbs || 300,
    protein: me?.nutritionalNeed?.protein || 100,
    fat: me?.nutritionalNeed?.fat || 100,
  };

  return (
    <View className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <View className="flex-row items-center justify-between px-3 py-3">
        <View className="flex-1 items-center justify-center">
          <Text className="text-xl font-black text-gray-900 dark:text-gray-100">
            {total}
          </Text>
          <Text className="mt-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
            {t("Overview.TOTAL")}
          </Text>
        </View>

        <ChartCircle calorie={consumedCalories} total={total} />

        <View className="flex-1 items-center justify-center">
          <Text
            className={cn("text-xl font-black text-gray-900 dark:text-gray-100", {
              "text-rose-500 dark:text-rose-400": total < consumedCalories,
            })}
          >
            {Math.abs(total - consumedCalories)}
          </Text>
          <Text
            className={cn("mt-0.5 text-xs font-medium", {
              "text-gray-500 dark:text-gray-400": total >= consumedCalories,
              "text-rose-500 dark:text-rose-400": total < consumedCalories,
            })}
          >
            {total > consumedCalories
              ? t("Overview.REMAINING")
              : t("Overview.EXCEEDED")}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center justify-around border-t border-gray-100 bg-gray-50/70 px-2 py-2.5 dark:border-zinc-800 dark:bg-zinc-800/80">
        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.carbohydrate }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.CARBS")}
            </Text>
          </View>
          <Text className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200">
            {macroNutrients.carbs.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.carbs}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine value={macroNutrients.carbs / maximumNutrients.carbs} />
        </View>

        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.protein }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.PROTEIN")}
            </Text>
          </View>
          <Text className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200">
            {macroNutrients.protein.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.protein}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine
            value={macroNutrients.protein / maximumNutrients.protein}
          />
        </View>

        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.fat }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.FAT")}
            </Text>
          </View>
          <Text className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200">
            {macroNutrients.fat.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.fat}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine value={macroNutrients.fat / maximumNutrients.fat} />
        </View>
      </View>
    </View>
  );
};

export default Overview;
