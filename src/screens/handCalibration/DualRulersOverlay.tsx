import React from "react";
import { View } from "react-native";
import Svg, { Line, Text as SvgText } from "react-native-svg";
import { useColorScheme } from "nativewind";
import type { SafeAreaInsets } from "@/src/types/handCalibration";

export interface DualRulersOverlayProps {
  widthPx: number;
  heightPx: number;
  pxPerMmX: number;
  pxPerMmY: number;
  safeAreaInsets: SafeAreaInsets;
  isRtl: boolean;
}

const RULER_THICKNESS = 22;
const RULER_STROKE_COLOR = "#737373";

const getTickLength = (isCm: boolean, isHalfCm: boolean): number => {
  if (isCm) return 11;
  if (isHalfCm) return 7;
  return 4;
};

const buildXAxisTicks = (params: {
  maxMm: number;
  safeW: number;
  safePxX: number;
  isRtl: boolean;
  labelColor: string;
}): React.ReactNode[] => {
  const { maxMm, safeW, safePxX, isRtl, labelColor } = params;
  const ticks: React.ReactNode[] = [];
  for (let mm = 0; mm <= maxMm; mm += 1) {
    const isCm = mm % 10 === 0;
    const isHalfCm = mm % 5 === 0 && !isCm;
    if (!isCm && !isHalfCm && safePxX < 3) continue;
    const offset = mm * safePxX;
    const x = isRtl ? safeW - offset : offset;
    ticks.push(
      <Line
        key={`x-${mm}`}
        x1={x}
        y1={0}
        x2={x}
        y2={getTickLength(isCm, isHalfCm)}
        stroke={RULER_STROKE_COLOR}
        strokeWidth={isCm ? 1.2 : 0.7}
      />,
    );
    if (isCm && mm > 0 && offset < safeW - 14) {
      ticks.push(
        <SvgText
          key={`xl-${mm}`}
          x={x}
          y={20}
          fill={labelColor}
          fontSize={8.5}
          textAnchor="middle"
        >
          {mm / 10}
        </SvgText>,
      );
    }
  }
  return ticks;
};

const buildYAxisTicks = (params: {
  maxMm: number;
  safeH: number;
  safePxY: number;
  isRtl: boolean;
  labelColor: string;
}): React.ReactNode[] => {
  const { maxMm, safeH, safePxY, isRtl, labelColor } = params;
  const ticks: React.ReactNode[] = [];
  for (let mm = 0; mm <= maxMm; mm += 1) {
    const isCm = mm % 10 === 0;
    const isHalfCm = mm % 5 === 0 && !isCm;
    if (!isCm && !isHalfCm && safePxY < 3) continue;
    const y = mm * safePxY;
    const tickLen = getTickLength(isCm, isHalfCm);
    ticks.push(
      <Line
        key={`y-${mm}`}
        x1={isRtl ? RULER_THICKNESS - tickLen : 0}
        y1={y}
        x2={isRtl ? RULER_THICKNESS : tickLen}
        y2={y}
        stroke={RULER_STROKE_COLOR}
        strokeWidth={isCm ? 1.2 : 0.7}
      />,
    );
    if (isCm && mm > 0 && y < safeH - 12) {
      ticks.push(
        <SvgText
          key={`yl-${mm}`}
          x={isRtl ? 6 : 16}
          y={y + 3}
          fill={labelColor}
          fontSize={8}
          textAnchor="middle"
        >
          {mm / 10}
        </SvgText>,
      );
    }
  }
  return ticks;
};

/**
 * Dual cm/mm ruler overlay rendered in calibrated physical pixel units,
 * honoring Safe Area insets and RTL/LTR direction.
 */
export const DualRulersOverlay: React.FC<DualRulersOverlayProps> = ({
  widthPx,
  heightPx,
  pxPerMmX,
  pxPerMmY,
  safeAreaInsets,
  isRtl,
}) => {
  const { colorScheme } = useColorScheme();
  const labelColor = colorScheme === "dark" ? "#d4d4d4" : "#404040";

  const safeW = Math.max(120, Math.floor(widthPx));
  const safeH = Math.max(120, Math.floor(heightPx));
  const safePxX = Math.max(1, pxPerMmX);
  const safePxY = Math.max(1, pxPerMmY);

  const usableInsetStart = isRtl ? safeAreaInsets.right : safeAreaInsets.left;
  const xTicks = buildXAxisTicks({
    maxMm: Math.min(200, Math.floor(safeW / safePxX)),
    safeW,
    safePxX,
    isRtl,
    labelColor,
  });
  const yTicks = buildYAxisTicks({
    maxMm: Math.min(200, Math.floor(safeH / safePxY)),
    safeH,
    safePxY,
    isRtl,
    labelColor,
  });

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        inset: 0,
        paddingTop: Math.min(safeAreaInsets.top, 8),
        paddingStart: Math.min(usableInsetStart, 6),
      }}
    >
      <Svg
        width={safeW}
        height={RULER_THICKNESS}
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        {xTicks}
      </Svg>
      <Svg
        width={RULER_THICKNESS}
        height={safeH}
        style={{
          position: "absolute",
          top: 0,
          ...(isRtl ? { right: 0 } : { left: 0 }),
        }}
      >
        {yTicks}
      </Svg>
    </View>
  );
};

export default DualRulersOverlay;
