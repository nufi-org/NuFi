import { Platform } from "react-native";
import {
  createDragBoundsSnapshot,
  finalizeRenderedShape,
  hasMeaningfulBoundsChange,
  measureWebElementBounds,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
  type RenderedBounds,
  type RenderedShape,
} from "@/src/utils/itemBounds";
import {
  AUTO_SCROLL_EDGE_SIZE,
  AUTO_SCROLL_MAX_SPEED,
  animateToOrigin,
  shapesEqual,
} from "./gridItemMotionAndShapes";
import type {
  GridItemLatestProps,
  GridItemMotionState,
} from "./gridItemControllerTypes";

export const computeAutoScrollParams = (
  moveY: number,
  windowHeight: number,
): { direction: -1 | 0 | 1; speed: number } => {
  if (!Number.isFinite(moveY)) return { direction: 0, speed: 0 };
  if (moveY <= AUTO_SCROLL_EDGE_SIZE) {
    return {
      direction: -1,
      speed: computeAutoScrollSpeed(Math.max(0, moveY)),
    };
  }
  if (moveY >= windowHeight - AUTO_SCROLL_EDGE_SIZE) {
    return {
      direction: 1,
      speed: computeAutoScrollSpeed(Math.max(0, windowHeight - moveY)),
    };
  }
  return { direction: 0, speed: 0 };
};

const computeAutoScrollSpeed = (edgeDistance: number): number =>
  Math.max(
    2,
    Math.ceil(
      ((AUTO_SCROLL_EDGE_SIZE - edgeDistance) / AUTO_SCROLL_EDGE_SIZE) *
        AUTO_SCROLL_MAX_SPEED,
    ),
  );

export const computeClampedDragOffset = (params: {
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

export const infoChanged = (
  prev: MeasuredElementInfo | null,
  next: MeasuredElementInfo,
): boolean => {
  if (!prev) return true;
  if (hasMeaningfulBoundsChange(prev.bounds, next.bounds, 0.5)) return true;
  if (prev.isIntrinsicWidth !== next.isIntrinsicWidth) return true;
  return !shapesEqual(prev.shape, next.shape);
};

export const hasValidMeasurement = (
  info: MeasuredElementInfo | null,
): info is MeasuredElementInfo => {
  if (!info) return false;
  if (info.bounds.width <= 0) return false;
  return info.bounds.height > 0;
};

export const hasInvalidLayoutSize = ({
  width,
  height,
}: {
  width: number;
  height: number;
}): boolean => {
  if (width <= 0) return true;
  return height <= 0;
};

export const hasPositiveBounds = (
  bounds: RenderedBounds | null,
): bounds is RenderedBounds => {
  if (!bounds) return false;
  if (bounds.width <= 0) return false;
  return bounds.height > 0;
};

export const buildFinalizedMeasurement = (
  info: MeasuredElementInfo,
): MeasuredElementInfo => ({
  bounds: info.bounds,
  shape: finalizeRenderedShape(info.shape, info.bounds),
  isIntrinsicWidth: info.isIntrinsicWidth,
});

export const buildGrantSnapshot = ({
  current,
  freshWebInfo,
  contentBoundsRef,
  measuredShapeRef,
}: {
  current: GridItemLatestProps;
  freshWebInfo: MeasuredElementInfo | null;
  contentBoundsRef: GridItemMotionState["contentBoundsRef"];
  measuredShapeRef: GridItemMotionState["measuredShapeRef"];
}): DragBoundsSnapshot => {
  const cellBoxWidth = Math.max(
    1,
    current.contentBoxWidth ?? current.activeSpan.colSpan * current.cellWidth,
  );
  const cellBoxHeight = Math.max(
    current.rowHeight,
    current.activeSpan.rowSpan * current.rowHeight,
  );
  return createDragBoundsSnapshot({
    bounds: freshWebInfo?.bounds ?? contentBoundsRef.current,
    shape:
      freshWebInfo?.shape ??
      measuredShapeRef.current ??
      current.nodeShapeAnalysis.shape,
    cellBoxWidth,
    cellBoxHeight,
    isRTL: current.isRTL,
  });
};

export const resetGridItemCacheIfIdle = ({
  prevItemCacheKey,
  itemCacheKey,
  isDragging,
  setPrevItemCacheKey,
  setContentBounds,
  setMeasuredShape,
  setActiveDragSnapshot,
}: {
  prevItemCacheKey: string;
  itemCacheKey: string;
  isDragging: boolean;
  setPrevItemCacheKey: (key: string) => void;
  setContentBounds: GridItemMotionState["setContentBounds"];
  setMeasuredShape: GridItemMotionState["setMeasuredShape"];
  setActiveDragSnapshot: GridItemMotionState["setActiveDragSnapshot"];
}): void => {
  if (prevItemCacheKey === itemCacheKey) return;
  setPrevItemCacheKey(itemCacheKey);
  if (isDragging) return;
  setContentBounds(null);
  setMeasuredShape(null);
  setActiveDragSnapshot(null);
};

export const syncWebMeasurementForNode = ({
  contentRef,
  isDraggingRef,
  applyMeasurement,
}: {
  contentRef: GridItemMotionState["contentRef"];
  isDraggingRef: GridItemMotionState["isDraggingRef"];
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
}): boolean => {
  if (Platform.OS !== "web") return false;
  if (isDraggingRef.current) return false;
  const webInfo = measureWebElementBounds(contentRef.current);
  if (!webInfo) return false;
  applyMeasurement(webInfo);
  return true;
};

export const observeWebMeasurementTarget = ({
  contentRef,
  syncWebMeasurement,
}: {
  contentRef: GridItemMotionState["contentRef"];
  syncWebMeasurement: () => boolean;
}): (() => void) => {
  const scheduled =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(() => {
          syncWebMeasurement();
        })
      : null;
  const cancelRaf = () => {
    if (scheduled !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(scheduled);
    }
  };
  const target = contentRef.current as unknown as HTMLElement | null;
  if (!target) return cancelRaf;
  if (typeof ResizeObserver === "undefined") return cancelRaf;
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
};

export const buildReleaseResolver = ({
  current,
  resolved,
}: {
  current: GridItemLatestProps;
  resolved: { row: number; col: number };
}): { row: number; col: number } => {
  if (!current.resolveTarget) return resolved;
  return current.resolveTarget(current.item, resolved.row, resolved.col);
};

export const isSameGridSlot = ({
  item,
  resolved,
}: {
  item: GridItemLatestProps["item"];
  resolved: { row: number; col: number };
}): boolean => {
  if (resolved.row !== (item.row ?? 0)) return false;
  return resolved.col === (item.col ?? 0);
};

export const resetReleasedDrag = ({
  dragDeltaRef,
  dragOffset,
}: {
  dragDeltaRef: GridItemMotionState["dragDeltaRef"];
  dragOffset: GridItemMotionState["dragOffset"];
}): void => {
  dragDeltaRef.current = { x: 0, y: 0 };
  animateToOrigin(dragOffset);
};

export const resolveChildIntrinsicWidth = ({
  hasIntrinsicSizing,
  width,
  parentWidth,
  requirePositiveParent,
}: {
  hasIntrinsicSizing: boolean;
  width: number;
  parentWidth: number;
  requirePositiveParent: boolean;
}): boolean => {
  if (hasIntrinsicSizing) return true;
  if (!requirePositiveParent) return width < parentWidth - 2;
  if (parentWidth <= 0) return false;
  return width < parentWidth - 2;
};

export const isDragMotionExceeded = ({
  dx,
  dy,
  threshold,
}: {
  dx: number;
  dy: number;
  threshold: number;
}): boolean => {
  if (Math.abs(dx) > threshold) return true;
  return Math.abs(dy) > threshold;
};
