import { useMemo } from "react";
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
import { useNormalModeGuardWarning } from "./useNormalModeGuardWarning";
import {
  deriveNormalModeLayout,
  type DerivedNormalModeLayout,
  type GridDimensions,
} from "@/src/utils/layoutGrid";

export type {
  DragPreviewState,
  GridCellRenderDescriptor,
  GridLayoutProps,
  GridOverlayRenderModel,
  OverlayRectStyle,
};

const useNormalModeLayout = ({
  editMode,
  items,
  grid,
}: {
  editMode: boolean;
  items: GridLayoutProps["items"];
  grid: GridDimensions;
}): DerivedNormalModeLayout | { items: GridLayoutProps["items"]; normalizedInstanceIds: string[]; collisionInstanceIds: string[] } =>
  useMemo(
    () =>
      editMode
        ? { items, normalizedInstanceIds: [], collisionInstanceIds: [] }
        : deriveNormalModeLayout(items, grid),
    [editMode, items, grid],
  );

const useNormalModeGuard = ({
  screenId,
  editMode,
  normalLayout,
  adjustedInstanceIds,
}: {
  screenId: string;
  editMode: boolean;
  normalLayout: { normalizedInstanceIds: string[]; collisionInstanceIds: string[] };
  adjustedInstanceIds: string[];
}) => {
  const collisionInstanceIds = useMemo(() => {
    const merged = new Set([
      ...normalLayout.collisionInstanceIds,
      ...adjustedInstanceIds,
    ]);
    return [...merged];
  }, [normalLayout.collisionInstanceIds, adjustedInstanceIds]);
  useNormalModeGuardWarning({
    screenId,
    editMode,
    normalizedInstanceIds: normalLayout.normalizedInstanceIds,
    collisionInstanceIds,
  });
};

const useGridLayoutFoundation = ({
  items,
  grid,
  editMode,
  initialHorizontalInset,
}: {
  items: GridLayoutProps["items"];
  grid: GridLayoutProps["grid"];
  editMode: boolean;
  initialHorizontalInset?: number;
}) => {
  const stableGrid = useMemo<GridDimensions>(
    () => ({ columns: grid.columns, rows: grid.rows }),
    [grid.columns, grid.rows],
  );
  const sizing = useGridLayoutSizing(stableGrid, initialHorizontalInset);
  const layoutCacheKey = `${editMode ? 1 : 0}|${sizing.isRTL ? 1 : 0}|${Math.round(sizing.containerWidth)}|${Math.round(sizing.rowHeight * 10)}|${grid.columns}x${grid.rows}`;
  const measurement = useGridMeasurementState(layoutCacheKey);
  const normalLayout = useNormalModeLayout({
    editMode,
    items,
    grid: stableGrid,
  });
  return { sizing, layoutCacheKey, measurement, normalLayout };
};

interface GridControllerResultParts {
  sizing: ReturnType<typeof useGridLayoutSizing>;
  metrics: ReturnType<typeof useGridLayoutMetrics>;
  measurement: ReturnType<typeof useGridMeasurementState>;
  surface: ReturnType<typeof useGridSurfaceModels>;
  drag: ReturnType<typeof useGridDragState>;
  editMode: boolean;
  hasCommitHandler: boolean;
}

const buildGridControllerResult = ({
  sizing,
  metrics,
  measurement,
  surface,
  drag,
  editMode,
  hasCommitHandler,
}: GridControllerResultParts) => ({
  t: sizing.t,
  isRTL: sizing.isRTL,
  gridContext: sizing.gridContext,
  guideRowCount: metrics.guideRowCount,
  containerHeight: editMode
    ? metrics.guideRowCount * sizing.rowHeight
    : surface.normalContentHeight,
  measurementEpoch: measurement.measurementEpoch,
  shouldRender: metrics.visibleItems.length > 0 || editMode,
  canCommitMove: hasCommitHandler,
  overlays: surface.overlays,
  cellDescriptors: surface.cellDescriptors,
  handleNormalItemLayout: measurement.handleNormalItemLayout,
  ...drag,
});

export const useGridLayoutController = ({
  screenId = "unknown",
  items,
  grid,
  editMode = false,
  initialHorizontalInset,
  selectedItemId = null,
  canMoveItem,
  onMoveItem,
  onCommitGridMove,
  onMeasuredSpanChange,
}: Omit<GridLayoutProps, "renderItem" | "onSelectItem">) => {
  const { sizing, layoutCacheKey, measurement, normalLayout } =
    useGridLayoutFoundation({
      items,
      grid,
      editMode,
      initialHorizontalInset,
    });
  const resolvedItems = editMode ? items : normalLayout.items;
  const metrics = useGridLayoutMetrics({
    items: resolvedItems,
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
  useNormalModeGuard({
    screenId,
    editMode,
    normalLayout,
    adjustedInstanceIds: surface.normalAdjustedInstanceIds,
  });
  return buildGridControllerResult({
    sizing,
    metrics,
    measurement,
    surface,
    drag,
    editMode,
    hasCommitHandler: Boolean(onCommitGridMove || onMoveItem),
  });
};
