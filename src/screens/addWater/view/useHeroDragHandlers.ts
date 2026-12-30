import { useCallback } from "react";
import type { GestureResponderEvent } from "react-native";
import type { HeroDragState } from "./heroDragTypes";
import {
  applyGrant,
  applyMove,
  readDragEvent,
} from "./heroDragResponseHelpers";

function useHeroDragGrantHandlers({
  drag,
  isWeb,
}: {
  drag: HeroDragState;
  isWeb: boolean;
}) {
  const {
    gestureStartRef,
    isWebDragging,
    setIsDraggingHero,
    setIsWebDragging,
    handleNativeDragEvent,
    handleWebDragClientY,
    beginCupGesture,
    updateCupGesture,
  } = drag;
  const onResponderGrant = useCallback(
    (event: GestureResponderEvent) => {
      const nativeEvent = readDragEvent(event);
      beginCupGesture(nativeEvent);
      applyGrant({
        gestureStartRef,
        isWeb,
        setIsDraggingHero,
        setIsWebDragging,
        handleWebDragClientY,
        handleNativeDragEvent,
        nativeEvent,
      });
    },
    [
      beginCupGesture,
      gestureStartRef,
      handleNativeDragEvent,
      handleWebDragClientY,
      isWeb,
      setIsDraggingHero,
      setIsWebDragging,
    ],
  );
  const onResponderMove = useCallback(
    (event: GestureResponderEvent) => {
      const nativeEvent = readDragEvent(event);
      updateCupGesture(nativeEvent);
      applyMove({
        nativeEvent,
        isWeb,
        isWebDragging,
        handleWebDragClientY,
        handleNativeDragEvent,
      });
    },
    [
      handleNativeDragEvent,
      handleWebDragClientY,
      isWeb,
      isWebDragging,
      updateCupGesture,
    ],
  );
  return { onResponderGrant, onResponderMove };
}

function useHeroDragStopHandlers({
  drag,
  isWeb,
  triggerBounce,
}: {
  drag: HeroDragState;
  isWeb: boolean;
  triggerBounce: () => void;
}) {
  const {
    gestureStartRef,
    setIsDraggingHero,
    setIsWebDragging,
    endCupGesture,
    cancelCupGesture,
  } = drag;
  const stopDragging = useCallback(() => {
    gestureStartRef.current = null;
    setIsDraggingHero(false);
    if (isWeb) setIsWebDragging(false);
  }, [gestureStartRef, isWeb, setIsDraggingHero, setIsWebDragging]);
  const onResponderRelease = useCallback(
    (event?: GestureResponderEvent) => {
      const nativeEvent = event ? readDragEvent(event) : null;
      endCupGesture(nativeEvent);
      stopDragging();
      triggerBounce();
    },
    [endCupGesture, stopDragging, triggerBounce],
  );
  const onResponderTerminate = useCallback(() => {
    cancelCupGesture();
    stopDragging();
  }, [cancelCupGesture, stopDragging]);
  return {
    onResponderRelease,
    onResponderTerminate,
    onResponderEnd: onResponderTerminate,
    stopDragging,
  };
}

export function useHeroDragHandlers({
  drag,
  isWeb,
  triggerBounce,
}: {
  drag: HeroDragState;
  isWeb: boolean;
  triggerBounce: () => void;
}) {
  const grantHandlers = useHeroDragGrantHandlers({ drag, isWeb });
  const stopHandlers = useHeroDragStopHandlers({ drag, isWeb, triggerBounce });
  return { ...grantHandlers, ...stopHandlers };
}
