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

interface ChannelCoords {
  xPx: number;
  yPx: number;
  pageY: number;
  pointerId: number;
  touchCount: number;
  pinchDistancePx: number | null;
}

const resolveAxisCoordinate = (
  rect: { left: number; top: number } | undefined,
  clientValue: number | undefined,
  edge: "left" | "top",
  fallback: number,
): number => {
  if (!rect) return fallback;
  if (typeof clientValue !== "number") return fallback;
  return clientValue - rect[edge];
};

const resolvePageY = (
  clientY: number | undefined,
  nativePageY: number | undefined,
  yPx: number,
): number => clientY ?? nativePageY ?? yPx;

const readPointerCoords = (e: RawGestureEvent): ChannelCoords => {
  const rect = e.currentTarget?.getBoundingClientRect?.();
  const xPx = resolveAxisCoordinate(
    rect,
    e.clientX,
    "left",
    e.nativeEvent?.locationX ?? 0,
  );
  const yPx = resolveAxisCoordinate(
    rect,
    e.clientY,
    "top",
    e.nativeEvent?.locationY ?? 0,
  );
  return {
    xPx,
    yPx,
    pageY: resolvePageY(e.clientY, e.nativeEvent?.pageY, yPx),
    pointerId: typeof e.pointerId === "number" ? e.pointerId : 1,
    touchCount: 1,
    pinchDistancePx: null,
  };
};

const readResponderCoords = (e: RawGestureEvent): ChannelCoords => {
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

interface ChannelHandlerSet {
  start: (e: RawGestureEvent) => void;
  move: (e: RawGestureEvent) => void;
  end: (e: RawGestureEvent) => void;
  cancel: (
    e: RawGestureEvent | undefined,
    reason: "pointer_cancel" | "pointer_leave",
    requireExactMatch: boolean,
  ) => void;
}

const createChannelHandlerSet = ({
  guard,
  getSink,
  channel,
  readCoords,
  getCoalescedCount,
  onClaimedStart,
  onActiveEnd,
}: {
  guard: ChannelLockGuard;
  getSink: () => PointerResponderSink;
  channel: "pointer" | "responder";
  readCoords: (e: RawGestureEvent) => ChannelCoords;
  getCoalescedCount: (e: RawGestureEvent) => number;
  onClaimedStart?: (e: RawGestureEvent, coords: ChannelCoords) => void;
  onActiveEnd?: (e: RawGestureEvent, coords: ChannelCoords) => void;
}): ChannelHandlerSet => {
  const emit = (event: NormalizedGestureEvent) => getSink().onEvent(event);

  return {
    start: (e) => {
      const nowMs = Date.now();
      const coords = readCoords(e);
      if (!guard.claim(channel, coords.pointerId, nowMs, e)) return;
      onClaimedStart?.(e, coords);
      emit({
        type: "start",
        channel,
        ...coords,
        coalescedCount: getCoalescedCount(e),
        nowMs,
      });
    },
    move: (e) => {
      const coords = readCoords(e);
      if (!guard.canHandleActive(channel, coords.pointerId, e)) return;
      emit({
        type: "move",
        channel,
        ...coords,
        coalescedCount: getCoalescedCount(e),
        nowMs: Date.now(),
      });
    },
    end: (e) => {
      const coords = readCoords(e);
      if (!guard.canHandleActive(channel, coords.pointerId, e)) return;
      guard.clear();
      onActiveEnd?.(e, coords);
      emit({
        type: "end",
        channel,
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        nowMs: Date.now(),
      });
    },
    cancel: (e, reason, requireExactMatch) => {
      if (!guard.tryCancel(channel, requireExactMatch, e)) return;
      emit({
        type: "cancel",
        channel,
        reason,
        nowMs: Date.now(),
      });
    },
  };
};

const isUsableWheelDelta = (deltaX: number, deltaY: number): boolean => {
  if (!Number.isFinite(deltaY)) return false;
  if (deltaY === 0) return false;
  return Math.abs(deltaX) <= Math.abs(deltaY);
};

const buildGestureHandlers = (
  guard: ChannelLockGuard,
  getSink: () => PointerResponderSink,
) => {
  const pointer = createChannelHandlerSet({
    guard,
    getSink,
    channel: "pointer",
    readCoords: readPointerCoords,
    getCoalescedCount: (e) => extractCoalescedSampleCount(e.nativeEvent ?? e),
    onClaimedStart: (e, coords) => {
      e.currentTarget?.setPointerCapture?.(coords.pointerId);
    },
    onActiveEnd: (e, coords) => {
      e.currentTarget?.releasePointerCapture?.(coords.pointerId);
    },
  });
  const responder = createChannelHandlerSet({
    guard,
    getSink,
    channel: "responder",
    readCoords: readResponderCoords,
    getCoalescedCount: () => 1,
  });
  const pointerHandlers = {
    onPointerDown: (e: RawGestureEvent) => {
      if (e.button !== undefined && e.button !== 0) return;
      pointer.start(e);
    },
    onPointerMove: pointer.move,
    onPointerUp: pointer.end,
    onPointerCancel: (e?: RawGestureEvent) =>
      pointer.cancel(e, "pointer_cancel", false),
    onPointerLeave: (e?: RawGestureEvent) =>
      pointer.cancel(e, "pointer_leave", true),
    onWheel: (e: RawGestureEvent) => {
      if (guard.getActiveChannel() !== null) return;
      const dx = e.deltaX ?? 0;
      const dy = e.deltaY ?? 0;
      if (!isUsableWheelDelta(dx, dy)) return;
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
  };
  const responderHandlers = {
    onStartShouldSetResponder: (e: RawGestureEvent) =>
      guard.getActiveChannel() !== "pointer" &&
      (getSink().shouldSetResponder ? getSink().shouldSetResponder!(e) : true),
    onMoveShouldSetResponder: (e: RawGestureEvent) =>
      guard.getActiveChannel() !== "pointer" &&
      (getSink().shouldMoveResponder ? getSink().shouldMoveResponder!(e) : false),
    onResponderGrant: responder.start,
    onResponderMove: responder.move,
    onResponderRelease: responder.end,
    onResponderTerminate: (e?: RawGestureEvent) =>
      responder.cancel(e, "pointer_cancel", false),
  };
  return { ...pointerHandlers, ...responderHandlers };
};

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
  const handlers: PointerResponderHandlers = buildGestureHandlers(
    guard,
    getSink,
  );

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

const applyMoveResizeEvent = ({
  event,
  acc,
  currentValue,
  dragDivisor,
  onApplyValue,
}: {
  event: Extract<NormalizedGestureEvent, { type: "move" }>;
  acc: ResizeGestureAccumulator;
  currentValue: number;
  dragDivisor: number;
  onApplyValue: (nextValue: number) => void;
}) => {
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

type ResizeEventParams = {
  event: NormalizedGestureEvent;
  acc: ResizeGestureAccumulator;
  currentValue: number;
  dragDivisor: number;
  wheelStep: number;
  onStart?: () => void;
  onApplyValue: (nextValue: number) => void;
  onEnd?: () => void;
};

const applyWheelZoomResizeEvent = (
  params: ResizeEventParams & {
    event: Extract<NormalizedGestureEvent, { type: "zoom" }>;
  },
) => {
  params.onStart?.();
  const delta = params.event.deltaY < 0 ? params.wheelStep : -params.wheelStep;
  params.onApplyValue(params.currentValue + delta);
  params.onEnd?.();
};

const applyStartResizeEvent = (params: ResizeEventParams) => {
  params.onStart?.();
  const { event, acc, currentValue } = params;
  if (event.type !== "start") return;
  if (event.pinchDistancePx !== null) {
    beginPinchAnchor(acc, event.pinchDistancePx, currentValue);
    return;
  }
  acc.pinchStartDistPx = null;
  acc.dragStartY = event.pageY;
  acc.dragStartVal = currentValue;
};

const finalizeResizeEvent = (params: ResizeEventParams) => {
  const { event, acc } = params;
  const hadActiveDrag =
    acc.dragStartY !== null ||
    acc.pinchStartDistPx !== null ||
    event.channel === "responder";
  acc.pinchStartDistPx = null;
  acc.dragStartY = null;
  if (hadActiveDrag) {
    params.onEnd?.();
  }
};

export const applyNormalizedResizeEvent = (params: ResizeEventParams): void => {
  const { event } = params;
  if (event.type === "zoom") {
    applyWheelZoomResizeEvent({ ...params, event });
    return;
  }
  if (event.type === "start") {
    applyStartResizeEvent(params);
    return;
  }
  if (event.type === "move") {
    applyMoveResizeEvent({
      event,
      acc: params.acc,
      currentValue: params.currentValue,
      dragDivisor: params.dragDivisor,
      onApplyValue: params.onApplyValue,
    });
    return;
  }
  finalizeResizeEvent(params);
};
