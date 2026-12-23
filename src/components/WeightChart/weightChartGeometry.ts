import { getDateLocale } from "@/src/i18n/dateLocale";
import { WeightHistory } from "@/src/query/hooks/useMe";
import { format } from "date-fns";

export const CHART_HEIGHT = 220;
export const PLOT_TOP = 30;
export const PLOT_BOTTOM = 170;
export const POINT_SPACING = 64;
export const HORIZONTAL_PADDING = 36;
export const HORIZONTAL_GUIDE_LINES = [30, 65, 100, 135];

export type ChartMetrics = {
  chartHeight: number;
  plotTop: number;
  plotBottom: number;
  pointSpacing: number;
  horizontalPadding: number;
  dateFontSize: number;
};

export type ChartPoint = {
  id: string;
  x: number;
  y: number;
  weight: number;
  createdAt: string;
};

const parseTimestamp = (value: string): number => {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
};

export const formatChartDateLabel = (
  value: string,
  language: string,
): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return format(date, "d/M", { locale: getDateLocale(language) });
};

const computeWeightRange = (weights: number[]) => {
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const weightDifference = maxWeight - minWeight;
  const padding =
    weightDifference === 0
      ? Math.max(Math.abs(minWeight) * 0.05, 1)
      : weightDifference * 0.1;

  return {
    lowerBound: minWeight - padding,
    weightRange: weightDifference + padding * 2,
  };
};

export const buildWeightChartGeometry = (
  data: WeightHistory[],
  metrics: ChartMetrics,
  viewportWidth: number,
) => {
  const chronologicalData = [...data].sort(
    (first, second) =>
      parseTimestamp(first.createdAt) - parseTimestamp(second.createdAt),
  );
  const chartWidth = Math.max(
    viewportWidth - 64,
    (chronologicalData.length - 1) * metrics.pointSpacing +
      metrics.horizontalPadding * 2,
  );
  const { lowerBound, weightRange } = computeWeightRange(
    chronologicalData.map((item) => item.newWeight),
  );
  const plotSpan = metrics.plotBottom - metrics.plotTop;

  const points: ChartPoint[] = chronologicalData.map((item, index) => ({
    id: item.id,
    x:
      chronologicalData.length === 1
        ? chartWidth / 2
        : metrics.horizontalPadding + index * metrics.pointSpacing,
    y:
      metrics.plotBottom -
      ((item.newWeight - lowerBound) / weightRange) * plotSpan,
    weight: item.newWeight,
    createdAt: item.createdAt,
  }));

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${metrics.plotBottom}` +
        ` L ${points[0].x} ${metrics.plotBottom} Z`
      : "";

  return { chartWidth, points, linePath, areaPath };
};
