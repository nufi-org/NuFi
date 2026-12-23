import { WeightHistory } from "@/src/query/hooks/useMe";
import { useProportionalScale } from "@/src/utils/scaling";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Defs, LinearGradient, Path, Stop, Svg } from "react-native-svg";
import {
  buildWeightChartGeometry,
  CHART_HEIGHT,
  HORIZONTAL_PADDING,
  PLOT_BOTTOM,
  PLOT_TOP,
  POINT_SPACING,
  type ChartMetrics,
} from "./weightChartGeometry";
import { WeightChartGridLines, WeightChartPoints } from "./WeightChartParts";

const WeightChart = ({ data }: { data: WeightHistory[] }) => {
  const { width: viewportWidth } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  const { t, i18n } = useTranslation();

  const metrics: ChartMetrics = useMemo(
    () => ({
      chartHeight: responsiveSize(CHART_HEIGHT, { min: 196, max: 260 }),
      plotTop: responsiveSize(PLOT_TOP, { min: 24, max: 36 }),
      plotBottom: responsiveSize(PLOT_BOTTOM, { min: 150, max: 200 }),
      pointSpacing: responsiveSize(POINT_SPACING, { min: 56, max: 76 }),
      horizontalPadding: responsiveSize(HORIZONTAL_PADDING, {
        min: 28,
        max: 44,
      }),
      dateFontSize: responsiveSize(10, { min: 9, max: 12 }),
    }),
    [responsiveSize],
  );

  const geometry = useMemo(
    () =>
      data.length > 0
        ? buildWeightChartGeometry(data, metrics, viewportWidth)
        : null,
    [data, metrics, viewportWidth],
  );

  if (!geometry) {
    return (
      <View className="items-center p-6">
        <Text className="text-center text-gray-500 dark:text-gray-400">
          {t("weightHistory.NO_ENTRIES")}
        </Text>
      </View>
    );
  }

  return (
    <View className="flex">
      <ScrollView
        horizontal
        bounces={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      >
        <Svg width={geometry.chartWidth} height={metrics.chartHeight}>
          <Defs>
            <LinearGradient id="weight-gradient" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#4ade80" stopOpacity="0.4" />
              <Stop offset="1" stopColor="#4ade80" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <WeightChartGridLines
            chartWidth={geometry.chartWidth}
            metrics={metrics}
            points={geometry.points}
            language={i18n.language}
          />
          {geometry.points.length > 1 ? (
            <>
              <Path
                d={geometry.areaPath}
                fill="url(#weight-gradient)"
                stroke="none"
              />
              <Path
                d={geometry.linePath}
                fill="none"
                stroke="#4ade80"
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          ) : null}
          <WeightChartPoints points={geometry.points} />
        </Svg>
      </ScrollView>
    </View>
  );
};

export default WeightChart;
