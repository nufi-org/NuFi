import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  Platform,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useScreenScrollBy } from "@/src/components/ScreenView";
import {
  createDragBoundsSnapshot,
  extractShapeFromReactNode,
  finalizeRenderedShape,
  hasMeaningfulBoundsChange,
  measureWebElementBounds,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
  type RenderedBounds,
  type RenderedShape,
} from "@/src/utils/itemBounds";
import {
  getGridColumnOffset,
  getLayoutItemGridSpan,
  getMaxGridColForPixelWidth,
  getStabilizedGridDeltaFromDrag,
  type GridDimensions,
  type GridSpan,
} from "@/src/utils/layoutGrid";
import {
  AUTO_SCROLL_EDGE_SIZE,
  AUTO_SCROLL_MAX_SPEED,
  DRAG_ACTIVATION_THRESHOLD,
  DRAG_HYSTERESIS,
  animateToOrigin,
  canAttachDirectOnLayout,
  computeGridItemVisualModel,
  createStableDragResponder,
  registerDragHandlers,
  shapesEqual,
  unregisterDragHandlers,
} from "./gridItemMotionAndShapes";

export interface CustomizableGridItemProps {
  item: LayoutItem;
  grid: GridDimensions;
  editMode: boolean;
  selected: boolean;
  onSelect: () => void;
  isRTL: boolean;
  cellWidth: number;
  rowHeight: number;
  canMove: boolean;
  effectiveSpan?: GridSpan;
  engineBounds?: RenderedBounds | null;
  contentBoxWidth?: number;
  measurementEpoch?: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
  resolveTarget?: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => { row: number; col: number };
  onDragPreview?: (
    item: LayoutItem,
    row: number,
    col: number,
    snapshot?: DragBoundsSnapshot,
  ) => void;
  onDragStart?: (item: LayoutItem, snapshot: DragBoundsSnapshot) => void;
  onDragMove?: (
    item: LayoutItem,
    row: number,
    col: number,
    snapshot?: DragBoundsSnapshot,
  ) => void;
  onDragEnd?: (item: LayoutItem) => void;
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
  onItemBoundsChange?: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
  onShapeLayout?: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
}

const computeAutoScrollParams = (
  moveY: number,
  windowHeight: number,
): { direction: -1 | 0 | 1; speed: number } => {
  if (!Number.isFinite(moveY)) return { direction: 0, speed: 0 };
  if (moveY <= AUTO_SCROLL_EDGE_SIZE) {
    const edgeDistance = Math.max(0, moveY);
    const speed = Math.max(
      2,
      Math.ceil(
        ((AUTO_SCROLL_EDGE_SIZE - edgeDistance) / AUTO_SCROLL_EDGE_SIZE) *
          AUTO_SCROLL_MAX_SPEED,
      ),
    );
    return { direction: -1, speed };
  }
  if (moveY >= windowHeight - AUTO_SCROLL_EDGE_SIZE) {
    const edgeDistance = Math.max(0, windowHeight - moveY);
    const speed = Math.max(
      2,
      Math.ceil(
        ((AUTO_SCROLL_EDGE_SIZE - edgeDistance) / AUTO_SCROLL_EDGE_SIZE) *
          AUTO_SCROLL_MAX_SPEED,
      ),
    );
    return { direction: 1, speed };
  }
  return { direction: 0, speed: 0 };
};

const computeClampedDragOffset = (params: {
  dx: number;
  adjustedDy: number;
  currentRow: number;
  currentCol: number;
  maxCol: number;
  cellWidth: number;
  rowHeight: number;
  isRTL: boolean;
}) => {
  const {
    dx,
    adjustedDy,
    currentRow,
    currentCol,
    maxCol,
    cellWidth,
    rowHeight,
    isRTL,
  } = params;
  const minX = isRTL
    ? -(maxCol - currentCol) * cellWidth
    : -currentCol * cellWidth;
  const maxX = isRTL
    ? currentCol * cellWidth
    : (maxCol - currentCol) * cellWidth;
  return {
    x: Math.max(minX, Math.min(maxX, dx)),
    y: Math.max(-currentRow * rowHeight, adjustedDy),
  };
};

const infoChanged = (
  prev: MeasuredElementInfo | null,
  next: MeasuredElementInfo,
): boolean =>
  !prev ||
  hasMeaningfulBoundsChange(prev.bounds, next.bounds, 0.5) ||
  prev.isIntrinsicWidth !== next.isIntrinsicWidth ||
  !shapesEqual(prev.shape, next.shape);

export function useCustomizableGridItemController(
  props: CustomizableGridItemProps,
) {
  const {
    item,
    grid,
    editMode,
    selected,
    isRTL,
    cellWidth,
    rowHeight,
    canMove,
    effectiveSpan,
    engineBounds = null,
    contentBoxWidth,
    measurementEpoch = 0,
    children,
  } = props;

  const { t } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const scrollBy = useScreenScrollBy();
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const dragDelta = useRef({ x: 0, y: 0 });
  const autoScrollFrame = useRef<number | null>(null);
  const autoScrollDirection = useRef<-1 | 0 | 1>(0);
  const autoScrollSpeed = useRef(0);
  const autoScrollOffset = useRef(0);
  const latestGesture = useRef<PanResponderGestureState | null>(null);
  const isDraggingRef = useRef(false);
  const hasMovedDuringDrag = useRef(false);
  const lastSnappedDelta = useRef({ row: 0, col: 0 });
  const contentRef = useRef<React.ComponentRef<typeof View>>(null);
  const containerLayoutWidthRef = useRef(0);
  const directChildBoundsRef = useRef<RenderedBounds | null>(null);
  const lastReportedInfoRef = useRef<MeasuredElementInfo | null>(null);
  const previousPosition = useRef({
    row: item.row ?? 0,
    col: item.col ?? 0,
  });

  const contentBoundsRef = useRef<RenderedBounds | null>(null);
  const measuredShapeRef = useRef<RenderedShape | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [activeDragSnapshot, setActiveDragSnapshot] =
    useState<DragBoundsSnapshot | null>(null);
  const [contentBounds, setContentBounds] = useState<RenderedBounds | null>(
    null,
  );
  const [measuredShape, setMeasuredShape] = useState<RenderedShape | null>(
    null,
  );

  const itemCacheKey = `${editMode ? 1 : 0}|${isRTL ? 1 : 0}|${Math.round(cellWidth * 10)}|${Math.round(rowHeight * 10)}|${grid.columns}x${grid.rows}|${measurementEpoch}`;
  const [prevItemCacheKey, setPrevItemCacheKey] = useState(itemCacheKey);
  if (prevItemCacheKey !== itemCacheKey) {
    setPrevItemCacheKey(itemCacheKey);
    if (!isDragging) {
      setContentBounds(null);
      setMeasuredShape(null);
      setActiveDragSnapshot(null);
    }
  }

  const activeSpan = useMemo(
    () => effectiveSpan ?? getLayoutItemGridSpan(item, undefined, grid),
    [effectiveSpan, grid, item],
  );

  const nodeShapeAnalysis = useMemo(
    () => extractShapeFromReactNode(children, isRTL),
    [children, isRTL],
  );

  const latestPropsRef = useRef({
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

  useLayoutEffect(() => {
    const previous = previousPosition.current;
    const next = { row: item.row ?? 0, col: item.col ?? 0 };
    if (previous.row === next.row && previous.col === next.col) return;
    dragOffset.stopAnimation();
    dragOffset.setValue({
      x:
        dragDelta.current.x -
        getGridColumnOffset(next.col - previous.col, cellWidth, isRTL),
      y: dragDelta.current.y - (next.row - previous.row) * rowHeight,
    });
    dragDelta.current = { x: 0, y: 0 };
    previousPosition.current = next;
    animateToOrigin(dragOffset);
  }, [cellWidth, dragOffset, isRTL, item.col, item.row, rowHeight]);

  const emitBounds = useCallback(
    (instanceId: string, info: MeasuredElementInfo | null) => {
      latestPropsRef.current.onItemBoundsChange?.(instanceId, info);
      latestPropsRef.current.onShapeLayout?.(instanceId, info);
    },
    [],
  );

  const applyMeasurement = useCallback(
    (info: MeasuredElementInfo | null) => {
      if (isDraggingRef.current) return;
      const { item: currentItem } = latestPropsRef.current;

      if (!info || info.bounds.width <= 0 || info.bounds.height <= 0) {
        contentBoundsRef.current = null;
        measuredShapeRef.current = null;
        setContentBounds(null);
        setMeasuredShape(null);
        if (lastReportedInfoRef.current !== null) {
          lastReportedInfoRef.current = null;
          emitBounds(currentItem.instanceId, null);
        }
        return;
      }

      const finalized = finalizeRenderedShape(info.shape, info.bounds);
      const nextInfo: MeasuredElementInfo = {
        bounds: info.bounds,
        shape: finalized,
        isIntrinsicWidth: info.isIntrinsicWidth,
      };

      contentBoundsRef.current = nextInfo.bounds;
      measuredShapeRef.current = finalized;
      setContentBounds((current) =>
        hasMeaningfulBoundsChange(current, nextInfo.bounds, 0.5)
          ? nextInfo.bounds
          : current,
      );
      setMeasuredShape((current) =>
        shapesEqual(current, finalized) ? current : finalized,
      );

      if (infoChanged(lastReportedInfoRef.current, nextInfo)) {
        lastReportedInfoRef.current = nextInfo;
        emitBounds(currentItem.instanceId, nextInfo);
      }
    },
    [emitBounds],
  );

  const syncWebMeasurement = useCallback(() => {
    if (Platform.OS !== "web" || isDraggingRef.current) return false;
    const webInfo = measureWebElementBounds(contentRef.current);
    if (!webInfo) return false;
    applyMeasurement(webInfo);
    return true;
  }, [applyMeasurement]);

  useEffect(() => {
    if (isDraggingRef.current) return;
    activeDragSnapshotRef.current = null;
    contentBoundsRef.current = null;
    measuredShapeRef.current = null;
    directChildBoundsRef.current = null;
    containerLayoutWidthRef.current = 0;
    lastReportedInfoRef.current = null;
    previousPosition.current = {
      row: latestPropsRef.current.item.row ?? 0,
      col: latestPropsRef.current.item.col ?? 0,
    };
  }, [itemCacheKey]);

  useEffect(() => {
    if (!editMode) {
      isDraggingRef.current = false;
      activeDragSnapshotRef.current = null;
      return;
    }
    if (Platform.OS !== "web") return;
    const rafId =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame(() => {
            syncWebMeasurement();
          })
        : null;
    const target = contentRef.current as unknown as HTMLElement | null;
    const cancelRaf = () => {
      if (rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
      }
    };
    if (!target || typeof ResizeObserver === "undefined") return cancelRaf;

    const observer = new ResizeObserver(() => {
      syncWebMeasurement();
    });
    observer.observe(target);
    if (target.firstElementChild) {
      observer.observe(target.firstElementChild);
    }
    return () => {
      cancelRaf();
      observer.disconnect();
    };
  }, [children, editMode, itemCacheKey, syncWebMeasurement]);

  const computeTargetCoordinates = useCallback(
    (gesture: PanResponderGestureState, useHysteresis: boolean) => {
      const {
        item: currentItem,
        grid: currentGrid,
        cellWidth: currentCellWidth,
        rowHeight: currentRowHeight,
        isRTL: currentRTL,
        activeSpan: currentSpan,
        engineBounds: currentEngineBounds,
      } = latestPropsRef.current;

      const effectiveWidth =
        activeDragSnapshotRef.current?.geometry.bounds.width ??
        currentEngineBounds?.width ??
        contentBoundsRef.current?.width ??
        currentSpan.colSpan * currentCellWidth;
      const maxCol = getMaxGridColForPixelWidth(
        effectiveWidth,
        currentCellWidth,
        currentGrid,
      );
      const hysteresis = useHysteresis ? DRAG_HYSTERESIS : 0;

      const rowDelta = getStabilizedGridDeltaFromDrag(
        gesture.dy,
        currentRowHeight,
        lastSnappedDelta.current.row,
        false,
        hysteresis,
      );
      const colDelta = getStabilizedGridDeltaFromDrag(
        gesture.dx,
        currentCellWidth,
        lastSnappedDelta.current.col,
        currentRTL,
        hysteresis,
      );

      const row = Math.max(0, (currentItem.row ?? 0) + rowDelta);
      const col = Math.max(0, Math.min(maxCol, (currentItem.col ?? 0) + colDelta));

      lastSnappedDelta.current = {
        row: row - (currentItem.row ?? 0),
        col: col - (currentItem.col ?? 0),
      };

      return { row, col, maxCol };
    },
    [],
  );

  const stopAutoScroll = useCallback(() => {
    autoScrollDirection.current = 0;
    autoScrollSpeed.current = 0;
    if (autoScrollFrame.current !== null) {
      cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = null;
    }
  }, []);

  const updateDragPosition = useCallback(
    (gesture: PanResponderGestureState) => {
      const {
        item: currentItem,
        cellWidth: currentCellWidth,
        rowHeight: currentRowHeight,
        isRTL: currentRTL,
        onDragPreview: notifyPreview,
        onDragMove: notifyMove,
      } = latestPropsRef.current;

      const adjustedDy = gesture.dy + autoScrollOffset.current;
      const { row, col, maxCol } = computeTargetCoordinates(
        { ...gesture, dy: adjustedDy },
        true,
      );
      const clamped = computeClampedDragOffset({
        dx: gesture.dx,
        adjustedDy,
        currentRow: currentItem.row ?? 0,
        currentCol: currentItem.col ?? 0,
        maxCol,
        cellWidth: currentCellWidth,
        rowHeight: currentRowHeight,
        isRTL: currentRTL,
      });

      dragDelta.current = clamped;
      dragOffset.setValue(clamped);
      const snapshot = activeDragSnapshotRef.current ?? undefined;
      notifyPreview?.(currentItem, row, col, snapshot);
      notifyMove?.(currentItem, row, col, snapshot);
    },
    [computeTargetCoordinates, dragOffset],
  );

  const startAutoScroll = useCallback(() => {
    if (autoScrollFrame.current !== null || !latestPropsRef.current.scrollBy) {
      return;
    }

    const scrollFrame = () => {
      autoScrollFrame.current = null;
      const direction = autoScrollDirection.current;
      const activeScrollBy = latestPropsRef.current.scrollBy;
      if (direction === 0 || !activeScrollBy) {
        stopAutoScroll();
        return;
      }

      const delta = activeScrollBy(direction * autoScrollSpeed.current);
      if (delta === 0) {
        stopAutoScroll();
        return;
      }

      autoScrollOffset.current += delta;
      if (latestGesture.current) updateDragPosition(latestGesture.current);
      if (autoScrollDirection.current !== 0) {
        autoScrollFrame.current = requestAnimationFrame(scrollFrame);
      }
    };

    autoScrollFrame.current = requestAnimationFrame(scrollFrame);
  }, [stopAutoScroll, updateDragPosition]);

  const updateAutoScroll = useCallback(
    (moveY: number) => {
      const { scrollBy: currentScrollBy, windowHeight: currentWindowHeight } =
        latestPropsRef.current;
      if (!currentScrollBy) {
        stopAutoScroll();
        return;
      }
      const next = computeAutoScrollParams(moveY, currentWindowHeight);
      if (next.direction === 0) {
        stopAutoScroll();
        return;
      }
      autoScrollDirection.current = next.direction;
      autoScrollSpeed.current = next.speed;
      startAutoScroll();
    },
    [startAutoScroll, stopAutoScroll],
  );

  const resetDragState = useCallback(() => {
    stopAutoScroll();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    hasMovedDuringDrag.current = false;
    lastSnappedDelta.current = { row: 0, col: 0 };
    isDraggingRef.current = false;
    activeDragSnapshotRef.current = null;
    setActiveDragSnapshot(null);
    setIsDragging(false);
  }, [stopAutoScroll]);

  const resetDrag = useCallback(() => {
    resetDragState();
    dragDelta.current = { x: 0, y: 0 };
    latestPropsRef.current.onDragEnd?.(latestPropsRef.current.item);
    animateToOrigin(dragOffset);
  }, [dragOffset, resetDragState]);

  const handleGrant = useCallback(() => {
    stopAutoScroll();
    dragOffset.stopAnimation();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    hasMovedDuringDrag.current = false;
    lastSnappedDelta.current = { row: 0, col: 0 };
    dragDelta.current = { x: 0, y: 0 };
    dragOffset.setValue({ x: 0, y: 0 });

    const current = latestPropsRef.current;
    const freshWebInfo =
      Platform.OS === "web" ? measureWebElementBounds(contentRef.current) : null;
    if (freshWebInfo) applyMeasurement(freshWebInfo);

    const cellBoxWidth = Math.max(
      1,
      current.contentBoxWidth ?? current.activeSpan.colSpan * current.cellWidth,
    );
    const cellBoxHeight = Math.max(
      current.rowHeight,
      current.activeSpan.rowSpan * current.rowHeight,
    );
    const snapshot = createDragBoundsSnapshot({
      bounds: freshWebInfo?.bounds ?? contentBoundsRef.current,
      shape:
        freshWebInfo?.shape ??
        measuredShapeRef.current ??
        current.nodeShapeAnalysis.shape,
      cellBoxWidth,
      cellBoxHeight,
      isRTL: current.isRTL,
    });

    activeDragSnapshotRef.current = snapshot;
    setActiveDragSnapshot(snapshot);
    isDraggingRef.current = true;
    setIsDragging(true);
    current.onDragStart?.(current.item, snapshot);
    current.onDragPreview?.(
      current.item,
      current.item.row ?? 0,
      current.item.col ?? 0,
      snapshot,
    );
  }, [applyMeasurement, dragOffset, stopAutoScroll]);

  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const current = latestPropsRef.current;
      return (
        current.editMode &&
        current.selected &&
        current.canMove &&
        (Math.abs(gesture.dx) > DRAG_ACTIVATION_THRESHOLD ||
          Math.abs(gesture.dy) > DRAG_ACTIVATION_THRESHOLD)
      );
    },
    [],
  );

  const handleMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      hasMovedDuringDrag.current = true;
      latestGesture.current = gesture;
      updateDragPosition(gesture);
      updateAutoScroll(gesture.moveY);
    },
    [updateAutoScroll, updateDragPosition],
  );

  const handleRelease = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const hadMoved = hasMovedDuringDrag.current;
      const scrollDelta = autoScrollOffset.current;
      resetDragState();

      const {
        item: currentItem,
        onDragEnd: notifyDragEnd,
        resolveTarget: currentResolveTarget,
        onMove: notifyMove,
      } = latestPropsRef.current;

      notifyDragEnd?.(currentItem);
      const { row, col } = computeTargetCoordinates(
        { ...gesture, dy: gesture.dy + scrollDelta },
        hadMoved,
      );
      const resolved = currentResolveTarget
        ? currentResolveTarget(currentItem, row, col)
        : { row, col };
      const sameSlot =
        resolved.row === (currentItem.row ?? 0) &&
        resolved.col === (currentItem.col ?? 0);

      const moved =
        Boolean(notifyMove) &&
        !sameSlot &&
        Boolean(notifyMove?.(currentItem, resolved.row, resolved.col));
      if (!moved) {
        dragDelta.current = { x: 0, y: 0 };
        animateToOrigin(dragOffset);
      }
    },
    [computeTargetCoordinates, dragOffset, resetDragState],
  );

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const [responderToken] = useState(() => ({}));
  useLayoutEffect(() => {
    registerDragHandlers(responderToken, {
      handleGrant,
      handleShouldMove,
      handleMove,
      handleRelease,
      resetDrag,
    });
  }, [
    handleGrant,
    handleMove,
    handleRelease,
    handleShouldMove,
    resetDrag,
    responderToken,
  ]);
  useEffect(() => () => unregisterDragHandlers(responderToken), [responderToken]);

  const [dragResponder] = useState(() =>
    createStableDragResponder(responderToken),
  );

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (isDraggingRef.current) return;
      const { x, y, width, height } = event.nativeEvent.layout;
      if (width <= 0 || height <= 0) {
        directChildBoundsRef.current = null;
        containerLayoutWidthRef.current = 0;
        applyMeasurement(null);
        return;
      }

      containerLayoutWidthRef.current = width;
      if (syncWebMeasurement()) return;

      const childBounds = directChildBoundsRef.current;
      const { shape, hasIntrinsicSizing } =
        latestPropsRef.current.nodeShapeAnalysis;
      if (childBounds && childBounds.width > 0 && childBounds.height > 0) {
        applyMeasurement({
          bounds: childBounds,
          shape,
          isIntrinsicWidth: hasIntrinsicSizing || childBounds.width < width - 2,
        });
        return;
      }

      applyMeasurement({
        bounds: { x, y, width, height },
        shape,
        isIntrinsicWidth: hasIntrinsicSizing,
      });
    },
    [applyMeasurement, syncWebMeasurement],
  );

  const renderedChildren = useMemo(() => {
    const childArray = React.Children.toArray(children);
    if (childArray.length !== 1) return children;
    const onlyChild = childArray[0];
    if (!React.isValidElement(onlyChild) || !canAttachDirectOnLayout(onlyChild)) {
      return children;
    }

    const existingOnLayout = (
      onlyChild.props as { onLayout?: (e: LayoutChangeEvent) => void }
    ).onLayout;

    return React.cloneElement(
      onlyChild as React.ReactElement<{
        onLayout?: (e: LayoutChangeEvent) => void;
      }>,
      {
        onLayout: (event: LayoutChangeEvent) => {
          existingOnLayout?.(event);
          if (isDraggingRef.current) return;
          const { x, y, width, height } = event.nativeEvent.layout;
          if (width <= 0 || height <= 0) {
            directChildBoundsRef.current = null;
            return;
          }
          directChildBoundsRef.current = { x, y, width, height };
          if (syncWebMeasurement()) return;
          const { shape, hasIntrinsicSizing } =
            latestPropsRef.current.nodeShapeAnalysis;
          const parentW = containerLayoutWidthRef.current;
          applyMeasurement({
            bounds: { x, y, width, height },
            shape,
            isIntrinsicWidth:
              hasIntrinsicSizing || (parentW > 0 && width < parentW - 2),
          });
        },
      },
    );
  }, [applyMeasurement, children, syncWebMeasurement]);

  const visualModel = computeGridItemVisualModel({
    isDragging,
    selected,
    canMove,
    isRTL,
    activeDragSnapshot,
    contentBounds,
    measuredShape,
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

  return {
    panHandlers: dragResponder.panHandlers,
    transform: dragOffset.getTranslateTransform(),
    visualModel,
    renderedChildren,
    contentRef,
    handleContainerLayout,
    selectAccessibilityLabel,
    isDragging,
  };
}
