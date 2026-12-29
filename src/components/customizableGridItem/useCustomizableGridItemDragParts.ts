import { useEffect } from "react";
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
import type {
  useCustomizableGridItemMeasurement,
} from "./useCustomizableGridItemMeasurementParts";

export function useCustomizableGridItemDrag(params: {
  state: ReturnType<typeof useCustomizableGridItemMeasurement>["state"];
  latestPropsRef: ReturnType<
    typeof useCustomizableGridItemMeasurement
  >["latestPropsRef"];
  applyMeasurement: ReturnType<
    typeof useCustomizableGridItemMeasurement
  >["applyMeasurement"];
}) {
  const { state, latestPropsRef, applyMeasurement } = params;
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
  return useGridItemDragResponderRegistration({
    handleGrant,
    handleShouldMove,
    handleMove,
    handleRelease,
    resetDrag,
  });
}
