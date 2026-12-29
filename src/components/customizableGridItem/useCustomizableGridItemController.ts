import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { useScreenScrollBy } from "@/src/components/ScreenView";
import type { CustomizableGridItemProps } from "./gridItemControllerTypes";
import {
  useGridItemMotionState,
  useGridItemPositionSync,
  useGridItemPropsSnapshot,
  useGridItemVisualModel,
} from "./useGridItemMotionHooks";
import {
  useGridItemContainerLayout,
  useGridItemMeasurementController,
  useGridItemMeasurementEffects,
  useGridItemRenderedChildren,
} from "./useGridItemMeasurementHooks";
import {
  useGridItemAutoScroll,
  useGridItemDragPosition,
  useGridItemDragReset,
  useGridItemDragResponderRegistration,
  useGridItemGrantHandler,
  useGridItemMoveHandlers,
  useGridItemReleaseHandler,
  useGridItemTargetCoordinates,
} from "./useGridItemDragHooks";

export type { CustomizableGridItemProps } from "./gridItemControllerTypes";

export function useCustomizableGridItemController(
  props: CustomizableGridItemProps,
) {
  const {
    item,
    editMode,
    selected,
    isRTL,
    cellWidth,
    rowHeight,
    canMove,
    contentBoxWidth,
    engineBounds,
    measurementEpoch = 0,
  } = props;
  const { height: windowHeight } = useWindowDimensions();
  const scrollBy = useScreenScrollBy();
  const state = useGridItemMotionState({
    item,
    grid: props.grid,
    editMode,
    isRTL,
    cellWidth,
    rowHeight,
    measurementEpoch,
  });
  const { activeSpan, nodeShapeAnalysis, latestPropsRef } =
    useGridItemPropsSnapshot({ props, scrollBy, windowHeight });
  useGridItemPositionSync({ state, item, cellWidth, rowHeight, isRTL });
  const { applyMeasurement, syncWebMeasurement } =
    useGridItemMeasurementController({ state, latestPropsRef });
  useGridItemMeasurementEffects({
    state,
    latestPropsRef,
    itemCacheKey: state.itemCacheKey,
    editMode,
    children: props.children,
    syncWebMeasurement,
  });
  const handleContainerLayout = useGridItemContainerLayout({
    state,
    latestPropsRef,
    applyMeasurement,
    syncWebMeasurement,
  });
  const renderedChildren = useGridItemRenderedChildren({
    state,
    latestPropsRef,
    applyMeasurement,
    syncWebMeasurement,
    children: props.children,
  });
  const computeTargetCoordinates = useGridItemTargetCoordinates({
    state,
    latestPropsRef,
  });
  const updateDragPosition = useGridItemDragPosition({
    state,
    latestPropsRef,
    computeTargetCoordinates,
  });
  const { stopAutoScroll, updateAutoScroll } = useGridItemAutoScroll({
    state,
    latestPropsRef,
    updateDragPosition,
  });
  useEffect(() => stopAutoScroll, [stopAutoScroll]);
  const { resetDragState, resetDrag } = useGridItemDragReset({
    state,
    latestPropsRef,
    stopAutoScroll,
  });
  const handleGrant = useGridItemGrantHandler({
    state,
    latestPropsRef,
    applyMeasurement,
    stopAutoScroll,
  });
  const { handleShouldMove, handleMove } = useGridItemMoveHandlers({
    state,
    latestPropsRef,
    updateDragPosition,
    updateAutoScroll,
  });
  const handleRelease = useGridItemReleaseHandler({
    state,
    latestPropsRef,
    computeTargetCoordinates,
    resetDragState,
  });
  const dragResponder = useGridItemDragResponderRegistration({
    handleGrant,
    handleShouldMove,
    handleMove,
    handleRelease,
    resetDrag,
  });
  const { visualModel, selectAccessibilityLabel } = useGridItemVisualModel({
    state,
    item,
    activeSpan,
    selected,
    canMove,
    isRTL,
    cellWidth,
    contentBoxWidth,
    engineBounds: engineBounds ?? null,
    nodeShapeAnalysis,
  });

  return {
    panHandlers: dragResponder.panHandlers,
    transform: state.dragOffset.getTranslateTransform(),
    visualModel,
    renderedChildren,
    contentRef: state.contentRef,
    handleContainerLayout,
    selectAccessibilityLabel,
    isDragging: state.isDragging,
  };
}
