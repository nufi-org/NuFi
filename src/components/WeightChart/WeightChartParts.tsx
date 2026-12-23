import { Fragment } from "react";
import { Circle, Line, Text as SvgText } from "react-native-svg";
import {
  formatChartDateLabel,
  HORIZONTAL_GUIDE_LINES,
  type ChartMetrics,
  type ChartPoint,
} from "./weightChartGeometry";

export const WeightChartGridLines = ({
  chartWidth,
  metrics,
  points,
  language,
}: {
  chartWidth: number;
  metrics: ChartMetrics;
  points: ChartPoint[];
  language: string;
}) => (
  <>
    {[...HORIZONTAL_GUIDE_LINES, metrics.plotBottom].map((lineY) => (
      <Line
        key={lineY}
        x1="0"
        y1={lineY}
        x2={chartWidth}
        y2={lineY}
        stroke="lightgray"
        strokeWidth={0.5}
      />
    ))}
    {points.map((point) => (
      <Fragment key={`point-${point.id}`}>
        <Line
          x1={point.x}
          y1={metrics.plotTop}
          x2={point.x}
          y2={metrics.plotBottom}
          stroke="lightgray"
          strokeWidth={0.5}
          strokeDasharray="4,4"
        />
        <SvgText
          x={point.x}
          y={metrics.chartHeight - 20}
          fill="gray"
          fontSize={metrics.dateFontSize}
          textAnchor="middle"
          alignmentBaseline="middle"
        >
          {formatChartDateLabel(point.createdAt, language)}
        </SvgText>
      </Fragment>
    ))}
  </>
);

export const WeightChartPoints = ({ points }: { points: ChartPoint[] }) => (
  <>
    {points.map((point) => (
      <Fragment key={`weight-${point.id}`}>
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
          {point.weight}
        </SvgText>
      </Fragment>
    ))}
  </>
);
