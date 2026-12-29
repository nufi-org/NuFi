import type { CustomizableGridItemProps } from "./gridItemControllerTypes";
import { useGridItemVisualModel } from "./useGridItemMotionHooks";
import { useCustomizableGridItemDrag } from "./useCustomizableGridItemDragParts";
import { useCustomizableGridItemMeasurement } from "./useCustomizableGridItemMeasurementParts";

export type { CustomizableGridItemProps } from "./gridItemControllerTypes";

export function useCustomizableGridItemController(
  props: CustomizableGridItemProps,
) {
  const {
    item,
    selected,
    isRTL,
    cellWidth,
    canMove,
    contentBoxWidth,
    engineBounds,
  } = props;
  const measurement = useCustomizableGridItemMeasurement(props);
  const dragResponder = useCustomizableGridItemDrag({
    state: measurement.state,
    latestPropsRef: measurement.latestPropsRef,
    applyMeasurement: measurement.applyMeasurement,
  });
  const { visualModel, selectAccessibilityLabel } = useGridItemVisualModel({
    state: measurement.state,
    item,
    activeSpan: measurement.activeSpan,
    selected,
    canMove,
    isRTL,
    cellWidth,
    contentBoxWidth,
    engineBounds: engineBounds ?? null,
    nodeShapeAnalysis: measurement.nodeShapeAnalysis,
  });
  return {
    panHandlers: dragResponder.panHandlers,
    transform: measurement.state.dragOffset.getTranslateTransform(),
    visualModel,
    renderedChildren: measurement.renderedChildren,
    contentRef: measurement.state.contentRef,
    handleContainerLayout: measurement.handleContainerLayout,
    selectAccessibilityLabel,
    isDragging: measurement.state.isDragging,
  };
}
