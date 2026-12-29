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

interface AxisTickItem {
  mm: number;
  isCm: boolean;
  isHalfCm: boolean;
  offset: number;
  tickLength: number;
}

interface AxisLabelCheck {
  mm: number;
  isCm: boolean;
  offset: number;
  safeLength: number;
  margin: number;
}

const shouldShowAxisLabel = (params: AxisLabelCheck): boolean => {
  const { mm, isCm, offset, safeLength, margin } = params;
  if (!isCm) return false;
  if (mm <= 0) return false;
  return offset < safeLength - margin;
};

const shouldSkipTick = (params: {
  isCm: boolean;
  isHalfCm: boolean;
  safePx: number;
}): boolean => {
  const { isCm, isHalfCm, safePx } = params;
  if (isCm) return false;
  if (isHalfCm) return false;
  return safePx < 3;
};

const buildAxisTickItems = (params: {
  maxMm: number;
  safePx: number;
}): AxisTickItem[] => {
  const { maxMm, safePx } = params;
  const items: AxisTickItem[] = [];
  for (let mm = 0; mm <= maxMm; mm += 1) {
    const isCm = mm % 10 === 0;
    const isHalfCm = mm % 5 === 0 && !isCm;
    if (shouldSkipTick({ isCm, isHalfCm, safePx })) continue;
    items.push({
      mm,
      isCm,
      isHalfCm,
      offset: mm * safePx,
      tickLength: getTickLength(isCm, isHalfCm),
    });
  }
  return items;
};

interface AxisTickLayout {
  orientation: "x" | "y";
  safeLength: number;
  isRtl: boolean;
}

const resolveTickPosition = (item: AxisTickItem, layout: AxisTickLayout): number => {
  const { orientation, safeLength, isRtl } = layout;
  if (orientation === "y") return item.offset;
  return isRtl ? safeLength - item.offset : item.offset;
};

const buildAxisLineNode = (
  item: AxisTickItem,
  position: number,
  orientation: "x" | "y",
  isRtl: boolean,
): React.ReactNode => {
  if (orientation === "x") {
    return (
      <Line
        key={`x-${item.mm}`}
        x1={position}
        y1={0}
        x2={position}
        y2={item.tickLength}
        stroke={RULER_STROKE_COLOR}
        strokeWidth={item.isCm ? 1.2 : 0.7}
      />
    );
  }
  return (
    <Line
      key={`y-${item.mm}`}
      x1={isRtl ? RULER_THICKNESS - item.tickLength : 0}
      y1={position}
      x2={isRtl ? RULER_THICKNESS : item.tickLength}
      y2={position}
      stroke={RULER_STROKE_COLOR}
      strokeWidth={item.isCm ? 1.2 : 0.7}
    />
  );
};

const buildAxisLabelNode = (
  item: AxisTickItem,
  position: number,
  layout: {
    orientation: "x" | "y";
    isRtl: boolean;
    labelColor: string;
  },
): React.ReactNode => {
  const isX = layout.orientation === "x";
  return (
    <SvgText
      key={`${layout.orientation}l-${item.mm}`}
      x={isX ? position : layout.isRtl ? 6 : 16}
      y={isX ? 20 : position + 3}
      fill={layout.labelColor}
      fontSize={isX ? 8.5 : 8}
      textAnchor="middle"
    >
      {item.mm / 10}
    </SvgText>
  );
};

const buildAxisTicks = (params: {
  orientation: "x" | "y";
  maxMm: number;
  safeLength: number;
  safePx: number;
  isRtl: boolean;
  labelColor: string;
}): React.ReactNode[] => {
  const { orientation, maxMm, safeLength, safePx, isRtl, labelColor } = params;
  const margin = orientation === "x" ? 14 : 12;
  const layout: AxisTickLayout = { orientation, safeLength, isRtl };
  const items = buildAxisTickItems({ maxMm, safePx });
  return items.flatMap((item) => {
    const position = resolveTickPosition(item, layout);
    const nodes: React.ReactNode[] = [
      buildAxisLineNode(item, position, orientation, isRtl),
    ];
    const shouldShow = shouldShowAxisLabel({
      mm: item.mm,
      isCm: item.isCm,
      offset: item.offset,
      safeLength,
      margin,
    });
    if (shouldShow) {
      nodes.push(
        buildAxisLabelNode(item, position, { orientation, isRtl, labelColor }),
      );
    }
    return nodes;
  });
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
  const xTicks = buildAxisTicks({
    orientation: "x",
    maxMm: Math.min(200, Math.floor(safeW / safePxX)),
    safeLength: safeW,
    safePx: safePxX,
    isRtl,
    labelColor,
  });
  const yTicks = buildAxisTicks({
    orientation: "y",
    maxMm: Math.min(200, Math.floor(safeH / safePxY)),
    safeLength: safeH,
    safePx: safePxY,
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
