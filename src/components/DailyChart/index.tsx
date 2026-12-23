import { translateText } from "@/src/i18n";
import useSummary from "@/src/query/hooks/useSummary";
import { format } from "date-fns";
import { useEffect } from "react";
import { View, Text } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";

const clampPct = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(Math.max(value, 0), 100)
    : 0;

const DailyChart = ({
  dateRange,
}: {
  dateRange: { start: Date; end: Date };
}) => {
  const { t } = useTranslation();
  const startDateKey = format(dateRange.start, "yyyy-MM-dd");
  const endDateKey = format(dateRange.end, "yyyy-MM-dd");
  const { summary } = useSummary({
    endDate: endDateKey,
    startDate: startDateKey,
  });

  const dayData = summary?.[startDateKey];
  const hasDayData = Boolean(dayData);
  const fatPctValue = clampPct(dayData?.percentageFat);
  const carbPctValue = clampPct(dayData?.percentageCarbohydrate);
  const proteinPctValue = clampPct(dayData?.percentageProtein);

  const emptyOpacity = useSharedValue(hasDayData ? 1 : 0);
  const fatPct = useSharedValue(fatPctValue);
  const carbPct = useSharedValue(carbPctValue);
  const proteinPct = useSharedValue(proteinPctValue);

  useEffect(() => {
    if (!hasDayData) {
      emptyOpacity.value = 0;
      emptyOpacity.value = withTiming(1, { duration: 250 });
    } else {
      emptyOpacity.value = 1;
    }
  }, [startDateKey, hasDayData, emptyOpacity]);

  useEffect(() => {
    fatPct.value = withTiming(fatPctValue, { duration: 400 });
    carbPct.value = withTiming(carbPctValue, { duration: 400 });
    proteinPct.value = withTiming(proteinPctValue, { duration: 400 });
  }, [fatPctValue, carbPctValue, proteinPctValue, fatPct, carbPct, proteinPct]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: emptyOpacity.value,
    };
  });

  const fatBarStyle = useAnimatedStyle(() => {
    return {
      width: `${fatPct.value}%`,
    };
  });

  const carbBarStyle = useAnimatedStyle(() => {
    return {
      width: `${carbPct.value}%`,
    };
  });

  const proteinBarStyle = useAnimatedStyle(() => {
    return {
      width: `${proteinPct.value}%`,
    };
  });

  return (
    <View className="flex-1 items-center">
      {dayData ? (
        <Animated.View className="w-full gap-8 p-4">
          <View className="flex-row items-center justify-between rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <View className="items-center">
              <Text className="text-xl font-bold text-yellow-600 dark:text-yellow-400">
                {t("General.FAT")}
              </Text>
              <Text className="text-lg font-semibold text-gray-600 dark:text-gray-300">
                {dayData.fat.toFixed(1)}
                {translateText(" g ")}
              </Text>
            </View>
            <View className="items-center">
              <Text className="text-xl font-bold text-green-600 dark:text-green-400">
                {t("General.CARBS")}
              </Text>
              <Text className="text-lg font-semibold text-gray-600 dark:text-gray-300">
                {dayData.carbohydrate.toFixed(1)}
                {translateText(" g ")}
              </Text>
            </View>
            <View className="items-center">
              <Text className="text-xl font-bold text-blue-600 dark:text-blue-400">
                {t("General.PROTEIN")}
              </Text>
              <Text className="text-lg font-semibold text-gray-600 dark:text-gray-300">
                {dayData.protein.toFixed(1)}
                {translateText(" g ")}
              </Text>
            </View>
          </View>

          <View className="gap-4">
            <View className="h-8 w-full overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700">
              <Animated.View
                className="h-full bg-yellow-600 dark:bg-yellow-400"
                style={fatBarStyle}
              />
            </View>

            <View className="h-8 w-full overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700">
              <Animated.View
                className="h-full bg-green-600 dark:bg-green-400"
                style={carbBarStyle}
              />
            </View>

            <View className="h-8 w-full overflow-hidden rounded-lg bg-gray-200 dark:bg-gray-700">
              <Animated.View
                className="h-full bg-blue-600 dark:bg-blue-400"
                style={proteinBarStyle}
              />
            </View>
          </View>

          <View className="flex-row items-center justify-between rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              {dayData.percentageFat}
              {translateText("% ")}
            </Text>
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              {dayData.percentageCarbohydrate}
              {translateText("% ")}
            </Text>
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              {dayData.percentageProtein}
              {translateText("% ")}
            </Text>
          </View>
        </Animated.View>
      ) : (
        <Animated.Text
          style={[animatedStyle]}
          className="text-gray-500 dark:text-gray-400"
        >
          {t("General.NO_DATA")}
        </Animated.Text>
      )}
    </View>
  );
};

export default DailyChart;
