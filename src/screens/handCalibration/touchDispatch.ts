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

export const applyCardTouchDispatch = (
  current: CardTouchSessionState,
  event: NormalizedGestureEvent,
  dimensions: CardTouchSurfaceDimensions,
): CardTouchSessionState => {
  switch (event.type) {
    case "zoom":
      return current;
    case "start":
      return handleCardPointerDown(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dimensions,
        nowMs: event.nowMs,
        coalescedCount: event.coalescedCount,
      });
    case "move":
      if (current.activePointerId === null) return current;
      return handleCardPointerMove(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dimensions,
        nowMs: event.nowMs,
        coalescedCount: event.coalescedCount,
      });
    case "end":
      return handleCardPointerUp(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dimensions,
        nowMs: event.nowMs,
      });
    case "cancel":
      if (event.reason === "pointer_leave" && current.activePointerId === null) {
        return current;
      }
      return handleCardPointerCancel(current, event.reason, event.nowMs);
  }
};
