import type {
  CustomizableWidget,
  WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";

export const GRID_COLUMNS = 18;
export const GRID_ROWS = 32;
export const GRID_ROW_UNIT_HEIGHT = 24;
const MAX_GRID_ROW_SPAN = GRID_ROWS;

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
      ? 4
      : size === "half"
        ? 10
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
          Math.max(1, Math.ceil(sizing.minHeight / GRID_ROW_UNIT_HEIGHT)),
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

export const areGridItemsAdjacent = (
  first: GridCell,
  second: GridCell,
): boolean => {
  if (gridItemsOverlap(first, second)) return false;
  const touchesHorizontally =
    (first.col + first.colSpan === second.col ||
      second.col + second.colSpan === first.col) &&
    first.row < second.row + second.rowSpan &&
    first.row + first.rowSpan > second.row;
  const touchesVertically =
    (first.row + first.rowSpan === second.row ||
      second.row + second.rowSpan === first.row) &&
    first.col < second.col + second.colSpan &&
    first.col + first.colSpan > second.col;
  return touchesHorizontally || touchesVertically;
};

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

export const resolveNearestGridSlot = (
  requestedRow: number,
  requestedCol: number,
  span: GridSpan,
  occupied: GridCell[],
): GridPosition => {
  const target = snapToGridPosition(requestedRow, requestedCol, span);
  const directCandidate: GridCell = { ...target, ...span };
  if (!occupied.some((entry) => gridItemsOverlap(directCandidate, entry))) {
    return target;
  }

  const maxOccupiedBottom = occupied.reduce(
    (max, entry) => Math.max(max, entry.row + entry.rowSpan),
    0,
  );
  const maxSearchRow = Math.max(
    GRID_ROWS,
    target.row + span.rowSpan + 4,
    maxOccupiedBottom + 1,
  );
  const maxCol = Math.max(0, GRID_COLUMNS - span.colSpan);

  let best: GridPosition | null = null;
  let bestScore:
    | [number, number, number, number, number]
    | null = null;

  for (let row = 0; row <= maxSearchRow; row += 1) {
    for (let col = 0; col <= maxCol; col += 1) {
      const candidate: GridCell = { row, col, ...span };
      if (occupied.some((entry) => gridItemsOverlap(candidate, entry))) {
        continue;
      }
      const dr = Math.abs(row - target.row);
      const dc = Math.abs(col - target.col);
      const score: [number, number, number, number, number] = [
        dr * dr + dc * dc,
        dr + dc,
        dr,
        row,
        col,
      ];
      if (
        !bestScore ||
        score[0] < bestScore[0] ||
        (score[0] === bestScore[0] &&
          (score[1] < bestScore[1] ||
            (score[1] === bestScore[1] &&
              (score[2] < bestScore[2] ||
                (score[2] === bestScore[2] &&
                  (score[3] < bestScore[3] ||
                    (score[3] === bestScore[3] && score[4] < bestScore[4])))))))
      ) {
        best = { row, col };
        bestScore = score;
      }
    }
  }

  return best ?? findFirstAvailableGridSlot(span, occupied);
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
