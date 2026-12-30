import { useCallback, useMemo, useState } from "react";
import {
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { useTranslation } from "react-i18next";
import type { MeasuredElementInfo } from "@/src/utils/itemBounds";
import {
  GRID_COLUMNS,
  GRID_ROWS,
  resolveNormalRenderTops,
  type GridContext,
} from "@/src/utils/layoutGrid";
import {
  buildCellDescriptor,
  buildOverlayModels,
  computeGridMetrics,
  computeNormalRowOffsets,
  type DragPreviewState,
  type GridCellRenderDescriptor,
  type GridOverlayRenderModel,
  type GridLayoutProps,
} from "./gridMetricsBuilders";

export function useGridLayoutSizing(
  grid: GridLayoutProps["grid"],
  initialHorizontalInset = 0,
) {
  const { width, height: windowHeight } = useWindowDimensions();
  const { i18n, t } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const [containerWidth, setContainerWidth] = useState(() =>
    Math.max(0, width - initialHorizontalInset),
  );
  const rowHeight =
    Math.max(22, Math.min(28, Math.round((windowHeight - 160) / GRID_ROWS))) *
    (GRID_COLUMNS / grid.columns);
  const cellWidth = containerWidth / grid.columns;
  const gridContext = useMemo<GridContext>(
    () => ({ grid, cellWidth, rowHeight, isRTL }),
    [cellWidth, grid, isRTL, rowHeight],
  );
  return {
    t,
    isRTL,
    containerWidth,
    setContainerWidth,
    rowHeight,
    gridContext,
  };
}

export function useGridMeasurementState(layoutCacheKey: string) {
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>(
    {},
  );
  const [measuredElements, setMeasuredElements] = useState<
    Record<string, MeasuredElementInfo>
  >({});
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [prevCacheKey, setPrevCacheKey] = useState(layoutCacheKey);
  const [measurementEpoch, setMeasurementEpoch] = useState(0);
  if (prevCacheKey !== layoutCacheKey) {
    setPrevCacheKey(layoutCacheKey);
    setDragPreview(null);
    setMeasuredElements({});
    setMeasurementEpoch((epoch) => epoch + 1);
  }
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
  return {
    measuredHeights,
    measuredElements,
    setMeasuredElements,
    dragPreview,
    setDragPreview,
    measurementEpoch,
    handleNormalItemLayout,
  };
}

export function useGridRenderModels(params: {
  visibleItems: GridLayoutProps["items"];
  metrics: ReturnType<typeof computeGridMetrics>;
  gridContext: GridContext;
  editMode: boolean;
  measuredElements: Record<string, MeasuredElementInfo>;
  dragPreview: DragPreviewState | null;
  normalRowOffsets: number[];
  normalTopsById?: Record<string, number>;
  selectedItemId: string | null;
  canMoveItem: GridLayoutProps["canMoveItem"];
}) {
  const {
    visibleItems,
    metrics,
    gridContext,
    editMode,
    measuredElements,
    dragPreview,
    normalRowOffsets,
    normalTopsById,
    selectedItemId,
    canMoveItem,
  } = params;
  const overlays = useMemo<GridOverlayRenderModel[]>(
    () => buildOverlayModels(dragPreview, gridContext),
    [dragPreview, gridContext],
  );
  const cellDescriptors = useMemo<GridCellRenderDescriptor[]>(
    () =>
      visibleItems.map((item) =>
        buildCellDescriptor(item, {
          gridContext,
          editMode,
          measuredElements,
          dragPreview,
          metrics,
          normalRowOffsets,
          normalTopsById,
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
      normalTopsById,
      selectedItemId,
      visibleItems,
    ],
  );
  return { overlays, cellDescriptors };
}

export function useGridSurfaceModels(params: {
  visibleItems: GridLayoutProps["items"];
  metrics: ReturnType<typeof computeGridMetrics>;
  gridContext: GridContext;
  editMode: boolean;
  measuredElements: Record<string, MeasuredElementInfo>;
  measuredHeights: Record<string, number>;
  dragPreview: DragPreviewState | null;
  rowHeight: number;
  selectedItemId: string | null;
  canMoveItem: GridLayoutProps["canMoveItem"];
}) {
  const { metrics, editMode, measuredHeights, rowHeight, gridContext } = params;
  const normalRowOffsets = useMemo(
    () =>
      computeNormalRowOffsets(metrics.visibleItems, metrics.rowCount, {
        editMode,
        rowHeight,
        measuredHeights,
      }),
    [editMode, measuredHeights, metrics.rowCount, metrics.visibleItems, rowHeight],
  );
  const normalResolution = useMemo(
    () =>
      editMode
        ? {
            topsById: {},
            adjustedInstanceIds: [],
            contentHeight: normalRowOffsets[metrics.rowCount] ?? 0,
          }
        : resolveNormalRenderTops({
            items: metrics.visibleItems,
            rowCount: metrics.rowCount,
            normalRowOffsets,
            gridContext,
            measuredHeights,
          }),
    [
      editMode,
      gridContext,
      measuredHeights,
      metrics.rowCount,
      metrics.visibleItems,
      normalRowOffsets,
    ],
  );
  const renderModels = useGridRenderModels({
    ...params,
    normalRowOffsets,
    normalTopsById: normalResolution.topsById,
  });
  return {
    normalRowOffsets,
    normalTopsById: normalResolution.topsById,
    normalAdjustedInstanceIds: normalResolution.adjustedInstanceIds,
    normalContentHeight: normalResolution.contentHeight,
    ...renderModels,
  };
}

export function useGridLayoutMetrics(params: {
  items: GridLayoutProps["items"];
  gridContext: GridContext;
  measuredElements: Record<string, MeasuredElementInfo>;
  editMode: boolean;
  dragPreview: DragPreviewState | null;
}) {
  const { items, gridContext, measuredElements, editMode, dragPreview } = params;
  return useMemo(
    () =>
      computeGridMetrics(items, {
        gridContext,
        measuredElements,
        editMode,
        dragPreview,
      }),
    [dragPreview, editMode, gridContext, items, measuredElements],
  );
}
