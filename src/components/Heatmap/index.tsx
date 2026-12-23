import {
  endOfMonth,
  format,
  formatDate,
  isSameMonth,
  isWeekend,
  startOfMonth,
} from "date-fns";
import { useEffect } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { getWeeksOfMonth } from "./utils";
import useSummary from "@/src/query/hooks/useSummary";
import { getDateLocale } from "@/src/i18n/dateLocale";
import { useSelectedLanguage } from "@/src/i18n";
import { useProportionalScale } from "@/src/utils/scaling";

const clampPct = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(Math.max(value, 0), 100)
    : 0;

type SquareProps = {
  isInCurrentMonth: boolean;
  isSelected?: boolean;
  date: Date;
  languageCode: string;
  onPress?: () => void;
  macros?: {
    fat: number;
    protein: number;
    carbohydrate: number;
  };
};

const Square = ({
  isInCurrentMonth,
  isSelected = false,
  date,
  languageCode,
  onPress,
  macros,
}: SquareProps) => {
  const locale = getDateLocale(languageCode);
  const { width } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  const squareSize = responsiveSize(
    Math.round(width / 7) - 8,
    { min: 36, max: 68 },
  );
  const progressWidth = responsiveSize(40, { min: 32, max: 48 });

  return (
    <View
      style={{
        width: squareSize,
        height: squareSize + 10,
        opacity: isInCurrentMonth ? 1 : 0.3,
      }}
    >
      <Pressable
        onPress={onPress}
        testID={`heatmap-day-${format(date, "yyyy-MM-dd")}`}
        className={`h-full w-full items-center justify-evenly rounded-md ${
          isSelected
            ? "border-2 border-emerald-600 bg-emerald-50 dark:border-lime-400 dark:bg-emerald-950/50"
            : isWeekend(date)
              ? "bg-gray-200 dark:bg-gray-900"
              : "bg-gray-100 dark:bg-gray-800"
        }`}
      >
        <View className="items-center justify-center">
          <Text
            style={{ fontSize: responsiveSize(12, { min: 10, max: 14 }) }}
            className="font-semibold text-gray-800 dark:text-gray-100"
          >
            {format(date, "dd")}
          </Text>
          <Text
            style={{ fontSize: responsiveSize(8, { min: 7, max: 10 }) }}
            className="text-gray-800 dark:text-gray-100"
          >
            {format(date, "MMM", { locale })}
          </Text>
          <Text
            style={{ fontSize: responsiveSize(8, { min: 7, max: 10 }) }}
            className="text-gray-500 dark:text-gray-100"
          >
            {format(date, "EE", { locale })}
          </Text>
        </View>

        {/* Combined Macros Progress Bar */}
        <View
          className="h-2 overflow-hidden rounded-full border border-gray-400 bg-gray-200 dark:border-gray-600 dark:bg-gray-700"
          style={{ width: progressWidth, height: responsiveSize(8, { min: 6, max: 10 }) }}
        >
          <View className="h-full flex-row">
            {/* Carbs */}
            <View
              className="h-full bg-green-600 dark:bg-green-400"
              style={{
                width: macros ? `${clampPct(macros.carbohydrate)}%` : "0%",
              }}
            />
            {/* Protein */}
            <View
              className="h-full bg-blue-600 dark:bg-blue-400"
              style={{
                width: macros ? `${clampPct(macros.protein)}%` : "0%",
              }}
            />
            {/* Fat */}
            <View
              className="h-full bg-yellow-600 dark:bg-yellow-400"
              style={{
                width: macros ? `${clampPct(macros.fat)}%` : "0%",
              }}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
};

const Row = ({ children }: { children?: React.ReactNode }) => {
  return (
    <View className="flex-row items-center justify-evenly py-1">
      {children}
    </View>
  );
};

type HeatmapProps = {
  year: number;
  month: number;
  selectedDateKey?: string;
  onPressDate?: (date: Date) => void;
};

const Heatmap = ({
  year,
  month,
  selectedDateKey,
  onPressDate,
}: HeatmapProps) => {
  const language = useSelectedLanguage();
  const selectedMonth = new Date(year, month - 1);

  const firstDay = formatDate(startOfMonth(selectedMonth), "yyyy-MM-dd");
  const lastDay = formatDate(endOfMonth(selectedMonth), "yyyy-MM-dd");

  const { summary } = useSummary({
    startDate: firstDay,
    endDate: lastDay,
  });

  const opacity = useSharedValue(0);

  useEffect(() => {
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: 150 });
  }, [year, month, opacity]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
    };
  });

  const days = getWeeksOfMonth({
    year: year,
    month: month,
  });

  return (
    <Animated.View style={[animatedStyle]}>
      {days.map((week, index) => (
        <Row key={index}>
          {week.map((day) => {
            const dateKey = formatDate(day, "yyyy-MM-dd");
            const dayData = summary?.[dateKey];

            const macros = dayData
              ? {
                  fat: dayData.percentageFat,
                  protein: dayData.percentageProtein,
                  carbohydrate: dayData.percentageCarbohydrate,
                }
              : undefined;

            return (
              <Square
                key={format(day, "dd-MM-yyyy")}
                isInCurrentMonth={isSameMonth(day, new Date(year, month - 1))}
                isSelected={selectedDateKey === dateKey}
                date={day}
                languageCode={language}
                onPress={() => onPressDate?.(day)}
                macros={macros}
              />
            );
          })}
        </Row>
      ))}
    </Animated.View>
  );
};

export default Heatmap;
