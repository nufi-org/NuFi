import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  GRID_ROWS,
  gridItemsOverlap,
  resolveNearestGridSlot,
  snapToGridPosition,
  type GridCell,
} from "@/src/utils/layoutGrid";
import CustomizableGridItem from "./CustomizableGridItem";

interface GridLayoutProps {
  items: LayoutItem[];
  renderItem: (item: LayoutItem) => ReactNode;
  editMode?: boolean;
  getSupportedSizes?: (item: LayoutItem) => WidgetSize[];
  canMoveItem?: (item: LayoutItem) => boolean;
  canHideItem?: (item: LayoutItem) => boolean;
  renderActions?: (item: LayoutItem) => ReactNode;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onHideItem?: (item: LayoutItem) => void;
  onResizeItem?: (item: LayoutItem, size: WidgetSize) => boolean | void;
}

interface DragPreviewState {
  instanceId: string;
  hovered: GridCell;
  resolved: GridCell;
  hasCollision: boolean;
}

const getClampedItemSpan = (item: LayoutItem) => ({
  colSpan: Math.min(GRID_COLUMNS, Math.max(1, item.colSpan ?? GRID_COLUMNS)),
  rowSpan: Math.max(1, item.rowSpan ?? 1),
});

const GridLayout = ({
  items,
  renderItem,
  editMode = false,
  getSupportedSizes,
  canMoveItem,
  canHideItem,
  renderActions,
  onMoveItem,
  onHideItem,
  onResizeItem,
}: GridLayoutProps) => {
  const { width, height: windowHeight } = useWindowDimensions();
  const { i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const [containerWidth, setContainerWidth] = useState(width);
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>(
    {},
  );
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);

  const rowHeight = Math.max(
    22,
    Math.min(28, Math.round((windowHeight - 160) / GRID_ROWS)),
  );
  const cellWidth = containerWidth / GRID_COLUMNS;

  const visibleItems = useMemo(
    () =>
      items
        .filter((item) => item.visible)
        .sort((left, right) => left.order - right.order),
    [items],
  );

  const rowCount = visibleItems.reduce(
    (max, item) => Math.max(max, (item.row ?? 0) + (item.rowSpan ?? 1)),
    0,
  );
  const guideRowCount = editMode ? Math.max(GRID_ROWS, rowCount) : rowCount;

  const resolveDropForItem = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const span = getClampedItemSpan(item);
      const hoveredPos = snapToGridPosition(targetRow, targetCol, span);
      const hovered: GridCell = { ...hoveredPos, ...span };
      const occupied: GridCell[] = visibleItems
        .filter((entry) => entry.instanceId !== item.instanceId)
        .map((entry) => ({
          row: Math.max(0, entry.row ?? 0),
          col: Math.max(0, entry.col ?? 0),
          ...getClampedItemSpan(entry),
        }));
      const hasCollision = occupied.some((entry) =>
        gridItemsOverlap(hovered, entry),
      );
      let resolvedPos = hasCollision
        ? resolveNearestGridSlot(hovered.row, hovered.col, span, occupied)
        : hoveredPos;

      if (
        hasCollision &&
        resolvedPos.row === (item.row ?? 0) &&
        resolvedPos.col === (item.col ?? 0) &&
        (hoveredPos.row !== (item.row ?? 0) ||
          hoveredPos.col !== (item.col ?? 0))
      ) {
        const collided = occupied.find((entry) =>
          gridItemsOverlap(hovered, entry),
        );
        if (collided) {
          resolvedPos = {
            row:
              hoveredPos.row >= (item.row ?? 0)
                ? Math.min(GRID_ROWS, collided.row + collided.rowSpan)
                : Math.max(0, collided.row),
            col: Math.min(GRID_COLUMNS - span.colSpan, hoveredPos.col),
          };
        }
      }

      return {
        hovered,
        resolved: { ...resolvedPos, ...span },
        hasCollision,
      };
    },
    [visibleItems],
  );

  const handleDragPreview = useCallback(
    (item: LayoutItem, row: number, col: number) => {
      const next = resolveDropForItem(item, row, col);
      setDragPreview((current) => {
        if (
          current &&
          current.instanceId === item.instanceId &&
          current.hovered.row === next.hovered.row &&
          current.hovered.col === next.hovered.col &&
          current.resolved.row === next.resolved.row &&
          current.resolved.col === next.resolved.col &&
          current.hasCollision === next.hasCollision
        ) {
          return current;
        }
        return {
          instanceId: item.instanceId,
          hovered: next.hovered,
          resolved: next.resolved,
          hasCollision: next.hasCollision,
        };
      });
    },
    [resolveDropForItem],
  );

  const handleDragEnd = useCallback(() => {
    setDragPreview(null);
  }, []);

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
    : normalRowOffsets[rowCount] ?? 0;

  return (
    <View
      testID={editMode ? "grid-layout-edit" : "grid-layout-normal"}
      style={{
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
        const nextWidth = event.nativeEvent.layout.width;
        if (nextWidth > 0 && nextWidth !== containerWidth) {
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
          {Array.from({ length: GRID_COLUMNS }, (_, col) => (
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
          {Array.from({ length: guideRowCount }, (_, row) => (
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
                  row === 0 || row === GRID_ROWS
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

      {visibleItems.map((item) => {
        const { colSpan, rowSpan } = getClampedItemSpan(item);
        const col = Math.min(
          GRID_COLUMNS - colSpan,
          Math.max(0, item.col ?? 0),
        );
        const row = Math.max(0, item.row ?? 0);

        if (editMode) {
          const editStyle = {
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
              item={item}
              editMode
              isRTL={isRTL}
              cellWidth={cellWidth}
              rowHeight={rowHeight}
              supportedSizes={getSupportedSizes?.(item) ?? []}
              canMove={canMoveItem?.(item) ?? true}
              canHide={canHideItem?.(item) ?? true}
              style={editStyle}
              actions={renderActions?.(item)}
              resolveTarget={(it, targetRow, targetCol) => {
                const { resolved } = resolveDropForItem(
                  it,
                  targetRow,
                  targetCol,
                );
                return { row: resolved.row, col: resolved.col };
              }}
              onDragPreview={handleDragPreview}
              onDragEnd={handleDragEnd}
              onMove={onMoveItem}
              onHide={onHideItem}
              onResize={onResizeItem}
            >
              {renderItem(item)}
            </CustomizableGridItem>
          );
        }

        const normalTop = normalRowOffsets[Math.min(rowCount, row)] ?? 0;
        const horizontalGap = colSpan < GRID_COLUMNS ? 8 : 0;
        const normalStyle = {
          position: "absolute" as const,
          ...(isRTL
            ? { right: col * cellWidth }
            : { left: col * cellWidth }),
          top: normalTop,
          width: Math.max(1, colSpan * cellWidth - horizontalGap),
        };

        return (
          <View
            key={item.instanceId}
            style={normalStyle}
            onLayout={(event) => {
              const nextHeight = Math.ceil(event.nativeEvent.layout.height);
              if (nextHeight <= 0) return;
              setMeasuredHeights((current) => {
                if (current[item.instanceId] === nextHeight) return current;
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
