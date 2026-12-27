import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { extractCoalescedSampleCount } from "@/src/utils/handCalibration";

export type GestureChannel = "pointer" | "responder" | "wheel";
export type ActiveGestureChannel = "pointer" | "responder" | null;

export interface CardStageControllerParams {
  session: HandCalibrationSession;
  splitMode: boolean;
  canUndo: boolean;
  onSelectMethod: (
    method: "card_template" | "card_touch" | "device" | "non_standard_card",
  ) => void;
  onTogglePivotLock: () => void;
  onRotate90: () => void;
  onTuneCardMm: (deltaMm: number, aspectLock: boolean) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onSwitchToTemplate: () => void;
  onApplyTouchCalibration: (
    pxPerMmX: number,
    pxPerMmY: number,
    edgeBowFlag: boolean,
  ) => void;
  onUndo: () => void;
}

export const CARD_METHOD_OPTIONS: readonly (
  | "card_template"
  | "card_touch"
  | "device"
  | "non_standard_card"
)[] = ["card_template", "card_touch", "device", "non_standard_card"];

export interface RawGestureEvent {
  button?: number;
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  deltaX?: number;
  deltaY?: number;
  preventDefault?: () => void;
  currentTarget?: {
    getBoundingClientRect?: () => { left: number; top: number };
    setPointerCapture?: (id: number) => void;
    releasePointerCapture?: (id: number) => void;
  };
  nativeEvent?: {
    identifier?: number;
    locationX?: number;
    locationY?: number;
    pageX?: number;
    pageY?: number;
    touches?: readonly { pageX: number; pageY: number }[];
    getCoalescedEvents?: () => unknown[];
  };
}

export type NormalizedGestureEvent =
  | {
      type: "start";
      channel: "pointer" | "responder";
      pointerId: number;
      xPx: number;
      yPx: number;
      pageY: number;
      touchCount: number;
      pinchDistancePx: number | null;
      coalescedCount: number;
      nowMs: number;
    }
  | {
      type: "move";
      channel: "pointer" | "responder";
      pointerId: number;
      xPx: number;
      yPx: number;
      pageY: number;
      touchCount: number;
      pinchDistancePx: number | null;
      coalescedCount: number;
      nowMs: number;
    }
  | {
      type: "end";
      channel: "pointer" | "responder";
      pointerId: number;
      xPx: number;
      yPx: number;
      pageY: number;
      nowMs: number;
    }
  | {
      type: "cancel";
      channel: "pointer" | "responder";
      reason: "pointer_cancel" | "pointer_leave";
      nowMs: number;
    }
  | {
      type: "zoom";
      channel: "wheel";
      deltaX: number;
      deltaY: number;
      nowMs: number;
      preventDefault?: () => void;
    };

export interface PointerResponderSink {
  shouldSetResponder?: (e: RawGestureEvent) => boolean;
  shouldMoveResponder?: (e: RawGestureEvent) => boolean;
  onEvent: (event: NormalizedGestureEvent) => void;
}

export interface PointerResponderHandlers {
  onPointerDown: (e: RawGestureEvent) => void;
  onPointerMove: (e: RawGestureEvent) => void;
  onPointerUp: (e: RawGestureEvent) => void;
  onPointerCancel: (e?: RawGestureEvent) => void;
  onPointerLeave: (e?: RawGestureEvent) => void;
  onWheel: (e: RawGestureEvent) => void;
  onStartShouldSetResponder: (e: RawGestureEvent) => boolean;
  onMoveShouldSetResponder: (e: RawGestureEvent) => boolean;
  onResponderGrant: (e: RawGestureEvent) => void;
  onResponderMove: (e: RawGestureEvent) => void;
  onResponderRelease: (e: RawGestureEvent) => void;
  onResponderTerminate: (e?: RawGestureEvent) => void;
}

export interface PointerResponderAdapter {
  updateSink: (sink: PointerResponderSink) => void;
  handlers: PointerResponderHandlers;
  getSurfaceProps: (isWeb: boolean) => Record<string, unknown>;
  getActiveChannel: () => ActiveGestureChannel;
  resetLock: () => void;
}

const computePinchDistance = (
  touches?: readonly { pageX: number; pageY: number }[],
): number | null => {
  if (!touches || touches.length < 2) return null;
  return Math.hypot(
    touches[0].pageX - touches[1].pageX,
    touches[0].pageY - touches[1].pageY,
  );
};

const readPointerCoords = (
  e: RawGestureEvent,
): { xPx: number; yPx: number; pageY: number; pointerId: number } => {
  const rect = e.currentTarget?.getBoundingClientRect?.();
  const clientX = e.clientX;
  const clientY = e.clientY;
  const xPx =
    rect && typeof clientX === "number"
      ? clientX - rect.left
      : (e.nativeEvent?.locationX ?? 0);
  const yPx =
    rect && typeof clientY === "number"
      ? clientY - rect.top
      : (e.nativeEvent?.locationY ?? 0);
  const pageY = clientY ?? e.nativeEvent?.pageY ?? yPx;
  const pointerId = typeof e.pointerId === "number" ? e.pointerId : 1;
  return { xPx, yPx, pageY, pointerId };
};

const readResponderCoords = (
  e: RawGestureEvent,
): {
  xPx: number;
  yPx: number;
  pageY: number;
  pointerId: number;
  touchCount: number;
  pinchDistancePx: number | null;
} => {
  const native = e.nativeEvent ?? {};
  const touches = native.touches;
  const xPx = native.locationX ?? 0;
  const yPx = native.locationY ?? 0;
  return {
    xPx,
    yPx,
    pageY: native.pageY ?? yPx,
    pointerId: Number(native.identifier ?? 1),
    touchCount: touches?.length ?? 1,
    pinchDistancePx: computePinchDistance(touches),
  };
};

interface ChannelLockGuard {
  getActiveChannel: () => ActiveGestureChannel;
  claim: (
    channel: "pointer" | "responder",
    pointerId: number,
    nowMs: number,
    rawEvent?: object,
  ) => boolean;
  canHandleActive: (
    channel: "pointer" | "responder",
    pointerId: number,
    rawEvent?: object,
  ) => boolean;
  tryCancel: (
    expectedChannel: "pointer" | "responder",
    requireExactMatch: boolean,
    rawEvent?: object,
  ) => boolean;
  tryMarkSeen: (rawEvent: object) => boolean;
  clear: () => void;
}

const createChannelLockGuard = (): ChannelLockGuard => {
  let activeChannel: ActiveGestureChannel = null;
  let activePointerId: number | null = null;
  const seenEvents = new WeakSet<object>();

  const clear = () => {
    activeChannel = null;
    activePointerId = null;
  };

  return {
    getActiveChannel: () => activeChannel,
    claim: (channel, pointerId, _nowMs, rawEvent) => {
      if (rawEvent && seenEvents.has(rawEvent)) return false;
      if (activeChannel !== null && activeChannel !== channel) return false;
      if (rawEvent) seenEvents.add(rawEvent);
      activeChannel = channel;
      activePointerId = pointerId;
      return true;
    },
    canHandleActive: (channel, pointerId, rawEvent) => {
      if (rawEvent && seenEvents.has(rawEvent)) return false;
      if (activeChannel !== channel) return false;
      if (activePointerId !== null && activePointerId !== pointerId) return false;
      if (rawEvent) seenEvents.add(rawEvent);
      return true;
    },
    tryCancel: (expectedChannel, requireExactMatch, rawEvent) => {
      const blocked = requireExactMatch
        ? activeChannel !== expectedChannel
        : activeChannel !== null && activeChannel !== expectedChannel;
      if (blocked) return false;
      if (rawEvent && seenEvents.has(rawEvent)) return false;
      if (rawEvent) seenEvents.add(rawEvent);
      clear();
      return true;
    },
    tryMarkSeen: (rawEvent) => {
      if (seenEvents.has(rawEvent)) return false;
      seenEvents.add(rawEvent);
      return true;
    },
    clear,
  };
};

const buildPointerHandlers = (
  guard: ChannelLockGuard,
  getSink: () => PointerResponderSink,
) => ({
  onPointerDown: (e: RawGestureEvent) => {
    if (e.button !== undefined && e.button !== 0) return;
    const nowMs = Date.now();
    const coords = readPointerCoords(e);
    if (!guard.claim("pointer", coords.pointerId, nowMs, e)) return;
    e.currentTarget?.setPointerCapture?.(coords.pointerId);
    getSink().onEvent({
      type: "start",
      channel: "pointer",
      ...coords,
      touchCount: 1,
      pinchDistancePx: null,
      coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
      nowMs,
    });
  },
  onPointerMove: (e: RawGestureEvent) => {
    const coords = readPointerCoords(e);
    if (!guard.canHandleActive("pointer", coords.pointerId, e)) return;
    getSink().onEvent({
      type: "move",
      channel: "pointer",
      ...coords,
      touchCount: 1,
      pinchDistancePx: null,
      coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
      nowMs: Date.now(),
    });
  },
  onPointerUp: (e: RawGestureEvent) => {
    const coords = readPointerCoords(e);
    if (!guard.canHandleActive("pointer", coords.pointerId, e)) return;
    guard.clear();
    e.currentTarget?.releasePointerCapture?.(coords.pointerId);
    getSink().onEvent({
      type: "end",
      channel: "pointer",
      ...coords,
      nowMs: Date.now(),
    });
  },
  onPointerCancel: (e?: RawGestureEvent) => {
    if (!guard.tryCancel("pointer", false, e)) return;
    getSink().onEvent({
      type: "cancel",
      channel: "pointer",
      reason: "pointer_cancel",
      nowMs: Date.now(),
    });
  },
  onPointerLeave: (e?: RawGestureEvent) => {
    if (!guard.tryCancel("pointer", true, e)) return;
    getSink().onEvent({
      type: "cancel",
      channel: "pointer",
      reason: "pointer_leave",
      nowMs: Date.now(),
    });
  },
  onWheel: (e: RawGestureEvent) => {
    if (guard.getActiveChannel() !== null) return;
    const dx = e.deltaX ?? 0;
    const dy = e.deltaY ?? 0;
    if (!Number.isFinite(dy) || dy === 0 || Math.abs(dx) > Math.abs(dy)) return;
    if (!guard.tryMarkSeen(e)) return;
    e.preventDefault?.();
    getSink().onEvent({
      type: "zoom",
      channel: "wheel",
      deltaX: dx,
      deltaY: dy,
      nowMs: Date.now(),
      preventDefault: e.preventDefault,
    });
  },
});

const buildResponderHandlers = (
  guard: ChannelLockGuard,
  getSink: () => PointerResponderSink,
) => ({
  onStartShouldSetResponder: (e: RawGestureEvent) =>
    guard.getActiveChannel() !== "pointer" &&
    (getSink().shouldSetResponder ? getSink().shouldSetResponder!(e) : true),
  onMoveShouldSetResponder: (e: RawGestureEvent) =>
    guard.getActiveChannel() !== "pointer" &&
    (getSink().shouldMoveResponder ? getSink().shouldMoveResponder!(e) : false),
  onResponderGrant: (e: RawGestureEvent) => {
    const nowMs = Date.now();
    const coords = readResponderCoords(e);
    if (!guard.claim("responder", coords.pointerId, nowMs, e)) return;
    getSink().onEvent({
      type: "start",
      channel: "responder",
      ...coords,
      coalescedCount: 1,
      nowMs,
    });
  },
  onResponderMove: (e: RawGestureEvent) => {
    const coords = readResponderCoords(e);
    if (!guard.canHandleActive("responder", coords.pointerId, e)) return;
    getSink().onEvent({
      type: "move",
      channel: "responder",
      ...coords,
      coalescedCount: 1,
      nowMs: Date.now(),
    });
  },
  onResponderRelease: (e: RawGestureEvent) => {
    const coords = readResponderCoords(e);
    if (!guard.canHandleActive("responder", coords.pointerId, e)) return;
    guard.clear();
    getSink().onEvent({
      type: "end",
      channel: "responder",
      pointerId: coords.pointerId,
      xPx: coords.xPx,
      yPx: coords.yPx,
      pageY: coords.pageY,
      nowMs: Date.now(),
    });
  },
  onResponderTerminate: (e?: RawGestureEvent) => {
    if (!guard.tryCancel("responder", false, e)) return;
    getSink().onEvent({
      type: "cancel",
      channel: "responder",
      reason: "pointer_cancel",
      nowMs: Date.now(),
    });
  },
});

const selectSurfaceProps = (
  handlers: PointerResponderHandlers,
  isWeb: boolean,
): Record<string, unknown> =>
  isWeb
    ? {
        onPointerDown: handlers.onPointerDown,
        onPointerMove: handlers.onPointerMove,
        onPointerUp: handlers.onPointerUp,
        onPointerCancel: handlers.onPointerCancel,
        onPointerLeave: handlers.onPointerLeave,
        onWheel: handlers.onWheel,
        onResponderGrant: handlers.onResponderGrant,
        onResponderMove: handlers.onResponderMove,
        onResponderRelease: handlers.onResponderRelease,
        onResponderTerminate: handlers.onResponderTerminate,
      }
    : {
        onStartShouldSetResponder: handlers.onStartShouldSetResponder,
        onMoveShouldSetResponder: handlers.onMoveShouldSetResponder,
        onResponderGrant: handlers.onResponderGrant,
        onResponderMove: handlers.onResponderMove,
        onResponderRelease: handlers.onResponderRelease,
        onResponderTerminate: handlers.onResponderTerminate,
        onPointerDown: handlers.onPointerDown,
        onPointerMove: handlers.onPointerMove,
        onPointerUp: handlers.onPointerUp,
        onPointerCancel: handlers.onPointerCancel,
      };

/**
 * Single PointerResponderAdapter factory normalizing Web pointer, Native responder,
 * and mouse wheel events into a unified event stream with one-way channel locking
 * and parallel/duplicate event suppression. Never re-initializes active lock state
 * when sinks update across React renders.
 */
const DEFAULT_POINTER_RESPONDER_SINK: PointerResponderSink = {
  onEvent: () => undefined,
};

export const createPointerResponderAdapter = (
  initialSink: PointerResponderSink = DEFAULT_POINTER_RESPONDER_SINK,
): PointerResponderAdapter => {
  let sink = initialSink;
  const guard = createChannelLockGuard();
  const getSink = () => sink;
  const handlers: PointerResponderHandlers = {
    ...buildPointerHandlers(guard, getSink),
    ...buildResponderHandlers(guard, getSink),
  };

  return {
    updateSink: (nextSink) => {
      sink = nextSink;
    },
    handlers,
    getSurfaceProps: (isWeb) => selectSurfaceProps(handlers, isWeb),
    getActiveChannel: guard.getActiveChannel,
    resetLock: guard.clear,
  };
};

export interface ResizeGestureAccumulator {
  pinchStartDistPx: number | null;
  pinchStartVal: number;
  dragStartY: number | null;
  dragStartVal: number;
}

export const createResizeGestureAccumulator = (
  initialValue: number,
): ResizeGestureAccumulator => ({
  pinchStartDistPx: null,
  pinchStartVal: initialValue,
  dragStartY: null,
  dragStartVal: initialValue,
});

const beginPinchAnchor = (
  acc: ResizeGestureAccumulator,
  pinchDistancePx: number,
  currentValue: number,
) => {
  acc.pinchStartDistPx = pinchDistancePx;
  acc.pinchStartVal = currentValue;
  acc.dragStartY = null;
};

const applyMoveResizeEvent = (
  event: Extract<NormalizedGestureEvent, { type: "move" }>,
  acc: ResizeGestureAccumulator,
  currentValue: number,
  dragDivisor: number,
  onApplyValue: (nextValue: number) => void,
) => {
  if (event.pinchDistancePx !== null) {
    if (!acc.pinchStartDistPx) {
      beginPinchAnchor(acc, event.pinchDistancePx, currentValue);
      return;
    }
    const ratio = event.pinchDistancePx / Math.max(acc.pinchStartDistPx, 1);
    onApplyValue(acc.pinchStartVal * ratio);
    return;
  }
  if (acc.dragStartY !== null) {
    const deltaY = acc.dragStartY - event.pageY;
    onApplyValue(acc.dragStartVal + deltaY / dragDivisor);
  }
};

export const applyNormalizedResizeEvent = (params: {
  event: NormalizedGestureEvent;
  acc: ResizeGestureAccumulator;
  currentValue: number;
  dragDivisor: number;
  wheelStep: number;
  onStart?: () => void;
  onApplyValue: (nextValue: number) => void;
  onEnd?: () => void;
}): void => {
  const { event, acc, currentValue, onStart, onApplyValue, onEnd } = params;
  if (event.type === "zoom") {
    onStart?.();
    const delta = event.deltaY < 0 ? params.wheelStep : -params.wheelStep;
    onApplyValue(currentValue + delta);
    onEnd?.();
    return;
  }
  if (event.type === "start") {
    onStart?.();
    if (event.pinchDistancePx !== null) {
      beginPinchAnchor(acc, event.pinchDistancePx, currentValue);
    } else {
      acc.pinchStartDistPx = null;
      acc.dragStartY = event.pageY;
      acc.dragStartVal = currentValue;
    }
    return;
  }
  if (event.type === "move") {
    applyMoveResizeEvent(event, acc, currentValue, params.dragDivisor, onApplyValue);
    return;
  }
  const hadActiveDrag =
    acc.dragStartY !== null ||
    acc.pinchStartDistPx !== null ||
    event.channel === "responder";
  acc.pinchStartDistPx = null;
  acc.dragStartY = null;
  if (hadActiveDrag) {
    onEnd?.();
  }
};
