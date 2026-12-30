import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  GRID_RESOLUTIONS,
  PIXEL_OVERLAP_EPSILON,
  clampInteger,
  clampPixelRectX,
  getLayoutItemGridSpan,
  getMaxGridColForPixelWidth,
  gridItemsOverlap,
  isGridPositionValid,
  isGridSpanValid,
  pixelRectsOverlap,
  toFiniteOffset,
  toPositiveDimension,
  type GridCell,
  type GridContext,
  type GridDimensions,
  type GridOccupant,
  type GridPixelBounds,
  type GridPixelOccupant,
  type GridPixelSize,
  type GridPosition,
  type GridPushPlacement,
  type GridSpan,
} from "./gridGeometryAndSpans";

export interface GridDropRequest {
  requestedRow: number;
  requestedCol: number;
  span: GridSpan;
  occupants: (GridOccupant & { instanceId: string })[];
  movingInstanceId: string;
  context: Pick<GridContext, "grid">;
}

export interface GridDropResult {
  position: GridPosition;
  pushedItems: GridPushPlacement[];
}

export interface PixelDropRequest {
  requestedRow: number;
  requestedCol: number;
  movingSize: GridPixelSize;
  occupants: GridPixelOccupant[];
  movingInstanceId: string;
  context: GridContext;
}

export interface PixelDropResult {
  position: GridPosition;
  rect: GridPixelBounds;
  hasCollision: boolean;
  pushedItems: GridPushPlacement[];
}

export interface StabilizedDragRequest {
  deltaPx: number;
  cellSize: number;
  previousDeltaCells: number;
  isReversed?: boolean;
  hysteresis?: number;
}

type SlotScore = [number, number, number, number, number];

const toSortableNumber = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const compareByGridPosition = (
  left: { row?: number; col?: number; order?: number; instanceId?: string },
  right: { row?: number; col?: number; order?: number; instanceId?: string },
): number =>
  toSortableNumber(left.row) - toSortableNumber(right.row) ||
  toSortableNumber(left.col) - toSortableNumber(right.col) ||
  toSortableNumber(left.order) - toSortableNumber(right.order) ||
  (left.instanceId ?? "").localeCompare(right.instanceId ?? "");

const compareByPixelPosition = (
  left: GridPixelOccupant,
  right: GridPixelOccupant,
): number =>
  left.y - right.y ||
  left.x - right.x ||
  compareByGridPosition(left, right);

const isScoreBetter = (candidate: SlotScore, current: SlotScore): boolean => {
  for (let index = 0; index < candidate.length; index += 1) {
    if (candidate[index] !== current[index]) {
      return candidate[index] < current[index];
    }
  }
  return false;
};

const normalizeGridContext = (context: GridContext): GridContext => ({
  grid: context.grid,
  cellWidth: toPositiveDimension(context.cellWidth),
  rowHeight: toPositiveDimension(context.rowHeight),
  isRTL: context.isRTL,
});

const normalizePixelSize = (size: GridPixelSize): Required<GridPixelSize> => ({
  width: Math.max(1, Number.isFinite(size.width) ? size.width : 1),
  height: Math.max(1, Number.isFinite(size.height) ? size.height : 1),
  offsetX: toFiniteOffset(size.offsetX),
  offsetY: toFiniteOffset(size.offsetY),
});

const pushCellDownUntilClear = (
  candidate: GridCell,
  placed: GridCell[],
): GridCell => {
  let row = Math.max(0, candidate.row);
  let next = { ...candidate, row };
  let overlapping = placed.filter((entry) => gridItemsOverlap(next, entry));

  while (overlapping.length > 0) {
    row = Math.max(...overlapping.map((entry) => entry.row + entry.rowSpan));
    next = { ...candidate, row };
    overlapping = placed.filter((entry) => gridItemsOverlap(next, entry));
  }

  return next;
};

const pushPixelRectDownUntilClear = ({
  initialRow,
  initialRect,
  offsetY,
  rowHeight,
  placed,
}: {
  initialRow: number;
  initialRect: GridPixelBounds;
  offsetY: number;
  rowHeight: number;
  placed: GridPixelBounds[];
}): { row: number; rect: GridPixelBounds } => {
  let row = Math.max(0, initialRow);
  let rect = { ...initialRect };
  let overlapping = placed.filter((entry) => pixelRectsOverlap(rect, entry));

  while (overlapping.length > 0) {
    const minClearY = Math.max(
      ...overlapping.map((entry) => entry.y + entry.height),
    );
    row = Math.max(
      row + 1,
      Math.ceil((minClearY - offsetY - PIXEL_OVERLAP_EPSILON) / rowHeight),
    );
    rect = { ...rect, y: Math.max(0, row * rowHeight + offsetY) };
    overlapping = placed.filter((entry) => pixelRectsOverlap(rect, entry));
  }

  return { row, rect };
};

export const resolveStabilizedGridDelta = ({
  deltaPx,
  cellSize,
  previousDeltaCells,
  isReversed = false,
  hysteresis = 0.15,
}: StabilizedDragRequest): number => {
  if (!Number.isFinite(deltaPx)) return 0;
  if (!Number.isFinite(cellSize)) return 0;
  if (cellSize <= 0) return 0;
  const rawCells = (deltaPx / cellSize) * (isReversed ? -1 : 1);
  const safePrev = Number.isFinite(previousDeltaCells) ? previousDeltaCells : 0;
  if (hysteresis <= 0) return Math.round(rawCells);
  if (Math.abs(rawCells - safePrev) <= 0.5 + hysteresis) return safePrev;
  return Math.round(rawCells);
};

type StabilizedDeltaArgs = [
  deltaPx: number,
  cellSize: number,
  previousDeltaCells: number,
  isReversed?: boolean,
  hysteresis?: number,
];

export const getStabilizedGridDeltaFromDrag = (
  ...args: StabilizedDeltaArgs
): number => {
  const [deltaPx, cellSize, previousDeltaCells, isReversed = false, hysteresis = 0.15] =
    args;
  return resolveStabilizedGridDelta({
    deltaPx,
    cellSize,
    previousDeltaCells,
    isReversed,
    hysteresis,
  });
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
  const maxCol = Math.max(0, grid.columns - span.colSpan);
  return {
    row: Math.max(0, Math.round(row)),
    col: Math.max(0, Math.min(maxCol, Math.round(col))),
  };
};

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

const scoreSlotCandidate = (
  row: number,
  col: number,
  target: GridPosition,
): SlotScore => {
  const dr = Math.abs(row - target.row);
  const dc = Math.abs(col - target.col);
  return [dr * dr + dc * dc, dr + dc, dr, row, col];
};

const findBestSlotInWindow = ({
  target,
  span,
  occupied,
  maxSearchRow,
  maxCol,
}: {
  target: GridPosition;
  span: GridSpan;
  occupied: GridCell[];
  maxSearchRow: number;
  maxCol: number;
}): GridPosition | null => {
  let best: GridPosition | null = null;
  let bestScore: SlotScore | null = null;

  for (let row = 0; row <= maxSearchRow; row += 1) {
    for (let col = 0; col <= maxCol; col += 1) {
      const candidate: GridCell = { row, col, ...span };
      if (occupied.some((entry) => gridItemsOverlap(candidate, entry))) continue;
      const score = scoreSlotCandidate(row, col, target);
      if (!bestScore || isScoreBetter(score, bestScore)) {
        best = { row, col };
        bestScore = score;
      }
    }
  }

  return best;
};

type NearestGridSlotArgs = [
  requestedRow: number,
  requestedCol: number,
  span: GridSpan,
  occupied: GridCell[],
  grid?: GridDimensions,
];

export const resolveNearestGridSlot = (
  ...args: NearestGridSlotArgs
): GridPosition => {
  const [requestedRow, requestedCol, span, occupied, grid = GRID_RESOLUTIONS.standard] =
    args;
  const target = snapToGridPosition(requestedRow, requestedCol, span, grid);
  if (!occupied.some((entry) => gridItemsOverlap({ ...target, ...span }, entry))) {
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
  const best = findBestSlotInWindow({
    target,
    span,
    occupied,
    maxSearchRow,
    maxCol,
  });
  return best ?? findFirstAvailableGridSlot(span, occupied, grid);
};

export const resolveGridDropWithPushFromRequest = ({
  requestedRow,
  requestedCol,
  span,
  occupants,
  movingInstanceId,
  context,
}: GridDropRequest): GridDropResult => {
  const position = snapToGridPosition(
    requestedRow,
    requestedCol,
    span,
    context.grid,
  );
  const draggedItem: GridCell = { ...position, ...span };
  const activeOccupants = occupants.filter(
    (occupant) => occupant.instanceId !== movingInstanceId,
  );
  if (!activeOccupants.some((entry) => gridItemsOverlap(draggedItem, entry))) {
    return { position, pushedItems: [] };
  }

  const placed: GridCell[] = [draggedItem];
  const pushedItems: GridPushPlacement[] = [];
  const ordered = [...activeOccupants].sort(compareByGridPosition);

  for (const occupant of ordered) {
    const resolved = pushCellDownUntilClear(occupant, placed);
    placed.push(resolved);
    if (resolved.row !== occupant.row) {
      pushedItems.push({
        instanceId: occupant.instanceId,
        row: resolved.row,
        col: occupant.col,
      });
    }
  }

  return { position, pushedItems };
};

type GridDropWithPushArgs = [
  requestedRow: number,
  requestedCol: number,
  span: GridSpan,
  occupants: (GridOccupant & { instanceId: string })[],
  movingInstanceId: string,
  grid?: GridDimensions,
];

export const resolveGridDropWithPush = (
  ...args: GridDropWithPushArgs
): GridDropResult => {
  const [
    requestedRow,
    requestedCol,
    span,
    occupants,
    movingInstanceId,
    grid = GRID_RESOLUTIONS.standard,
  ] = args;
  return resolveGridDropWithPushFromRequest({
    requestedRow,
    requestedCol,
    span,
    occupants,
    movingInstanceId,
    context: { grid },
  });
};

const buildPixelDropTarget = (
  requestedRow: number,
  requestedCol: number,
  movingSize: GridPixelSize,
  context: GridContext,
): { position: GridPosition; rect: GridPixelBounds } => {
  const size = normalizePixelSize(movingSize);
  const maxCol = getMaxGridColForPixelWidth(
    size.width,
    context.cellWidth,
    context.grid,
  );
  const position: GridPosition = {
    row: Math.max(0, Math.round(requestedRow)),
    col: Math.max(0, Math.min(maxCol, Math.round(requestedCol))),
  };
  const rect: GridPixelBounds = {
    x: clampPixelRectX(
      position.col,
      size.offsetX,
      size.width,
      context.cellWidth,
      context.grid,
    ),
    y: Math.max(0, position.row * context.rowHeight + size.offsetY),
    width: size.width,
    height: size.height,
  };
  return { position, rect };
};

export const resolveGridDropWithPixelPushFromRequest = ({
  requestedRow,
  requestedCol,
  movingSize,
  occupants,
  movingInstanceId,
  context: rawContext,
}: PixelDropRequest): PixelDropResult => {
  const context = normalizeGridContext(rawContext);
  const { position, rect: draggedRect } = buildPixelDropTarget(
    requestedRow,
    requestedCol,
    movingSize,
    context,
  );
  const activeOccupants = occupants.filter(
    (occupant) => occupant.instanceId !== movingInstanceId,
  );
  if (!activeOccupants.some((entry) => pixelRectsOverlap(draggedRect, entry))) {
    return { position, rect: draggedRect, hasCollision: false, pushedItems: [] };
  }

  const placed: GridPixelBounds[] = [draggedRect];
  const pushedItems: GridPushPlacement[] = [];
  const ordered = [...activeOccupants].sort(compareByPixelPosition);

  for (const occupant of ordered) {
    const internalYOffset = occupant.y - occupant.row * context.rowHeight;
    const resolved = pushPixelRectDownUntilClear({
      initialRow: occupant.row,
      initialRect: {
        x: occupant.x,
        y: occupant.y,
        width: occupant.width,
        height: occupant.height,
      },
      offsetY: internalYOffset,
      rowHeight: context.rowHeight,
      placed,
    });
    placed.push(resolved.rect);
    if (resolved.row !== occupant.row) {
      pushedItems.push({
        instanceId: occupant.instanceId,
        row: resolved.row,
        col: occupant.col,
      });
    }
  }

  return { position, rect: draggedRect, hasCollision: true, pushedItems };
};

type PixelDropArgs = [
  requestedRow: number,
  requestedCol: number,
  movingSize: GridPixelSize,
  cellWidth: number,
  rowHeight: number,
  occupants: GridPixelOccupant[],
  movingInstanceId: string,
  grid?: GridDimensions,
];

export const resolveGridDropWithPixelPush = (
  ...args: PixelDropArgs
): PixelDropResult => {
  const [
    requestedRow,
    requestedCol,
    movingSize,
    cellWidth,
    rowHeight,
    occupants,
    movingInstanceId,
    grid = GRID_RESOLUTIONS.standard,
  ] = args;
  return resolveGridDropWithPixelPushFromRequest({
    requestedRow,
    requestedCol,
    movingSize,
    occupants,
    movingInstanceId,
    context: { grid, cellWidth, rowHeight },
  });
};

const buildDefaultPixelSize = (
  span: GridSpan,
  context: GridContext,
): GridPixelSize => ({
  width: Math.max(1, span.colSpan * context.cellWidth),
  height: Math.max(context.rowHeight, span.rowSpan * context.rowHeight),
  offsetX: 0,
  offsetY: 0,
});

export const resolveMeasuredPixelPositionsInContext = (
  items: LayoutItem[],
  pixelSizesById: Record<string, GridPixelSize>,
  rawContext: GridContext,
): Record<string, GridPosition> => {
  const context = normalizeGridContext(rawContext);
  const occupied: GridPixelBounds[] = [];
  const positions: Record<string, GridPosition> = {};
  const sortedItems = items.filter((item) => item.visible).sort(compareByGridPosition);

  for (const item of sortedItems) {
    const fallbackSpan = getLayoutItemGridSpan(item, undefined, context.grid);
    const size = normalizePixelSize(
      pixelSizesById[item.instanceId] ??
        buildDefaultPixelSize(fallbackSpan, context),
    );
    const maxCol = getMaxGridColForPixelWidth(
      size.width,
      context.cellWidth,
      context.grid,
    );
    const col = Math.max(0, Math.min(maxCol, item.col ?? 0));
    const initialRow = Math.max(0, item.row ?? 0);
    const initialRect: GridPixelBounds = {
      x: clampPixelRectX(
        col,
        size.offsetX,
        size.width,
        context.cellWidth,
        context.grid,
      ),
      y: Math.max(0, initialRow * context.rowHeight + size.offsetY),
      width: size.width,
      height: size.height,
    };
    const resolved = pushPixelRectDownUntilClear({
      initialRow,
      initialRect,
      offsetY: size.offsetY,
      rowHeight: context.rowHeight,
      placed: occupied,
    });
    positions[item.instanceId] = { row: resolved.row, col };
    occupied.push(resolved.rect);
  }

  return positions;
};

type MeasuredPixelPositionsArgs = [
  items: LayoutItem[],
  pixelSizesById: Record<string, GridPixelSize>,
  cellWidth: number,
  rowHeight: number,
  grid?: GridDimensions,
];

export const resolveMeasuredPixelPositions = (
  ...args: MeasuredPixelPositionsArgs
): Record<string, GridPosition> => {
  const [
    items,
    pixelSizesById,
    cellWidth,
    rowHeight,
    grid = GRID_RESOLUTIONS.standard,
  ] = args;
  return resolveMeasuredPixelPositionsInContext(items, pixelSizesById, {
    grid,
    cellWidth,
    rowHeight,
  });
};

export const resolveMeasuredGridPositions = (
  items: LayoutItem[],
  measuredSpans: Record<string, GridSpan>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): Record<string, GridPosition> => {
  const occupied: GridCell[] = [];
  const positions: Record<string, GridPosition> = {};
  const sortedItems = items.filter((item) => item.visible).sort(compareByGridPosition);

  for (const item of sortedItems) {
    const span =
      measuredSpans[item.instanceId] ??
      getLayoutItemGridSpan(item, undefined, grid);
    const col = Math.min(grid.columns - span.colSpan, Math.max(0, item.col ?? 0));
    const resolved = pushCellDownUntilClear(
      { row: Math.max(0, item.row ?? 0), col, ...span },
      occupied,
    );
    positions[item.instanceId] = { row: resolved.row, col };
    occupied.push(resolved);
  }

  return positions;
};

export const sanitizeLayout = (
  items: LayoutItem[],
  widgets: Map<string, CustomizableWidget>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const placements = new Map<string, GridCell>();
  const occupied: GridCell[] = [];
  const sortedItems = [...items].sort(compareByGridPosition);

  for (const item of sortedItems) {
    const span = getLayoutItemGridSpan(item, widgets.get(item.widgetId), grid);
    const col = Math.min(
      grid.columns - span.colSpan,
      Math.max(0, clampInteger(item.col, 0)),
    );
    const initial: GridCell = { row: clampInteger(item.row, 0), col, ...span };
    const candidate = item.visible
      ? pushCellDownUntilClear(initial, occupied)
      : initial;

    if (item.visible) occupied.push(candidate);
    placements.set(item.instanceId, candidate);
  }

  return items.map((item, order) => {
    const placed = placements.get(item.instanceId);
    return {
      ...item,
      order,
      row: placed?.row ?? 0,
      col: placed?.col ?? 0,
      colSpan: placed?.colSpan ?? 1,
      rowSpan: placed?.rowSpan ?? 1,
    };
  });
};

const resolveNormalizedSlot = (
  item: LayoutItem,
  span: GridSpan,
  occupied: GridCell[],
  grid: GridDimensions,
): GridPosition => {
  const requested = snapToGridPosition(
    clampInteger(item.row, 0),
    clampInteger(item.col, 0),
    span,
    grid,
  );
  const needsFallback =
    !isGridPositionValid(requested, span, grid) ||
    (item.visible &&
      occupied.some((entry) => gridItemsOverlap({ ...requested, ...span }, entry)));
  return needsFallback
    ? findFirstAvailableGridSlot(span, occupied, grid)
    : requested;
};

export const normalizeGridLayout = (
  items: LayoutItem[],
  widgets: Map<string, CustomizableWidget>,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
): LayoutItem[] => {
  const occupied: GridCell[] = [];

  return items.map((item, order) => {
    const span = getLayoutItemGridSpan(item, widgets.get(item.widgetId), grid);
    const resolved = resolveNormalizedSlot(item, span, occupied, grid);
    if (item.visible) {
      occupied.push({ ...resolved, ...span });
    }
    return {
      ...item,
      order,
      row: resolved.row,
      col: resolved.col,
      colSpan: span.colSpan,
      rowSpan: span.rowSpan,
    };
  });
};
