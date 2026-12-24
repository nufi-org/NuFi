import type {
  CustomizableWidget,
  WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";

export const GRID_COLUMNS = 18;
export const GRID_ROWS = 32;
export const GRID_ROW_UNIT_HEIGHT = 24;
export const PIXEL_OVERLAP_EPSILON = 0.5;

export type GridResolution = "standard" | "highPrecision";

export interface GridDimensions {
  columns: number;
  rows: number;
}

export const GRID_RESOLUTIONS: Record<GridResolution, GridDimensions> = {
  standard: { columns: GRID_COLUMNS, rows: GRID_ROWS },
  highPrecision: { columns: GRID_COLUMNS * 2, rows: GRID_ROWS * 2 },
};

export interface GridContext {
  grid: GridDimensions;
  cellWidth: number;
  rowHeight: number;
  isRTL?: boolean;
}

export interface GridSpan {
  colSpan: number;
  rowSpan: number;
}

export interface GridPosition {
  row: number;
  col: number;
}

export interface GridCell extends GridPosition, GridSpan {}

export interface GridOccupant extends GridCell {
  instanceId?: string;
  visible?: boolean;
}

export interface GridPushPlacement extends GridPosition {
  instanceId: string;
}

export interface GridPixelBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GridPixelSize {
  width: number;
  height: number;
  offsetX?: number;
  offsetY?: number;
}

export interface GridPixelOccupant extends GridPixelBounds {
  instanceId: string;
  row: number;
  col: number;
  colSpan: number;
  rowSpan: number;
}

export type SpanAwareLayoutItem = Pick<
  LayoutItem,
  "size" | "sizing" | "colSpan" | "rowSpan"
>;

export const getGridDimensions = (
  resolution: GridResolution,
): GridDimensions => GRID_RESOLUTIONS[resolution];

export const getGridScale = (grid: GridDimensions): number =>
  grid.columns / GRID_COLUMNS;

export const clampInteger = (
  value: unknown,
  fallback: number,
  minimum = 0,
): number =>
  typeof value === "number" && Number.isInteger(value)
    ? Math.max(minimum, value)
    : fallback;

export const toPositiveDimension = (value: number, fallback = 1): number =>
  Number.isFinite(value) && value > 0 ? value : fallback;

export const toFiniteOffset = (value: number | undefined): number =>
  Number.isFinite(value) ? (value as number) : 0;

export const clampSpanToBounds = (
  span: GridSpan,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => ({
  colSpan: Math.min(grid.columns, Math.max(1, span.colSpan)),
  rowSpan: Math.min(grid.rows, Math.max(1, span.rowSpan)),
});

export const getGridColumnOffset = (
  col: number,
  cellWidth: number,
  isRTL = false,
): number => {
  if (!Number.isFinite(col) || !Number.isFinite(cellWidth) || cellWidth <= 0) {
    return 0;
  }
  return (isRTL ? -1 : 1) * col * cellWidth;
};

export const getGridControlEdge = (
  isRTL: boolean,
  logicalEdge: "leading" | "trailing",
): "left" | "right" => {
  const isLeft = logicalEdge === "leading" ? !isRTL : isRTL;
  return isLeft ? "left" : "right";
};

export const getGridColumnDeltaFromDrag = (
  deltaX: number,
  cellWidth: number,
  isRTL = false,
): number => {
  if (
    !Number.isFinite(deltaX) ||
    !Number.isFinite(cellWidth) ||
    cellWidth <= 0
  ) {
    return 0;
  }
  return Math.round(deltaX / cellWidth) * (isRTL ? -1 : 1);
};

export const getGridRowDeltaFromDrag = (
  deltaY: number,
  rowHeight: number,
): number => {
  if (
    !Number.isFinite(deltaY) ||
    !Number.isFinite(rowHeight) ||
    rowHeight <= 0
  ) {
    return 0;
  }
  return Math.round(deltaY / rowHeight);
};

export const getMaxGridColForPixelWidth = (
  pixelWidth: number,
  cellWidth: number,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): number => {
  if (
    !Number.isFinite(cellWidth) ||
    cellWidth <= 0 ||
    !Number.isFinite(pixelWidth) ||
    pixelWidth <= 0
  ) {
    return Math.max(0, grid.columns - 1);
  }
  const gridWidth = grid.columns * cellWidth;
  const maxFitCol = Math.floor(
    (gridWidth - pixelWidth + PIXEL_OVERLAP_EPSILON) / cellWidth,
  );
  return Math.max(0, Math.min(grid.columns - 1, maxFitCol));
};

export const clampPixelRectX = (
  col: number,
  offsetX: number,
  width: number,
  cellWidth: number,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): number => {
  const maxStartX = Math.max(0, grid.columns * cellWidth - width);
  return Math.max(0, Math.min(maxStartX, col * cellWidth + offsetX));
};

export const pixelRectsOverlap = (
  first: GridPixelBounds,
  second: GridPixelBounds,
  epsilon = PIXEL_OVERLAP_EPSILON,
): boolean =>
  first.x < second.x + second.width - epsilon &&
  first.x + first.width > second.x + epsilon &&
  first.y < second.y + second.height - epsilon &&
  first.y + first.height > second.y + epsilon;

export const gridItemsOverlap = (
  first: GridCell,
  second: GridCell,
): boolean =>
  first.row < second.row + second.rowSpan &&
  first.row + first.rowSpan > second.row &&
  first.col < second.col + second.colSpan &&
  first.col + first.colSpan > second.col;

const rangesOverlap = (
  startA: number,
  sizeA: number,
  startB: number,
  sizeB: number,
): boolean => startA < startB + sizeB && startA + sizeA > startB;

const rangesTouch = (
  startA: number,
  sizeA: number,
  startB: number,
  sizeB: number,
): boolean => startA + sizeA === startB || startB + sizeB === startA;

export const areGridItemsAdjacent = (
  first: GridCell,
  second: GridCell,
): boolean => {
  if (gridItemsOverlap(first, second)) return false;
  const touchesHorizontally =
    rangesTouch(first.col, first.colSpan, second.col, second.colSpan) &&
    rangesOverlap(first.row, first.rowSpan, second.row, second.rowSpan);
  const touchesVertically =
    rangesTouch(first.row, first.rowSpan, second.row, second.rowSpan) &&
    rangesOverlap(first.col, first.colSpan, second.col, second.colSpan);
  return touchesHorizontally || touchesVertically;
};

export const isGridSpanValid = (
  span: GridSpan,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): boolean =>
  Number.isInteger(span.colSpan) &&
  span.colSpan >= 1 &&
  span.colSpan <= grid.columns &&
  Number.isInteger(span.rowSpan) &&
  span.rowSpan >= 1 &&
  span.rowSpan <= grid.rows;

export const isGridPositionValid = (
  position: GridPosition,
  span: GridSpan,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): boolean =>
  Number.isInteger(position.row) &&
  Number.isInteger(position.col) &&
  isGridSpanValid(span, grid) &&
  position.row >= 0 &&
  position.col >= 0 &&
  position.col + span.colSpan <= grid.columns;

export const hasGridCollision = (
  candidate: GridCell,
  items: GridOccupant[],
  ignoredInstanceId?: string,
): boolean =>
  items.some(
    (item) =>
      item.visible !== false &&
      item.instanceId !== ignoredInstanceId &&
      gridItemsOverlap(candidate, item),
  );

const resolvePresetColumns = (
  size: WidgetSize,
  grid: GridDimensions,
  scale: number,
): number => {
  if (size === "compact") return 4 * scale;
  if (size === "half") return 10 * scale;
  return grid.columns;
};

const resolveMinHeightRows = (
  minHeight: number | undefined,
  scale: number,
): number => {
  if (typeof minHeight !== "number" || minHeight <= 0) return 1;
  return Math.ceil(minHeight / (GRID_ROW_UNIT_HEIGHT / scale));
};

export const getWidgetGridSpan = (
  size: WidgetSize,
  sizing?: WidgetSizing,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => {
  const scale = getGridScale(grid);
  const metadataColumns = sizing?.columns?.[size];
  const presetColumns = resolvePresetColumns(size, grid, scale);
  const colSpan =
    typeof metadataColumns === "number" && Number.isInteger(metadataColumns)
      ? metadataColumns * scale
      : presetColumns;
  const rowSpan = resolveMinHeightRows(sizing?.minHeight, scale);
  return clampSpanToBounds({ colSpan, rowSpan }, grid);
};

const resolveOptionalIntegerSpan = (
  value: number | undefined,
  max: number,
  fallback: number,
): number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value > 0 &&
  value <= max
    ? value
    : fallback;

export const getLayoutItemGridSpan = (
  item: SpanAwareLayoutItem,
  widget?: CustomizableWidget,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => {
  const sizing = widget?.sizing ?? item.sizing;
  const fallback = getWidgetGridSpan(item.size, sizing, grid);
  const colSpan = resolveOptionalIntegerSpan(
    item.colSpan,
    grid.columns,
    fallback.colSpan,
  );
  const rowSpan =
    typeof item.rowSpan === "number" &&
    Number.isInteger(item.rowSpan) &&
    item.rowSpan > 0
      ? item.rowSpan
      : fallback.rowSpan;
  return clampSpanToBounds({ colSpan, rowSpan }, grid);
};

const isPositiveIntegerSpan = (span: GridSpan | undefined): span is GridSpan =>
  Boolean(
    span &&
      Number.isInteger(span.colSpan) &&
      Number.isInteger(span.rowSpan) &&
      span.colSpan >= 1 &&
      span.rowSpan >= 1,
  );

export const getEffectiveItemGridSpan = (
  item: SpanAwareLayoutItem,
  widget?: CustomizableWidget,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
  measuredSpan?: GridSpan,
): GridSpan =>
  isPositiveIntegerSpan(measuredSpan)
    ? clampSpanToBounds(measuredSpan, grid)
    : getLayoutItemGridSpan(item, widget, grid);

export const getClampedItemSpan = (
  item: SpanAwareLayoutItem,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => getLayoutItemGridSpan(item, undefined, grid);
