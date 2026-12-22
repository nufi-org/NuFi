import type {
  CustomizableWidget,
  WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";

export const GRID_COLUMNS = 18;
export const GRID_ROWS = 32;
export const GRID_ROW_UNIT_HEIGHT = 24;
export type GridResolution = "standard" | "highPrecision";

export interface GridDimensions {
  columns: number;
  rows: number;
}

export const GRID_RESOLUTIONS: Record<GridResolution, GridDimensions> = {
  standard: { columns: GRID_COLUMNS, rows: GRID_ROWS },
  highPrecision: { columns: GRID_COLUMNS * 2, rows: GRID_ROWS * 2 },
};

export const getGridDimensions = (
  resolution: GridResolution,
): GridDimensions => GRID_RESOLUTIONS[resolution];

export const getGridScale = (grid: GridDimensions): number =>
  grid.columns / GRID_COLUMNS;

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

export interface GridPushPlacement extends GridPosition {
  instanceId: string;
}

export const resolveGridDropWithPush = (
  requestedRow: number,
  requestedCol: number,
  span: GridSpan,
  occupants: (GridOccupant & { instanceId: string })[],
  movingInstanceId: string,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): { position: GridPosition; pushedItems: GridPushPlacement[] } => {
  const position = snapToGridPosition(requestedRow, requestedCol, span, grid);
  const draggedItem = { ...position, ...span };
  const activeOccupants = occupants.filter(
    (occupant) => occupant.instanceId !== movingInstanceId,
  );
  if (
    !activeOccupants.some((occupant) => gridItemsOverlap(draggedItem, occupant))
  ) {
    return { position, pushedItems: [] };
  }

  const placed: (GridOccupant & { instanceId: string })[] = [
    { ...position, ...span, instanceId: movingInstanceId },
  ];
  const pushedItems: GridPushPlacement[] = [];
  const orderedOccupants = activeOccupants.sort(
    (left, right) =>
      left.row - right.row ||
      left.col - right.col ||
      left.instanceId.localeCompare(right.instanceId),
  );

  for (const occupant of orderedOccupants) {
    let row = Math.max(0, occupant.row);
    let candidate = { ...occupant, row };
    let overlapping: typeof placed;

    do {
      overlapping = placed.filter((entry) => gridItemsOverlap(candidate, entry));
      if (overlapping.length > 0) {
        row = Math.max(...overlapping.map((entry) => entry.row + entry.rowSpan));
        candidate = { ...occupant, row };
      }
    } while (overlapping.length > 0);

    placed.push(candidate);
    if (row !== occupant.row) {
      pushedItems.push({ instanceId: occupant.instanceId, row, col: occupant.col });
    }
  }

  return { position, pushedItems };
};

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

const PIXEL_OVERLAP_EPSILON = 0.5;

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
  return Math.max(
    0,
    Math.min(
      grid.columns - 1,
      Math.floor((gridWidth - pixelWidth + PIXEL_OVERLAP_EPSILON) / cellWidth),
    ),
  );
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

export const resolveGridDropWithPixelPush = (
  requestedRow: number,
  requestedCol: number,
  movingSize: GridPixelSize,
  cellWidth: number,
  rowHeight: number,
  occupants: GridPixelOccupant[],
  movingInstanceId: string,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): {
  position: GridPosition;
  rect: GridPixelBounds;
  hasCollision: boolean;
  pushedItems: GridPushPlacement[];
} => {
  const safeCellWidth =
    Number.isFinite(cellWidth) && cellWidth > 0 ? cellWidth : 1;
  const safeRowHeight =
    Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 1;
  const safeWidth = Math.max(1, Number.isFinite(movingSize.width) ? movingSize.width : 1);
  const safeHeight = Math.max(1, Number.isFinite(movingSize.height) ? movingSize.height : 1);
  const offsetX = Number.isFinite(movingSize.offsetX) ? movingSize.offsetX! : 0;
  const offsetY = Number.isFinite(movingSize.offsetY) ? movingSize.offsetY! : 0;

  const maxCol = getMaxGridColForPixelWidth(safeWidth, safeCellWidth, grid);
  const position: GridPosition = {
    row: Math.max(0, Math.round(requestedRow)),
    col: Math.max(0, Math.min(maxCol, Math.round(requestedCol))),
  };

  const maxStartX = Math.max(0, grid.columns * safeCellWidth - safeWidth);
  const rectX = Math.max(
    0,
    Math.min(maxStartX, position.col * safeCellWidth + offsetX),
  );
  const rectY = Math.max(0, position.row * safeRowHeight + offsetY);
  const draggedRect: GridPixelBounds = {
    x: rectX,
    y: rectY,
    width: safeWidth,
    height: safeHeight,
  };

  const activeOccupants = occupants.filter(
    (occupant) => occupant.instanceId !== movingInstanceId,
  );
  const hasCollision = activeOccupants.some((occupant) =>
    pixelRectsOverlap(draggedRect, occupant),
  );
  if (!hasCollision) {
    return { position, rect: draggedRect, hasCollision: false, pushedItems: [] };
  }

  const placed: GridPixelBounds[] = [draggedRect];
  const pushedItems: GridPushPlacement[] = [];
  const orderedOccupants = [...activeOccupants].sort(
    (left, right) =>
      left.y - right.y ||
      left.x - right.x ||
      left.row - right.row ||
      left.col - right.col ||
      left.instanceId.localeCompare(right.instanceId),
  );

  for (const occupant of orderedOccupants) {
    const internalYOffset = occupant.y - occupant.row * safeRowHeight;
    let row = Math.max(0, occupant.row);
    let candidate: GridPixelBounds = {
      x: occupant.x,
      y: occupant.y,
      width: occupant.width,
      height: occupant.height,
    };
    let overlapping: GridPixelBounds[];

    do {
      overlapping = placed.filter((entry) => pixelRectsOverlap(candidate, entry));
      if (overlapping.length > 0) {
        const minClearY = Math.max(
          ...overlapping.map((entry) => entry.y + entry.height),
        );
        const nextRow = Math.max(
          row + 1,
          Math.ceil(
            (minClearY - internalYOffset - PIXEL_OVERLAP_EPSILON) /
              safeRowHeight,
          ),
        );
        row = nextRow;
        candidate = {
          ...candidate,
          y: Math.max(0, row * safeRowHeight + internalYOffset),
        };
      }
    } while (overlapping.length > 0);

    placed.push(candidate);
    if (row !== occupant.row) {
      pushedItems.push({
        instanceId: occupant.instanceId,
        row,
        col: occupant.col,
      });
    }
  }

  return { position, rect: draggedRect, hasCollision: true, pushedItems };
};

export const resolveMeasuredPixelPositions = (
  items: LayoutItem[],
  pixelSizesById: Record<string, GridPixelSize>,
  cellWidth: number,
  rowHeight: number,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): Record<string, GridPosition> => {
  const safeCellWidth =
    Number.isFinite(cellWidth) && cellWidth > 0 ? cellWidth : 1;
  const safeRowHeight =
    Number.isFinite(rowHeight) && rowHeight > 0 ? rowHeight : 1;
  const occupied: GridPixelBounds[] = [];
  const positions: Record<string, GridPosition> = {};
  const sortedItems = items
    .filter((item) => item.visible)
    .sort(
      (left, right) =>
        (left.row ?? 0) - (right.row ?? 0) ||
        (left.col ?? 0) - (right.col ?? 0) ||
        left.order - right.order,
    );

  for (const item of sortedItems) {
    const fallbackSpan = getLayoutItemGridSpan(item, undefined, grid);
    const size = pixelSizesById[item.instanceId] ?? {
      width: Math.max(1, fallbackSpan.colSpan * safeCellWidth),
      height: Math.max(safeRowHeight, fallbackSpan.rowSpan * safeRowHeight),
      offsetX: 0,
      offsetY: 0,
    };
    const safeWidth = Math.max(1, size.width);
    const safeHeight = Math.max(1, size.height);
    const offsetX = Number.isFinite(size.offsetX) ? size.offsetX! : 0;
    const offsetY = Number.isFinite(size.offsetY) ? size.offsetY! : 0;
    const maxCol = getMaxGridColForPixelWidth(safeWidth, safeCellWidth, grid);
    const col = Math.max(0, Math.min(maxCol, item.col ?? 0));
    const maxStartX = Math.max(0, grid.columns * safeCellWidth - safeWidth);
    const rectX = Math.max(
      0,
      Math.min(maxStartX, col * safeCellWidth + offsetX),
    );
    let row = Math.max(0, item.row ?? 0);
    let candidate: GridPixelBounds = {
      x: rectX,
      y: Math.max(0, row * safeRowHeight + offsetY),
      width: safeWidth,
      height: safeHeight,
    };
    let overlaps = occupied.filter((entry) => pixelRectsOverlap(candidate, entry));

    while (overlaps.length > 0) {
      const minClearY = Math.max(
        ...overlaps.map((entry) => entry.y + entry.height),
      );
      row = Math.max(
        row + 1,
        Math.ceil((minClearY - offsetY - PIXEL_OVERLAP_EPSILON) / safeRowHeight),
      );
      candidate = {
        ...candidate,
        y: Math.max(0, row * safeRowHeight + offsetY),
      };
      overlaps = occupied.filter((entry) => pixelRectsOverlap(candidate, entry));
    }

    positions[item.instanceId] = { row, col };
    occupied.push(candidate);
  }

  return positions;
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

export const getStabilizedGridDeltaFromDrag = (
  deltaPx: number,
  cellSize: number,
  previousDeltaCells: number,
  isReversed = false,
  hysteresis = 0.15,
): number => {
  if (
    !Number.isFinite(deltaPx) ||
    !Number.isFinite(cellSize) ||
    cellSize <= 0
  ) {
    return 0;
  }
  const rawCells = (deltaPx / cellSize) * (isReversed ? -1 : 1);
  const safePrev = Number.isFinite(previousDeltaCells) ? previousDeltaCells : 0;
  if (hysteresis > 0 && Math.abs(rawCells - safePrev) <= 0.5 + hysteresis) {
    return safePrev;
  }
  return Math.round(rawCells);
};

const clampInteger = (value: unknown, fallback: number, minimum = 0) =>
  typeof value === "number" && Number.isInteger(value)
    ? Math.max(minimum, value)
    : fallback;

export const getWidgetGridSpan = (
  size: WidgetSize,
  sizing?: WidgetSizing,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => {
  const scale = getGridScale(grid);
  const metadataColumns =
    sizing?.columns?.[size];
  const colSpan =
    size === "compact"
      ? 4 * scale
      : size === "half"
        ? 10 * scale
        : grid.columns;
  const requestedColumns =
    typeof metadataColumns === "number" && Number.isInteger(metadataColumns)
      ? metadataColumns * scale
      : colSpan;
  const boundedColumnCount = Math.min(
    grid.columns,
    Math.max(1, requestedColumns),
  );
  const rowSpan =
    typeof sizing?.minHeight === "number" && sizing.minHeight > 0
      ? Math.min(
          grid.rows,
          Math.max(
            1,
            Math.ceil(sizing.minHeight / (GRID_ROW_UNIT_HEIGHT / scale)),
          ),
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
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridSpan => {
  const sizing = widget?.sizing ?? item.sizing;
  const fallback = getWidgetGridSpan(item.size, sizing, grid);
  return {
    colSpan:
      typeof item.colSpan === "number" &&
      Number.isInteger(item.colSpan) &&
      item.colSpan > 0 &&
      item.colSpan <= grid.columns
        ? item.colSpan
        : fallback.colSpan,
    rowSpan:
      typeof item.rowSpan === "number" &&
      Number.isInteger(item.rowSpan) &&
      item.rowSpan > 0
        ? Math.min(grid.rows, item.rowSpan)
        : fallback.rowSpan,
  };
};

export const getEffectiveItemGridSpan = (
  item: Pick<LayoutItem, "size" | "sizing" | "colSpan" | "rowSpan">,
  widget?: CustomizableWidget,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
  measuredSpan?: GridSpan,
): GridSpan => {
  if (
    measuredSpan &&
    Number.isInteger(measuredSpan.colSpan) &&
    Number.isInteger(measuredSpan.rowSpan) &&
    measuredSpan.colSpan >= 1 &&
    measuredSpan.rowSpan >= 1
  ) {
    return {
      colSpan: Math.min(grid.columns, Math.max(1, measuredSpan.colSpan)),
      rowSpan: Math.min(grid.rows, Math.max(1, measuredSpan.rowSpan)),
    };
  }
  return getLayoutItemGridSpan(item, widget, grid);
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

export const gridItemsOverlap = (
  first: GridCell,
  second: GridCell,
): boolean =>
  first.row < second.row + second.rowSpan &&
  first.row + first.rowSpan > second.row &&
  first.col < second.col + second.colSpan &&
  first.col + first.colSpan > second.col;

export const resolveMeasuredGridPositions = (
  items: LayoutItem[],
  measuredSpans: Record<string, GridSpan>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): Record<string, GridPosition> => {
  const occupied: GridCell[] = [];
  const positions: Record<string, GridPosition> = {};
  const sortedItems = items
    .filter((item) => item.visible)
    .sort(
      (left, right) =>
        (left.row ?? 0) - (right.row ?? 0) ||
        (left.col ?? 0) - (right.col ?? 0) ||
        left.order - right.order,
    );

  for (const item of sortedItems) {
    const span =
      measuredSpans[item.instanceId] ?? getLayoutItemGridSpan(item, undefined, grid);
    const col = Math.min(
      grid.columns - span.colSpan,
      Math.max(0, item.col ?? 0),
    );
    let row = Math.max(0, item.row ?? 0);
    let candidate = { row, col, ...span };
    let overlaps = occupied.filter((entry) => gridItemsOverlap(candidate, entry));

    while (overlaps.length > 0) {
      row = Math.max(...overlaps.map((entry) => entry.row + entry.rowSpan));
      candidate = { row, col, ...span };
      overlaps = occupied.filter((entry) => gridItemsOverlap(candidate, entry));
    }

    positions[item.instanceId] = { row, col };
    occupied.push(candidate);
  }

  return positions;
};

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

export const findFirstAvailableGridSlot = (
  span: GridSpan,
  occupied: GridCell[],
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridPosition => {
  if (!isGridSpanValid(span, grid)) {
    throw new RangeError("Grid span must fit within the configured grid.");
  }
  for (let row = 0; ; row += 1) {
    for (let col = 0; col < grid.columns; col += 1) {
      const candidate = { row, col, ...span };
      if (
        isGridPositionValid(candidate, span, grid) &&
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
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridPosition => {
  if (!isGridSpanValid(span, grid)) {
    throw new RangeError("Grid span must fit within the configured grid.");
  }
  const snappedRow = Math.max(0, Math.round(row));
  const maxCol = Math.max(0, grid.columns - span.colSpan);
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
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): GridPosition => {
  const target = snapToGridPosition(requestedRow, requestedCol, span, grid);
  const directCandidate: GridCell = { ...target, ...span };
  if (!occupied.some((entry) => gridItemsOverlap(directCandidate, entry))) {
    return target;
  }

  const maxOccupiedBottom = occupied.reduce(
    (max, entry) => Math.max(max, entry.row + entry.rowSpan),
    0,
  );
  const maxSearchRow = Math.max(
    grid.rows,
    target.row + span.rowSpan + 4,
    maxOccupiedBottom + 1,
  );
  const maxCol = Math.max(0, grid.columns - span.colSpan);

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

  return best ?? findFirstAvailableGridSlot(span, occupied, grid);
};

export const sanitizeLayout = (
  items: LayoutItem[],
  widgets: Map<string, CustomizableWidget>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const placements = new Map<string, GridCell>();
  const occupied: GridCell[] = [];
  const sortedItems = [...items].sort(
    (left, right) =>
      (left.row ?? 0) - (right.row ?? 0) ||
      (left.col ?? 0) - (right.col ?? 0) ||
      left.order - right.order,
  );

  for (const item of sortedItems) {
    const span = getLayoutItemGridSpan(item, widgets.get(item.widgetId), grid);
    const col = Math.min(
      grid.columns - span.colSpan,
      Math.max(0, clampInteger(item.col, 0)),
    );
    const requestedRow = clampInteger(item.row, 0);
    let row = requestedRow;
    let candidate = { row, col, ...span };

    if (item.visible) {
      let overlaps = occupied.filter((entry) => gridItemsOverlap(candidate, entry));
      while (overlaps.length > 0) {
        row = Math.max(...overlaps.map((entry) => entry.row + entry.rowSpan));
        candidate = { row, col, ...span };
        overlaps = occupied.filter((entry) => gridItemsOverlap(candidate, entry));
      }
      occupied.push(candidate);
    }

    placements.set(item.instanceId, candidate);
  }

  return items.map((item, order) => ({
    ...item,
    order,
    row: placements.get(item.instanceId)?.row ?? 0,
    col: placements.get(item.instanceId)?.col ?? 0,
    colSpan: placements.get(item.instanceId)?.colSpan ?? 1,
    rowSpan: placements.get(item.instanceId)?.rowSpan ?? 1,
  }));
};

export const normalizeGridLayout = (
  items: LayoutItem[],
  widgets: Map<string, CustomizableWidget>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const occupied: (GridCell & { instanceId: string })[] = [];

  return items.map((item, order) => {
    const widget = widgets.get(item.widgetId);
    const span = getLayoutItemGridSpan(item, widget, grid);
    const requestedRow = clampInteger(item.row, 0);
    const requestedCol = clampInteger(item.col, 0);
    const requested = snapToGridPosition(
      requestedRow,
      requestedCol,
      span,
      grid,
    );
    let resolved = requested;

    if (
      !isGridPositionValid(requested, span, grid) ||
      (item.visible &&
        occupied.some((entry) =>
          gridItemsOverlap({ ...requested, ...span }, entry),
        ))
    ) {
      resolved = findFirstAvailableGridSlot(
        span,
        occupied,
        grid,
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
