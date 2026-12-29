import { useCallback } from "react";
import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";
import type { HeroDragState } from "./heroDragTypes";
import {
  shouldMoveResponder,
  updateBoxHeight,
} from "./heroDragResponseHelpers";

export function useHeroDragGuards({
  drag,
  isWeb,
  isOverflowActive,
}: {
  drag: HeroDragState;
  isWeb: boolean;
  isOverflowActive: boolean;
}) {
  const { heroBoxHeightRef, gestureStartRef } = drag;
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => updateBoxHeight(heroBoxHeightRef, event),
    [heroBoxHeightRef],
  );
  const onStartShouldSetResponder = useCallback(
    () => !isOverflowActive,
    [isOverflowActive],
  );
  const onMoveShouldSetResponder = useCallback(
    (event: GestureResponderEvent) =>
      shouldMoveResponder({ event, isWeb, isOverflowActive, gestureStartRef }),
    [gestureStartRef, isOverflowActive, isWeb],
  );
  return { onLayout, onStartShouldSetResponder, onMoveShouldSetResponder };
}
