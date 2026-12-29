import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type MutableRefObject,
} from "react";
import {
  Platform,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from "react-native";
import {
  measureWebElementBounds,
  type MeasuredElementInfo,
} from "@/src/utils/itemBounds";
import {
  getMaxGridColForPixelWidth,
  getStabilizedGridDeltaFromDrag,
} from "@/src/utils/layoutGrid";
import {
  DRAG_ACTIVATION_THRESHOLD,
  DRAG_HYSTERESIS,
  animateToOrigin,
  createStableDragResponder,
  registerDragHandlers,
  unregisterDragHandlers,
} from "./gridItemMotionAndShapes";
import {
  buildGrantSnapshot,
  buildReleaseResolver,
  computeAutoScrollParams,
  computeClampedDragOffset,
  isDragMotionExceeded,
  isSameGridSlot,
  resetReleasedDrag,
} from "./gridItemMotionHelpers";
import type {
  GridItemLatestProps,
  GridItemMotionState,
} from "./gridItemControllerTypes";

type ComputeTargetCoordinates = (
  gesture: PanResponderGestureState,
  useHysteresis: boolean,
) => { row: number; col: number; maxCol: number };

type UpdateDragPosition = (gesture: PanResponderGestureState) => void;

export const useGridItemTargetCoordinates = ({
  state,
  latestPropsRef,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
}) => {
  const { lastSnappedDelta } = state;
  return useCallback(
    (
      gesture: PanResponderGestureState,
      useHysteresis: boolean,
    ): { row: number; col: number; maxCol: number } => {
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
        state.activeDragSnapshotRef.current?.geometry.bounds.width ??
        currentEngineBounds?.width ??
        state.contentBoundsRef.current?.width ??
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
    [lastSnappedDelta, latestPropsRef, state.activeDragSnapshotRef, state.contentBoundsRef],
  );
};

export const useGridItemDragPosition = ({
  state,
  latestPropsRef,
  computeTargetCoordinates,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  computeTargetCoordinates: ComputeTargetCoordinates;
}) => {
  const { activeDragSnapshotRef, autoScrollOffset, dragDelta, dragOffset } =
    state;
  return useCallback(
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
    [
      activeDragSnapshotRef,
      autoScrollOffset,
      computeTargetCoordinates,
      dragDelta,
      dragOffset,
      latestPropsRef,
    ],
  );
};

const runAutoScrollFrame = ({
  autoScrollFrame,
  autoScrollDirection,
  autoScrollSpeed,
  autoScrollOffset,
  latestGesture,
  latestPropsRef,
  stopAutoScroll,
  updateDragPosition,
}: {
  autoScrollFrame: GridItemMotionState["autoScrollFrame"];
  autoScrollDirection: GridItemMotionState["autoScrollDirection"];
  autoScrollSpeed: GridItemMotionState["autoScrollSpeed"];
  autoScrollOffset: GridItemMotionState["autoScrollOffset"];
  latestGesture: GridItemMotionState["latestGesture"];
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  stopAutoScroll: () => void;
  updateDragPosition: UpdateDragPosition;
}): void => {
  autoScrollFrame.current = null;
  const direction = autoScrollDirection.current;
  const activeScrollBy = latestPropsRef.current.scrollBy;
  if (direction === 0) {
    stopAutoScroll();
    return;
  }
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
  if (latestGesture.current) {
    updateDragPosition(latestGesture.current);
  }
  if (autoScrollDirection.current === 0) return;
  autoScrollFrame.current = requestAnimationFrame(() => {
    runAutoScrollFrame({
      autoScrollFrame,
      autoScrollDirection,
      autoScrollSpeed,
      autoScrollOffset,
      latestGesture,
      latestPropsRef,
      stopAutoScroll,
      updateDragPosition,
    });
  });
};

export const useGridItemAutoScroll = ({
  state,
  latestPropsRef,
  updateDragPosition,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  updateDragPosition: UpdateDragPosition;
}) => {
  const {
    autoScrollDirection,
    autoScrollFrame,
    autoScrollOffset,
    autoScrollSpeed,
    latestGesture,
  } = state;
  const stopAutoScroll = useCallback(() => {
    autoScrollDirection.current = 0;
    autoScrollSpeed.current = 0;
    if (autoScrollFrame.current !== null) {
      cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = null;
    }
  }, [autoScrollDirection, autoScrollFrame, autoScrollSpeed]);
  const startAutoScroll = useCallback(() => {
    if (autoScrollFrame.current !== null) return;
    if (!latestPropsRef.current.scrollBy) return;
    autoScrollFrame.current = requestAnimationFrame(() => {
      runAutoScrollFrame({
        autoScrollFrame,
        autoScrollDirection,
        autoScrollSpeed,
        autoScrollOffset,
        latestGesture,
        latestPropsRef,
        stopAutoScroll,
        updateDragPosition,
      });
    });
  }, [autoScrollDirection, autoScrollFrame, autoScrollOffset, autoScrollSpeed, latestGesture, latestPropsRef, stopAutoScroll, updateDragPosition]);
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
    [autoScrollDirection, autoScrollSpeed, latestPropsRef, startAutoScroll, stopAutoScroll],
  );
  return { stopAutoScroll, updateAutoScroll };
};

export const useGridItemDragReset = ({
  state,
  latestPropsRef,
  stopAutoScroll,
}: {
  state: GridItemMotionState;
  latestPropsRef: MutableRefObject<GridItemLatestProps>;
  stopAutoScroll: () => void;
}) => {
  const {
    activeDragSnapshotRef,
    autoScrollOffset,
    dragDelta,
    dragOffset,
    hasMovedDuringDrag,
    isDraggingRef,
    lastSnappedDelta,
    latestGesture,
    setActiveDragSnapshot,
    setIsDragging,
  } = state;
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
  }, [activeDragSnapshotRef, autoScrollOffset, hasMovedDuringDrag, isDraggingRef, lastSnappedDelta, latestGesture, setActiveDragSnapshot, setIsDragging, stopAutoScroll]);
  const resetDrag = useCallback(() => {
    resetDragState();
    dragDelta.current = { x: 0, y: 0 };
    latestPropsRef.current.onDragEnd?.(latestPropsRef.current.item);
    animateToOrigin(dragOffset);
  }, [dragDelta, dragOffset, latestPropsRef, resetDragState]);
  return { resetDragState, resetDrag };
};

export const useGridItemGrantHandler = ({
  state,
  latestPropsRef,
  applyMeasurement,
  stopAutoScroll,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
  stopAutoScroll: () => void;
}) => {
  const {
    activeDragSnapshotRef,
    autoScrollOffset,
    contentBoundsRef,
    contentRef,
    dragDelta,
    dragOffset,
    hasMovedDuringDrag,
    isDraggingRef,
    lastSnappedDelta,
    latestGesture,
    measuredShapeRef,
    setActiveDragSnapshot,
    setIsDragging,
  } = state;
  return useCallback(() => {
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
    const snapshot = buildGrantSnapshot({
      current,
      freshWebInfo,
      contentBoundsRef,
      measuredShapeRef,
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
  }, [activeDragSnapshotRef, applyMeasurement, autoScrollOffset, contentBoundsRef, contentRef, dragDelta, dragOffset, hasMovedDuringDrag, isDraggingRef, lastSnappedDelta, latestGesture, latestPropsRef, measuredShapeRef, setActiveDragSnapshot, setIsDragging, stopAutoScroll]);
};

export const useGridItemMoveHandlers = ({
  state,
  latestPropsRef,
  updateDragPosition,
  updateAutoScroll,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  updateDragPosition: UpdateDragPosition;
  updateAutoScroll: (moveY: number) => void;
}) => {
  const { hasMovedDuringDrag, latestGesture } = state;
  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const current = latestPropsRef.current;
      if (!current.editMode) return false;
      if (!current.selected) return false;
      if (!current.canMove) return false;
      return isDragMotionExceeded({
        dx: gesture.dx,
        dy: gesture.dy,
        threshold: DRAG_ACTIVATION_THRESHOLD,
      });
    },
    [latestPropsRef],
  );
  const handleMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      hasMovedDuringDrag.current = true;
      latestGesture.current = gesture;
      updateDragPosition(gesture);
      updateAutoScroll(gesture.moveY);
    },
    [hasMovedDuringDrag, latestGesture, updateAutoScroll, updateDragPosition],
  );
  return { handleShouldMove, handleMove };
};

const completeDragRelease = ({
  dragDelta,
  dragOffset,
  latestPropsRef,
  computeTargetCoordinates,
  gesture,
  hadMoved,
  scrollDelta,
}: {
  dragDelta: GridItemMotionState["dragDelta"];
  dragOffset: GridItemMotionState["dragOffset"];
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  computeTargetCoordinates: ComputeTargetCoordinates;
  gesture: PanResponderGestureState;
  hadMoved: boolean;
  scrollDelta: number;
}): void => {
  const current = latestPropsRef.current;
  current.onDragEnd?.(current.item);
  const { row, col } = computeTargetCoordinates(
    { ...gesture, dy: gesture.dy + scrollDelta },
    hadMoved,
  );
  const resolved = buildReleaseResolver({ current, resolved: { row, col } });
  if (!current.onMove) {
    resetReleasedDrag({ dragDelta, dragOffset });
    return;
  }
  if (isSameGridSlot({ item: current.item, resolved })) {
    resetReleasedDrag({ dragDelta, dragOffset });
    return;
  }
  const moved = current.onMove(current.item, resolved.row, resolved.col);
  if (!moved) resetReleasedDrag({ dragDelta, dragOffset });
};

export const useGridItemReleaseHandler = ({
  state,
  latestPropsRef,
  computeTargetCoordinates,
  resetDragState,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  computeTargetCoordinates: ComputeTargetCoordinates;
  resetDragState: () => void;
}) => {
  const { autoScrollOffset, dragDelta, dragOffset, hasMovedDuringDrag } = state;
  return useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const hadMoved = hasMovedDuringDrag.current;
      const scrollDelta = autoScrollOffset.current;
      resetDragState();
      completeDragRelease({
        dragDelta,
        dragOffset,
        latestPropsRef,
        computeTargetCoordinates,
        gesture,
        hadMoved,
        scrollDelta,
      });
    },
    [autoScrollOffset, computeTargetCoordinates, dragDelta, dragOffset, hasMovedDuringDrag, latestPropsRef, resetDragState],
  );
};

export const useGridItemDragResponderRegistration = ({
  handleGrant,
  handleShouldMove,
  handleMove,
  handleRelease,
  resetDrag,
}: {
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
}) => {
  const [responderToken] = useState(() => ({}));
  useLayoutEffect(() => {
    registerDragHandlers(responderToken, {
      handleGrant,
      handleShouldMove,
      handleMove,
      handleRelease,
      resetDrag,
    });
  }, [handleGrant, handleMove, handleRelease, handleShouldMove, resetDrag, responderToken]);
  useEffect(() => () => unregisterDragHandlers(responderToken), [responderToken]);
  const [dragResponder] = useState(() =>
    createStableDragResponder(responderToken),
  );
  return dragResponder;
};

