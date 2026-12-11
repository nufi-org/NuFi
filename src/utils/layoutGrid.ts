import type {
  CustomizableWidget,
  WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";

export const GRID_COLUMNS = 9;
const MAX_GRID_ROW_SPAN = 16;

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

export const getGridColumnOffset = (
  col: number,
  cellWidth: number,
  isRTL = false,
): number =>
  Number.isFinite(col) && Number.isFinite(cellWidth) && cellWidth > 0
    ? (isRTL ? -1 : 1) * col * cellWidth
    : 0;

export const getGridControlEdge = (
  isRTL: boolean,
  logicalEdge: "leading" | "trailing",
): "left" | "right" =>
  logicalEdge === "leading"
    ? isRTL
      ? "right"
      : "left"
    : isRTL
      ? "left"
      : "right";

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

const clampInteger = (value: unknown, fallback: number, minimum = 0) =>
  typeof value === "number" && Number.isInteger(value)
    ? Math.max(minimum, value)
    : fallback;

export const getWidgetGridSpan = (
  size: WidgetSize,
  sizing?: WidgetSizing,
): GridSpan => {
  const metadataColumns =
    sizing?.columns?.[size];
  const colSpan =
    size === "compact"
      ? 2
      : size === "half"
        ? 5
        : GRID_COLUMNS;
  const requestedColumns =
    typeof metadataColumns === "number" && Number.isInteger(metadataColumns)
      ? metadataColumns
      : colSpan;
  const boundedColumnCount = Math.min(
    GRID_COLUMNS,
    Math.max(1, requestedColumns),
  );
  const rowSpan =
    typeof sizing?.minHeight === "number" && sizing.minHeight > 0
      ? Math.min(
          MAX_GRID_ROW_SPAN,
          Math.max(1, Math.ceil(sizing.minHeight / 160)),
        )
      : 1;
  return {
    colSpan: boundedColumnCount,
    rowSpan,
  };
};

export const getLayoutItemGridSpan = (
  item: Pick<LayoutItem, "size" | "sizing" | "colSpan" | "rowSpan">,
  widget?: CustomizableWidget,
): GridSpan => {
  const sizing = widget?.sizing ?? item.sizing;
  if (sizing) return getWidgetGridSpan(item.size, sizing);
  const fallback = getWidgetGridSpan(item.size);
  return {
    colSpan:
      typeof item.colSpan === "number" &&
      Number.isInteger(item.colSpan) &&
      item.colSpan > 0 &&
      item.colSpan <= GRID_COLUMNS
        ? item.colSpan
        : fallback.colSpan,
    rowSpan:
      typeof item.rowSpan === "number" &&
      Number.isInteger(item.rowSpan) &&
      item.rowSpan > 0
        ? Math.min(MAX_GRID_ROW_SPAN, item.rowSpan)
        : fallback.rowSpan,
  };
};

export const isGridSpanValid = (span: GridSpan): boolean =>
  Number.isInteger(span.colSpan) &&
  span.colSpan >= 1 &&
  span.colSpan <= GRID_COLUMNS &&
  Number.isInteger(span.rowSpan) &&
  span.rowSpan >= 1 &&
  span.rowSpan <= MAX_GRID_ROW_SPAN;

export const gridItemsOverlap = (
  first: GridCell,
  second: GridCell,
): boolean =>
  first.row < second.row + second.rowSpan &&
  first.row + first.rowSpan > second.row &&
  first.col < second.col + second.colSpan &&
  first.col + first.colSpan > second.col;

export const isGridPositionValid = (
  position: GridPosition,
  span: GridSpan,
): boolean =>
  Number.isInteger(position.row) &&
  Number.isInteger(position.col) &&
  isGridSpanValid(span) &&
  position.row >= 0 &&
  position.col >= 0 &&
  position.col + span.colSpan <= GRID_COLUMNS;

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

export const findFirstAvailableGridSlot = (
  span: GridSpan,
  occupied: GridCell[],
): GridPosition => {
  if (!isGridSpanValid(span)) {
    throw new RangeError("Grid span must fit within the configured grid.");
  }
  for (let row = 0; ; row += 1) {
    for (let col = 0; col < GRID_COLUMNS; col += 1) {
      const candidate = { row, col, ...span };
      if (
        isGridPositionValid(candidate, span) &&
        !occupied.some((item) => gridItemsOverlap(candidate, item))
      ) {
        return { row, col };
      }
    }
  }
};

export const snapToGridPosition = (
  row: number,
  col: number,
  span: GridSpan,
): GridPosition => {
  if (!isGridSpanValid(span)) {
    throw new RangeError("Grid span must fit within the configured grid.");
  }
  const snappedRow = Math.max(0, Math.round(row));
  const maxCol = Math.max(0, GRID_COLUMNS - span.colSpan);
  return {
    row: snappedRow,
    col: Math.max(0, Math.min(maxCol, Math.round(col))),
  };
};

export const normalizeGridLayout = (
  items: LayoutItem[],
  widgets: Map<string, CustomizableWidget>,
): LayoutItem[] => {
  const occupied: (GridCell & { instanceId: string })[] = [];

  return items.map((item, order) => {
    const widget = widgets.get(item.widgetId);
    const span = getLayoutItemGridSpan(item, widget);
    const requestedRow = clampInteger(item.row, 0);
    const requestedCol = clampInteger(item.col, 0);
    const requested = snapToGridPosition(requestedRow, requestedCol, span);
    let resolved = requested;

    if (
      !isGridPositionValid(requested, span) ||
      (item.visible &&
        occupied.some((entry) =>
          gridItemsOverlap({ ...requested, ...span }, entry),
        ))
    ) {
      resolved = findFirstAvailableGridSlot(
        span,
        occupied,
      );
    }

    const normalized: LayoutItem = {
      ...item,
      order,
      row: resolved.row,
      col: resolved.col,
      colSpan: span.colSpan,
      rowSpan: span.rowSpan,
    };
    if (item.visible) {
      occupied.push({
        instanceId: normalized.instanceId,
        row: resolved.row,
        col: resolved.col,
        colSpan: span.colSpan,
        rowSpan: span.rowSpan,
      });
    }
    return normalized;
  });
};
