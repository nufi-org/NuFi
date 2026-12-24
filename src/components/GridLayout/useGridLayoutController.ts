import { useCallback, useMemo, useState } from "react";
import { useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import type { MeasuredElementInfo } from "@/src/utils/itemBounds";
import {
  GRID_COLUMNS,
  GRID_ROWS,
  type GridContext,
} from "@/src/utils/layoutGrid";
import {
  buildCellDescriptor,
  buildOverlayModels,
  computeGridMetrics,
  computeNormalRowOffsets,
  type DragPreviewState,
  type GridCellRenderDescriptor,
  type GridLayoutProps,
  type GridOverlayRenderModel,
  type OverlayRectStyle,
} from "./gridMetricsBuilders";
import { useGridDragState } from "./useGridDragState";

export type {
  DragPreviewState,
  GridCellRenderDescriptor,
  GridLayoutProps,
  GridOverlayRenderModel,
  OverlayRectStyle,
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

  const metrics = useMemo(
    () =>
      computeGridMetrics(items, {
        gridContext,
        measuredElements,
        editMode,
        dragPreview,
      }),
    [dragPreview, editMode, gridContext, items, measuredElements],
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
        return typeof prev === "number" && Math.abs(prev - nextHeight) < 1
          ? current
          : { ...current, [instanceId]: nextHeight };
      });
    },
    [],
  );

  const normalRowOffsets = useMemo(
    () =>
      computeNormalRowOffsets(metrics.visibleItems, metrics.rowCount, {
        editMode,
        rowHeight,
        measuredHeights,
      }),
    [editMode, measuredHeights, metrics.rowCount, metrics.visibleItems, rowHeight],
  );

  const overlays = useMemo(
    () => buildOverlayModels(dragPreview, gridContext),
    [dragPreview, gridContext],
  );

  const cellDescriptors = useMemo(
    () =>
      metrics.visibleItems.map((item) =>
        buildCellDescriptor(item, {
          gridContext,
          editMode,
          measuredElements,
          dragPreview,
          metrics,
          normalRowOffsets,
          selectedItemId,
          canMoveItem,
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
