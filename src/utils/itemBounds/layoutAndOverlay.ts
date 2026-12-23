import type { ViewStyle } from "react-native";
import type { GridDimensions, GridSpan } from "@/src/utils/layoutGrid";
import type {
  DragBoundsSnapshot,
  DragOverlayRectInput,
  GridSpanInput,
  PolygonScaleInput,
  RenderedBounds,
  RenderedShape,
  WidgetGeometry,
} from "./parsersAndGuards";

export const resolveItemLeadingOffsetX = (
  bounds: Pick<RenderedBounds, "x" | "width">,
  cellBoxWidth: number,
  isRTL: boolean,
): number => {
  if (!isRTL) return Math.max(0, bounds.x);
  return Math.max(0, cellBoxWidth - (bounds.x + bounds.width));
};

export const resolveItemEngineSlotStyle = ({
  row,
  col,
  cellWidth,
  rowHeight,
  isRTL,
  bounds,
  cellBoxWidth,
}: {
  row: number;
  col: number;
  cellWidth: number;
  rowHeight: number;
  isRTL: boolean;
  bounds: RenderedBounds;
  cellBoxWidth: number;
}): {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
} => {
  const leadingOffset = resolveItemLeadingOffsetX(bounds, cellBoxWidth, isRTL);
  const top = Math.max(0, row * rowHeight + bounds.y);
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height);
  if (isRTL) {
    return {
      right: Math.max(0, col * cellWidth + leadingOffset),
      top,
      width,
      height,
    };
  }
  return {
    left: Math.max(0, col * cellWidth + leadingOffset),
    top,
    width,
    height,
  };
};

const resolveDragOverlayRectFromInput = ({
  row,
  col,
  cellWidth,
  rowHeight,
  isRTL,
  snapshot,
}: DragOverlayRectInput): {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
} => {
  const { bounds } = snapshot.geometry;
  const top = row * rowHeight + bounds.y;
  if (isRTL) {
    const trailingInset = snapshot.cellBoxWidth - (bounds.x + bounds.width);
    return {
      right: col * cellWidth + trailingInset,
      top,
      width: bounds.width,
      height: bounds.height,
    };
  }
  return {
    left: col * cellWidth + bounds.x,
    top,
    width: bounds.width,
    height: bounds.height,
  };
};

export const resolveDragOverlayRect = (
  row: number,
  col: number,
  cellWidth: number,
  rowHeight: number,
  isRTL: boolean,
  snapshot: DragBoundsSnapshot,
): {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
} =>
  resolveDragOverlayRectFromInput({
    row,
    col,
    cellWidth,
    rowHeight,
    isRTL,
    snapshot,
  });

export const buildGeometryOutlineStyle = (
  geometry: WidgetGeometry,
  strokeColor: string,
  fillColor: string,
): ViewStyle => {
  const hasAnyRadius =
    geometry.radii.topLeft > 0 ||
    geometry.radii.topRight > 0 ||
    geometry.radii.bottomRight > 0 ||
    geometry.radii.bottomLeft > 0;
  return {
    borderColor: strokeColor,
    backgroundColor: fillColor,
    ...(geometry.uniformRadius !== undefined
      ? { borderRadius: geometry.uniformRadius }
      : hasAnyRadius
        ? {
            borderTopLeftRadius: geometry.radii.topLeft,
            borderTopRightRadius: geometry.radii.topRight,
            borderBottomRightRadius: geometry.radii.bottomRight,
            borderBottomLeftRadius: geometry.radii.bottomLeft,
          }
        : null),
    ...(geometry.rotationDeg !== undefined
      ? { transform: [{ rotate: `${geometry.rotationDeg}deg` }] }
      : null),
  };
};

export const buildShapeOutlineStyle = (
  shape: RenderedShape,
  strokeColor: string,
  fillColor: string,
): ViewStyle => ({
  borderColor: strokeColor,
  backgroundColor: fillColor,
  ...(shape.borderRadius !== undefined
    ? { borderRadius: shape.borderRadius }
    : null),
  ...(shape.borderTopLeftRadius !== undefined
    ? { borderTopLeftRadius: shape.borderTopLeftRadius }
    : null),
  ...(shape.borderTopRightRadius !== undefined
    ? { borderTopRightRadius: shape.borderTopRightRadius }
    : null),
  ...(shape.borderBottomRightRadius !== undefined
    ? { borderBottomRightRadius: shape.borderBottomRightRadius }
    : null),
  ...(shape.borderBottomLeftRadius !== undefined
    ? { borderBottomLeftRadius: shape.borderBottomLeftRadius }
    : null),
  ...(shape.rotationDeg !== undefined
    ? { transform: [{ rotate: `${shape.rotationDeg}deg` }] }
    : null),
});

const computeGridSpanFromInput = ({
  bounds,
  cellWidth,
  rowHeight,
  baseSpan,
  grid,
  isIntrinsicWidth = false,
}: GridSpanInput): GridSpan => {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
    return baseSpan;
  }

  const rowSpan =
    Number.isFinite(rowHeight) && rowHeight > 0
      ? Math.max(1, Math.min(grid.rows, Math.ceil(bounds.height / rowHeight)))
      : baseSpan.rowSpan;

  let colSpan = baseSpan.colSpan;
  if (Number.isFinite(cellWidth) && cellWidth > 0) {
    const measuredCols = Math.max(
      1,
      Math.min(grid.columns, Math.ceil((bounds.width - 0.5) / cellWidth)),
    );
    if (isIntrinsicWidth || measuredCols !== baseSpan.colSpan) {
      colSpan = measuredCols;
    }
  }

  return { colSpan, rowSpan };
};

export const computeGridSpanFromBounds = (
  bounds:
    | (Pick<RenderedBounds, "x" | "width" | "height"> & { y?: number })
    | null
    | undefined,
  cellWidth: number,
  rowHeight: number,
  baseSpan: GridSpan,
  grid: GridDimensions,
  isIntrinsicWidth = false,
): GridSpan =>
  computeGridSpanFromInput({
    bounds,
    cellWidth,
    rowHeight,
    baseSpan,
    grid,
    isIntrinsicWidth,
  });

const resolvePolygonFrame = (
  points: readonly { x: number; y: number }[],
  viewBox: PolygonScaleInput["viewBox"],
): { minX: number; minY: number; vbWidth: number; vbHeight: number } => {
  if (viewBox) {
    return {
      minX: viewBox.x,
      minY: viewBox.y,
      vbWidth: viewBox.width,
      vbHeight: viewBox.height,
    };
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    minX,
    minY,
    vbWidth: Math.max(1, Math.max(...xs) - minX),
    vbHeight: Math.max(1, Math.max(...ys) - minY),
  };
};

const scalePolygonPointsFromInput = ({
  points,
  width,
  height,
  viewBox,
  inset = 1,
}: PolygonScaleInput): string => {
  if (points.length === 0 || width <= 0 || height <= 0) return "";
  const { minX, minY, vbWidth, vbHeight } = resolvePolygonFrame(
    points,
    viewBox,
  );
  const innerW = Math.max(1, width - inset * 2);
  const innerH = Math.max(1, height - inset * 2);

  return points
    .map((point) => {
      const px = inset + ((point.x - minX) / vbWidth) * innerW;
      const py = inset + ((point.y - minY) / vbHeight) * innerH;
      return `${px.toFixed(2)},${py.toFixed(2)}`;
    })
    .join(" ");
};

export const scalePolygonPoints = (
  points: { x: number; y: number }[],
  width: number,
  height: number,
  viewBox?: { x: number; y: number; width: number; height: number },
  inset = 1,
): string =>
  scalePolygonPointsFromInput({
    points,
    width,
    height,
    viewBox,
    inset,
  });
