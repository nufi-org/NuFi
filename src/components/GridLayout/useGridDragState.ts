import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  computeGridSpanFromBounds,
  hasMeaningfulBoundsChange,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
} from "@/src/utils/itemBounds";
import {
  getClampedItemSpan,
  type GridContext,
  type GridSpan,
} from "@/src/utils/layoutGrid";
import {
  isSameDragPreview,
  resolveDropForItemInMetrics,
  type DragPreviewState,
  type GridLayoutProps,
  type GridMetricsSnapshot,
} from "./gridMetricsBuilders";

const resolveNextMeasuredElements = (
  current: Record<string, MeasuredElementInfo>,
  instanceId: string,
  info: MeasuredElementInfo | null,
): Record<string, MeasuredElementInfo> => {
  const previous = current[instanceId];
  if (!info) {
    if (!previous) return current;
    const next = { ...current };
    delete next[instanceId];
    return next;
  }
  const unchanged =
    previous &&
    !hasMeaningfulBoundsChange(previous.bounds, info.bounds, 0.5) &&
    previous.isIntrinsicWidth === info.isIntrinsicWidth;
  return unchanged ? current : { ...current, [instanceId]: info };
};

const hasSpanChanged = (
  previous: GridSpan | undefined,
  next: GridSpan,
): boolean =>
  !previous ||
  previous.colSpan !== next.colSpan ||
  previous.rowSpan !== next.rowSpan;

export interface UseGridDragStateParams {
  gridContext: GridContext;
  editMode: boolean;
  containerWidth: number;
  setContainerWidth: (width: number) => void;
  setMeasuredElements: React.Dispatch<
    React.SetStateAction<Record<string, MeasuredElementInfo>>
  >;
  setDragPreview: React.Dispatch<React.SetStateAction<DragPreviewState | null>>;
  metrics: GridMetricsSnapshot;
  layoutCacheKey: string;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onCommitGridMove?: GridLayoutProps["onCommitGridMove"];
  onMeasuredSpanChange?: (item: LayoutItem, span: GridSpan) => void;
}

export const useGridDragState = ({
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
}: UseGridDragStateParams) => {
  const activeDragInstanceRef = useRef<string | null>(null);
  const activeDragSnapshotRef = useRef<DragBoundsSnapshot | null>(null);
  const lastReportedSpansRef = useRef<Record<string, GridSpan>>({});
  const pendingContainerWidthRef = useRef<number | null>(null);

  useEffect(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    lastReportedSpansRef.current = {};
    pendingContainerWidthRef.current = null;
  }, [layoutCacheKey]);

  const resolveDropForItem = useCallback(
    (
      item: LayoutItem,
      targetRow: number,
      targetCol: number,
      snapshotOverride?: DragBoundsSnapshot | null,
    ) => {
      const snapshot =
        snapshotOverride ??
        (activeDragInstanceRef.current === item.instanceId
          ? activeDragSnapshotRef.current
          : null);
      return resolveDropForItemInMetrics(
        item,
        { row: targetRow, col: targetCol },
        { gridContext, editMode, metrics, snapshot },
      );
    },
    [editMode, gridContext, metrics],
  );

  const resolveTarget = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const { resolved } = resolveDropForItem(item, targetRow, targetCol);
      return { row: resolved.row, col: resolved.col };
    },
    [resolveDropForItem],
  );

  const handleDragPreview = useCallback(
    (
      item: LayoutItem,
      row: number,
      col: number,
      snapshot?: DragBoundsSnapshot,
    ) => {
      activeDragInstanceRef.current = item.instanceId;
      if (snapshot && !activeDragSnapshotRef.current) {
        activeDragSnapshotRef.current = snapshot;
      }
      const frozenRef = activeDragSnapshotRef.current ?? snapshot ?? null;
      const next = resolveDropForItem(item, row, col, frozenRef);
      setDragPreview((current) => {
        const frozenSnapshot =
          current && current.instanceId === item.instanceId && current.snapshot
            ? current.snapshot
            : frozenRef;
        const candidate: Omit<DragPreviewState, "snapshot"> = {
          instanceId: item.instanceId,
          hovered: next.hovered,
          hoveredRect: next.hoveredRect,
          resolved: next.resolved,
          resolvedRect: next.resolvedRect,
          hasCollision: next.hasCollision,
          pushedItems: next.pushedItems,
        };
        if (isSameDragPreview(current, candidate, frozenSnapshot)) {
          return current;
        }
        return { ...candidate, snapshot: frozenSnapshot };
      });
    },
    [resolveDropForItem, setDragPreview],
  );

  const handleDragEnd = useCallback(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    setDragPreview(null);
    const pendingWidth = pendingContainerWidthRef.current;
    pendingContainerWidthRef.current = null;
    if (pendingWidth !== null && Math.abs(pendingWidth - containerWidth) >= 1) {
      setContainerWidth(pendingWidth);
    }
  }, [containerWidth, setContainerWidth, setDragPreview]);

  const handleCommitItemMove = useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const next = resolveDropForItem(item, targetRow, targetCol);
      if (onCommitGridMove) {
        return onCommitGridMove(
          item,
          next.resolved.row,
          next.resolved.col,
          next.pushedItems,
          next.span,
        );
      }
      return onMoveItem?.(item, next.resolved.row, next.resolved.col) ?? false;
    },
    [onCommitGridMove, onMoveItem, resolveDropForItem],
  );

  const handleItemBoundsChange = useCallback(
    (instanceId: string, info: MeasuredElementInfo | null) => {
      if (activeDragInstanceRef.current === instanceId) return;
      setMeasuredElements((current) =>
        resolveNextMeasuredElements(current, instanceId, info),
      );

      const targetItem = metrics.visibleItems.find(
        (entry) => entry.instanceId === instanceId,
      );
      if (!targetItem || !info) return;
      const baseSpan =
        metrics.baseSpansById[instanceId] ??
        getClampedItemSpan(targetItem, gridContext.grid);
      const nextSpan = computeGridSpanFromBounds(
        info.bounds,
        gridContext.cellWidth,
        gridContext.rowHeight,
        baseSpan,
        gridContext.grid,
        info.isIntrinsicWidth,
      );
      if (hasSpanChanged(lastReportedSpansRef.current[instanceId], nextSpan)) {
        lastReportedSpansRef.current[instanceId] = nextSpan;
        onMeasuredSpanChange?.(targetItem, nextSpan);
      }
    },
    [gridContext, metrics, onMeasuredSpanChange, setMeasuredElements],
  );

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width);
      if (nextWidth <= 0) return;
      if (activeDragInstanceRef.current) {
        pendingContainerWidthRef.current = nextWidth;
        return;
      }
      if (Math.abs(nextWidth - containerWidth) >= 1) {
        setContainerWidth(nextWidth);
      }
    },
    [containerWidth, setContainerWidth],
  );

  return {
    resolveTarget,
    handleDragPreview,
    handleDragEnd,
    handleCommitItemMove,
    handleItemBoundsChange,
    handleContainerLayout,
  };
};
