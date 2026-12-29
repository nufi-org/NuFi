import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";
import {
  applyGrant,
  applyMove,
  readDragEvent,
  shouldMoveResponder,
  updateBoxHeight,
} from "./heroDragResponseHelpers";

const event = (nativeEvent: Record<string, unknown>) =>
  ({ nativeEvent }) as unknown as GestureResponderEvent;

describe("heroDragResponseHelpers", () => {
  it("reads drag events and updates positive box heights", () => {
    const dragEvent = event({ pageX: 1, pageY: 2, clientY: 3, locationY: 4 });
    expect(readDragEvent(dragEvent)).toEqual({
      pageX: 1,
      pageY: 2,
      clientY: 3,
      locationY: 4,
    });

    const ref = { current: 100 };
    updateBoxHeight(ref, {
      nativeEvent: { layout: { height: 0, width: 0, x: 0, y: 0 } },
    } as LayoutChangeEvent);
    expect(ref.current).toBe(100);
    updateBoxHeight(ref, {
      nativeEvent: { layout: { height: 180, width: 0, x: 0, y: 0 } },
    } as LayoutChangeEvent);
    expect(ref.current).toBe(180);
  });

  it("decides when the responder should move for native and web gestures", () => {
    const gestureStartRef = { current: null as { x: number; y: number } | null };
    expect(
      shouldMoveResponder({
        event: event({ pageX: 10, pageY: 20 }),
        isWeb: false,
        isOverflowActive: true,
        gestureStartRef,
      }),
    ).toBe(false);
    expect(
      shouldMoveResponder({
        event: event({ pageX: 10, pageY: 20 }),
        isWeb: true,
        isOverflowActive: false,
        gestureStartRef,
      }),
    ).toBe(true);

    expect(
      shouldMoveResponder({
        event: event({ pageX: 10, pageY: 20 }),
        isWeb: false,
        isOverflowActive: false,
        gestureStartRef,
      }),
    ).toBe(false);
    expect(gestureStartRef.current).toEqual({ x: 10, y: 20 });

    expect(
      shouldMoveResponder({
        event: event({ pageX: 11, pageY: 23 }),
        isWeb: false,
        isOverflowActive: false,
        gestureStartRef,
      }),
    ).toBe(false);
    expect(
      shouldMoveResponder({
        event: event({ pageX: 20, pageY: 45 }),
        isWeb: false,
        isOverflowActive: false,
        gestureStartRef,
      }),
    ).toBe(true);
    expect(
      shouldMoveResponder({
        event: event({ pageX: 40, pageY: 30 }),
        isWeb: false,
        isOverflowActive: false,
        gestureStartRef,
      }),
    ).toBe(false);
  });

  it("applies grant state for web and native drags", () => {
    const gestureStartRef = { current: null as { x: number; y: number } | null };
    const setIsDraggingHero = jest.fn();
    const setIsWebDragging = jest.fn();
    const handleWebDragClientY = jest.fn();
    const handleNativeDragEvent = jest.fn();

    applyGrant({
      gestureStartRef,
      isWeb: true,
      setIsDraggingHero,
      setIsWebDragging,
      handleWebDragClientY,
      handleNativeDragEvent,
      nativeEvent: { pageX: 12, pageY: 34, clientY: 56 },
    });
    expect(gestureStartRef.current).toEqual({ x: 12, y: 34 });
    expect(setIsDraggingHero).toHaveBeenCalledWith(true);
    expect(setIsWebDragging).toHaveBeenCalledWith(true);
    expect(handleWebDragClientY).toHaveBeenCalledWith(56);
    expect(handleNativeDragEvent).not.toHaveBeenCalled();

    handleWebDragClientY.mockClear();
    applyGrant({
      gestureStartRef,
      isWeb: true,
      setIsDraggingHero,
      setIsWebDragging,
      handleWebDragClientY,
      handleNativeDragEvent,
      nativeEvent: { pageY: 90 },
    });
    expect(handleWebDragClientY).toHaveBeenLastCalledWith(90);
    applyGrant({
      gestureStartRef,
      isWeb: true,
      setIsDraggingHero,
      setIsWebDragging,
      handleWebDragClientY,
      handleNativeDragEvent,
      nativeEvent: {},
    });
    expect(handleWebDragClientY).toHaveBeenLastCalledWith(0);
    expect(gestureStartRef.current).toEqual({ x: 0, y: 0 });

    applyGrant({
      gestureStartRef,
      isWeb: false,
      setIsDraggingHero,
      setIsWebDragging,
      handleWebDragClientY,
      handleNativeDragEvent,
      nativeEvent: { locationY: 77 },
    });
    expect(setIsWebDragging).toHaveBeenCalledTimes(3);
    expect(handleNativeDragEvent).toHaveBeenCalledWith(77);
    applyGrant({
      gestureStartRef,
      isWeb: false,
      setIsDraggingHero,
      setIsWebDragging,
      handleWebDragClientY,
      handleNativeDragEvent,
      nativeEvent: {},
    });
    expect(handleNativeDragEvent).toHaveBeenLastCalledWith(0);
  });

  it("applies moves only when the drag is active on each platform", () => {
    const handleWebDragClientY = jest.fn();
    const handleNativeDragEvent = jest.fn();

    applyMove({
      nativeEvent: { clientY: 10 },
      isWeb: true,
      isWebDragging: false,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleWebDragClientY).not.toHaveBeenCalled();
    expect(handleNativeDragEvent).not.toHaveBeenCalled();

    applyMove({
      nativeEvent: { clientY: 10 },
      isWeb: true,
      isWebDragging: true,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleWebDragClientY).toHaveBeenCalledWith(10);
    applyMove({
      nativeEvent: { pageY: 20 },
      isWeb: true,
      isWebDragging: true,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleWebDragClientY).toHaveBeenLastCalledWith(20);
    applyMove({
      nativeEvent: {},
      isWeb: true,
      isWebDragging: true,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleWebDragClientY).toHaveBeenLastCalledWith(0);

    applyMove({
      nativeEvent: { locationY: 30 },
      isWeb: false,
      isWebDragging: false,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleNativeDragEvent).toHaveBeenCalledWith(30);
    applyMove({
      nativeEvent: {},
      isWeb: false,
      isWebDragging: false,
      handleWebDragClientY,
      handleNativeDragEvent,
    });
    expect(handleNativeDragEvent).toHaveBeenLastCalledWith(0);
  });
});
