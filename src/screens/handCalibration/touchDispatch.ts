import type { CardTouchSessionState } from "@/src/utils/handCalibration";
import {
  handleCardPointerCancel,
  handleCardPointerDown,
  handleCardPointerMove,
  handleCardPointerUp,
} from "@/src/utils/handCalibration";
import type { NormalizedGestureEvent } from "./cardCalibrationGestures";

export interface CardTouchSurfaceDimensions {
  surfaceWidthPx: number;
  surfaceHeightPx: number;
}

function applyMove(
  current: CardTouchSessionState,
  event: Extract<NormalizedGestureEvent, { type: "move" }>,
  dimensions: CardTouchSurfaceDimensions,
): CardTouchSessionState {
  if (current.activePointerId === null) return current;
  return handleCardPointerMove(current, {
    pointerId: event.pointerId,
    xPx: event.xPx,
    yPx: event.yPx,
    ...dimensions,
    nowMs: event.nowMs,
    coalescedCount: event.coalescedCount,
  });
}

function applyCancel(
  current: CardTouchSessionState,
  event: Extract<NormalizedGestureEvent, { type: "cancel" }>,
): CardTouchSessionState {
  if (event.reason === "pointer_leave" && current.activePointerId === null) {
    return current;
  }
  return handleCardPointerCancel(current, event.reason, event.nowMs);
}

export const applyCardTouchDispatch = (
  current: CardTouchSessionState,
  event: NormalizedGestureEvent,
  dimensions: CardTouchSurfaceDimensions,
): CardTouchSessionState => {
  if (event.type === "zoom") return current;
  if (event.type === "start") {
    return handleCardPointerDown(current, {
      pointerId: event.pointerId,
      xPx: event.xPx,
      yPx: event.yPx,
      ...dimensions,
      nowMs: event.nowMs,
      coalescedCount: event.coalescedCount,
    });
  }
  if (event.type === "move") return applyMove(current, event, dimensions);
  if (event.type === "end") {
    return handleCardPointerUp(current, {
      pointerId: event.pointerId,
      xPx: event.xPx,
      yPx: event.yPx,
      ...dimensions,
      nowMs: event.nowMs,
    });
  }
  return applyCancel(current, event);
};