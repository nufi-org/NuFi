import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  buildGeometryOutlineStyle,
  computeGridSpanFromBounds,
  hasMeaningfulBoundsChange,
  isSvgGeometricShape,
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
  GRID_RESOLUTIONS,
  type GridDimensions,
  type GridPixelBounds,
  type GridPixelOccupant,
  type GridPixelSize,
  type GridSpan,
  getLayoutItemGridSpan,
  resolveGridDropWithPixelPush,
  resolveMeasuredPixelPositions,
  type GridCell,
  type GridPushPlacement,
} from "@/src/utils/layoutGrid";
import CustomizableGridItem, { ShapeOutlineSvg } from "./CustomizableGridItem";

interface GridLayoutProps {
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

interface DragPreviewState {
  instanceId: string;
  hovered: GridCell;
  hoveredRect: GridPixelBounds;
  resolved: GridCell;
  resolvedRect: GridPixelBounds;
  hasCollision: boolean;
  pushedItems: GridPushPlacement[];
  snapshot: DragBoundsSnapshot | null;
}

const getClampedItemSpan = (
  item: LayoutItem,
  grid: GridDimensions = GRID_RESOLUTIONS.standard,
) => getLayoutItemGridSpan(item, undefined, grid);

const GridLayout = ({
  items,
  grid,
  renderItem,
  editMode = false,
  selectedItemId = null,
  onSelectItem,
  canMoveItem,
  onMoveItem,
  onCommitGridMove,
  onMeasuredSpanChange,
}: GridLayoutProps) => {
  const { width, height: windowHeight } = useWindowDimensions();
  const { i18n, t } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const [containerWidth, setContainerWidth] = useState(width);
  const [measuredHeights, setMeasuredHeights] = useState<
    Record<string, number>
  >({});
  const [measuredElements, setMeasuredElements] = useState<
    Record<string, MeasuredElementInfo>
  >({});
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const activeDragInstanceRef = useRef<string | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);
  const lastReportedSpansRef = useRef<Record<string, GridSpan>>({});

  const rowHeight =
    Math.max(
      22,
      Math.min(28, Math.round((windowHeight - 160) / GRID_ROWS)),
    ) *
    (GRID_COLUMNS / grid.columns);
  const cellWidth = containerWidth / grid.columns;

  // Invalidate cached layout measurements on edit-mode enter/exit, resize/scale, grid resolution, or RTL/LTR flip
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

  useEffect(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    lastReportedSpansRef.current = {};
  }, [layoutCacheKey]);

  const visibleItems = useMemo(
    () =>
      items
        .filter((item) => item.visible)
        .sort((left, right) => left.order - right.order),
    [items],
  );

  const baseSpansById = useMemo(() => {
    const map: Record<string, GridSpan> = {};
    for (const item of visibleItems) {
      map[item.instanceId] = getClampedItemSpan(item, grid);
    }
    return map;
  }, [grid, visibleItems]);

  const effectiveSpansById = useMemo(() => {
    const map: Record<string, GridSpan> = {};
    for (const item of visibleItems) {
      const baseSpan = baseSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
      const measured = measuredElements[item.instanceId];
      map[item.instanceId] = measured
        ? computeGridSpanFromBounds(
            measured.bounds,
            cellWidth,
            rowHeight,
            baseSpan,
            grid,
            measured.isIntrinsicWidth,
          )
        : baseSpan;
    }
    return map;
  }, [baseSpansById, cellWidth, grid, measuredElements, rowHeight, visibleItems]);

  const contentBoxWidthById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of visibleItems) {
      const baseSpan = baseSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
      const baseWidth = Math.max(1, baseSpan.colSpan * cellWidth);
      const measured = measuredElements[item.instanceId];
      map[item.instanceId] = measured
        ? Math.max(baseWidth, measured.bounds.width)
        : baseWidth;
    }
    return map;
  }, [baseSpansById, cellWidth, grid, measuredElements, visibleItems]);

  const pixelSizesById = useMemo(() => {
    const map: Record<string, GridPixelSize> = {};
    for (const item of visibleItems) {
      const baseSpan = baseSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
      const measured = measuredElements[item.instanceId];
      const cellBoxWidth = contentBoxWidthById[item.instanceId] ?? Math.max(1, baseSpan.colSpan * cellWidth);
      if (measured && measured.bounds.width > 0 && measured.bounds.height > 0) {
        map[item.instanceId] = {
          width: Math.max(1, measured.bounds.width),
          height: Math.max(1, measured.bounds.height),
          offsetX: resolveItemLeadingOffsetX(measured.bounds, cellBoxWidth, isRTL),
          offsetY: Math.max(0, measured.bounds.y),
        };
      } else {
        map[item.instanceId] = {
          width: Math.max(1, baseSpan.colSpan * cellWidth),
          height: Math.max(rowHeight, baseSpan.rowSpan * rowHeight),
          offsetX: 0,
          offsetY: 0,
        };
      }
    }
    return map;
  }, [baseSpansById, cellWidth, contentBoxWidthById, grid, isRTL, measuredElements, rowHeight, visibleItems]);

  const editPositionsById = useMemo(
    () =>
      resolveMeasuredPixelPositions(
        visibleItems,
        pixelSizesById,
        cellWidth,
        rowHeight,
        grid,
      ),
    [cellWidth, grid, pixelSizesById, rowHeight, visibleItems],
  );

  const rowCount = visibleItems.reduce((max, item) => {
    if (editMode) {
      const posRow = editPositionsById[item.instanceId]?.row ?? item.row ?? 0;
      const size = pixelSizesById[item.instanceId];
      const bottomRows = size
        ? Math.ceil(((posRow * rowHeight) + (size.offsetY ?? 0) + size.height - 0.5) / rowHeight)
        : posRow + (effectiveSpansById[item.instanceId]?.rowSpan ?? item.rowSpan ?? 1);
      return Math.max(max, bottomRows);
    }
    return Math.max(max, (item.row ?? 0) + (item.rowSpan ?? 1));
  }, 0);

  const previewRowCount = dragPreview
    ? Math.max(
        Math.ceil(
          (dragPreview.resolvedRect.y + dragPreview.resolvedRect.height - 0.5) /
            rowHeight,
        ),
        ...dragPreview.pushedItems.map((pushed) => {
          const size = pixelSizesById[pushed.instanceId];
          if (size) {
            return Math.ceil(
              (pushed.row * rowHeight + (size.offsetY ?? 0) + size.height - 0.5) /
                rowHeight,
            );
          }
          return (
            pushed.row +
            (effectiveSpansById[pushed.instanceId]?.rowSpan ??
              visibleItems.find((item) => item.instanceId === pushed.instanceId)
                ?.rowSpan ??
              1)
          );
        }),
      )
    : 0;
  const guideRowCount = editMode
    ? Math.max(grid.rows, rowCount, previewRowCount)
    : rowCount;

  const resolveDropForItem = useCallback(
    (
      item: LayoutItem,
      targetRow: number,
      targetCol: number,
      snapshotOverride?: DragBoundsSnapshot | null,
    ) => {
      const span =
        effectiveSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
      const activeSnapshot =
        snapshotOverride ??
        (activeDragInstanceRef.current === item.instanceId
          ? activeDragSnapshotRef.current
          : null);
      const baseMovingSize = pixelSizesById[item.instanceId] ?? {
        width: Math.max(1, span.colSpan * cellWidth),
        height: Math.max(rowHeight, span.rowSpan * rowHeight),
        offsetX: 0,
        offsetY: 0,
      };
      const movingSize: GridPixelSize = activeSnapshot
        ? {
            width: Math.max(1, activeSnapshot.geometry.bounds.width),
            height: Math.max(1, activeSnapshot.geometry.bounds.height),
            offsetX: resolveItemLeadingOffsetX(
              activeSnapshot.geometry.bounds,
              activeSnapshot.cellBoxWidth,
              isRTL,
            ),
            offsetY: Math.max(0, activeSnapshot.geometry.bounds.y),
          }
        : baseMovingSize;

      const occupied: GridPixelOccupant[] = visibleItems
        .filter((entry) => entry.instanceId !== item.instanceId)
        .map((entry) => {
          const entryRow = Math.max(
            0,
            (editMode ? editPositionsById[entry.instanceId]?.row : entry.row) ??
              0,
          );
          const entryCol = Math.max(
            0,
            (editMode ? editPositionsById[entry.instanceId]?.col : entry.col) ??
              0,
          );
          const entrySpan =
            effectiveSpansById[entry.instanceId] ??
            getClampedItemSpan(entry, grid);
          const entrySize = pixelSizesById[entry.instanceId] ?? {
            width: Math.max(1, entrySpan.colSpan * cellWidth),
            height: Math.max(rowHeight, entrySpan.rowSpan * rowHeight),
            offsetX: 0,
            offsetY: 0,
          };
          const maxStartX = Math.max(0, grid.columns * cellWidth - entrySize.width);
          const rectX = Math.max(
            0,
            Math.min(maxStartX, entryCol * cellWidth + (entrySize.offsetX ?? 0)),
          );
          return {
            instanceId: entry.instanceId,
            row: entryRow,
            col: entryCol,
            ...entrySpan,
            x: rectX,
            y: Math.max(0, entryRow * rowHeight + (entrySize.offsetY ?? 0)),
            width: Math.max(1, entrySize.width),
            height: Math.max(1, entrySize.height),
          };
        });

      const drop = resolveGridDropWithPixelPush(
        targetRow,
        targetCol,
        movingSize,
        cellWidth,
        rowHeight,
        occupied,
        item.instanceId,
        grid,
      );

      const hovered: GridCell = { ...drop.position, ...span };
      return {
        hovered,
        hoveredRect: drop.rect,
        resolved: { ...drop.position, ...span },
        resolvedRect: drop.rect,
        hasCollision: drop.hasCollision,
        pushedItems: drop.pushedItems,
        span,
      };
    },
    [
      cellWidth,
      editMode,
      editPositionsById,
      effectiveSpansById,
      grid,
      isRTL,
      pixelSizesById,
      rowHeight,
      visibleItems,
    ],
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
        if (
          current &&
          current.instanceId === item.instanceId &&
          current.hovered.row === next.hovered.row &&
          current.hovered.col === next.hovered.col &&
          current.resolved.row === next.resolved.row &&
          current.resolved.col === next.resolved.col &&
          current.hasCollision === next.hasCollision &&
          current.snapshot === frozenSnapshot &&
          current.pushedItems.length === next.pushedItems.length &&
          current.pushedItems.every(
            (pushed, index) =>
              pushed.instanceId === next.pushedItems[index].instanceId &&
              pushed.row === next.pushedItems[index].row &&
              pushed.col === next.pushedItems[index].col,
          )
        ) {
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
    [resolveDropForItem],
  );

  const handleDragEnd = useCallback(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    setDragPreview(null);
  }, []);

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
        if (
          previous &&
          !hasMeaningfulBoundsChange(previous.bounds, info.bounds, 0.5) &&
          previous.isIntrinsicWidth === info.isIntrinsicWidth
        ) {
          return current;
        }
        return { ...current, [instanceId]: info };
      });

      const targetItem = visibleItems.find(
        (entry) => entry.instanceId === instanceId,
      );
      if (!targetItem || !info) return;

      const baseSpan = baseSpansById[instanceId] ?? getClampedItemSpan(targetItem, grid);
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
    [baseSpansById, cellWidth, grid, onMeasuredSpanChange, rowHeight, visibleItems],
  );

  const normalRowOffsets = useMemo(() => {
    const offsets = new Array<number>(rowCount + 1).fill(0);
    if (editMode || rowCount === 0) return offsets;

    const rowCovered = new Array<boolean>(rowCount).fill(false);
    const itemsByEndRow = new Map<number, LayoutItem[]>();

    for (const item of visibleItems) {
      const r0 = Math.max(0, item.row ?? 0);
      const rSpan = Math.max(1, item.rowSpan ?? 1);
      const r1 = Math.min(rowCount, r0 + rSpan);
      for (let r = r0; r < r1; r += 1) {
        rowCovered[r] = true;
      }
      const bucket = itemsByEndRow.get(r1) ?? [];
      bucket.push(item);
      itemsByEndRow.set(r1, bucket);
    }

    for (let r = 1; r <= rowCount; r += 1) {
      let nextY = offsets[r - 1] + (rowCovered[r - 1] ? 0 : rowHeight);
      for (const item of itemsByEndRow.get(r) ?? []) {
        const r0 = Math.max(0, item.row ?? 0);
        const rSpan = Math.max(1, item.rowSpan ?? 1);
        const measured = measuredHeights[item.instanceId];
        const needed =
          typeof measured === "number" && measured > 0
            ? measured + 10
            : rSpan * rowHeight;
        nextY = Math.max(nextY, offsets[r0] + needed);
      }
      offsets[r] = nextY;
    }

    return offsets;
  }, [editMode, measuredHeights, rowCount, rowHeight, visibleItems]);

  if (visibleItems.length === 0 && !editMode) return null;

  const containerHeight = editMode
    ? guideRowCount * rowHeight
    : (normalRowOffsets[rowCount] ?? 0);

  return (
    <View
      testID={editMode ? "grid-layout-edit" : "grid-layout-normal"}
      style={{
        direction: isRTL ? "rtl" : "ltr",
        height: containerHeight,
        position: "relative",
        width: "100%",
      }}
      onLayout={(event) => {
        if (activeDragInstanceRef.current) return;
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) >= 1) {
          setContainerWidth(nextWidth);
        }
      }}
    >
      {editMode ? (
        <View
          pointerEvents="none"
          testID="coordinate-grid-lines"
          style={{
            position: "absolute",
            inset: 0,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              inset: 0,
              borderWidth: 1,
              borderColor: "rgba(16, 185, 129, 0.35)",
            }}
          />
          {Array.from({ length: grid.columns }, (_, col) => (
            <View
              key={`grid-v-${col}`}
              testID={`grid-vertical-line-${col}`}
              style={{
                position: "absolute",
                ...(isRTL
                  ? { right: col * cellWidth }
                  : { left: col * cellWidth }),
                top: 0,
                bottom: 0,
                width: 1,
                backgroundColor:
                  col === 0
                    ? "rgba(16, 185, 129, 0.4)"
                    : "rgba(16, 185, 129, 0.24)",
              }}
            />
          ))}
          {Array.from({ length: guideRowCount + 1 }, (_, row) => (
            <View
              key={`grid-h-${row}`}
              testID={`grid-horizontal-line-${row}`}
              style={{
                position: "absolute",
                top: row * rowHeight,
                left: 0,
                right: 0,
                height: 1,
                backgroundColor:
                  row === 0 || row === grid.rows
                    ? "rgba(16, 185, 129, 0.42)"
                    : "rgba(16, 185, 129, 0.24)",
              }}
            />
          ))}

          {dragPreview?.hasCollision
            ? (() => {
                const snapshot = dragPreview.snapshot;
                const overlayRect = snapshot
                  ? resolveDragOverlayRect(
                      dragPreview.hovered.row,
                      dragPreview.hovered.col,
                      cellWidth,
                      rowHeight,
                      isRTL,
                      snapshot,
                    )
                  : {
                      ...(isRTL
                        ? { right: dragPreview.hoveredRect.x }
                        : { left: dragPreview.hoveredRect.x }),
                      top: dragPreview.hoveredRect.y,
                      width: dragPreview.hoveredRect.width,
                      height: dragPreview.hoveredRect.height,
                    };
                const strokeColor = "rgba(245, 158, 11, 0.9)";
                const fillColor = "rgba(245, 158, 11, 0.14)";
                if (snapshot && isSvgGeometricShape(snapshot.shape)) {
                  return (
                    <View
                      testID="grid-collision-preview"
                      style={{
                        position: "absolute",
                        ...overlayRect,
                        ...(snapshot.shape.rotationDeg !== undefined
                          ? {
                              transform: [
                                { rotate: `${snapshot.shape.rotationDeg}deg` },
                              ],
                            }
                          : null),
                      }}
                    >
                      <ShapeOutlineSvg
                        width={overlayRect.width}
                        height={overlayRect.height}
                        shape={snapshot.shape}
                        strokeColor={strokeColor}
                        fillColor={fillColor}
                      />
                    </View>
                  );
                }
                return (
                  <View
                    testID="grid-collision-preview"
                    style={{
                      position: "absolute",
                      ...overlayRect,
                      borderWidth: 2,
                      borderStyle: "dashed",
                      ...(snapshot
                        ? buildGeometryOutlineStyle(
                            snapshot.geometry,
                            strokeColor,
                            fillColor,
                          )
                        : {
                            borderColor: strokeColor,
                            backgroundColor: fillColor,
                          }),
                    }}
                  />
                );
              })()
            : null}

          {dragPreview
            ? (() => {
                const snapshot = dragPreview.snapshot;
                const overlayRect = snapshot
                  ? resolveDragOverlayRect(
                      dragPreview.resolved.row,
                      dragPreview.resolved.col,
                      cellWidth,
                      rowHeight,
                      isRTL,
                      snapshot,
                    )
                  : {
                      ...(isRTL
                        ? { right: dragPreview.resolvedRect.x }
                        : { left: dragPreview.resolvedRect.x }),
                      top: dragPreview.resolvedRect.y,
                      width: dragPreview.resolvedRect.width,
                      height: dragPreview.resolvedRect.height,
                    };
                const strokeColor = "rgba(16, 185, 129, 0.95)";
                const fillColor = "rgba(16, 185, 129, 0.2)";
                if (snapshot && isSvgGeometricShape(snapshot.shape)) {
                  return (
                    <View
                      testID="grid-drop-preview"
                      style={{
                        position: "absolute",
                        ...overlayRect,
                        ...(snapshot.shape.rotationDeg !== undefined
                          ? {
                              transform: [
                                { rotate: `${snapshot.shape.rotationDeg}deg` },
                              ],
                            }
                          : null),
                      }}
                    >
                      <ShapeOutlineSvg
                        width={overlayRect.width}
                        height={overlayRect.height}
                        shape={snapshot.shape}
                        strokeColor={strokeColor}
                        fillColor={fillColor}
                      />
                    </View>
                  );
                }
                return (
                  <View
                    testID="grid-drop-preview"
                    style={{
                      position: "absolute",
                      ...overlayRect,
                      borderWidth: 2,
                      ...(snapshot
                        ? buildGeometryOutlineStyle(
                            snapshot.geometry,
                            strokeColor,
                            fillColor,
                          )
                        : {
                            borderColor: strokeColor,
                            backgroundColor: fillColor,
                          }),
                    }}
                  />
                );
              })()
            : null}
        </View>
      ) : null}

      {editMode ? (
        <Pressable
          testID="grid-background-deselect"
          accessibilityRole="button"
          accessibilityLabel={t("customization.deselectItem")}
          onPress={() => onSelectItem?.(null)}
          style={{
            position: "absolute",
            inset: 0,
          }}
        />
      ) : null}

      {visibleItems.map((item) => {
        const span =
          effectiveSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
        const { colSpan, rowSpan } = span;
        const previewedPosition = dragPreview?.pushedItems.find(
          (pushed) => pushed.instanceId === item.instanceId,
        );
        const editPosition = editPositionsById[item.instanceId];
        const col = Math.max(
          0,
          previewedPosition?.col ?? editPosition?.col ?? item.col ?? 0,
        );
        const row = Math.max(
          0,
          previewedPosition?.row ?? editPosition?.row ?? item.row ?? 0,
        );

        if (editMode) {
          const measured = measuredElements[item.instanceId];
          const baseSpan = baseSpansById[item.instanceId] ?? span;
          const contentBoxWidth =
            contentBoxWidthById[item.instanceId] ??
            Math.max(1, baseSpan.colSpan * cellWidth);
          const engineBounds: RenderedBounds | null =
            measured && measured.bounds.width > 0 && measured.bounds.height > 0
              ? measured.bounds
              : null;
          const editStyle = engineBounds
            ? {
                position: "absolute" as const,
                ...resolveItemEngineSlotStyle({
                  row,
                  col,
                  cellWidth,
                  rowHeight,
                  isRTL,
                  bounds: engineBounds,
                  cellBoxWidth: contentBoxWidth,
                }),
              }
            : {
                position: "absolute" as const,
                ...(isRTL
                  ? { right: col * cellWidth }
                  : { left: col * cellWidth }),
                top: row * rowHeight,
                width: Math.max(1, colSpan * cellWidth),
                height: Math.max(rowHeight, rowSpan * rowHeight),
              };
          return (
            <CustomizableGridItem
              key={item.instanceId}
              item={{ ...item, row, col }}
              grid={grid}
              editMode
              selected={selectedItemId === item.instanceId}
              onSelect={() => onSelectItem?.(item)}
              isRTL={isRTL}
              cellWidth={cellWidth}
              rowHeight={rowHeight}
              canMove={canMoveItem?.(item) ?? true}
              effectiveSpan={span}
              engineBounds={engineBounds}
              contentBoxWidth={contentBoxWidth}
              measurementEpoch={measurementEpoch}
              style={editStyle}
              resolveTarget={resolveTarget}
              onDragPreview={handleDragPreview}
              onDragEnd={handleDragEnd}
              onMove={
                onCommitGridMove || onMoveItem ? handleCommitItemMove : undefined
              }
              onItemBoundsChange={handleItemBoundsChange}
            >
              {renderItem(item)}
            </CustomizableGridItem>
          );
        }

        const normalTop = normalRowOffsets[Math.min(rowCount, row)] ?? 0;
        const rawWidth = colSpan * cellWidth;
        const horizontalGap =
          col + colSpan < grid.columns && rawWidth > 56 ? 8 : 0;
        const normalStyle = {
          position: "absolute" as const,
          ...(isRTL ? { right: col * cellWidth } : { left: col * cellWidth }),
          top: normalTop,
          width: Math.max(1, rawWidth - horizontalGap),
        };

        return (
          <View
            key={item.instanceId}
            style={normalStyle}
            onLayout={(event) => {
              const nextHeight = Math.ceil(event.nativeEvent.layout.height);
              if (nextHeight <= 0) return;
              setMeasuredHeights((current) => {
                const prev = current[item.instanceId];
                if (typeof prev === "number" && Math.abs(prev - nextHeight) < 1) {
                  return current;
                }
                return { ...current, [item.instanceId]: nextHeight };
              });
            }}
          >
            {renderItem(item)}
          </View>
        );
      })}
    </View>
  );
};

export default GridLayout;
