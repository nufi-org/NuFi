import type React from "react";
import { useCallback } from "react";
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

export interface GridDragRefs {
  activeDragInstanceRef: React.MutableRefObject<string | null>;
  activeDragSnapshotRef: React.MutableRefObject<DragBoundsSnapshot | null>;
  lastReportedSpansRef: React.MutableRefObject<Record<string, GridSpan>>;
  pendingContainerWidthRef: React.MutableRefObject<number | null>;
}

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

function hasSpanChanged(
  previous: GridSpan | undefined,
  next: GridSpan,
): boolean {
  if (!previous) return true;
  if (previous.colSpan !== next.colSpan) return true;
  return previous.rowSpan !== next.rowSpan;
}

interface ResolveDropHookParams extends GridDragRefs {
  editMode: boolean;
  gridContext: GridContext;
  metrics: GridMetricsSnapshot;
}

function useResolveDropForItem({
  editMode,
  gridContext,
  metrics,
  activeDragInstanceRef,
  activeDragSnapshotRef,
}: ResolveDropHookParams) {
  return useCallback(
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
    [activeDragInstanceRef, activeDragSnapshotRef, editMode, gridContext, metrics],
  );
}

function useResolveTarget(
  resolveDropForItem: ReturnType<typeof useResolveDropForItem>,
) {
  return useCallback(
    (item: LayoutItem, targetRow: number, targetCol: number) => {
      const { resolved } = resolveDropForItem(item, targetRow, targetCol);
      return { row: resolved.row, col: resolved.col };
    },
    [resolveDropForItem],
  );
}

interface DragPreviewHookParams extends GridDragRefs {
  resolveDropForItem: ReturnType<typeof useResolveDropForItem>;
  setDragPreview: React.Dispatch<React.SetStateAction<DragPreviewState | null>>;
}

function useHandleDragPreview({
  activeDragInstanceRef,
  activeDragSnapshotRef,
  resolveDropForItem,
  setDragPreview,
}: DragPreviewHookParams) {
  return useCallback(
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
    [
      activeDragInstanceRef,
      activeDragSnapshotRef,
      resolveDropForItem,
      setDragPreview,
    ],
  );
}

interface DragEndHookParams extends GridDragRefs {
  containerWidth: number;
  setContainerWidth: (width: number) => void;
  setDragPreview: React.Dispatch<React.SetStateAction<DragPreviewState | null>>;
}

function useHandleDragEnd({
  activeDragInstanceRef,
  activeDragSnapshotRef,
  pendingContainerWidthRef,
  containerWidth,
  setContainerWidth,
  setDragPreview,
}: DragEndHookParams) {
  return useCallback(() => {
    activeDragInstanceRef.current = null;
    activeDragSnapshotRef.current = null;
    setDragPreview(null);
    const pendingWidth = pendingContainerWidthRef.current;
    pendingContainerWidthRef.current = null;
    if (pendingWidth !== null && Math.abs(pendingWidth - containerWidth) >= 1) {
      setContainerWidth(pendingWidth);
    }
  }, [
    activeDragInstanceRef,
    activeDragSnapshotRef,
    containerWidth,
    pendingContainerWidthRef,
    setContainerWidth,
    setDragPreview,
  ]);
}

interface CommitMoveHookParams {
  resolveDropForItem: ReturnType<typeof useResolveDropForItem>;
  onCommitGridMove: GridLayoutProps["onCommitGridMove"];
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
}

function useHandleCommitItemMove({
  resolveDropForItem,
  onCommitGridMove,
  onMoveItem,
}: CommitMoveHookParams) {
  return useCallback(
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
}

interface ItemBoundsHookParams extends GridDragRefs {
  gridContext: GridContext;
  metrics: GridMetricsSnapshot;
  setMeasuredElements: React.Dispatch<
    React.SetStateAction<Record<string, MeasuredElementInfo>>
  >;
  onMeasuredSpanChange?: (item: LayoutItem, span: GridSpan) => void;
}

function resolveMeasuredSpan(params: {
  targetItem: GridMetricsSnapshot["visibleItems"][number];
  info: MeasuredElementInfo;
  metrics: GridMetricsSnapshot;
  gridContext: GridContext;
}): GridSpan {
  const { targetItem, info, metrics, gridContext } = params;
  const baseSpan =
    metrics.baseSpansById[targetItem.instanceId] ??
    getClampedItemSpan(targetItem, gridContext.grid);
  return computeGridSpanFromBounds(
    info.bounds,
    gridContext.cellWidth,
    gridContext.rowHeight,
    baseSpan,
    gridContext.grid,
    info.isIntrinsicWidth,
  );
}

function useHandleItemBoundsChange({
  activeDragInstanceRef,
  lastReportedSpansRef,
  gridContext,
  metrics,
  setMeasuredElements,
  onMeasuredSpanChange,
}: ItemBoundsHookParams) {
  return useCallback(
    (instanceId: string, info: MeasuredElementInfo | null) => {
      if (activeDragInstanceRef.current === instanceId) return;
      setMeasuredElements((current) =>
        resolveNextMeasuredElements(current, instanceId, info),
      );
      const targetItem = metrics.visibleItems.find(
        (entry) => entry.instanceId === instanceId,
      );
      if (!targetItem || !info) return;
      const nextSpan = resolveMeasuredSpan({
        targetItem,
        info,
        metrics,
        gridContext,
      });
      if (hasSpanChanged(lastReportedSpansRef.current[instanceId], nextSpan)) {
        lastReportedSpansRef.current[instanceId] = nextSpan;
        onMeasuredSpanChange?.(targetItem, nextSpan);
      }
    },
    [
      activeDragInstanceRef,
      gridContext,
      lastReportedSpansRef,
      metrics,
      onMeasuredSpanChange,
      setMeasuredElements,
    ],
  );
}

function useHandleContainerLayout({
  activeDragInstanceRef,
  pendingContainerWidthRef,
  containerWidth,
  setContainerWidth,
}: Pick<
  UseGridDragStateParams,
  "containerWidth" | "setContainerWidth"
> &
  Pick<GridDragRefs, "activeDragInstanceRef" | "pendingContainerWidthRef">) {
  return useCallback(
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
    [
      activeDragInstanceRef,
      containerWidth,
      pendingContainerWidthRef,
      setContainerWidth,
    ],
  );
}

export function useGridDragHandlers(
  params: UseGridDragStateParams & GridDragRefs,
) {
  const resolveDropForItem = useResolveDropForItem(params);
  const resolveTarget = useResolveTarget(resolveDropForItem);
  const handleDragPreview = useHandleDragPreview({
    ...params,
    resolveDropForItem,
  });
  const handleDragEnd = useHandleDragEnd(params);
  const handleCommitItemMove = useHandleCommitItemMove({
    resolveDropForItem,
    onCommitGridMove: params.onCommitGridMove,
    onMoveItem: params.onMoveItem,
  });
  const handleItemBoundsChange = useHandleItemBoundsChange(params);
  const handleContainerLayout = useHandleContainerLayout({
    activeDragInstanceRef: params.activeDragInstanceRef,
    pendingContainerWidthRef: params.pendingContainerWidthRef,
    containerWidth: params.containerWidth,
    setContainerWidth: params.setContainerWidth,
  });
  return {
    resolveTarget,
    handleDragPreview,
    handleDragEnd,
    handleCommitItemMove,
    handleItemBoundsChange,
    handleContainerLayout,
  };
}
