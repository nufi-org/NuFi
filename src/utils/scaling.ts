import { useMemo } from "react";
import { Dimensions, useWindowDimensions } from "react-native";

export const GUIDELINE_BASE_WIDTH = 375;
export const GUIDELINE_BASE_HEIGHT = 812;

export type ScaleAxis = "width" | "height" | "min" | "max";

export interface ScaleBounds {
  min?: number;
  max?: number;
}

export interface ScaleOptions extends ScaleBounds {
  axis?: ScaleAxis;
}

export type WidgetGridSize = "compact" | "half" | "full";

export const GRID_SIZE_FACTORS: Record<WidgetGridSize, number> = {
  compact: 0.75,
  half: 0.875,
  full: 1,
};

const clamp = (value: number, bounds?: ScaleBounds) => {
  const lower = bounds?.min;
  const upper = bounds?.max;
  const atLeastMin =
    typeof lower === "number" && Number.isFinite(lower)
      ? Math.max(value, lower)
      : value;
  return typeof upper === "number" && Number.isFinite(upper)
    ? Math.min(atLeastMin, upper)
    : atLeastMin;
};

export const getScreenDimensions = () => Dimensions.get("window");

export const getProportionalScaleRatio = (
  dimensions = getScreenDimensions(),
  axis: ScaleAxis = "min",
): number => {
  const widthRatio =
    dimensions.width > 0 ? dimensions.width / GUIDELINE_BASE_WIDTH : 1;
  const heightRatio =
    dimensions.height > 0 ? dimensions.height / GUIDELINE_BASE_HEIGHT : 1;

  if (axis === "width") return widthRatio;
  if (axis === "height") return heightRatio;
  if (axis === "max") return Math.max(widthRatio, heightRatio);
  return Math.min(widthRatio, heightRatio);
};

export const proportionalScale = (
  size: number,
  options: ScaleOptions = {},
  dimensions = getScreenDimensions(),
): number => {
  if (!Number.isFinite(size)) return size;
  const ratio = getProportionalScaleRatio(dimensions, options.axis);
  return clamp(size * ratio, options);
};

export const scale = (
  size: number,
  boundsOrOptions?: ScaleBounds | ScaleOptions,
): number =>
  proportionalScale(size, {
    axis: "width",
    ...boundsOrOptions,
  });

export const verticalScale = (
  size: number,
  boundsOrOptions?: ScaleBounds | ScaleOptions,
): number =>
  proportionalScale(size, {
    axis: "height",
    ...boundsOrOptions,
  });

export const moderateScale = (
  size: number,
  factorOrOptions: number | ScaleOptions = 0.5,
  bounds?: ScaleBounds,
): number => {
  const factor =
    typeof factorOrOptions === "number"
      ? factorOrOptions
      : 0.5;
  const options =
    typeof factorOrOptions === "number"
      ? bounds ?? {}
      : factorOrOptions;
  const scaled = proportionalScale(size, options);
  const clampedFactor = Math.min(Math.max(factor, 0), 1);
  return clamp(
    size + (scaled - size) * clampedFactor,
    options,
  );
};

export const getGridSizeFactor = (size: WidgetGridSize): number =>
  GRID_SIZE_FACTORS[size];

export const getGridDefaultSize = (
  baseSize: number,
  gridSize: WidgetGridSize,
  options: ScaleOptions = {},
): number =>
  proportionalScale(baseSize * getGridSizeFactor(gridSize), options);

export const useProportionalScale = () => {
  const { width, height } = useWindowDimensions();
  return useMemo(() => {
    const dimensions = {
      width,
      height,
    } as ReturnType<typeof useWindowDimensions>;
    return {
      ratio: getProportionalScaleRatio(dimensions),
      scale: (size: number, options: ScaleOptions = {}) =>
        proportionalScale(size, { axis: "width", ...options }, dimensions),
      verticalScale: (size: number, options: ScaleOptions = {}) =>
        proportionalScale(size, { axis: "height", ...options }, dimensions),
      responsiveSize: (size: number, options: ScaleOptions = {}) =>
        proportionalScale(size, options, dimensions),
      gridDefaultSize: (
        baseSize: number,
        gridSize: WidgetGridSize,
        options: ScaleOptions = {},
      ) =>
        proportionalScale(
          baseSize * getGridSizeFactor(gridSize),
          options,
          dimensions,
        ),
    };
  }, [height, width]);
};
