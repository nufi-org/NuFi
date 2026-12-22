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
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Ellipse, Path, Polygon, Svg } from "react-native-svg";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useScreenScrollBy } from "@/src/components/ScreenView";
import {
  buildGeometryOutlineStyle,
  createDragBoundsSnapshot,
  deriveWidgetGeometry,
  extractShapeFromReactNode,
  finalizeRenderedShape,
  hasMeaningfulBoundsChange,
  isSvgGeometricShape as isSvgShapeKind,
  measureWebElementBounds,
  resolveItemLeadingOffsetX,
  scalePolygonPoints,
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

const AUTO_SCROLL_EDGE_SIZE = 72;
const AUTO_SCROLL_MAX_SPEED = 14;
const DRAG_ACTIVATION_THRESHOLD = 4;
const DRAG_HYSTERESIS = 0.15;

interface CustomizableGridItemProps {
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
  onDragEnd?: (item: LayoutItem) => void;
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
  onItemBoundsChange?: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
}

export const ShapeOutlineSvg = ({
  width,
  height,
  shape,
  strokeColor,
  fillColor,
}: {
  width: number;
  height: number;
  shape: RenderedShape;
  strokeColor: string;
  fillColor: string;
}) => (
  <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
    {shape.kind === "ellipse" ? (
      <Ellipse
        cx={width / 2}
        cy={height / 2}
        rx={Math.max(1, width / 2 - 1)}
        ry={Math.max(1, height / 2 - 1)}
        stroke={strokeColor}
        strokeWidth={2}
        fill={fillColor}
      />
    ) : null}
    {shape.kind === "polygon" && shape.points ? (
      <Polygon
        points={scalePolygonPoints(
          shape.points,
          width,
          height,
          shape.viewBox,
          1,
        )}
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinejoin="round"
        fill={fillColor}
      />
    ) : null}
    {shape.kind === "path" && shape.svgPath ? (
      <Svg
        width={width}
        height={height}
        viewBox={
          shape.viewBox
            ? `${shape.viewBox.x} ${shape.viewBox.y} ${shape.viewBox.width} ${shape.viewBox.height}`
            : `0 0 ${width} ${height}`
        }
      >
        <Path
          d={shape.svgPath}
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinejoin="round"
          fill={fillColor}
        />
      </Svg>
    ) : null}
  </Svg>
);

const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 20,
    stiffness: 200,
    useNativeDriver: Platform.OS !== "web",
  }).start();

const shapesEqual = (
  left: RenderedShape | null,
  right: RenderedShape | null,
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.kind === right.kind &&
    left.borderRadius === right.borderRadius &&
    left.borderTopLeftRadius === right.borderTopLeftRadius &&
    left.borderTopRightRadius === right.borderTopRightRadius &&
    left.borderBottomRightRadius === right.borderBottomRightRadius &&
    left.borderBottomLeftRadius === right.borderBottomLeftRadius &&
    left.rotationDeg === right.rotationDeg &&
    left.svgPath === right.svgPath &&
    JSON.stringify(left.points) === JSON.stringify(right.points) &&
    JSON.stringify(left.viewBox) === JSON.stringify(right.viewBox)
  );
};

const canAttachDirectOnLayout = (
  element: React.ReactElement,
): boolean => {
  const type = element.type;
  if (typeof type === "string") return true;
  if (typeof type === "object" && type !== null) return true;
  if (typeof type === "function") {
    const proto = (type as { prototype?: { isReactComponent?: unknown } })
      .prototype;
    return Boolean(proto?.isReactComponent);
  }
  return false;
};

interface DragResponderHandlers {
  handleGrant: () => void;
  handleShouldMove: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => boolean;
  handleMove: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => void;
  handleRelease: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => void;
  resetDrag: () => void;
}

const dragHandlerRegistry = new WeakMap<object, DragResponderHandlers>();

const createStableDragResponder = (token: object) =>
  PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onPanResponderGrant: () => dragHandlerRegistry.get(token)?.handleGrant(),
    onMoveShouldSetPanResponderCapture: (event, gesture) =>
      Boolean(dragHandlerRegistry.get(token)?.handleShouldMove(event, gesture)),
    onMoveShouldSetPanResponder: (event, gesture) =>
      Boolean(dragHandlerRegistry.get(token)?.handleShouldMove(event, gesture)),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (event, gesture) =>
      dragHandlerRegistry.get(token)?.handleMove(event, gesture),
    onPanResponderRelease: (event, gesture) =>
      dragHandlerRegistry.get(token)?.handleRelease(event, gesture),
    onPanResponderTerminate: () => dragHandlerRegistry.get(token)?.resetDrag(),
  });

const CustomizableGridItem = ({
  item,
  grid,
  editMode,
  selected,
  onSelect,
  isRTL,
  cellWidth,
  rowHeight,
  canMove,
  effectiveSpan,
  engineBounds = null,
  contentBoxWidth,
  measurementEpoch = 0,
  style,
  children,
  resolveTarget,
  onDragPreview,
  onDragEnd,
  onMove,
  onItemBoundsChange,
}: CustomizableGridItemProps) => {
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
  const containerLayoutWidthRef = useRef<number>(0);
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

  // Invalidate cached item bounds whenever edit mode, direction, scale, grid resolution, or epoch changes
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
    item,
    grid,
    cellWidth,
    rowHeight,
    isRTL,
    editMode,
    selected,
    canMove,
    activeSpan,
    engineBounds,
    contentBoxWidth,
    nodeShapeAnalysis,
    resolveTarget,
    onDragPreview,
    onDragEnd,
    onMove,
    onItemBoundsChange,
    scrollBy,
    windowHeight,
  });

  useLayoutEffect(() => {
    latestPropsRef.current = {
      item,
      grid,
      cellWidth,
      rowHeight,
      isRTL,
      editMode,
      selected,
      canMove,
      activeSpan,
      engineBounds,
      contentBoxWidth,
      nodeShapeAnalysis,
      resolveTarget,
      onDragPreview,
      onDragEnd,
      onMove,
      onItemBoundsChange,
      scrollBy,
      windowHeight,
    };
  });

  useLayoutEffect(() => {
    const previous = previousPosition.current;
    const next = { row: item.row ?? 0, col: item.col ?? 0 };
    const moved = previous.row !== next.row || previous.col !== next.col;
    if (!moved) return;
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

  const applyMeasurement = useCallback((info: MeasuredElementInfo | null) => {
    if (isDraggingRef.current) return;
    const { item: currentItem, onItemBoundsChange: reportBounds } =
      latestPropsRef.current;

    if (!info || info.bounds.width <= 0 || info.bounds.height <= 0) {
      contentBoundsRef.current = null;
      measuredShapeRef.current = null;
      setContentBounds(null);
      setMeasuredShape(null);
      if (lastReportedInfoRef.current !== null) {
        lastReportedInfoRef.current = null;
        reportBounds?.(currentItem.instanceId, null);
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

    const prevReported = lastReportedInfoRef.current;
    if (
      !prevReported ||
      hasMeaningfulBoundsChange(prevReported.bounds, nextInfo.bounds, 0.5) ||
      prevReported.isIntrinsicWidth !== nextInfo.isIntrinsicWidth ||
      !shapesEqual(prevReported.shape, nextInfo.shape)
    ) {
      lastReportedInfoRef.current = nextInfo;
      reportBounds?.(currentItem.instanceId, nextInfo);
    }
  }, []);

  const syncWebMeasurement = useCallback(() => {
    if (Platform.OS !== "web" || isDraggingRef.current) return false;
    const webInfo = measureWebElementBounds(contentRef.current);
    if (!webInfo) return false;
    applyMeasurement(webInfo);
    return true;
  }, [applyMeasurement]);

  useEffect(() => {
    if (!isDraggingRef.current) {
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
    }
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
    if (!target || typeof ResizeObserver === "undefined") {
      return () => {
        if (rafId !== null && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
      };
    }

    const observer = new ResizeObserver(() => {
      syncWebMeasurement();
    });
    observer.observe(target);
    if (target.firstElementChild) {
      observer.observe(target.firstElementChild);
    }
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafId);
      }
      observer.disconnect();
    };
  }, [children, editMode, itemCacheKey, syncWebMeasurement]);

  const computeTargetCoordinates = useCallback(
    (
      gesture: PanResponderGestureState,
      useHysteresis: boolean,
    ) => {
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

      const rawRow = (currentItem.row ?? 0) + rowDelta;
      const rawCol = (currentItem.col ?? 0) + colDelta;
      const row = Math.max(0, rawRow);
      const col = Math.max(0, Math.min(maxCol, rawCol));

      lastSnappedDelta.current = {
        row: row - (currentItem.row ?? 0),
        col: col - (currentItem.col ?? 0),
      };

      return { row, col };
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
        grid: currentGrid,
        cellWidth: currentCellWidth,
        rowHeight: currentRowHeight,
        isRTL: currentRTL,
        activeSpan: currentSpan,
        onDragPreview: notifyPreview,
      } = latestPropsRef.current;

      const adjustedDy = gesture.dy + autoScrollOffset.current;
      const adjustedGesture = {
        ...gesture,
        dy: adjustedDy,
      };
      const { row, col } = computeTargetCoordinates(adjustedGesture, true);

      const currentRow = currentItem.row ?? 0;
      const currentCol = currentItem.col ?? 0;
      const effectiveWidth =
        activeDragSnapshotRef.current?.geometry.bounds.width ??
        latestPropsRef.current.engineBounds?.width ??
        contentBoundsRef.current?.width ??
        currentSpan.colSpan * currentCellWidth;
      const maxCol = getMaxGridColForPixelWidth(
        effectiveWidth,
        currentCellWidth,
        currentGrid,
      );
      const minX = currentRTL
        ? -(maxCol - currentCol) * currentCellWidth
        : -currentCol * currentCellWidth;
      const maxX = currentRTL
        ? currentCol * currentCellWidth
        : (maxCol - currentCol) * currentCellWidth;
      const minY = -currentRow * currentRowHeight;

      const smoothX = Math.max(minX, Math.min(maxX, gesture.dx));
      const smoothY = Math.max(minY, adjustedDy);

      dragDelta.current = { x: smoothX, y: smoothY };
      dragOffset.setValue({ x: smoothX, y: smoothY });
      notifyPreview?.(
        currentItem,
        row,
        col,
        activeDragSnapshotRef.current ?? undefined,
      );
    },
    [computeTargetCoordinates, dragOffset],
  );

  const startAutoScroll = useCallback(() => {
    const { scrollBy: currentScrollBy } = latestPropsRef.current;
    if (autoScrollFrame.current !== null || !currentScrollBy) return;

    const scrollFrame = () => {
      autoScrollFrame.current = null;
      const direction = autoScrollDirection.current;
      if (direction === 0) return;

      const activeScrollBy = latestPropsRef.current.scrollBy;
      if (!activeScrollBy) {
        stopAutoScroll();
        return;
      }

      const delta = activeScrollBy(direction * autoScrollSpeed.current);
      if (delta === 0) {
        stopAutoScroll();
        return;
      }

      autoScrollOffset.current += delta;
      const gesture = latestGesture.current;
      if (gesture) updateDragPosition(gesture);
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
      if (!currentScrollBy || !Number.isFinite(moveY)) {
        stopAutoScroll();
        return;
      }

      let direction: -1 | 0 | 1 = 0;
      let edgeDistance = 0;
      if (moveY <= AUTO_SCROLL_EDGE_SIZE) {
        direction = -1;
        edgeDistance = Math.max(0, moveY);
      } else if (moveY >= currentWindowHeight - AUTO_SCROLL_EDGE_SIZE) {
        direction = 1;
        edgeDistance = Math.max(0, currentWindowHeight - moveY);
      }

      if (direction === 0) {
        stopAutoScroll();
        return;
      }

      autoScrollDirection.current = direction;
      autoScrollSpeed.current = Math.max(
        2,
        Math.ceil(
          ((AUTO_SCROLL_EDGE_SIZE - edgeDistance) / AUTO_SCROLL_EDGE_SIZE) *
            AUTO_SCROLL_MAX_SPEED,
        ),
      );
      startAutoScroll();
    },
    [startAutoScroll, stopAutoScroll],
  );

  const resetDrag = useCallback(() => {
    stopAutoScroll();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    hasMovedDuringDrag.current = false;
    lastSnappedDelta.current = { row: 0, col: 0 };
    isDraggingRef.current = false;
    activeDragSnapshotRef.current = null;
    setActiveDragSnapshot(null);
    setIsDragging(false);
    dragDelta.current = { x: 0, y: 0 };
    latestPropsRef.current.onDragEnd?.(latestPropsRef.current.item);
    animateToOrigin(dragOffset);
  }, [dragOffset, stopAutoScroll]);

  const handleGrant = useCallback(() => {
    stopAutoScroll();
    dragOffset.stopAnimation();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    hasMovedDuringDrag.current = false;
    lastSnappedDelta.current = { row: 0, col: 0 };
    dragDelta.current = { x: 0, y: 0 };
    dragOffset.setValue({ x: 0, y: 0 });

    const {
      item: currentItem,
      cellWidth: currentCellWidth,
      rowHeight: currentRowHeight,
      isRTL: currentRTL,
      activeSpan: currentSpan,
      contentBoxWidth: currentContentBoxWidth,
      nodeShapeAnalysis: currentShapeAnalysis,
      onDragPreview: notifyPreview,
    } = latestPropsRef.current;

    const freshWebInfo =
      Platform.OS === "web" ? measureWebElementBounds(contentRef.current) : null;
    if (freshWebInfo) {
      applyMeasurement(freshWebInfo);
    }

    const cellBoxWidth = Math.max(
      1,
      currentContentBoxWidth ?? currentSpan.colSpan * currentCellWidth,
    );
    const cellBoxHeight = Math.max(
      currentRowHeight,
      currentSpan.rowSpan * currentRowHeight,
    );
    const snapshot = createDragBoundsSnapshot({
      bounds: freshWebInfo?.bounds ?? contentBoundsRef.current,
      shape:
        freshWebInfo?.shape ??
        measuredShapeRef.current ??
        currentShapeAnalysis.shape,
      cellBoxWidth,
      cellBoxHeight,
      isRTL: currentRTL,
    });

    activeDragSnapshotRef.current = snapshot;
    setActiveDragSnapshot(snapshot);
    isDraggingRef.current = true;
    setIsDragging(true);
    notifyPreview?.(
      currentItem,
      currentItem.row ?? 0,
      currentItem.col ?? 0,
      snapshot,
    );
  }, [applyMeasurement, dragOffset, stopAutoScroll]);

  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const {
        editMode: currentEdit,
        selected: currentSelected,
        canMove: currentCanMove,
      } = latestPropsRef.current;
      return (
        currentEdit &&
        currentSelected &&
        currentCanMove &&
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
      stopAutoScroll();
      isDraggingRef.current = false;
      activeDragSnapshotRef.current = null;
      setActiveDragSnapshot(null);
      setIsDragging(false);

      const {
        item: currentItem,
        onDragEnd: notifyDragEnd,
        resolveTarget: currentResolveTarget,
        onMove: notifyMove,
      } = latestPropsRef.current;

      notifyDragEnd?.(currentItem);
      const adjustedGesture = {
        ...gesture,
        dy: gesture.dy + autoScrollOffset.current,
      };
      const { row, col } = computeTargetCoordinates(
        adjustedGesture,
        hasMovedDuringDrag.current,
      );
      const currentRow = currentItem.row ?? 0;
      const currentCol = currentItem.col ?? 0;
      const resolved = currentResolveTarget
        ? currentResolveTarget(currentItem, row, col)
        : { row, col };
      const resolvesToSameSlot =
        resolved.row === currentRow && resolved.col === currentCol;

      const moved =
        Boolean(notifyMove) &&
        !resolvesToSameSlot &&
        Boolean(notifyMove?.(currentItem, resolved.row, resolved.col));
      if (!moved) {
        dragDelta.current = { x: 0, y: 0 };
        animateToOrigin(dragOffset);
      }
      hasMovedDuringDrag.current = false;
      lastSnappedDelta.current = { row: 0, col: 0 };
      autoScrollOffset.current = 0;
      latestGesture.current = null;
    },
    [computeTargetCoordinates, dragOffset, stopAutoScroll],
  );

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

  const [responderToken] = useState(() => ({}));
  useLayoutEffect(() => {
    dragHandlerRegistry.set(responderToken, {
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
  useEffect(
    () => () => {
      dragHandlerRegistry.delete(responderToken);
    },
    [responderToken],
  );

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
      if (syncWebMeasurement()) {
        return;
      }

      const childBounds = directChildBoundsRef.current;
      const { shape, hasIntrinsicSizing } = latestPropsRef.current.nodeShapeAnalysis;
      if (childBounds && childBounds.width > 0 && childBounds.height > 0) {
        const isIntrinsicWidth =
          hasIntrinsicSizing || childBounds.width < width - 2;
        applyMeasurement({
          bounds: childBounds,
          shape,
          isIntrinsicWidth,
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
          if (syncWebMeasurement()) {
            return;
          }
          const { shape, hasIntrinsicSizing } =
            latestPropsRef.current.nodeShapeAnalysis;
          const parentW = containerLayoutWidthRef.current;
          const isIntrinsicWidth =
            hasIntrinsicSizing || (parentW > 0 && width < parentW - 2);
          applyMeasurement({
            bounds: { x, y, width, height },
            shape,
            isIntrinsicWidth,
          });
        },
      },
    );
  }, [applyMeasurement, children, syncWebMeasurement]);

  if (!editMode) {
    return <View style={style}>{children}</View>;
  }

  const activeGeometry =
    isDragging && activeDragSnapshot
      ? activeDragSnapshot.geometry
      : contentBounds
        ? deriveWidgetGeometry(
            contentBounds,
            measuredShape ?? nodeShapeAnalysis.shape,
          )
        : null;
  const displayBounds = activeGeometry?.bounds ?? null;
  const activeShape = activeGeometry?.shape ?? nodeShapeAnalysis.shape;

  const outlineColorClass = isDragging
    ? "border-emerald-400 bg-emerald-500/15"
    : selected
      ? "border-emerald-500 bg-emerald-500/15"
      : "border-emerald-500/40 bg-emerald-500/5";
  const strokeColor = isDragging
    ? "#34d399"
    : selected
      ? "#10b981"
      : "rgba(16, 185, 129, 0.4)";
  const fillColor =
    isDragging || selected
      ? "rgba(16, 185, 129, 0.15)"
      : "rgba(16, 185, 129, 0.05)";

  const rotationStyle: ViewStyle | null =
    activeShape.rotationDeg !== undefined
      ? { transform: [{ rotate: `${activeShape.rotationDeg}deg` }] }
      : null;

  const isSvgGeometricShape = isSvgShapeKind(activeShape);

  const rectShapeStyle: ViewStyle | null =
    !isSvgGeometricShape && activeGeometry
      ? buildGeometryOutlineStyle(activeGeometry, strokeColor, fillColor)
      : null;

  const resolvedContentBoxWidth = Math.max(
    1,
    contentBoxWidth ?? activeSpan.colSpan * cellWidth,
  );
  const slotMatchesEngineBounds = Boolean(
    engineBounds && engineBounds.width > 0 && engineBounds.height > 0,
  );
  const outlineLeft = slotMatchesEngineBounds ? 0 : (displayBounds?.x ?? 0);
  const outlineTop = slotMatchesEngineBounds ? 0 : (displayBounds?.y ?? 0);

  const lockedDragContainerStyle: ViewStyle | null =
    isDragging && activeDragSnapshot
      ? {
          width: Math.max(1, activeDragSnapshot.geometry.bounds.width),
          height: Math.max(1, activeDragSnapshot.geometry.bounds.height),
        }
      : null;

  const contentWrapperOffsetStyle: ViewStyle | null = (() => {
    if (!engineBounds || !slotMatchesEngineBounds) return null;
    const leadingOffset = resolveItemLeadingOffsetX(
      engineBounds,
      resolvedContentBoxWidth,
      isRTL,
    );
    const needsHorizontalOffset =
      leadingOffset > 0.5 ||
      Math.abs(resolvedContentBoxWidth - engineBounds.width) > 0.5;
    const needsVerticalOffset = engineBounds.y > 0.5;
    if (!needsHorizontalOffset && !needsVerticalOffset) return null;
    return {
      position: "absolute",
      top: -engineBounds.y,
      width: resolvedContentBoxWidth,
      ...(isRTL ? { right: -leadingOffset } : { left: -leadingOffset }),
    };
  })();

  const webTouchStyle =
    Platform.OS === "web"
      ? ({
          touchAction: selected && canMove ? "none" : "auto",
        } as unknown as ViewStyle)
      : null;

  return (
    <Animated.View
      testID={`grid-item-${item.instanceId}`}
      {...dragResponder.panHandlers}
      style={[
        style,
        lockedDragContainerStyle,
        { transform: dragOffset.getTranslateTransform() },
        styles.editableItem,
        isDragging ? styles.draggingItem : null,
        webTouchStyle,
      ]}
    >
      <View
        ref={contentRef}
        testID={`grid-item-content-${item.instanceId}`}
        pointerEvents="none"
        onLayout={handleContainerLayout}
        style={[styles.widgetContent, contentWrapperOffsetStyle]}
      >
        {renderedChildren}
      </View>

      <Pressable
        testID={`customization-select-item-${item.instanceId}`}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={t("customization.selectItem", {
          item: item.widgetId,
        })}
        onPress={onSelect}
        style={
          displayBounds && !slotMatchesEngineBounds
            ? {
                position: "absolute",
                left: displayBounds.x,
                top: displayBounds.y,
                width: displayBounds.width,
                height: displayBounds.height,
              }
            : StyleSheet.absoluteFill
        }
      />

      {displayBounds ? (
        isSvgGeometricShape ? (
          <View
            testID={`grid-item-selection-outline-${item.instanceId}`}
            pointerEvents="none"
            className={outlineColorClass}
            style={[
              styles.selectionOutlineSvg,
              {
                left: outlineLeft,
                top: outlineTop,
                width: displayBounds.width,
                height: displayBounds.height,
              },
              rotationStyle,
            ]}
          >
            <ShapeOutlineSvg
              width={displayBounds.width}
              height={displayBounds.height}
              shape={activeShape}
              strokeColor={strokeColor}
              fillColor={fillColor}
            />
          </View>
        ) : (
          <View
            testID={`grid-item-selection-outline-${item.instanceId}`}
            pointerEvents="none"
            className={`border-2 ${outlineColorClass}`}
            style={[
              styles.selectionOutline,
              {
                left: outlineLeft,
                top: outlineTop,
                width: displayBounds.width,
                height: displayBounds.height,
              },
              rectShapeStyle,
            ]}
          />
        )
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  editableItem: {
    zIndex: 1,
  },
  widgetContent: {
    opacity: 0.9,
  },
  selectionOutline: {
    position: "absolute",
    borderWidth: 2,
    zIndex: 2,
  },
  selectionOutlineSvg: {
    position: "absolute",
    zIndex: 2,
  },
  draggingItem: {
    zIndex: 25,
    elevation: 14,
  },
});

export default CustomizableGridItem;
