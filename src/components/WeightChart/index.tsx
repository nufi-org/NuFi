import { WeightHistory } from "@/src/query/hooks/useMe";
import { useTranslation } from "react-i18next";
import { Fragment } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Svg,
  Text as SvgText,
} from "react-native-svg";
import { format } from "date-fns";
import { getDateLocale } from "@/src/i18n/dateLocale";

const CHART_HEIGHT = 220;
const PLOT_TOP = 30;
const PLOT_BOTTOM = 170;
const POINT_SPACING = 64;
const HORIZONTAL_PADDING = 36;

const GuideLine = ({ y, width }: { y: number; width: number }) => (
  <Line x1="0" y1={y} x2={width} y2={y} stroke="lightgray" strokeWidth={0.5} />
);

const WeightChart = ({ data }: { data: WeightHistory[] }) => {
  const { width } = useWindowDimensions();
  const viewportWidth = width;
  const { t, i18n } = useTranslation();

  if (data.length === 0) {
    return (
      <View className="items-center p-6">
        <Text className="text-center text-gray-500 dark:text-gray-400">
          {t("weightHistory.NO_ENTRIES")}
        </Text>
      </View>
    );
  }

  const chronologicalData = [...data].sort(
    (first, second) =>
      new Date(first.createdAt).getTime() -
      new Date(second.createdAt).getTime(),
  );
  const chartWidth = Math.max(
    viewportWidth - 64,
    (chronologicalData.length - 1) * POINT_SPACING + HORIZONTAL_PADDING * 2,
  );
  const weights = chronologicalData.map((item) => item.newWeight);
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const weightDifference = maxWeight - minWeight;
  const padding =
    weightDifference === 0
      ? Math.max(Math.abs(minWeight) * 0.05, 1)
      : weightDifference * 0.1;
  const lowerBound = minWeight - padding;
  const weightRange = weightDifference + padding * 2;
  const x = (index: number) =>
    chronologicalData.length === 1
      ? chartWidth / 2
      : HORIZONTAL_PADDING + index * POINT_SPACING;
  const y = (weight: number) =>
    PLOT_BOTTOM -
    ((weight - lowerBound) / weightRange) * (PLOT_BOTTOM - PLOT_TOP);
  const points = chronologicalData.map((item, index) => ({
    x: x(index),
    y: y(item.newWeight),
  }));
  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const areaPath =
    `${linePath} L ${points[points.length - 1].x} ${PLOT_BOTTOM}` +
    ` L ${points[0].x} ${PLOT_BOTTOM} Z`;

  return (
    <View className="flex">
      <ScrollView
        horizontal
        bounces={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      >
        <Svg width={chartWidth} height={CHART_HEIGHT}>
          <Defs>
            <LinearGradient id="weight-gradient" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#4ade80" stopOpacity="0.4" />
              <Stop offset="1" stopColor="#4ade80" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {[30, 65, 100, 135, PLOT_BOTTOM].map((lineY) => (
            <GuideLine key={lineY} y={lineY} width={chartWidth} />
          ))}
          {points.map((point, index) => (
            <Fragment key={`point-${chronologicalData[index].id}`}>
              <Line
                x1={point.x}
                y1={PLOT_TOP}
                x2={point.x}
                y2={PLOT_BOTTOM}
                stroke="lightgray"
                strokeWidth={0.5}
                strokeDasharray="4,4"
              />
              <SvgText
                x={point.x}
                y={200}
                fill="gray"
                fontSize={10}
                textAnchor="middle"
                alignmentBaseline="middle"
              >
                {format(new Date(chronologicalData[index].createdAt), "d/M", {
                  locale: getDateLocale(i18n.language),
                })}
              </SvgText>
            </Fragment>
          ))}
          {points.length > 1 && (
            <Path d={areaPath} fill="url(#weight-gradient)" stroke="none" />
          )}
          {points.length > 1 && (
            <Path
              d={linePath}
              fill="none"
              stroke="#4ade80"
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {points.map((point, index) => (
            <Fragment key={`weight-${chronologicalData[index].id}`}>
              <Circle
                cx={point.x}
                cy={point.y}
                r={10}
                fill="#4ade80"
                stroke="white"
                strokeWidth={1}
              />
              <SvgText
                x={point.x}
                y={point.y + 1}
                fill="black"
                fontSize={9}
                textAnchor="middle"
                alignmentBaseline="middle"
                fontWeight="bold"
              >
                {chronologicalData[index].newWeight}
              </SvgText>
            </Fragment>
          ))}
        </Svg>
      </ScrollView>
    </View>
  );
};

export default WeightChart;
