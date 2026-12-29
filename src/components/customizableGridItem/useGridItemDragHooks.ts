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
  const { lastSnappedDeltaRef, activeDragSnapshotRef, contentBoundsRef } = state;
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
        lastSnappedDeltaRef.current.row,
        false,
        hysteresis,
      );
      const colDelta = getStabilizedGridDeltaFromDrag(
        gesture.dx,
        currentCellWidth,
        lastSnappedDeltaRef.current.col,
        currentRTL,
        hysteresis,
      );
      const row = Math.max(0, (currentItem.row ?? 0) + rowDelta);
      const col = Math.max(0, Math.min(maxCol, (currentItem.col ?? 0) + colDelta));
      lastSnappedDeltaRef.current = {
        row: row - (currentItem.row ?? 0),
        col: col - (currentItem.col ?? 0),
      };
      return { row, col, maxCol };
    },
    [activeDragSnapshotRef, contentBoundsRef, lastSnappedDeltaRef, latestPropsRef],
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
  const { activeDragSnapshotRef, autoScrollOffsetRef, dragDeltaRef, dragOffset } =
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
      const adjustedDy = gesture.dy + autoScrollOffsetRef.current;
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
      dragDeltaRef.current = clamped;
      dragOffset.setValue(clamped);
      const snapshot = activeDragSnapshotRef.current ?? undefined;
      notifyPreview?.(currentItem, row, col, snapshot);
      notifyMove?.(currentItem, row, col, snapshot);
    },
    [
      activeDragSnapshotRef,
      autoScrollOffsetRef,
      computeTargetCoordinates,
      dragDeltaRef,
      dragOffset,
      latestPropsRef,
    ],
  );
};

const runAutoScrollFrame = ({
  autoScrollFrameRef,
  autoScrollDirectionRef,
  autoScrollSpeedRef,
  autoScrollOffsetRef,
  latestGestureRef,
  latestPropsRef,
  stopAutoScroll,
  updateDragPosition,
}: {
  autoScrollFrameRef: GridItemMotionState["autoScrollFrameRef"];
  autoScrollDirectionRef: GridItemMotionState["autoScrollDirectionRef"];
  autoScrollSpeedRef: GridItemMotionState["autoScrollSpeedRef"];
  autoScrollOffsetRef: GridItemMotionState["autoScrollOffsetRef"];
  latestGestureRef: GridItemMotionState["latestGestureRef"];
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  stopAutoScroll: () => void;
  updateDragPosition: UpdateDragPosition;
}): void => {
  autoScrollFrameRef.current = null;
  const direction = autoScrollDirectionRef.current;
  const activeScrollBy = latestPropsRef.current.scrollBy;
  if (direction === 0) {
    stopAutoScroll();
    return;
  }
  if (!activeScrollBy) {
    stopAutoScroll();
    return;
  }
  const delta = activeScrollBy(direction * autoScrollSpeedRef.current);
  if (delta === 0) {
    stopAutoScroll();
    return;
  }
  autoScrollOffsetRef.current += delta;
  if (latestGestureRef.current) {
    updateDragPosition(latestGestureRef.current);
  }
  if (autoScrollDirectionRef.current === 0) return;
  autoScrollFrameRef.current = requestAnimationFrame(() => {
    runAutoScrollFrame({
      autoScrollFrameRef,
      autoScrollDirectionRef,
      autoScrollSpeedRef,
      autoScrollOffsetRef,
      latestGestureRef,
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
    autoScrollDirectionRef,
    autoScrollFrameRef,
    autoScrollOffsetRef,
    autoScrollSpeedRef,
    latestGestureRef,
  } = state;
  const stopAutoScroll = useCallback(() => {
    autoScrollDirectionRef.current = 0;
    autoScrollSpeedRef.current = 0;
    if (autoScrollFrameRef.current !== null) {
      cancelAnimationFrame(autoScrollFrameRef.current);
      autoScrollFrameRef.current = null;
    }
  }, [autoScrollDirectionRef, autoScrollFrameRef, autoScrollSpeedRef]);
  const startAutoScroll = useCallback(() => {
    if (autoScrollFrameRef.current !== null) return;
    if (!latestPropsRef.current.scrollBy) return;
    autoScrollFrameRef.current = requestAnimationFrame(() => {
      runAutoScrollFrame({
        autoScrollFrameRef,
        autoScrollDirectionRef,
        autoScrollSpeedRef,
        autoScrollOffsetRef,
        latestGestureRef,
        latestPropsRef,
        stopAutoScroll,
        updateDragPosition,
      });
    });
  }, [autoScrollDirectionRef, autoScrollFrameRef, autoScrollOffsetRef, autoScrollSpeedRef, latestGestureRef, latestPropsRef, stopAutoScroll, updateDragPosition]);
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
      autoScrollDirectionRef.current = next.direction;
      autoScrollSpeedRef.current = next.speed;
      startAutoScroll();
    },
    [autoScrollDirectionRef, autoScrollSpeedRef, latestPropsRef, startAutoScroll, stopAutoScroll],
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
    autoScrollOffsetRef,
    dragDeltaRef,
    dragOffset,
    hasMovedDuringDragRef,
    isDraggingRef,
    lastSnappedDeltaRef,
    latestGestureRef,
    setActiveDragSnapshot,
    setIsDragging,
  } = state;
  const resetDragState = useCallback(() => {
    stopAutoScroll();
    autoScrollOffsetRef.current = 0;
    latestGestureRef.current = null;
    hasMovedDuringDragRef.current = false;
    lastSnappedDeltaRef.current = { row: 0, col: 0 };
    isDraggingRef.current = false;
    activeDragSnapshotRef.current = null;
    setActiveDragSnapshot(null);
    setIsDragging(false);
  }, [activeDragSnapshotRef, autoScrollOffsetRef, hasMovedDuringDragRef, isDraggingRef, lastSnappedDeltaRef, latestGestureRef, setActiveDragSnapshot, setIsDragging, stopAutoScroll]);
  const resetDrag = useCallback(() => {
    resetDragState();
    dragDeltaRef.current = { x: 0, y: 0 };
    latestPropsRef.current.onDragEnd?.(latestPropsRef.current.item);
    animateToOrigin(dragOffset);
  }, [dragDeltaRef, dragOffset, latestPropsRef, resetDragState]);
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
    autoScrollOffsetRef,
    contentBoundsRef,
    contentRef,
    dragDeltaRef,
    dragOffset,
    hasMovedDuringDragRef,
    isDraggingRef,
    lastSnappedDeltaRef,
    latestGestureRef,
    measuredShapeRef,
    setActiveDragSnapshot,
    setIsDragging,
  } = state;
  return useCallback(() => {
    stopAutoScroll();
    dragOffset.stopAnimation();
    autoScrollOffsetRef.current = 0;
    latestGestureRef.current = null;
    hasMovedDuringDragRef.current = false;
    lastSnappedDeltaRef.current = { row: 0, col: 0 };
    dragDeltaRef.current = { x: 0, y: 0 };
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
  }, [activeDragSnapshotRef, applyMeasurement, autoScrollOffsetRef, contentBoundsRef, contentRef, dragDeltaRef, dragOffset, hasMovedDuringDragRef, isDraggingRef, lastSnappedDeltaRef, latestGestureRef, latestPropsRef, measuredShapeRef, setActiveDragSnapshot, setIsDragging, stopAutoScroll]);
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
  const { hasMovedDuringDragRef, latestGestureRef } = state;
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
      hasMovedDuringDragRef.current = true;
      latestGestureRef.current = gesture;
      updateDragPosition(gesture);
      updateAutoScroll(gesture.moveY);
    },
    [hasMovedDuringDragRef, latestGestureRef, updateAutoScroll, updateDragPosition],
  );
  return { handleShouldMove, handleMove };
};

const completeDragRelease = ({
  dragDeltaRef,
  dragOffset,
  latestPropsRef,
  computeTargetCoordinates,
  gesture,
  hadMoved,
  scrollDelta,
}: {
  dragDeltaRef: GridItemMotionState["dragDeltaRef"];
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
    resetReleasedDrag({ dragDeltaRef, dragOffset });
    return;
  }
  if (isSameGridSlot({ item: current.item, resolved })) {
    resetReleasedDrag({ dragDeltaRef, dragOffset });
    return;
  }
  const moved = current.onMove(current.item, resolved.row, resolved.col);
  if (!moved) resetReleasedDrag({ dragDeltaRef, dragOffset });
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
  const { autoScrollOffsetRef, dragDeltaRef, dragOffset, hasMovedDuringDragRef } = state;
  return useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const hadMoved = hasMovedDuringDragRef.current;
      const scrollDelta = autoScrollOffsetRef.current;
      resetDragState();
      completeDragRelease({
        dragDeltaRef,
        dragOffset,
        latestPropsRef,
        computeTargetCoordinates,
        gesture,
        hadMoved,
        scrollDelta,
      });
    },
    [autoScrollOffsetRef, computeTargetCoordinates, dragDeltaRef, dragOffset, hasMovedDuringDragRef, latestPropsRef, resetDragState],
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

