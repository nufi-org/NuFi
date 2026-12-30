import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";
import type { HeroDragState } from "./heroDragTypes";

type GestureStartRef = HeroDragState["gestureStartRef"];
type BoxHeightRef = HeroDragState["heroBoxHeightRef"];

export interface DragNativeEvent {
  clientX?: number;
  clientY?: number;
  pageY?: number;
  pageX?: number;
  locationX?: number;
  locationY?: number;
}

export const readDragEvent = (event: GestureResponderEvent): DragNativeEvent =>
  event.nativeEvent as unknown as DragNativeEvent;

export const updateBoxHeight = (
  ref: BoxHeightRef,
  event: LayoutChangeEvent,
): void => {
  const height = event.nativeEvent.layout.height;
  if (height > 0) ref.current = height;
};

export const shouldMoveResponder = ({
  event,
  isWeb,
  isOverflowActive,
  gestureStartRef,
}: {
  event: GestureResponderEvent;
  isWeb: boolean;
  isOverflowActive: boolean;
  gestureStartRef: GestureStartRef;
}): boolean => {
  if (isOverflowActive) return false;
  if (isWeb) return true;
  const { pageX, pageY } = event.nativeEvent;
  if (!gestureStartRef.current) {
    gestureStartRef.current = { x: pageX, y: pageY };
    return false;
  }
  const dy = Math.abs(pageY - gestureStartRef.current.y);
  const dx = Math.abs(pageX - gestureStartRef.current.x);
  return dy > dx && dy > 4;
};

export const applyGrant = ({
  gestureStartRef,
  isWeb,
  setIsDraggingHero,
  setIsWebDragging,
  handleWebDragClientY,
  handleNativeDragEvent,
  nativeEvent,
}: {
  gestureStartRef: GestureStartRef;
  isWeb: boolean;
  setIsDraggingHero: HeroDragState["setIsDraggingHero"];
  setIsWebDragging: HeroDragState["setIsWebDragging"];
  handleWebDragClientY: HeroDragState["handleWebDragClientY"];
  handleNativeDragEvent: HeroDragState["handleNativeDragEvent"];
  nativeEvent: DragNativeEvent;
}): void => {
  gestureStartRef.current = {
    x: nativeEvent.pageX ?? 0,
    y: nativeEvent.pageY ?? 0,
  };
  setIsDraggingHero(true);
  if (isWeb) {
    setIsWebDragging(true);
    handleWebDragClientY(nativeEvent.clientY ?? nativeEvent.pageY ?? 0);
    return;
  }
  handleNativeDragEvent(nativeEvent.locationY ?? 0);
};

export const applyMove = ({
  nativeEvent,
  isWeb,
  isWebDragging,
  handleWebDragClientY,
  handleNativeDragEvent,
}: {
  nativeEvent: DragNativeEvent;
  isWeb: boolean;
  isWebDragging: boolean;
  handleWebDragClientY: HeroDragState["handleWebDragClientY"];
  handleNativeDragEvent: HeroDragState["handleNativeDragEvent"];
}): void => {
  if (isWeb) {
    if (!isWebDragging) return;
    handleWebDragClientY(nativeEvent.clientY ?? nativeEvent.pageY ?? 0);
    return;
  }
  handleNativeDragEvent(nativeEvent.locationY ?? 0);
};
