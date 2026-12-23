import { translateText } from "@/src/i18n";
import useSummary from "@/src/query/hooks/useSummary";
import { eachDayOfInterval, format } from "date-fns";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";

const BAR_COLORS = {
  fat: "bg-yellow-300 dark:bg-yellow-400",
  carbs: "bg-green-300 dark:bg-green-400",
  protein: "bg-blue-300 dark:bg-blue-400",
};

type MacroKey = keyof typeof BAR_COLORS;
type WeeklyChartProps = {
  dateRange: {
    start: Date;
    end: Date;
  };
  selectedDateKey?: string;
  onPressDate?: (date: Date) => void;
};

const Bar = ({
  percentage,
  name,
  label,
}: {
  percentage: number;
  name: MacroKey;
  label: string;
}) => {
  const clampedPercentage = Number.isFinite(percentage)
    ? Math.min(Math.max(percentage, 0), 100)
    : 0;
  const heightPct = useSharedValue(clampedPercentage);

  useEffect(() => {
    heightPct.value = withTiming(clampedPercentage, { duration: 350 });
  }, [clampedPercentage, heightPct]);

  const animatedHeight = useAnimatedStyle(() => {
    return {
      height: `${heightPct.value}%`,
    };
  });

  return (
    <Animated.View
      className={`min-h-3 w-full justify-center ${BAR_COLORS[name]} rounded-lg`}
      style={animatedHeight}
    >
      <Animated.Text className="text-center text-xs text-black dark:text-black">
        {clampedPercentage > 20 ? translateText(`${clampedPercentage}% ${"\n"}`) : ""}
        {label}
      </Animated.Text>
    </Animated.View>
  );
};

const EmptyBar = ({ label }: { label: string }) => {
  return (
    <View className="h-full min-h-3 w-full justify-center rounded-lg border border-dashed border-gray-300 bg-gray-100 dark:border-zinc-700 dark:bg-zinc-800/80">
      <Text className="rotate-90 text-center text-xs font-medium text-gray-500 dark:text-zinc-400">
        {label}
      </Text>
    </View>
  );
};

const WeeklyChart = ({
  dateRange,
  selectedDateKey,
  onPressDate,
}: WeeklyChartProps) => {
  const { t, i18n } = useTranslation();
  const locale = getDateLocale(i18n.language);
  const days = eachDayOfInterval({
    start: dateRange.start,
    end: dateRange.end,
  });

  const { summary } = useSummary({
    endDate: format(dateRange.end, "yyyy-MM-dd"),
    startDate: format(dateRange.start, "yyyy-MM-dd"),
  });

  if (!summary) {
    return null;
  }

  return (
    <View className="flex-1 flex-row items-center justify-center gap-2">
      {days.map((day) => {
        const formattedDate = format(day, "yyyy-MM-dd");

        const daySummary = summary[formattedDate];
        const isDataAvailable =
          !daySummary ||
          !(
            daySummary.percentageFat +
            daySummary.percentageCarbohydrate +
            daySummary.percentageProtein
          );

        const isSelected = selectedDateKey === formattedDate;

        return (
          <Pressable
            accessibilityRole="button"
            testID={`weekly-chart-day-${formattedDate}`}
            onPress={() => onPressDate?.(day)}
            className={`h-full flex-1 items-center justify-center rounded-lg p-0.5 ${
              isSelected
                ? "border-2 border-emerald-600 bg-emerald-50/60 dark:border-lime-400 dark:bg-emerald-950/30"
                : ""
            }`}
            key={formattedDate}
          >
            <Animated.View className="bg-transparent w-full flex-1 gap-2 pb-10">
              {!isDataAvailable ? (
                <>
                  <Bar
                    percentage={daySummary.percentageFat}
                    name="fat"
                    label={t("General.FAT")}
                  />
                  <Bar
                    percentage={daySummary.percentageCarbohydrate}
                    name="carbs"
                    label={t("General.CARBS")}
                  />
                  <Bar
                    percentage={daySummary.percentageProtein}
                    name="protein"
                    label={t("General.PROTEIN")}
                  />
                </>
              ) : (
                <>
                  <EmptyBar label={t("General.NO_DATA")} />
                </>
              )}
            </Animated.View>
            <View className="p-2">
              <Text className="text-center text-lg font-semibold text-black dark:text-white">
                {format(day, "dd")}
              </Text>
              <Text className="text-center text-sm text-black dark:text-white">
                {format(day, "EE", { locale })}
              </Text>
              <Text className="text-center text-sm text-black dark:text-white">
                {format(day, "MMM", { locale })}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

export default WeeklyChart;
