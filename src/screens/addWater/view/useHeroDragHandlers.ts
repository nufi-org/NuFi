import { useCallback } from "react";
import type { GestureResponderEvent } from "react-native";
import type { HeroDragState } from "./heroDragTypes";
import {
  applyGrant,
  applyMove,
  readDragEvent,
} from "./heroDragResponseHelpers";

export function useHeroDragHandlers({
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
    isWebDragging,
    setIsDraggingHero,
    setIsWebDragging,
    handleNativeDragEvent,
    handleWebDragClientY,
  } = drag;
  const onResponderGrant = useCallback(
    (event: GestureResponderEvent) =>
      applyGrant({
        gestureStartRef,
        isWeb,
        setIsDraggingHero,
        setIsWebDragging,
        handleWebDragClientY,
        handleNativeDragEvent,
        nativeEvent: readDragEvent(event),
      }),
    [
      gestureStartRef,
      handleNativeDragEvent,
      handleWebDragClientY,
      isWeb,
      setIsDraggingHero,
      setIsWebDragging,
    ],
  );
  const onResponderMove = useCallback(
    (event: GestureResponderEvent) =>
      applyMove({
        nativeEvent: readDragEvent(event),
        isWeb,
        isWebDragging,
        handleWebDragClientY,
        handleNativeDragEvent,
      }),
    [handleNativeDragEvent, handleWebDragClientY, isWeb, isWebDragging],
  );
  const stopDragging = useCallback(() => {
    gestureStartRef.current = null;
    setIsDraggingHero(false);
    if (isWeb) setIsWebDragging(false);
  }, [gestureStartRef, isWeb, setIsDraggingHero, setIsWebDragging]);
  const onResponderRelease = useCallback(() => {
    stopDragging();
    triggerBounce();
  }, [stopDragging, triggerBounce]);
  return { onResponderGrant, onResponderMove, onResponderRelease, stopDragging };
}
