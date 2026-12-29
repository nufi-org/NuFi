import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Animated, View, type PanResponderGestureState } from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  extractShapeFromReactNode,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
  type RenderedBounds,
  type RenderedShape,
} from "@/src/utils/itemBounds";
import {
  getGridColumnOffset,
  getLayoutItemGridSpan,
  type GridDimensions,
} from "@/src/utils/layoutGrid";
import { animateToOrigin, computeGridItemVisualModel } from "./gridItemMotionAndShapes";
import { resetGridItemCacheIfIdle } from "./gridItemMotionHelpers";
import type {
  CustomizableGridItemProps,
  GridItemLatestProps,
  GridItemMotionState,
  GridItemNodeShapeAnalysis,
} from "./gridItemControllerTypes";

const useGridItemMotionRefs = (item: LayoutItem) => {
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const dragDeltaRef = useRef({ x: 0, y: 0 });
  const autoScrollFrameRef = useRef<number | null>(null);
  const autoScrollDirectionRef = useRef<-1 | 0 | 1>(0);
  const autoScrollSpeedRef = useRef(0);
  const autoScrollOffsetRef = useRef(0);
  const latestGestureRef = useRef<PanResponderGestureState | null>(null);
  const isDraggingRef = useRef(false);
  const hasMovedDuringDragRef = useRef(false);
  const lastSnappedDeltaRef = useRef({ row: 0, col: 0 });
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const containerLayoutWidthRef = useRef(0);
  const directChildBoundsRef = useRef<RenderedBounds | null>(null);
  const lastReportedInfoRef = useRef<MeasuredElementInfo | null>(null);
  const previousPositionRef = useRef({ row: item.row ?? 0, col: item.col ?? 0 });
  const contentBoundsRef = useRef<RenderedBounds | null>(null);
  const measuredShapeRef = useRef<RenderedShape | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);
  return {
    dragOffset,
    dragDeltaRef,
    autoScrollFrameRef,
    autoScrollDirectionRef,
    autoScrollSpeedRef,
    autoScrollOffsetRef,
    latestGestureRef,
    isDraggingRef,
    hasMovedDuringDragRef,
    lastSnappedDeltaRef,
    contentRef,
    containerLayoutWidthRef,
    directChildBoundsRef,
    lastReportedInfoRef,
    previousPositionRef,
    contentBoundsRef,
    measuredShapeRef,
    activeDragSnapshotRef,
  };
};

export const useGridItemMotionState = ({
  item,
  grid,
  editMode,
  isRTL,
  cellWidth,
  rowHeight,
  measurementEpoch,
}: {
  item: LayoutItem;
  grid: GridDimensions;
  editMode: boolean;
  isRTL: boolean;
  cellWidth: number;
  rowHeight: number;
  measurementEpoch: number;
}): GridItemMotionState => {
  const refs = useGridItemMotionRefs(item);
  const [isDragging, setIsDragging] = useState(false);
  const [activeDragSnapshot, setActiveDragSnapshot] =
    useState<DragBoundsSnapshot | null>(null);
  const [contentBounds, setContentBounds] = useState<RenderedBounds | null>(null);
  const [measuredShape, setMeasuredShape] = useState<RenderedShape | null>(null);
  const itemCacheKey = `${editMode ? 1 : 0}|${isRTL ? 1 : 0}|${Math.round(cellWidth * 10)}|${Math.round(rowHeight * 10)}|${grid.columns}x${grid.rows}|${measurementEpoch}`;
  const [prevItemCacheKey, setPrevItemCacheKey] = useState(itemCacheKey);
  resetGridItemCacheIfIdle({
    prevItemCacheKey,
    itemCacheKey,
    isDragging,
    setPrevItemCacheKey,
    setContentBounds,
    setMeasuredShape,
    setActiveDragSnapshot,
  });
  return {
    ...refs,
    isDragging,
    setIsDragging,
    activeDragSnapshot,
    setActiveDragSnapshot,
    contentBounds,
    setContentBounds,
    measuredShape,
    setMeasuredShape,
    itemCacheKey,
  };
};

export const useGridItemPropsSnapshot = ({
  props,
  scrollBy,
  windowHeight,
}: {
  props: CustomizableGridItemProps;
  scrollBy: GridItemLatestProps["scrollBy"];
  windowHeight: number;
}) => {
  const engineBounds = props.engineBounds ?? null;
  const activeSpan = useMemo(
    () =>
      props.effectiveSpan ??
      getLayoutItemGridSpan(props.item, undefined, props.grid),
    [props.effectiveSpan, props.grid, props.item],
  );
  const nodeShapeAnalysis = useMemo(
    () => extractShapeFromReactNode(props.children, props.isRTL),
    [props.children, props.isRTL],
  );
  const latestPropsRef = useRef<GridItemLatestProps>({
    ...props,
    activeSpan,
    engineBounds,
    nodeShapeAnalysis,
    scrollBy,
    windowHeight,
  });
  useLayoutEffect(() => {
    latestPropsRef.current = {
      ...props,
      activeSpan,
      engineBounds,
      nodeShapeAnalysis,
      scrollBy,
      windowHeight,
    };
  });
  return { activeSpan, nodeShapeAnalysis, latestPropsRef };
};

export const useGridItemPositionSync = ({
  state,
  item,
  cellWidth,
  rowHeight,
  isRTL,
}: {
  state: GridItemMotionState;
  item: LayoutItem;
  cellWidth: number;
  rowHeight: number;
  isRTL: boolean;
}) => {
  const { dragOffset, dragDeltaRef, previousPositionRef } = state;
  useLayoutEffect(() => {
    const previous = previousPositionRef.current;
    const next = { row: item.row ?? 0, col: item.col ?? 0 };
    if (previous.row === next.row && previous.col === next.col) return;
    dragOffset.stopAnimation();
    dragOffset.setValue({
      x:
        dragDeltaRef.current.x -
        getGridColumnOffset(next.col - previous.col, cellWidth, isRTL),
      y: dragDeltaRef.current.y - (next.row - previous.row) * rowHeight,
    });
    dragDeltaRef.current = { x: 0, y: 0 };
    previousPositionRef.current = next;
    animateToOrigin(dragOffset);
  }, [cellWidth, dragDeltaRef, dragOffset, isRTL, item.col, item.row, previousPositionRef, rowHeight]);
};

export const useGridItemVisualModel = ({
  state,
  item,
  activeSpan,
  selected,
  canMove,
  isRTL,
  cellWidth,
  contentBoxWidth,
  engineBounds,
  nodeShapeAnalysis,
}: {
  state: GridItemMotionState;
  item: LayoutItem;
  activeSpan: GridItemLatestProps["activeSpan"];
  selected: boolean;
  canMove: boolean;
  isRTL: boolean;
  cellWidth: number;
  contentBoxWidth: number | undefined;
  engineBounds: RenderedBounds | null;
  nodeShapeAnalysis: GridItemNodeShapeAnalysis;
}) => {
  const { t } = useTranslation();
  const visualModel = computeGridItemVisualModel({
    isDragging: state.isDragging,
    selected,
    canMove,
    isRTL,
    activeDragSnapshot: state.activeDragSnapshot,
    contentBounds: state.contentBounds,
    measuredShape: state.measuredShape,
    fallbackShape: nodeShapeAnalysis.shape,
    engineBounds,
    resolvedContentBoxWidth: Math.max(
      1,
      contentBoxWidth ?? activeSpan.colSpan * cellWidth,
    ),
  });
  const selectAccessibilityLabel = t("customization.selectItem", {
    item: item.widgetId,
  });
  return { visualModel, selectAccessibilityLabel };
};
