import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  computeGridSpanFromBounds,
  hasMeaningfulBoundsChange,
  resolveDragOverlayRect,
  resolveItemEngineSlotStyle,
  resolveItemLeadingOffsetX,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
  type RenderedBounds,
} from "@/src/utils/itemBounds";
import {
  GRID_COLUMNS,
  GRID_ROWS,
  clampPixelRectX,
  getClampedItemSpan,
  resolveGridDropWithPixelPushFromRequest,
  resolveMeasuredPixelPositionsInContext,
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

const createFallbackPixelSize = (
  span: GridSpan,
  context: GridContext,
): GridPixelSize => ({
  width: Math.max(1, span.colSpan * context.cellWidth),
  height: Math.max(context.rowHeight, span.rowSpan * context.rowHeight),
  offsetX: 0,
  offsetY: 0,
});

const toPixelSizeFromMeasured = (
  measured: MeasuredElementInfo,
  cellBoxWidth: number,
  isRTL: boolean,
): GridPixelSize => ({
  width: Math.max(1, measured.bounds.width),
  height: Math.max(1, measured.bounds.height),
  offsetX: resolveItemLeadingOffsetX(measured.bounds, cellBoxWidth, isRTL),
  offsetY: Math.max(0, measured.bounds.y),
});

const buildBaseSpansById = (
  items: LayoutItem[],
  grid: GridDimensions,
): Record<string, GridSpan> => {
  const map: Record<string, GridSpan> = {};
  for (const item of items) {
    map[item.instanceId] = getClampedItemSpan(item, grid);
  }
  return map;
};

const buildEffectiveSpansById = (
  items: LayoutItem[],
  baseSpansById: Record<string, GridSpan>,
  measuredElements: Record<string, MeasuredElementInfo>,
  context: GridContext,
): Record<string, GridSpan> => {
  const map: Record<string, GridSpan> = {};
  for (const item of items) {
    const baseSpan =
      baseSpansById[item.instanceId] ?? getClampedItemSpan(item, context.grid);
    const measured = measuredElements[item.instanceId];
    map[item.instanceId] = measured
      ? computeGridSpanFromBounds(
          measured.bounds,
          context.cellWidth,
          context.rowHeight,
          baseSpan,
          context.grid,
          measured.isIntrinsicWidth,
        )
      : baseSpan;
  }
  return map;
};

const buildContentBoxWidthById = (
  items: LayoutItem[],
  baseSpansById: Record<string, GridSpan>,
  measuredElements: Record<string, MeasuredElementInfo>,
  context: GridContext,
): Record<string, number> => {
  const map: Record<string, number> = {};
  for (const item of items) {
    const baseSpan =
      baseSpansById[item.instanceId] ?? getClampedItemSpan(item, context.grid);
    const baseWidth = Math.max(1, baseSpan.colSpan * context.cellWidth);
    const measured = measuredElements[item.instanceId];
    map[item.instanceId] = measured
      ? Math.max(baseWidth, measured.bounds.width)
      : baseWidth;
  }
  return map;
};

const buildPixelSizesById = (
  items: LayoutItem[],
  baseSpansById: Record<string, GridSpan>,
  contentBoxWidthById: Record<string, number>,
  measuredElements: Record<string, MeasuredElementInfo>,
  context: GridContext,
): Record<string, GridPixelSize> => {
  const map: Record<string, GridPixelSize> = {};
  for (const item of items) {
    const baseSpan =
      baseSpansById[item.instanceId] ?? getClampedItemSpan(item, context.grid);
    const measured = measuredElements[item.instanceId];
    const hasMeasuredSize =
      measured && measured.bounds.width > 0 && measured.bounds.height > 0;
    const cellBoxWidth =
      contentBoxWidthById[item.instanceId] ??
      Math.max(1, baseSpan.colSpan * context.cellWidth);
    map[item.instanceId] = hasMeasuredSize
      ? toPixelSizeFromMeasured(measured, cellBoxWidth, Boolean(context.isRTL))
      : createFallbackPixelSize(baseSpan, context);
  }
  return map;
};

const buildMovingPixelSize = (
  item: LayoutItem,
  span: GridSpan,
  pixelSizesById: Record<string, GridPixelSize>,
  snapshot: DragBoundsSnapshot | null,
  context: GridContext,
): GridPixelSize => {
  if (!snapshot) {
    return pixelSizesById[item.instanceId] ?? createFallbackPixelSize(span, context);
  }
  return {
    width: Math.max(1, snapshot.geometry.bounds.width),
    height: Math.max(1, snapshot.geometry.bounds.height),
    offsetX: resolveItemLeadingOffsetX(
      snapshot.geometry.bounds,
      snapshot.cellBoxWidth,
      Boolean(context.isRTL),
    ),
    offsetY: Math.max(0, snapshot.geometry.bounds.y),
  };
};

const buildPixelOccupants = (
  visibleItems: LayoutItem[],
  movingInstanceId: string,
  editMode: boolean,
  editPositionsById: Record<string, GridPosition>,
  effectiveSpansById: Record<string, GridSpan>,
  pixelSizesById: Record<string, GridPixelSize>,
  context: GridContext,
): GridPixelOccupant[] =>
  visibleItems
    .filter((entry) => entry.instanceId !== movingInstanceId)
    .map((entry) => {
      const entryRow = Math.max(
        0,
        (editMode ? editPositionsById[entry.instanceId]?.row : entry.row) ?? 0,
      );
      const entryCol = Math.max(
        0,
        (editMode ? editPositionsById[entry.instanceId]?.col : entry.col) ?? 0,
      );
      const entrySpan =
        effectiveSpansById[entry.instanceId] ??
        getClampedItemSpan(entry, context.grid);
      const entrySize =
        pixelSizesById[entry.instanceId] ??
        createFallbackPixelSize(entrySpan, context);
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
          context.cellWidth,
          context.grid,
        ),
        y: Math.max(0, entryRow * context.rowHeight + (entrySize.offsetY ?? 0)),
        width,
        height: Math.max(1, entrySize.height),
      };
    });

const computeBottomRowForSize = (
  row: number,
  size: GridPixelSize,
  rowHeight: number,
): number =>
  Math.ceil((row * rowHeight + (size.offsetY ?? 0) + size.height - 0.5) / rowHeight);

const computeRowCount = (
  items: LayoutItem[],
  editMode: boolean,
  editPositionsById: Record<string, GridPosition>,
  effectiveSpansById: Record<string, GridSpan>,
  pixelSizesById: Record<string, GridPixelSize>,
  rowHeight: number,
): number =>
  items.reduce((max, item) => {
    if (!editMode) {
      return Math.max(max, (item.row ?? 0) + (item.rowSpan ?? 1));
    }
    const posRow = editPositionsById[item.instanceId]?.row ?? item.row ?? 0;
    const size = pixelSizesById[item.instanceId];
    const bottomRows = size
      ? computeBottomRowForSize(posRow, size, rowHeight)
      : posRow + (effectiveSpansById[item.instanceId]?.rowSpan ?? item.rowSpan ?? 1);
    return Math.max(max, bottomRows);
  }, 0);

const computePreviewRowCount = (
  dragPreview: DragPreviewState | null,
  items: LayoutItem[],
  effectiveSpansById: Record<string, GridSpan>,
  pixelSizesById: Record<string, GridPixelSize>,
  rowHeight: number,
): number => {
  if (!dragPreview) return 0;
  const previewBottom = Math.ceil(
    (dragPreview.resolvedRect.y + dragPreview.resolvedRect.height - 0.5) /
      rowHeight,
  );
  const pushedBottoms = dragPreview.pushedItems.map((pushed) => {
    const size = pixelSizesById[pushed.instanceId];
    if (size) return computeBottomRowForSize(pushed.row, size, rowHeight);
    const fallbackSpan =
      effectiveSpansById[pushed.instanceId]?.rowSpan ??
      items.find((item) => item.instanceId === pushed.instanceId)?.rowSpan ??
      1;
    return pushed.row + fallbackSpan;
  });
  return Math.max(previewBottom, ...pushedBottoms);
};

const computeNormalRowOffsets = (
  items: LayoutItem[],
  editMode: boolean,
  rowCount: number,
  rowHeight: number,
  measuredHeights: Record<string, number>,
): number[] => {
  const offsets = new Array<number>(rowCount + 1).fill(0);
  if (editMode || rowCount === 0) return offsets;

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

  for (let r = 1; r <= rowCount; r += 1) {
    let nextY = offsets[r - 1] + (rowCovered[r - 1] ? 0 : rowHeight);
    for (const item of itemsByEndRow.get(r) ?? []) {
      const startRow = Math.max(0, item.row ?? 0);
      const measured = measuredHeights[item.instanceId];
      const needed =
        typeof measured === "number" && measured > 0
          ? measured + 10
          : Math.max(1, item.rowSpan ?? 1) * rowHeight;
      nextY = Math.max(nextY, offsets[startRow] + needed);
    }
    offsets[r] = nextY;
  }

  return offsets;
};

const isSameDragPreview = (
  current: DragPreviewState | null,
  instanceId: string,
  next: Omit<DragPreviewState, "instanceId" | "snapshot">,
  frozenSnapshot: DragBoundsSnapshot | null,
): boolean => {
  if (!current || current.instanceId !== instanceId) return false;
  if (current.snapshot !== frozenSnapshot) return false;
  if (current.hasCollision !== next.hasCollision) return false;
  if (
    current.hovered.row !== next.hovered.row ||
    current.hovered.col !== next.hovered.col ||
    current.resolved.row !== next.resolved.row ||
    current.resolved.col !== next.resolved.col
  ) {
    return false;
  }
  if (current.pushedItems.length !== next.pushedItems.length) return false;
  return current.pushedItems.every(
    (pushed, index) =>
      pushed.instanceId === next.pushedItems[index].instanceId &&
      pushed.row === next.pushedItems[index].row &&
      pushed.col === next.pushedItems[index].col,
  );
};

const buildOverlayRectStyle = (
  cell: GridCell,
  pixelRect: GridPixelBounds,
  context: GridContext,
  snapshot: DragBoundsSnapshot | null,
): OverlayRectStyle => {
  const isRTL = Boolean(context.isRTL);
  if (snapshot) {
    return resolveDragOverlayRect(
      cell.row,
      cell.col,
      context.cellWidth,
      context.rowHeight,
      isRTL,
      snapshot,
    );
  }
  return {
    ...(isRTL ? { right: pixelRect.x } : { left: pixelRect.x }),
    top: pixelRect.y,
    width: pixelRect.width,
    height: pixelRect.height,
  };
};

const buildOverlayModels = (
  dragPreview: DragPreviewState | null,
  context: GridContext,
): GridOverlayRenderModel[] => {
  if (!dragPreview) return [];
  const models: GridOverlayRenderModel[] = [];
  if (dragPreview.hasCollision) {
    models.push({
      testID: "grid-collision-preview",
      overlayRect: buildOverlayRectStyle(
        dragPreview.hovered,
        dragPreview.hoveredRect,
        context,
        dragPreview.snapshot,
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
      context,
      dragPreview.snapshot,
    ),
    strokeColor: "rgba(16, 185, 129, 0.95)",
    fillColor: "rgba(16, 185, 129, 0.2)",
    dashed: false,
    snapshot: dragPreview.snapshot,
  });
  return models;
};

const buildEditItemStyle = (
  row: number,
  col: number,
  span: GridSpan,
  engineBounds: RenderedBounds | null,
  contentBoxWidth: number,
  context: GridContext,
): Record<string, unknown> => {
  const isRTL = Boolean(context.isRTL);
  if (engineBounds) {
    return {
      position: "absolute" as const,
      ...resolveItemEngineSlotStyle({
        row,
        col,
        cellWidth: context.cellWidth,
        rowHeight: context.rowHeight,
        isRTL,
        bounds: engineBounds,
        cellBoxWidth: contentBoxWidth,
      }),
    };
  }
  return {
    position: "absolute" as const,
    ...(isRTL
      ? { right: col * context.cellWidth }
      : { left: col * context.cellWidth }),
    top: row * context.rowHeight,
    width: Math.max(1, span.colSpan * context.cellWidth),
    height: Math.max(context.rowHeight, span.rowSpan * context.rowHeight),
  };
};

const buildNormalItemStyle = (
  row: number,
  col: number,
  span: GridSpan,
  normalRowOffsets: number[],
  rowCount: number,
  context: GridContext,
): Record<string, unknown> => {
  const normalTop = normalRowOffsets[Math.min(rowCount, row)] ?? 0;
  const rawWidth = span.colSpan * context.cellWidth;
  const horizontalGap =
    col + span.colSpan < context.grid.columns && rawWidth > 56 ? 8 : 0;
  return {
    position: "absolute" as const,
    ...(context.isRTL
      ? { right: col * context.cellWidth }
      : { left: col * context.cellWidth }),
    top: normalTop,
    width: Math.max(1, rawWidth - horizontalGap),
  };
};

const buildCellDescriptor = (params: {
  item: LayoutItem;
  editMode: boolean;
  selectedItemId: string | null;
  draggingInstanceId: string | null;
  canMoveItem?: (item: LayoutItem) => boolean;
  dragPreview: DragPreviewState | null;
  editPositionsById: Record<string, GridPosition>;
  baseSpansById: Record<string, GridSpan>;
  effectiveSpansById: Record<string, GridSpan>;
  contentBoxWidthById: Record<string, number>;
  measuredElements: Record<string, MeasuredElementInfo>;
  normalRowOffsets: number[];
  rowCount: number;
  context: GridContext;
}): GridCellRenderDescriptor => {
  const { item, context, editMode } = params;
  const span =
    params.effectiveSpansById[item.instanceId] ??
    getClampedItemSpan(item, context.grid);
  const previewed = params.dragPreview?.pushedItems.find(
    (entry) => entry.instanceId === item.instanceId,
  );
  const editPos = params.editPositionsById[item.instanceId];
  const col = Math.max(0, previewed?.col ?? editPos?.col ?? item.col ?? 0);
  const row = Math.max(0, previewed?.row ?? editPos?.row ?? item.row ?? 0);
  const baseSpan = params.baseSpansById[item.instanceId] ?? span;
  const contentBoxWidth =
    params.contentBoxWidthById[item.instanceId] ??
    Math.max(1, baseSpan.colSpan * context.cellWidth);
  const measured = params.measuredElements[item.instanceId];
  const engineBounds =
    measured && measured.bounds.width > 0 && measured.bounds.height > 0
      ? measured.bounds
      : null;

  return {
    item,
    row,
    col,
    span,
    editMode,
    selected: params.selectedItemId === item.instanceId,
    isDragging: params.draggingInstanceId === item.instanceId,
    canMove: params.canMoveItem?.(item) ?? true,
    engineBounds,
    contentBoxWidth,
    style: editMode
      ? buildEditItemStyle(row, col, span, engineBounds, contentBoxWidth, context)
      : buildNormalItemStyle(
          row,
          col,
          span,
          params.normalRowOffsets,
          params.rowCount,
          context,
        ),
  };
};

const useGridMetrics = (
  items: LayoutItem[],
  gridContext: GridContext,
  measuredElements: Record<string, MeasuredElementInfo>,
  editMode: boolean,
  dragPreview: DragPreviewState | null,
) => {
  const { grid, rowHeight } = gridContext;
  const visibleItems = useMemo(
    () =>
      items
        .filter((item) => item.visible)
        .sort((left, right) => left.order - right.order),
    [items],
  );
  const baseSpansById = useMemo(
    () => buildBaseSpansById(visibleItems, grid),
    [grid, visibleItems],
  );
  const effectiveSpansById = useMemo(
    () =>
      buildEffectiveSpansById(
        visibleItems,
        baseSpansById,
        measuredElements,
        gridContext,
      ),
    [baseSpansById, gridContext, measuredElements, visibleItems],
  );
  const contentBoxWidthById = useMemo(
    () =>
      buildContentBoxWidthById(
        visibleItems,
        baseSpansById,
        measuredElements,
        gridContext,
      ),
    [baseSpansById, gridContext, measuredElements, visibleItems],
  );
  const pixelSizesById = useMemo(
    () =>
      buildPixelSizesById(
        visibleItems,
        baseSpansById,
        contentBoxWidthById,
        measuredElements,
        gridContext,
      ),
    [
      baseSpansById,
      contentBoxWidthById,
      gridContext,
      measuredElements,
      visibleItems,
    ],
  );
  const editPositionsById = useMemo(
    () =>
      resolveMeasuredPixelPositionsInContext(
        visibleItems,
        pixelSizesById,
        gridContext,
      ),
    [gridContext, pixelSizesById, visibleItems],
  );
  const rowCount = computeRowCount(
    visibleItems,
    editMode,
    editPositionsById,
    effectiveSpansById,
    pixelSizesById,
    rowHeight,
  );
  const previewRowCount = computePreviewRowCount(
    dragPreview,
    visibleItems,
    effectiveSpansById,
    pixelSizesById,
    rowHeight,
  );
  const guideRowCount = editMode
    ? Math.max(grid.rows, rowCount, previewRowCount)
    : rowCount;

  return {
    visibleItems,
    baseSpansById,
    effectiveSpansById,
    contentBoxWidthById,
    pixelSizesById,
    editPositionsById,
    rowCount,
    guideRowCount,
  };
};

interface UseGridDragStateParams {
  gridContext: GridContext;
  editMode: boolean;
  containerWidth: number;
  setContainerWidth: (width: number) => void;
  setMeasuredElements: React.Dispatch<
    React.SetStateAction<Record<string, MeasuredElementInfo>>
  >;
  setDragPreview: React.Dispatch<React.SetStateAction<DragPreviewState | null>>;
  metrics: ReturnType<typeof useGridMetrics>;
  layoutCacheKey: string;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onCommitGridMove?: GridLayoutProps["onCommitGridMove"];
  onMeasuredSpanChange?: (item: LayoutItem, span: GridSpan) => void;
}

const useGridDragState = ({
  gridContext,
  editMode,
  containerWidth,
  setContainerWidth,
  setMeasuredElements,
  setDragPreview,
  metrics,
  layoutCacheKey,
  onMoveItem,
  onCommitGridMove,
  onMeasuredSpanChange,
}: UseGridDragStateParams) => {
  const { grid, cellWidth, rowHeight } = gridContext;
  const activeDragInstanceRef = useRef<string | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);
  const lastReportedSpansRef = useRef<Record<string, GridSpan>>({});
  const pendingContainerWidthRef = useRef<number | null>(null);

  useEffect(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    lastReportedSpansRef.current = {};
    pendingContainerWidthRef.current = null;
  }, [layoutCacheKey]);

  const resolveDropForItem = useCallback(
    (
      item: LayoutItem,
      targetRow: number,
      targetCol: number,
      snapshotOverride?: DragBoundsSnapshot | null,
    ) => {
      const span =
        metrics.effectiveSpansById[item.instanceId] ??
        getClampedItemSpan(item, grid);
      const activeSnapshot =
        snapshotOverride ??
        (activeDragInstanceRef.current === item.instanceId
          ? activeDragSnapshotRef.current
          : null);
      const movingSize = buildMovingPixelSize(
        item,
        span,
        metrics.pixelSizesById,
        activeSnapshot,
        gridContext,
      );
      const occupants = buildPixelOccupants(
        metrics.visibleItems,
        item.instanceId,
        editMode,
        metrics.editPositionsById,
        metrics.effectiveSpansById,
        metrics.pixelSizesById,
        gridContext,
      );
      const drop = resolveGridDropWithPixelPushFromRequest({
        requestedRow: targetRow,
        requestedCol: targetCol,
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
    },
    [editMode, grid, gridContext, metrics],
  );

  const resolveTarget = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const { resolved } = resolveDropForItem(item, targetRow, targetCol);
      return { row: resolved.row, col: resolved.col };
    },
    [resolveDropForItem],
  );

  const handleDragPreview = useCallback(
    (
      item: LayoutItem,
      row: number,
      col: number,
      snapshot?: DragBoundsSnapshot,
    ) => {
      activeDragInstanceRef.current = item.instanceId;
      if (snapshot && !activeDragSnapshotRef.current) {
        activeDragSnapshotRef.current = snapshot;
      }
      const frozenRef = activeDragSnapshotRef.current ?? snapshot ?? null;
      const next = resolveDropForItem(item, row, col, frozenRef);
      setDragPreview((current) => {
        const frozenSnapshot =
          current && current.instanceId === item.instanceId && current.snapshot
            ? current.snapshot
            : frozenRef;
        if (isSameDragPreview(current, item.instanceId, next, frozenSnapshot)) {
          return current;
        }
        return {
          instanceId: item.instanceId,
          hovered: next.hovered,
          hoveredRect: next.hoveredRect,
          resolved: next.resolved,
          resolvedRect: next.resolvedRect,
          hasCollision: next.hasCollision,
          pushedItems: next.pushedItems,
          snapshot: frozenSnapshot,
        };
      });
    },
    [resolveDropForItem, setDragPreview],
  );

  const handleDragEnd = useCallback(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    setDragPreview(null);
    const pendingWidth = pendingContainerWidthRef.current;
    pendingContainerWidthRef.current = null;
    if (pendingWidth !== null && Math.abs(pendingWidth - containerWidth) >= 1) {
      setContainerWidth(pendingWidth);
    }
  }, [containerWidth, setContainerWidth, setDragPreview]);

  const handleCommitItemMove = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const next = resolveDropForItem(item, targetRow, targetCol);
      if (onCommitGridMove) {
        return onCommitGridMove(
          item,
          next.resolved.row,
          next.resolved.col,
          next.pushedItems,
          next.span,
        );
      }
      return onMoveItem?.(item, next.resolved.row, next.resolved.col) ?? false;
    },
    [onCommitGridMove, onMoveItem, resolveDropForItem],
  );

  const handleItemBoundsChange = useCallback(
    (instanceId: string, info: MeasuredElementInfo | null) => {
      if (activeDragInstanceRef.current === instanceId) return;
      setMeasuredElements((current) => {
        const previous = current[instanceId];
        if (!info) {
          if (!previous) return current;
          const next = { ...current };
          delete next[instanceId];
          return next;
        }
        const unchanged =
          previous &&
          !hasMeaningfulBoundsChange(previous.bounds, info.bounds, 0.5) &&
          previous.isIntrinsicWidth === info.isIntrinsicWidth;
        return unchanged ? current : { ...current, [instanceId]: info };
      });

      const targetItem = metrics.visibleItems.find(
        (entry) => entry.instanceId === instanceId,
      );
      if (!targetItem || !info) return;
      const baseSpan =
        metrics.baseSpansById[instanceId] ?? getClampedItemSpan(targetItem, grid);
      const nextSpan = computeGridSpanFromBounds(
        info.bounds,
        cellWidth,
        rowHeight,
        baseSpan,
        grid,
        info.isIntrinsicWidth,
      );
      const prevSpan = lastReportedSpansRef.current[instanceId];
      if (
        !prevSpan ||
        prevSpan.colSpan !== nextSpan.colSpan ||
        prevSpan.rowSpan !== nextSpan.rowSpan
      ) {
        lastReportedSpansRef.current[instanceId] = nextSpan;
        onMeasuredSpanChange?.(targetItem, nextSpan);
      }
    },
    [cellWidth, grid, metrics, onMeasuredSpanChange, rowHeight, setMeasuredElements],
  );

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width);
      if (nextWidth <= 0) return;
      if (activeDragInstanceRef.current) {
        pendingContainerWidthRef.current = nextWidth;
        return;
      }
      if (Math.abs(nextWidth - containerWidth) >= 1) {
        setContainerWidth(nextWidth);
      }
    },
    [containerWidth, setContainerWidth],
  );

  return {
    resolveTarget,
    handleDragPreview,
    handleDragEnd,
    handleCommitItemMove,
    handleItemBoundsChange,
    handleContainerLayout,
  };
};

export const useGridLayoutController = ({
  items,
  grid,
  editMode = false,
  selectedItemId = null,
  canMoveItem,
  onMoveItem,
  onCommitGridMove,
  onMeasuredSpanChange,
}: Omit<GridLayoutProps, "renderItem" | "onSelectItem">) => {
  const { width, height: windowHeight } = useWindowDimensions();
  const { i18n, t } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const [containerWidth, setContainerWidth] = useState(width);
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>(
    {},
  );
  const [measuredElements, setMeasuredElements] = useState<
    Record<string, MeasuredElementInfo>
  >({});
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);

  const rowHeight =
    Math.max(22, Math.min(28, Math.round((windowHeight - 160) / GRID_ROWS))) *
    (GRID_COLUMNS / grid.columns);
  const cellWidth = containerWidth / grid.columns;
  const gridContext = useMemo<GridContext>(
    () => ({ grid, cellWidth, rowHeight, isRTL }),
    [cellWidth, grid, isRTL, rowHeight],
  );

  const layoutCacheKey = `${editMode ? 1 : 0}|${isRTL ? 1 : 0}|${Math.round(containerWidth)}|${Math.round(rowHeight * 10)}|${grid.columns}x${grid.rows}`;
  const [prevCacheKey, setPrevCacheKey] = useState(layoutCacheKey);
  const [measurementEpoch, setMeasurementEpoch] = useState(0);

  if (prevCacheKey !== layoutCacheKey) {
    setPrevCacheKey(layoutCacheKey);
    setDragPreview(null);
    setMeasuredElements({});
    setMeasuredHeights({});
    setMeasurementEpoch((epoch) => epoch + 1);
  }

  const metrics = useGridMetrics(
    items,
    gridContext,
    measuredElements,
    editMode,
    dragPreview,
  );
  const drag = useGridDragState({
    gridContext,
    editMode,
    containerWidth,
    setContainerWidth,
    setMeasuredElements,
    setDragPreview,
    metrics,
    layoutCacheKey,
    onMoveItem,
    onCommitGridMove,
    onMeasuredSpanChange,
  });

  const handleNormalItemLayout = useCallback(
    (instanceId: string, event: LayoutChangeEvent) => {
      const nextHeight = Math.ceil(event.nativeEvent.layout.height);
      if (nextHeight <= 0) return;
      setMeasuredHeights((current) => {
        const prev = current[instanceId];
        if (typeof prev === "number" && Math.abs(prev - nextHeight) < 1) {
          return current;
        }
        return { ...current, [instanceId]: nextHeight };
      });
    },
    [],
  );

  const normalRowOffsets = useMemo(
    () =>
      computeNormalRowOffsets(
        metrics.visibleItems,
        editMode,
        metrics.rowCount,
        rowHeight,
        measuredHeights,
      ),
    [editMode, measuredHeights, metrics.rowCount, metrics.visibleItems, rowHeight],
  );

  const overlays = useMemo(
    () => buildOverlayModels(dragPreview, gridContext),
    [dragPreview, gridContext],
  );

  const cellDescriptors = useMemo(
    () =>
      metrics.visibleItems.map((item) =>
        buildCellDescriptor({
          item,
          editMode,
          selectedItemId,
          draggingInstanceId: dragPreview?.instanceId ?? null,
          canMoveItem,
          dragPreview,
          editPositionsById: metrics.editPositionsById,
          baseSpansById: metrics.baseSpansById,
          effectiveSpansById: metrics.effectiveSpansById,
          contentBoxWidthById: metrics.contentBoxWidthById,
          measuredElements,
          normalRowOffsets,
          rowCount: metrics.rowCount,
          context: gridContext,
        }),
      ),
    [
      canMoveItem,
      dragPreview,
      editMode,
      gridContext,
      measuredElements,
      metrics,
      normalRowOffsets,
      selectedItemId,
    ],
  );

  return {
    t,
    isRTL,
    gridContext,
    guideRowCount: metrics.guideRowCount,
    containerHeight: editMode
      ? metrics.guideRowCount * rowHeight
      : (normalRowOffsets[metrics.rowCount] ?? 0),
    measurementEpoch,
    shouldRender: metrics.visibleItems.length > 0 || editMode,
    canCommitMove: Boolean(onCommitGridMove || onMoveItem),
    overlays,
    cellDescriptors,
    handleNormalItemLayout,
    ...drag,
  };
};
