import { useWindowDimensions } from "react-native";
import { useScreenScrollBy } from "@/src/components/ScreenView";
import type { CustomizableGridItemProps } from "./gridItemControllerTypes";
import {
  useGridItemMotionState,
  useGridItemPositionSync,
  useGridItemPropsSnapshot,
} from "./useGridItemMotionHooks";
import {
  useGridItemContainerLayout,
  useGridItemMeasurementController,
  useGridItemMeasurementEffects,
  useGridItemRenderedChildren,
} from "./useGridItemMeasurementHooks";

export function useCustomizableGridItemMeasurement(
  props: CustomizableGridItemProps,
) {
  const {
    item,
    editMode,
    isRTL,
    cellWidth,
    rowHeight,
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
  return {
    state,
    activeSpan,
    nodeShapeAnalysis,
    latestPropsRef,
    applyMeasurement,
    handleContainerLayout,
    renderedChildren,
  };
}
