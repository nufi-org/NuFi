import React, {
  useCallback,
  useEffect,
  useMemo,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { Platform, type LayoutChangeEvent } from "react-native";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  hasMeaningfulBoundsChange,
  type MeasuredElementInfo,
  type RenderedBounds,
} from "@/src/utils/itemBounds";
import {
  canAttachDirectOnLayout,
  shapesEqual,
} from "./gridItemMotionAndShapes";
import {
  buildFinalizedMeasurement,
  hasInvalidLayoutSize,
  hasPositiveBounds,
  hasValidMeasurement,
  infoChanged,
  observeWebMeasurementTarget,
  resolveChildIntrinsicWidth,
  syncWebMeasurementForNode,
} from "./gridItemMotionHelpers";
import type {
  GridItemLatestProps,
  GridItemMotionState,
} from "./gridItemControllerTypes";

const clearGridItemMeasurement = ({
  contentBoundsRef,
  measuredShapeRef,
  setContentBounds,
  setMeasuredShape,
  lastReportedInfoRef,
  currentItem,
  emitBounds,
}: {
  contentBoundsRef: GridItemMotionState["contentBoundsRef"];
  measuredShapeRef: GridItemMotionState["measuredShapeRef"];
  setContentBounds: GridItemMotionState["setContentBounds"];
  setMeasuredShape: GridItemMotionState["setMeasuredShape"];
  lastReportedInfoRef: GridItemMotionState["lastReportedInfoRef"];
  currentItem: LayoutItem;
  emitBounds: (instanceId: string, info: MeasuredElementInfo | null) => void;
}) => {
  contentBoundsRef.current = null;
  measuredShapeRef.current = null;
  setContentBounds(null);
  setMeasuredShape(null);
  if (lastReportedInfoRef.current !== null) {
    lastReportedInfoRef.current = null;
    emitBounds(currentItem.instanceId, null);
  }
};

const commitGridItemMeasurement = ({
  contentBoundsRef,
  measuredShapeRef,
  setContentBounds,
  setMeasuredShape,
  lastReportedInfoRef,
  nextInfo,
  currentItem,
  emitBounds,
}: {
  contentBoundsRef: GridItemMotionState["contentBoundsRef"];
  measuredShapeRef: GridItemMotionState["measuredShapeRef"];
  setContentBounds: GridItemMotionState["setContentBounds"];
  setMeasuredShape: GridItemMotionState["setMeasuredShape"];
  lastReportedInfoRef: GridItemMotionState["lastReportedInfoRef"];
  nextInfo: MeasuredElementInfo;
  currentItem: LayoutItem;
  emitBounds: (instanceId: string, info: MeasuredElementInfo | null) => void;
}) => {
  contentBoundsRef.current = nextInfo.bounds;
  measuredShapeRef.current = nextInfo.shape;
  setContentBounds((current) =>
    hasMeaningfulBoundsChange(current, nextInfo.bounds, 0.5)
      ? nextInfo.bounds
      : current,
  );
  setMeasuredShape((current) =>
    shapesEqual(current, nextInfo.shape) ? current : nextInfo.shape,
  );
  if (!infoChanged(lastReportedInfoRef.current, nextInfo)) return;
  lastReportedInfoRef.current = nextInfo;
  emitBounds(currentItem.instanceId, nextInfo);
};

export const useGridItemMeasurementController = ({
  state,
  latestPropsRef,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
}) => {
  const {
    isDraggingRef,
    contentBoundsRef,
    measuredShapeRef,
    setContentBounds,
    setMeasuredShape,
    lastReportedInfoRef,
    contentRef,
  } = state;
  const emitBounds = useCallback(
    (instanceId: string, info: MeasuredElementInfo | null) => {
      latestPropsRef.current.onItemBoundsChange?.(instanceId, info);
      latestPropsRef.current.onShapeLayout?.(instanceId, info);
    },
    [latestPropsRef],
  );
  const applyMeasurement = useCallback(
    (info: MeasuredElementInfo | null) => {
      if (isDraggingRef.current) return;
      const { item: currentItem } = latestPropsRef.current;
      if (!hasValidMeasurement(info)) {
        clearGridItemMeasurement({
          contentBoundsRef,
          measuredShapeRef,
          setContentBounds,
          setMeasuredShape,
          lastReportedInfoRef,
          currentItem,
          emitBounds,
        });
        return;
      }
      const finalized = buildFinalizedMeasurement(info);
      commitGridItemMeasurement({
        contentBoundsRef,
        measuredShapeRef,
        setContentBounds,
        setMeasuredShape,
        lastReportedInfoRef,
        nextInfo: finalized,
        currentItem,
        emitBounds,
      });
    },
    [contentBoundsRef, emitBounds, isDraggingRef, lastReportedInfoRef, latestPropsRef, measuredShapeRef, setContentBounds, setMeasuredShape],
  );
  const syncWebMeasurement = useCallback(
    () =>
      syncWebMeasurementForNode({
        contentRef,
        isDraggingRef,
        applyMeasurement,
      }),
    [applyMeasurement, contentRef, isDraggingRef],
  );
  return { applyMeasurement, syncWebMeasurement };
};

export const useGridItemMeasurementEffects = ({
  state,
  latestPropsRef,
  itemCacheKey,
  editMode,
  children,
  syncWebMeasurement,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  itemCacheKey: string;
  editMode: boolean;
  children: ReactNode;
  syncWebMeasurement: () => boolean;
}) => {
  const {
    activeDragSnapshotRef,
    containerLayoutWidthRef,
    contentBoundsRef,
    contentRef,
    directChildBoundsRef,
    isDraggingRef,
    lastReportedInfoRef,
    measuredShapeRef,
    previousPosition,
  } = state;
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
  }, [activeDragSnapshotRef, containerLayoutWidthRef, contentBoundsRef, directChildBoundsRef, isDraggingRef, itemCacheKey, lastReportedInfoRef, latestPropsRef, measuredShapeRef, previousPosition]);

  useEffect(() => {
    if (!editMode) {
      isDraggingRef.current = false;
      activeDragSnapshotRef.current = null;
      return;
    }
    if (Platform.OS !== "web") return;
    return observeWebMeasurementTarget({ contentRef, syncWebMeasurement });
  }, [activeDragSnapshotRef, children, contentRef, editMode, isDraggingRef, itemCacheKey, syncWebMeasurement]);
};

const applyNativeContainerMeasurement = ({
  directChildBoundsRef,
  latestPropsRef,
  applyMeasurement,
  bounds,
  parentWidth,
}: {
  directChildBoundsRef: GridItemMotionState["directChildBoundsRef"];
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
  bounds: RenderedBounds;
  parentWidth: number;
}) => {
  const childBounds = directChildBoundsRef.current;
  const { shape, hasIntrinsicSizing } =
    latestPropsRef.current.nodeShapeAnalysis;
  if (hasPositiveBounds(childBounds)) {
    applyMeasurement({
      bounds: childBounds,
      shape,
      isIntrinsicWidth: resolveChildIntrinsicWidth({
        hasIntrinsicSizing,
        width: childBounds.width,
        parentWidth,
        requirePositiveParent: false,
      }),
    });
    return;
  }
  applyMeasurement({
    bounds,
    shape,
    isIntrinsicWidth: hasIntrinsicSizing,
  });
};

export const useGridItemContainerLayout = ({
  state,
  latestPropsRef,
  applyMeasurement,
  syncWebMeasurement,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
  syncWebMeasurement: () => boolean;
}) => {
  const { containerLayoutWidthRef, directChildBoundsRef, isDraggingRef } =
    state;
  return useCallback(
    (event: LayoutChangeEvent) => {
      if (isDraggingRef.current) return;
      const { x, y, width, height } = event.nativeEvent.layout;
      if (hasInvalidLayoutSize({ width, height })) {
        directChildBoundsRef.current = null;
        containerLayoutWidthRef.current = 0;
        applyMeasurement(null);
        return;
      }
      containerLayoutWidthRef.current = width;
      if (syncWebMeasurement()) return;
      applyNativeContainerMeasurement({
        directChildBoundsRef,
        latestPropsRef,
        applyMeasurement,
        bounds: { x, y, width, height },
        parentWidth: width,
      });
    },
    [applyMeasurement, containerLayoutWidthRef, directChildBoundsRef, isDraggingRef, latestPropsRef, syncWebMeasurement],
  );
};

type LayoutAttachableChild = React.ReactElement<{
  onLayout?: (event: LayoutChangeEvent) => void;
}>;

const isLayoutAttachableChild = (
  child: ReactNode,
): child is LayoutAttachableChild => {
  if (!React.isValidElement(child)) return false;
  return canAttachDirectOnLayout(child);
};

const buildChildOnLayout = ({
  existingOnLayout,
  isDraggingRef,
  directChildBoundsRef,
  containerLayoutWidthRef,
  latestPropsRef,
  applyMeasurement,
  syncWebMeasurement,
}: {
  existingOnLayout?: (event: LayoutChangeEvent) => void;
  isDraggingRef: GridItemMotionState["isDraggingRef"];
  directChildBoundsRef: GridItemMotionState["directChildBoundsRef"];
  containerLayoutWidthRef: GridItemMotionState["containerLayoutWidthRef"];
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
  syncWebMeasurement: () => boolean;
}) =>
  (event: LayoutChangeEvent): void => {
    existingOnLayout?.(event);
    if (isDraggingRef.current) return;
    const { x, y, width, height } = event.nativeEvent.layout;
    if (hasInvalidLayoutSize({ width, height })) {
      directChildBoundsRef.current = null;
      return;
    }
    directChildBoundsRef.current = { x, y, width, height };
    if (syncWebMeasurement()) return;
    const { shape, hasIntrinsicSizing } =
      latestPropsRef.current.nodeShapeAnalysis;
    applyMeasurement({
      bounds: { x, y, width, height },
      shape,
      isIntrinsicWidth: resolveChildIntrinsicWidth({
        hasIntrinsicSizing,
        width,
        parentWidth: containerLayoutWidthRef.current,
        requirePositiveParent: true,
      }),
    });
  };

export const useGridItemRenderedChildren = ({
  state,
  latestPropsRef,
  applyMeasurement,
  syncWebMeasurement,
  children,
}: {
  state: GridItemMotionState;
  latestPropsRef: React.MutableRefObject<GridItemLatestProps>;
  applyMeasurement: (info: MeasuredElementInfo | null) => void;
  syncWebMeasurement: () => boolean;
  children: ReactNode;
}) => {
  const { containerLayoutWidthRef, directChildBoundsRef, isDraggingRef } =
    state;
  return useMemo(() => {
    const childArray = React.Children.toArray(children);
    if (childArray.length !== 1) return children;
    const onlyChild = childArray[0];
    if (!isLayoutAttachableChild(onlyChild)) return children;
    const existingOnLayout = onlyChild.props.onLayout;
    return React.cloneElement(onlyChild, {
      onLayout: buildChildOnLayout({
        existingOnLayout,
        isDraggingRef,
        directChildBoundsRef,
        containerLayoutWidthRef,
        latestPropsRef,
        applyMeasurement,
        syncWebMeasurement,
      }),
    });
  }, [applyMeasurement, children, containerLayoutWidthRef, directChildBoundsRef, isDraggingRef, latestPropsRef, syncWebMeasurement]);
};

