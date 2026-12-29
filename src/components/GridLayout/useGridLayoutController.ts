import type {
  DragPreviewState,
  GridCellRenderDescriptor,
  GridLayoutProps,
  GridOverlayRenderModel,
  OverlayRectStyle,
} from "./gridMetricsBuilders";
import {
  useGridLayoutMetrics,
  useGridLayoutSizing,
  useGridMeasurementState,
  useGridSurfaceModels,
} from "./useGridLayoutControllerParts";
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
  const sizing = useGridLayoutSizing(grid);
  const layoutCacheKey = `${editMode ? 1 : 0}|${sizing.isRTL ? 1 : 0}|${Math.round(sizing.containerWidth)}|${Math.round(sizing.rowHeight * 10)}|${grid.columns}x${grid.rows}`;
  const measurement = useGridMeasurementState(layoutCacheKey);
  const metrics = useGridLayoutMetrics({
    items,
    gridContext: sizing.gridContext,
    measuredElements: measurement.measuredElements,
    editMode,
    dragPreview: measurement.dragPreview,
  });
  const drag = useGridDragState({
    gridContext: sizing.gridContext,
    editMode,
    containerWidth: sizing.containerWidth,
    setContainerWidth: sizing.setContainerWidth,
    setMeasuredElements: measurement.setMeasuredElements,
    setDragPreview: measurement.setDragPreview,
    metrics,
    layoutCacheKey,
    onMoveItem,
    onCommitGridMove,
    onMeasuredSpanChange,
  });
  const surface = useGridSurfaceModels({
    visibleItems: metrics.visibleItems,
    metrics,
    gridContext: sizing.gridContext,
    editMode,
    measuredElements: measurement.measuredElements,
    measuredHeights: measurement.measuredHeights,
    dragPreview: measurement.dragPreview,
    rowHeight: sizing.rowHeight,
    selectedItemId,
    canMoveItem,
  });
  return {
    t: sizing.t,
    isRTL: sizing.isRTL,
    gridContext: sizing.gridContext,
    guideRowCount: metrics.guideRowCount,
    containerHeight: editMode
      ? metrics.guideRowCount * sizing.rowHeight
      : (surface.normalRowOffsets[metrics.rowCount] ?? 0),
    measurementEpoch: measurement.measurementEpoch,
    shouldRender: metrics.visibleItems.length > 0 || editMode,
    canCommitMove: Boolean(onCommitGridMove || onMoveItem),
    overlays: surface.overlays,
    cellDescriptors: surface.cellDescriptors,
    handleNormalItemLayout: measurement.handleNormalItemLayout,
    ...drag,
  };
};
