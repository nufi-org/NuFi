import type { ReactNode } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  computeGridSpanFromBounds,
  hasMeaningfulBoundsChange,
  type MeasuredElementInfo,
} from "@/src/utils/itemBounds";
import {
  GRID_COLUMNS,
  GRID_ROWS,
  GRID_RESOLUTIONS,
  type GridDimensions,
  type GridSpan,
  getLayoutItemGridSpan,
  gridItemsOverlap,
  resolveMeasuredGridPositions,
  resolveGridDropWithPush,
  snapToGridPosition,
  type GridCell,
  type GridPushPlacement,
} from "@/src/utils/layoutGrid";
import CustomizableGridItem from "./CustomizableGridItem";

interface GridLayoutProps {
  items: LayoutItem[];
  grid: GridDimensions;
  renderItem: (item: LayoutItem) => ReactNode;
  editMode?: boolean;
  selectedItemId?: string | null;
  onSelectItem?: (item: LayoutItem | null) => void;
  canMoveItem?: (item: LayoutItem) => boolean;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onMeasuredSpanChange?: (item: LayoutItem, span: GridSpan) => void;
}

interface DragPreviewState {
  instanceId: string;
  hovered: GridCell;
  resolved: GridCell;
  hasCollision: boolean;
  pushedItems: GridPushPlacement[];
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
  const lastReportedSpansRef = useRef<Record<string, GridSpan>>({});

  const rowHeight =
    Math.max(
      22,
      Math.min(28, Math.round((windowHeight - 160) / GRID_ROWS)),
    ) *
    (GRID_COLUMNS / grid.columns);
  const cellWidth = containerWidth / grid.columns;

  const visibleItems = useMemo(
    () =>
      items
        .filter((item) => item.visible)
        .sort((left, right) => left.order - right.order),
    [items],
  );

  const effectiveSpansById = useMemo(() => {
    const map: Record<string, GridSpan> = {};
    for (const item of visibleItems) {
      const baseSpan = getClampedItemSpan(item, grid);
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
  }, [cellWidth, grid, measuredElements, rowHeight, visibleItems]);

  const editPositionsById = useMemo(
    () => resolveMeasuredGridPositions(visibleItems, effectiveSpansById, grid),
    [effectiveSpansById, grid, visibleItems],
  );

  const rowCount = visibleItems.reduce(
    (max, item) =>
      Math.max(
        max,
        (editMode
          ? (editPositionsById[item.instanceId]?.row ?? item.row ?? 0)
          : (item.row ?? 0)) +
          (editMode
            ? (effectiveSpansById[item.instanceId]?.rowSpan ??
              item.rowSpan ??
              1)
            : (item.rowSpan ?? 1)),
      ),
    0,
  );
  const previewRowCount = dragPreview
    ? Math.max(
        dragPreview.resolved.row + dragPreview.resolved.rowSpan,
        ...dragPreview.pushedItems.map(
          (pushed) =>
            pushed.row +
            (effectiveSpansById[pushed.instanceId]?.rowSpan ??
              visibleItems.find((item) => item.instanceId === pushed.instanceId)
                ?.rowSpan ??
              1),
        ),
      )
    : 0;
  const guideRowCount = editMode
    ? Math.max(grid.rows, rowCount, previewRowCount)
    : rowCount;

  const resolveDropForItem = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const span =
        effectiveSpansById[item.instanceId] ?? getClampedItemSpan(item, grid);
      const hoveredPos = snapToGridPosition(targetRow, targetCol, span, grid);
      const hovered: GridCell = { ...hoveredPos, ...span };
      const occupied = visibleItems
        .filter((entry) => entry.instanceId !== item.instanceId)
        .map((entry) => ({
          instanceId: entry.instanceId,
          row: Math.max(
            0,
            (editMode ? editPositionsById[entry.instanceId]?.row : entry.row) ??
              0,
          ),
          col: Math.max(
            0,
            (editMode ? editPositionsById[entry.instanceId]?.col : entry.col) ??
              0,
          ),
          ...(effectiveSpansById[entry.instanceId] ??
            getClampedItemSpan(entry, grid)),
        }));
      const hasCollision = occupied.some((entry) =>
        gridItemsOverlap(hovered, entry),
      );
      const { position, pushedItems } = resolveGridDropWithPush(
        hovered.row,
        hovered.col,
        span,
        occupied,
        item.instanceId,
        grid,
      );

      return {
        hovered,
        resolved: { ...position, ...span },
        hasCollision,
        pushedItems,
      };
    },
    [editMode, editPositionsById, effectiveSpansById, grid, visibleItems],
  );

  const resolveTarget = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const { resolved } = resolveDropForItem(item, targetRow, targetCol);
      return { row: resolved.row, col: resolved.col };
    },
    [resolveDropForItem],
  );

  const handleDragPreview = useCallback(
    (item: LayoutItem, row: number, col: number) => {
      activeDragInstanceRef.current = item.instanceId;
      const next = resolveDropForItem(item, row, col);
      setDragPreview((current) => {
        if (
          current &&
          current.instanceId === item.instanceId &&
          current.hovered.row === next.hovered.row &&
          current.hovered.col === next.hovered.col &&
          current.resolved.row === next.resolved.row &&
          current.resolved.col === next.resolved.col &&
          current.hasCollision === next.hasCollision &&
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
          resolved: next.resolved,
          hasCollision: next.hasCollision,
          pushedItems: next.pushedItems,
        };
      });
    },
    [resolveDropForItem],
  );

  const handleDragEnd = useCallback(() => {
    activeDragInstanceRef.current = null;
    setDragPreview(null);
  }, []);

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

      const baseSpan = getClampedItemSpan(targetItem, grid);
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
    [cellWidth, grid, onMeasuredSpanChange, rowHeight, visibleItems],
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
        ...(editMode
          ? {
              borderWidth: 1,
              borderColor: "rgba(16, 185, 129, 0.35)",
            }
          : null),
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

          {dragPreview?.hasCollision ? (
            <View
              testID="grid-collision-preview"
              style={{
                position: "absolute",
                ...(isRTL
                  ? { right: dragPreview.hovered.col * cellWidth }
                  : { left: dragPreview.hovered.col * cellWidth }),
                top: dragPreview.hovered.row * rowHeight,
                width: dragPreview.hovered.colSpan * cellWidth,
                height: dragPreview.hovered.rowSpan * rowHeight,
                borderWidth: 2,
                borderStyle: "dashed",
                borderColor: "rgba(245, 158, 11, 0.9)",
                backgroundColor: "rgba(245, 158, 11, 0.14)",
              }}
            />
          ) : null}

          {dragPreview ? (
            <View
              testID="grid-drop-preview"
              style={{
                position: "absolute",
                ...(isRTL
                  ? { right: dragPreview.resolved.col * cellWidth }
                  : { left: dragPreview.resolved.col * cellWidth }),
                top: dragPreview.resolved.row * rowHeight,
                width: dragPreview.resolved.colSpan * cellWidth,
                height: dragPreview.resolved.rowSpan * rowHeight,
                borderWidth: 2,
                borderColor: "rgba(16, 185, 129, 0.95)",
                backgroundColor: "rgba(16, 185, 129, 0.2)",
              }}
            />
          ) : null}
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
        const col = Math.min(
          grid.columns - colSpan,
          Math.max(
            0,
            previewedPosition?.col ?? editPosition?.col ?? item.col ?? 0,
          ),
        );
        const row = Math.max(
          0,
          previewedPosition?.row ?? editPosition?.row ?? item.row ?? 0,
        );

        if (editMode) {
          const editStyle = {
            position: "absolute" as const,
            ...(isRTL ? { right: col * cellWidth } : { left: col * cellWidth }),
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
              style={editStyle}
              resolveTarget={resolveTarget}
              onDragPreview={handleDragPreview}
              onDragEnd={handleDragEnd}
              onMove={onMoveItem}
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
