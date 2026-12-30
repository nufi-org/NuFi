import type { ReactNode } from "react";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  computeGridSpanFromBounds,
  resolveDragOverlayRect,
  resolveItemEngineSlotStyle,
  resolveItemLeadingOffsetX,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
  type RenderedBounds,
} from "@/src/utils/itemBounds";
import {
  clampPixelRectX,
  getClampedItemSpan,
  resolveGridDropWithPixelPushFromRequest,
  resolveMeasuredPixelPositionsInContext,
  resolveNormalItemWidth,
  type GridCell,
  type GridContext,
  type GridDimensions,
  type GridPixelBounds,
  type GridPixelOccupant,
  type GridPixelSize,
  type GridPosition,
  type GridPushPlacement,
  type GridSpan,
} from "@/src/utils/layoutGrid";

export interface GridLayoutProps {
  screenId?: string;
  initialHorizontalInset?: number;
  items: LayoutItem[];
  grid: GridDimensions;
  renderItem: (item: LayoutItem) => ReactNode;
  editMode?: boolean;
  selectedItemId?: string | null;
  onSelectItem?: (item: LayoutItem | null) => void;
  canMoveItem?: (item: LayoutItem) => boolean;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onCommitGridMove?: (
    item: LayoutItem,
    row: number,
    col: number,
    pushedItems: GridPushPlacement[],
    span: GridSpan,
  ) => boolean;
  onMeasuredSpanChange?: (item: LayoutItem, span: GridSpan) => void;
}

export interface DragPreviewState {
  instanceId: string;
  hovered: GridCell;
  hoveredRect: GridPixelBounds;
  resolved: GridCell;
  resolvedRect: GridPixelBounds;
  hasCollision: boolean;
  pushedItems: GridPushPlacement[];
  snapshot: DragBoundsSnapshot | null;
}

export interface OverlayRectStyle {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
}

export interface GridOverlayRenderModel {
  testID: "grid-collision-preview" | "grid-drop-preview";
  overlayRect: OverlayRectStyle;
  strokeColor: string;
  fillColor: string;
  dashed: boolean;
  snapshot: DragBoundsSnapshot | null;
}

export interface GridCellRenderDescriptor {
  item: LayoutItem;
  row: number;
  col: number;
  span: GridSpan;
  editMode: boolean;
  selected: boolean;
  isDragging: boolean;
  canMove: boolean;
  engineBounds: RenderedBounds | null;
  contentBoxWidth: number;
  style: Record<string, unknown>;
}

export interface GridMetricsSnapshot {
  visibleItems: LayoutItem[];
  baseSpansById: Record<string, GridSpan>;
  effectiveSpansById: Record<string, GridSpan>;
  contentBoxWidthById: Record<string, number>;
  pixelSizesById: Record<string, GridPixelSize>;
  editPositionsById: Record<string, GridPosition>;
  rowCount: number;
  guideRowCount: number;
}

export interface GridMetricsContext {
  gridContext: GridContext;
  editMode: boolean;
  measuredElements: Record<string, MeasuredElementInfo>;
  dragPreview: DragPreviewState | null;
  metrics: GridMetricsSnapshot;
  normalRowOffsets: number[];
  normalTopsById?: Record<string, number>;
  selectedItemId: string | null;
  canMoveItem?: (item: LayoutItem) => boolean;
}

export const createFallbackPixelSize = (
  span: GridSpan,
  context: GridContext,
): GridPixelSize => ({
  width: Math.max(1, span.colSpan * context.cellWidth),
  height: Math.max(context.rowHeight, span.rowSpan * context.rowHeight),
  offsetX: 0,
  offsetY: 0,
});

export const toPixelSizeFromMeasured = (
  measured: MeasuredElementInfo,
  cellBoxWidth: number,
  isRTL: boolean,
): GridPixelSize => ({
  width: Math.max(1, measured.bounds.width),
  height: Math.max(1, measured.bounds.height),
  offsetX: resolveItemLeadingOffsetX(measured.bounds, cellBoxWidth, isRTL),
  offsetY: Math.max(0, measured.bounds.y),
});

export const buildBaseSpansById = (
  items: LayoutItem[],
  grid: GridDimensions,
): Record<string, GridSpan> => {
  const map: Record<string, GridSpan> = {};
  for (const item of items) {
    map[item.instanceId] = getClampedItemSpan(item, grid);
  }
  return map;
};

export const buildEffectiveSpansById = (
  items: LayoutItem[],
  baseSpansById: Record<string, GridSpan>,
  ctx: Pick<GridMetricsContext, "gridContext" | "measuredElements">,
): Record<string, GridSpan> => {
  const { gridContext, measuredElements } = ctx;
  const map: Record<string, GridSpan> = {};
  for (const item of items) {
    const baseSpan =
      baseSpansById[item.instanceId] ?? getClampedItemSpan(item, gridContext.grid);
    const measured = measuredElements[item.instanceId];
    map[item.instanceId] = measured
      ? computeGridSpanFromBounds(
          measured.bounds,
          gridContext.cellWidth,
          gridContext.rowHeight,
          baseSpan,
          gridContext.grid,
          measured.isIntrinsicWidth,
        )
      : baseSpan;
  }
  return map;
};

export const buildContentBoxWidthById = (
  items: LayoutItem[],
  baseSpansById: Record<string, GridSpan>,
  ctx: Pick<GridMetricsContext, "gridContext" | "measuredElements">,
): Record<string, number> => {
  const { gridContext, measuredElements } = ctx;
  const map: Record<string, number> = {};
  for (const item of items) {
    const baseSpan =
      baseSpansById[item.instanceId] ?? getClampedItemSpan(item, gridContext.grid);
    const baseWidth = Math.max(1, baseSpan.colSpan * gridContext.cellWidth);
    const measured = measuredElements[item.instanceId];
    map[item.instanceId] = measured
      ? Math.max(baseWidth, measured.bounds.width)
      : baseWidth;
  }
  return map;
};

export const buildPixelSizesById = (
  items: LayoutItem[],
  spans: {
    baseSpansById: Record<string, GridSpan>;
    contentBoxWidthById: Record<string, number>;
  },
  ctx: Pick<GridMetricsContext, "gridContext" | "measuredElements">,
): Record<string, GridPixelSize> => {
  const { gridContext, measuredElements } = ctx;
  const map: Record<string, GridPixelSize> = {};
  for (const item of items) {
    const baseSpan =
      spans.baseSpansById[item.instanceId] ??
      getClampedItemSpan(item, gridContext.grid);
    const measured = measuredElements[item.instanceId];
    const hasMeasuredSize =
      measured && measured.bounds.width > 0 && measured.bounds.height > 0;
    const cellBoxWidth =
      spans.contentBoxWidthById[item.instanceId] ??
      Math.max(1, baseSpan.colSpan * gridContext.cellWidth);
    map[item.instanceId] = hasMeasuredSize
      ? toPixelSizeFromMeasured(
          measured,
          cellBoxWidth,
          Boolean(gridContext.isRTL),
        )
      : createFallbackPixelSize(baseSpan, gridContext);
  }
  return map;
};

export const buildMovingPixelSize = (
  item: LayoutItem,
  span: GridSpan,
  ctx: {
    pixelSizesById: Record<string, GridPixelSize>;
    snapshot: DragBoundsSnapshot | null;
    gridContext: GridContext;
  },
): GridPixelSize => {
  if (!ctx.snapshot) {
    return (
      ctx.pixelSizesById[item.instanceId] ??
      createFallbackPixelSize(span, ctx.gridContext)
    );
  }
  return {
    width: Math.max(1, ctx.snapshot.geometry.bounds.width),
    height: Math.max(1, ctx.snapshot.geometry.bounds.height),
    offsetX: resolveItemLeadingOffsetX(
      ctx.snapshot.geometry.bounds,
      ctx.snapshot.cellBoxWidth,
      Boolean(ctx.gridContext.isRTL),
    ),
    offsetY: Math.max(0, ctx.snapshot.geometry.bounds.y),
  };
};

export const buildPixelOccupants = (
  movingInstanceId: string,
  ctx: Pick<GridMetricsContext, "gridContext" | "editMode" | "metrics">,
): GridPixelOccupant[] => {
  const { gridContext, editMode, metrics } = ctx;
  return metrics.visibleItems
    .filter((entry) => entry.instanceId !== movingInstanceId)
    .map((entry) => {
      const entryRow = Math.max(
        0,
        (editMode ? metrics.editPositionsById[entry.instanceId]?.row : entry.row) ??
          0,
      );
      const entryCol = Math.max(
        0,
        (editMode ? metrics.editPositionsById[entry.instanceId]?.col : entry.col) ??
          0,
      );
      const entrySpan =
        metrics.effectiveSpansById[entry.instanceId] ??
        getClampedItemSpan(entry, gridContext.grid);
      const entrySize =
        metrics.pixelSizesById[entry.instanceId] ??
        createFallbackPixelSize(entrySpan, gridContext);
      const width = Math.max(1, entrySize.width);
      return {
        instanceId: entry.instanceId,
        row: entryRow,
        col: entryCol,
        ...entrySpan,
        x: clampPixelRectX(
          entryCol,
          entrySize.offsetX ?? 0,
          width,
          gridContext.cellWidth,
          gridContext.grid,
        ),
        y: Math.max(0, entryRow * gridContext.rowHeight + (entrySize.offsetY ?? 0)),
        width,
        height: Math.max(1, entrySize.height),
      };
    });
};

export const computeBottomRowForSize = (
  row: number,
  size: GridPixelSize,
  rowHeight: number,
): number =>
  Math.ceil(
    (row * rowHeight + (size.offsetY ?? 0) + size.height - 0.5) / rowHeight,
  );

export const computeRowCount = (
  items: LayoutItem[],
  state: Pick<
    GridMetricsSnapshot,
    "editPositionsById" | "effectiveSpansById" | "pixelSizesById"
  >,
  ctx: { editMode: boolean; rowHeight: number },
): number =>
  items.reduce((max, item) => {
    if (!ctx.editMode) {
      return Math.max(max, (item.row ?? 0) + (item.rowSpan ?? 1));
    }
    const posRow = state.editPositionsById[item.instanceId]?.row ?? item.row ?? 0;
    const size = state.pixelSizesById[item.instanceId];
    const bottomRows = size
      ? computeBottomRowForSize(posRow, size, ctx.rowHeight)
      : posRow + (state.effectiveSpansById[item.instanceId]?.rowSpan ?? item.rowSpan ?? 1);
    return Math.max(max, bottomRows);
  }, 0);

export const computePreviewRowCount = (
  dragPreview: DragPreviewState | null,
  items: LayoutItem[],
  ctx: {
    effectiveSpansById: Record<string, GridSpan>;
    pixelSizesById: Record<string, GridPixelSize>;
    rowHeight: number;
  },
): number => {
  if (!dragPreview) return 0;
  const previewBottom = Math.ceil(
    (dragPreview.resolvedRect.y + dragPreview.resolvedRect.height - 0.5) /
      ctx.rowHeight,
  );
  const pushedBottoms = dragPreview.pushedItems.map((pushed) => {
    const size = ctx.pixelSizesById[pushed.instanceId];
    if (size) return computeBottomRowForSize(pushed.row, size, ctx.rowHeight);
    const fallbackSpan =
      ctx.effectiveSpansById[pushed.instanceId]?.rowSpan ??
      items.find((item) => item.instanceId === pushed.instanceId)?.rowSpan ??
      1;
    return pushed.row + fallbackSpan;
  });
  return Math.max(previewBottom, ...pushedBottoms);
};

interface RowBucketState {
  rowCovered: boolean[];
  itemsByEndRow: Map<number, LayoutItem[]>;
}

const bucketItemsByEndRow = (
  items: LayoutItem[],
  rowCount: number,
): RowBucketState => {
  const rowCovered = new Array<boolean>(rowCount).fill(false);
  const itemsByEndRow = new Map<number, LayoutItem[]>();
  for (const item of items) {
    const startRow = Math.max(0, item.row ?? 0);
    const endRow = Math.min(rowCount, startRow + Math.max(1, item.rowSpan ?? 1));
    for (let r = startRow; r < endRow; r += 1) {
      rowCovered[r] = true;
    }
    const bucket = itemsByEndRow.get(endRow) ?? [];
    bucket.push(item);
    itemsByEndRow.set(endRow, bucket);
  }
  return { rowCovered, itemsByEndRow };
};

const resolveItemRowHeight = ({
  item,
  rowHeight,
  measuredHeights,
}: {
  item: LayoutItem;
  rowHeight: number;
  measuredHeights: Record<string, number>;
}): number => {
  const measured = measuredHeights[item.instanceId];
  if (typeof measured === "number" && measured > 0) return measured + 10;
  return Math.max(1, item.rowSpan ?? 1) * rowHeight;
};

const resolveNextRowOffset = ({
  r,
  offsets,
  rowCovered,
  items,
  rowHeight,
  measuredHeights,
}: {
  r: number;
  offsets: number[];
  rowCovered: boolean[];
  items: LayoutItem[];
  rowHeight: number;
  measuredHeights: Record<string, number>;
}): number => {
  let nextY = offsets[r - 1] + (rowCovered[r - 1] ? 0 : rowHeight);
  for (const item of items) {
    const startRow = Math.max(0, item.row ?? 0);
    const needed = resolveItemRowHeight({ item, rowHeight, measuredHeights });
    nextY = Math.max(nextY, offsets[startRow] + needed);
  }
  return nextY;
};

export const computeNormalRowOffsets = (
  items: LayoutItem[],
  rowCount: number,
  ctx: {
    editMode: boolean;
    rowHeight: number;
    measuredHeights: Record<string, number>;
  },
): number[] => {
  const offsets = new Array<number>(rowCount + 1).fill(0);
  if (ctx.editMode || rowCount === 0) return offsets;
  const { rowCovered, itemsByEndRow } = bucketItemsByEndRow(items, rowCount);
  for (let r = 1; r <= rowCount; r += 1) {
    offsets[r] = resolveNextRowOffset({
      r,
      offsets,
      rowCovered,
      items: itemsByEndRow.get(r) ?? [],
      rowHeight: ctx.rowHeight,
      measuredHeights: ctx.measuredHeights,
    });
  }
  return offsets;
};

export const computeGridMetrics = (
  items: LayoutItem[],
  ctx: {
    gridContext: GridContext;
    measuredElements: Record<string, MeasuredElementInfo>;
    editMode: boolean;
    dragPreview: DragPreviewState | null;
  },
): GridMetricsSnapshot => {
  const { gridContext, editMode, dragPreview } = ctx;
  const visibleItems = items
    .filter((item) => item.visible)
    .sort((left, right) => left.order - right.order);
  const baseSpansById = buildBaseSpansById(visibleItems, gridContext.grid);
  const effectiveSpansById = buildEffectiveSpansById(
    visibleItems,
    baseSpansById,
    ctx,
  );
  const contentBoxWidthById = buildContentBoxWidthById(
    visibleItems,
    baseSpansById,
    ctx,
  );
  const pixelSizesById = buildPixelSizesById(
    visibleItems,
    { baseSpansById, contentBoxWidthById },
    ctx,
  );
  const editPositionsById = resolveMeasuredPixelPositionsInContext(
    visibleItems,
    pixelSizesById,
    gridContext,
  );
  const rowCount = computeRowCount(
    visibleItems,
    { editPositionsById, effectiveSpansById, pixelSizesById },
    { editMode, rowHeight: gridContext.rowHeight },
  );
  const previewRowCount = computePreviewRowCount(dragPreview, visibleItems, {
    effectiveSpansById,
    pixelSizesById,
    rowHeight: gridContext.rowHeight,
  });
  return {
    visibleItems,
    baseSpansById,
    effectiveSpansById,
    contentBoxWidthById,
    pixelSizesById,
    editPositionsById,
    rowCount,
    guideRowCount: editMode
      ? Math.max(gridContext.grid.rows, rowCount, previewRowCount)
      : rowCount,
  };
};

export const resolveDropForItemInMetrics = (
  item: LayoutItem,
  target: { row: number; col: number },
  ctx: Pick<GridMetricsContext, "gridContext" | "editMode" | "metrics"> & {
    snapshot: DragBoundsSnapshot | null;
  },
) => {
  const { gridContext, metrics } = ctx;
  const span =
    metrics.effectiveSpansById[item.instanceId] ??
    getClampedItemSpan(item, gridContext.grid);
  const movingSize = buildMovingPixelSize(item, span, {
    pixelSizesById: metrics.pixelSizesById,
    snapshot: ctx.snapshot,
    gridContext,
  });
  const occupants = buildPixelOccupants(item.instanceId, ctx);
  const drop = resolveGridDropWithPixelPushFromRequest({
    requestedRow: target.row,
    requestedCol: target.col,
    movingSize,
    occupants,
    movingInstanceId: item.instanceId,
    context: gridContext,
  });
  const cell: GridCell = { ...drop.position, ...span };
  return {
    hovered: cell,
    hoveredRect: drop.rect,
    resolved: cell,
    resolvedRect: drop.rect,
    hasCollision: drop.hasCollision,
    pushedItems: drop.pushedItems,
    span,
  };
};

const cellsMatch = (
  left: { row: number; col: number },
  right: { row: number; col: number },
): boolean => left.row === right.row && left.col === right.col;

const pushedItemsMatch = (
  current: DragPreviewState["pushedItems"],
  next: Omit<DragPreviewState, "snapshot">["pushedItems"],
): boolean => {
  if (current.length !== next.length) return false;
  return current.every((pushed, index) => {
    const other = next[index];
    return (
      pushed.instanceId === other.instanceId &&
      pushed.row === other.row &&
      pushed.col === other.col
    );
  });
};

const dragPreviewPositionsMatch = (
  current: DragPreviewState,
  next: Omit<DragPreviewState, "snapshot">,
): boolean =>
  cellsMatch(current.hovered, next.hovered) &&
  cellsMatch(current.resolved, next.resolved) &&
  pushedItemsMatch(current.pushedItems, next.pushedItems);

export const isSameDragPreview = (
  current: DragPreviewState | null,
  next: Omit<DragPreviewState, "snapshot">,
  frozenSnapshot: DragBoundsSnapshot | null,
): boolean => {
  if (!current) return false;
  if (current.instanceId !== next.instanceId) return false;
  if (current.snapshot !== frozenSnapshot) return false;
  if (current.hasCollision !== next.hasCollision) return false;
  return dragPreviewPositionsMatch(current, next);
};

export const buildOverlayRectStyle = (
  cell: GridCell,
  pixelRect: GridPixelBounds,
  ctx: { gridContext: GridContext; snapshot: DragBoundsSnapshot | null },
): OverlayRectStyle => {
  const isRTL = Boolean(ctx.gridContext.isRTL);
  if (ctx.snapshot) {
    return resolveDragOverlayRect(
      cell.row,
      cell.col,
      ctx.gridContext.cellWidth,
      ctx.gridContext.rowHeight,
      isRTL,
      ctx.snapshot,
    );
  }
  return {
    ...(isRTL ? { right: pixelRect.x } : { left: pixelRect.x }),
    top: pixelRect.y,
    width: pixelRect.width,
    height: pixelRect.height,
  };
};

export const buildOverlayModels = (
  dragPreview: DragPreviewState | null,
  gridContext: GridContext,
): GridOverlayRenderModel[] => {
  if (!dragPreview) return [];
  const models: GridOverlayRenderModel[] = [];
  if (dragPreview.hasCollision) {
    models.push({
      testID: "grid-collision-preview",
      overlayRect: buildOverlayRectStyle(
        dragPreview.hovered,
        dragPreview.hoveredRect,
        { gridContext, snapshot: dragPreview.snapshot },
      ),
      strokeColor: "rgba(245, 158, 11, 0.9)",
      fillColor: "rgba(245, 158, 11, 0.14)",
      dashed: true,
      snapshot: dragPreview.snapshot,
    });
  }
  models.push({
    testID: "grid-drop-preview",
    overlayRect: buildOverlayRectStyle(
      dragPreview.resolved,
      dragPreview.resolvedRect,
      { gridContext, snapshot: dragPreview.snapshot },
    ),
    strokeColor: "rgba(16, 185, 129, 0.95)",
    fillColor: "rgba(16, 185, 129, 0.2)",
    dashed: false,
    snapshot: dragPreview.snapshot,
  });
  return models;
};

export const buildEditItemStyle = (
  placement: { row: number; col: number; span: GridSpan },
  bounds: { engineBounds: RenderedBounds | null; contentBoxWidth: number },
  gridContext: GridContext,
): Record<string, unknown> => {
  const isRTL = Boolean(gridContext.isRTL);
  if (bounds.engineBounds) {
    return {
      position: "absolute" as const,
      ...resolveItemEngineSlotStyle({
        row: placement.row,
        col: placement.col,
        cellWidth: gridContext.cellWidth,
        rowHeight: gridContext.rowHeight,
        isRTL,
        bounds: bounds.engineBounds,
        cellBoxWidth: bounds.contentBoxWidth,
      }),
    };
  }
  return {
    position: "absolute" as const,
    ...(isRTL
      ? { right: placement.col * gridContext.cellWidth }
      : { left: placement.col * gridContext.cellWidth }),
    top: placement.row * gridContext.rowHeight,
    width: Math.max(1, placement.span.colSpan * gridContext.cellWidth),
    height: Math.max(
      gridContext.rowHeight,
      placement.span.rowSpan * gridContext.rowHeight,
    ),
  };
};

export const buildNormalItemStyle = (
  placement: {
    instanceId?: string;
    row: number;
    col: number;
    span: GridSpan;
  },
  ctx: Pick<
    GridMetricsContext,
    "normalRowOffsets" | "normalTopsById" | "metrics" | "gridContext"
  >,
): Record<string, unknown> => {
  const baseTop =
    ctx.normalRowOffsets[Math.min(ctx.metrics.rowCount, placement.row)] ?? 0;
  const normalTop =
    placement.instanceId !== undefined
      ? ctx.normalTopsById?.[placement.instanceId] ?? baseTop
      : baseTop;
  const width = resolveNormalItemWidth({
    col: placement.col,
    colSpan: placement.span.colSpan,
    cellWidth: ctx.gridContext.cellWidth,
    gridColumns: ctx.gridContext.grid.columns,
  });
  return {
    position: "absolute" as const,
    ...(ctx.gridContext.isRTL
      ? { right: placement.col * ctx.gridContext.cellWidth }
      : { left: placement.col * ctx.gridContext.cellWidth }),
    top: normalTop,
    width,
    overflow: "hidden" as const,
    minWidth: 0,
    maxWidth: "100%" as const,
  };
};

const resolveCellCoordinates = ({
  item,
  previewed,
  editPos,
}: {
  item: LayoutItem;
  previewed: DragPreviewState["pushedItems"][number] | undefined;
  editPos: GridPosition | undefined;
}) => ({
  col: Math.max(0, previewed?.col ?? editPos?.col ?? item.col ?? 0),
  row: Math.max(0, previewed?.row ?? editPos?.row ?? item.row ?? 0),
});

const hasMeasuredBounds = (
  measured: MeasuredElementInfo | undefined,
): measured is MeasuredElementInfo =>
  Boolean(
    measured && measured.bounds.width > 0 && measured.bounds.height > 0,
  );

const resolveCellContentBoxWidth = ({
  metrics,
  item,
  span,
  gridContext,
}: {
  metrics: GridMetricsSnapshot;
  item: LayoutItem;
  span: GridSpan;
  gridContext: GridContext;
}): number => {
  const baseSpan = metrics.baseSpansById[item.instanceId] ?? span;
  return (
    metrics.contentBoxWidthById[item.instanceId] ??
    Math.max(1, baseSpan.colSpan * gridContext.cellWidth)
  );
};

const resolveCellStyle = ({
  editMode,
  placement,
  engineBounds,
  contentBoxWidth,
  gridContext,
  ctx,
}: {
  editMode: boolean;
  placement: {
    instanceId: string;
    row: number;
    col: number;
    span: GridSpan;
  };
  engineBounds: RenderedBounds | null;
  contentBoxWidth: number;
  gridContext: GridContext;
  ctx: GridMetricsContext;
}): Record<string, unknown> => {
  if (editMode) {
    return buildEditItemStyle(
      placement,
      { engineBounds, contentBoxWidth },
      gridContext,
    );
  }
  return buildNormalItemStyle(placement, ctx);
};

export const buildCellDescriptor = (
  item: LayoutItem,
  ctx: GridMetricsContext,
): GridCellRenderDescriptor => {
  const { gridContext, editMode, metrics, dragPreview } = ctx;
  const span =
    metrics.effectiveSpansById[item.instanceId] ??
    getClampedItemSpan(item, gridContext.grid);
  const previewed = dragPreview?.pushedItems.find(
    (entry) => entry.instanceId === item.instanceId,
  );
  const editPos = metrics.editPositionsById[item.instanceId];
  const { col, row } = resolveCellCoordinates({ item, previewed, editPos });
  const contentBoxWidth = resolveCellContentBoxWidth({
    metrics,
    item,
    span,
    gridContext,
  });
  const measured = ctx.measuredElements[item.instanceId];
  const engineBounds = hasMeasuredBounds(measured) ? measured.bounds : null;

  return {
    item,
    row,
    col,
    span,
    editMode,
    selected: ctx.selectedItemId === item.instanceId,
    isDragging: dragPreview?.instanceId === item.instanceId,
    canMove: ctx.canMoveItem?.(item) ?? true,
    engineBounds,
    contentBoxWidth,
    style: resolveCellStyle({
      editMode,
      placement: { instanceId: item.instanceId, row, col, span },
      engineBounds,
      contentBoxWidth,
      gridContext,
      ctx,
    }),
  };
};
