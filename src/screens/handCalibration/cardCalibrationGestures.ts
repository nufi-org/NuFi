import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  createCardTouchSession,
  estimatePxPerMmFromCardPoints,
  extractCoalescedSampleCount,
  handleCardPointerCancel,
  handleCardPointerDown,
  handleCardPointerMove,
  handleCardPointerUp,
  type CardTouchSessionState,
} from "@/src/utils/handCalibration";
import {
  buildCalibrationFrame,
  clampCardTargetWidthMm,
  type CalibrationFrame,
} from "./calibrationFrame";

export type GestureChannel = "pointer" | "responder" | "wheel";
export type ActiveGestureChannel = "pointer" | "responder" | null;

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

/**
 * Single PointerResponderAdapter factory normalizing Web pointer, Native responder,
 * and mouse wheel events into a unified event stream with one-way channel locking
 * and parallel/duplicate event suppression. Never re-initializes active lock state
 * when sinks update across React renders.
 */
export const createPointerResponderAdapter = (
  initialSink: PointerResponderSink = { onEvent: () => undefined },
): PointerResponderAdapter => {
  let sink = initialSink;
  let activeChannel: ActiveGestureChannel = null;
  let activePointerId: number | null = null;
  let lastDispatchSignature = "";
  const seenEvents = new WeakSet<object>();

  const claimChannel = (
    channel: "pointer" | "responder",
    pointerId: number,
    nowMs: number,
    rawEvent: object | undefined,
  ): boolean => {
    if (rawEvent && seenEvents.has(rawEvent)) return false;
    if (activeChannel !== null && activeChannel !== channel) {
      return false;
    }
    const sig = `${channel}:${pointerId}:${nowMs}`;
    if (activeChannel === null && lastDispatchSignature === `locked:${nowMs}`) {
      return false;
    }
    if (rawEvent) seenEvents.add(rawEvent);
    activeChannel = channel;
    activePointerId = pointerId;
    lastDispatchSignature = `locked:${nowMs}:${sig}`;
    return true;
  };

  const canHandleActive = (
    channel: "pointer" | "responder",
    pointerId: number,
    rawEvent?: object,
  ): boolean => {
    if (rawEvent && seenEvents.has(rawEvent)) return false;
    if (activeChannel !== channel) return false;
    if (activePointerId !== null && activePointerId !== pointerId) return false;
    if (rawEvent) seenEvents.add(rawEvent);
    return true;
  };

  const clearLock = () => {
    activeChannel = null;
    activePointerId = null;
  };

  const handlers: PointerResponderHandlers = {
    onPointerDown: (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const nowMs = Date.now();
      const coords = readPointerCoords(e);
      if (!claimChannel("pointer", coords.pointerId, nowMs, e)) return;
      e.currentTarget?.setPointerCapture?.(coords.pointerId);
      sink.onEvent({
        type: "start",
        channel: "pointer",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        touchCount: 1,
        pinchDistancePx: null,
        coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
        nowMs,
      });
    },
    onPointerMove: (e) => {
      const coords = readPointerCoords(e);
      if (!canHandleActive("pointer", coords.pointerId, e)) return;
      sink.onEvent({
        type: "move",
        channel: "pointer",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        touchCount: 1,
        pinchDistancePx: null,
        coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
        nowMs: Date.now(),
      });
    },
    onPointerUp: (e) => {
      const coords = readPointerCoords(e);
      if (!canHandleActive("pointer", coords.pointerId, e)) return;
      clearLock();
      e.currentTarget?.releasePointerCapture?.(coords.pointerId);
      sink.onEvent({
        type: "end",
        channel: "pointer",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        nowMs: Date.now(),
      });
    },
    onPointerCancel: (e) => {
      if (activeChannel !== null && activeChannel !== "pointer") return;
      if (e && seenEvents.has(e)) return;
      if (e) seenEvents.add(e);
      clearLock();
      sink.onEvent({
        type: "cancel",
        channel: "pointer",
        reason: "pointer_cancel",
        nowMs: Date.now(),
      });
    },
    onPointerLeave: (e) => {
      if (activeChannel !== "pointer") return;
      if (e && seenEvents.has(e)) return;
      if (e) seenEvents.add(e);
      clearLock();
      sink.onEvent({
        type: "cancel",
        channel: "pointer",
        reason: "pointer_leave",
        nowMs: Date.now(),
      });
    },
    onWheel: (e) => {
      if (activeChannel !== null) return;
      const dx = e.deltaX ?? 0;
      const dy = e.deltaY ?? 0;
      if (!Number.isFinite(dy) || dy === 0 || Math.abs(dx) > Math.abs(dy)) {
        return;
      }
      if (seenEvents.has(e)) return;
      seenEvents.add(e);
      e.preventDefault?.();
      sink.onEvent({
        type: "zoom",
        channel: "wheel",
        deltaX: dx,
        deltaY: dy,
        nowMs: Date.now(),
        preventDefault: e.preventDefault,
      });
    },
    onStartShouldSetResponder: (e) =>
      activeChannel !== "pointer" &&
      (sink.shouldSetResponder ? sink.shouldSetResponder(e) : true),
    onMoveShouldSetResponder: (e) =>
      activeChannel !== "pointer" &&
      (sink.shouldMoveResponder ? sink.shouldMoveResponder(e) : false),
    onResponderGrant: (e) => {
      const nowMs = Date.now();
      const coords = readResponderCoords(e);
      if (!claimChannel("responder", coords.pointerId, nowMs, e)) return;
      sink.onEvent({
        type: "start",
        channel: "responder",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        touchCount: coords.touchCount,
        pinchDistancePx: coords.pinchDistancePx,
        coalescedCount: 1,
        nowMs,
      });
    },
    onResponderMove: (e) => {
      const coords = readResponderCoords(e);
      if (!canHandleActive("responder", coords.pointerId, e)) return;
      sink.onEvent({
        type: "move",
        channel: "responder",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        touchCount: coords.touchCount,
        pinchDistancePx: coords.pinchDistancePx,
        coalescedCount: 1,
        nowMs: Date.now(),
      });
    },
    onResponderRelease: (e) => {
      const coords = readResponderCoords(e);
      if (!canHandleActive("responder", coords.pointerId, e)) return;
      clearLock();
      sink.onEvent({
        type: "end",
        channel: "responder",
        pointerId: coords.pointerId,
        xPx: coords.xPx,
        yPx: coords.yPx,
        pageY: coords.pageY,
        nowMs: Date.now(),
      });
    },
    onResponderTerminate: (e) => {
      if (activeChannel !== null && activeChannel !== "responder") return;
      if (e && seenEvents.has(e)) return;
      if (e) seenEvents.add(e);
      clearLock();
      sink.onEvent({
        type: "cancel",
        channel: "responder",
        reason: "pointer_cancel",
        nowMs: Date.now(),
      });
    },
  };

  return {
    updateSink: (nextSink) => {
      sink = nextSink;
    },
    handlers,
    getSurfaceProps: (isWeb) =>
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
          },
    getActiveChannel: () => activeChannel,
    resetLock: clearLock,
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

export const applyNormalizedResizeEvent = (params: {
  event: NormalizedGestureEvent;
  acc: ResizeGestureAccumulator;
  currentValue: number;
  dragDivisor: number;
  dragMultiplicative: boolean;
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
      acc.pinchStartDistPx = event.pinchDistancePx;
      acc.pinchStartVal = currentValue;
      acc.dragStartY = null;
    } else {
      acc.pinchStartDistPx = null;
      acc.dragStartY = event.pageY;
      acc.dragStartVal = currentValue;
    }
    return;
  }
  if (event.type === "move") {
    if (event.pinchDistancePx !== null) {
      if (!acc.pinchStartDistPx) {
        acc.pinchStartDistPx = event.pinchDistancePx;
        acc.pinchStartVal = currentValue;
        acc.dragStartY = null;
      } else {
        const ratio = event.pinchDistancePx / Math.max(acc.pinchStartDistPx, 1);
        onApplyValue(acc.pinchStartVal * ratio);
      }
      return;
    }
    if (acc.dragStartY !== null) {
      const deltaY = acc.dragStartY - event.pageY;
      onApplyValue(acc.dragStartVal + deltaY / params.dragDivisor);
    }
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

export const useCardCalibrationController = (params: CardStageControllerParams) => {
  const { i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  const isRtl = i18n.dir() === "rtl";
  const isDark = colorScheme === "dark";

  const [aspectLock, setAspectLock] = useState(true);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [stageWidth, setStageWidth] = useState(340);
  const [touchState, setTouchState] = useState<CardTouchSessionState>(() =>
    createCardTouchSession(),
  );

  const rafRef = useRef<number | null>(null);
  const pendingTouchRef = useRef<CardTouchSessionState | null>(null);

  const frame: CalibrationFrame = buildCalibrationFrame({
    session: params.session,
    splitMode: params.splitMode,
    windowHeightPx: windowHeight,
    stageWidthPx: stageWidth,
    aspectLock,
    isDark,
  });

  const latestWidthMmRef = useRef(frame.card.currentWidthMm);
  useEffect(() => {
    latestWidthMmRef.current = frame.card.currentWidthMm;
  }, [frame.card.currentWidthMm]);

  const resizeAccRef = useRef<ResizeGestureAccumulator>(
    createResizeGestureAccumulator(frame.card.currentWidthMm),
  );

  const scheduleTouchRender = useCallback((next: CardTouchSessionState) => {
    pendingTouchRef.current = next;
    if (rafRef.current !== null) return;
    const raf =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) =>
            setTimeout(() => cb(Date.now()), 16) as unknown as number;
    rafRef.current = raf(() => {
      rafRef.current = null;
      if (pendingTouchRef.current) {
        setTouchState(pendingTouchRef.current);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (touchState.activePointerId === null || touchState.pointerDownAtMs === null) {
      return;
    }
    let active = true;
    const tick = () => {
      if (!active) return;
      const now = Date.now();
      const elapsed = Math.max(0, now - (touchState.pointerDownAtMs ?? now));
      const progress = Math.min(1, elapsed / Math.max(touchState.dwellMs, 1));
      setTouchState((prev) =>
        prev.activePointerId === null
          ? prev
          : { ...prev, dwellProgress: Math.round(progress * 100) / 100 },
      );
      if (progress < 1 && typeof requestAnimationFrame === "function") {
        requestAnimationFrame(tick);
      }
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(tick);
    }
    return () => {
      active = false;
    };
  }, [touchState.activePointerId, touchState.pointerDownAtMs, touchState.dwellMs]);

  const applyCardTargetWidthMm = useCallback(
    (targetMm: number, minDelta = 0.2) => {
      const clampedMm = clampCardTargetWidthMm(targetMm, frame.card.baseWidthMm);
      const deltaMm = clampedMm - latestWidthMmRef.current;
      if (Math.abs(deltaMm) < minDelta) return;
      latestWidthMmRef.current = clampedMm;
      params.onTuneCardMm(deltaMm, aspectLock);
    },
    [aspectLock, frame.card.baseWidthMm, params],
  );

  const touchStateRef = useRef(touchState);
  useEffect(() => {
    touchStateRef.current = touchState;
  }, [touchState]);

  const dispatchTouchEvent = useCallback(
    (event: NormalizedGestureEvent) => {
      if (event.type === "zoom") return;
      const current = pendingTouchRef.current ?? touchStateRef.current;
      const dims = {
        surfaceWidthPx: frame.stage.effectiveStageWidthPx,
        surfaceHeightPx: frame.stage.effectiveStageHeightPx,
      };
      let next = current;
      if (event.type === "start") {
        next = handleCardPointerDown(current, {
          pointerId: event.pointerId,
          xPx: event.xPx,
          yPx: event.yPx,
          ...dims,
          nowMs: event.nowMs,
          coalescedCount: event.coalescedCount,
        });
      } else if (event.type === "move") {
        if (current.activePointerId === null) return;
        next = handleCardPointerMove(current, {
          pointerId: event.pointerId,
          xPx: event.xPx,
          yPx: event.yPx,
          ...dims,
          nowMs: event.nowMs,
          coalescedCount: event.coalescedCount,
        });
      } else if (event.type === "end") {
        next = handleCardPointerUp(current, {
          pointerId: event.pointerId,
          xPx: event.xPx,
          yPx: event.yPx,
          ...dims,
          nowMs: event.nowMs,
        });
      } else {
        if (event.reason === "pointer_leave" && current.activePointerId === null) {
          return;
        }
        next = handleCardPointerCancel(current, event.reason, event.nowMs);
      }
      scheduleTouchRender(next);
    },
    [
      frame.stage.effectiveStageHeightPx,
      frame.stage.effectiveStageWidthPx,
      scheduleTouchRender,
    ],
  );

  const [adapter] = useState<PointerResponderAdapter>(() =>
    createPointerResponderAdapter(),
  );

  useEffect(() => {
    const isTouchMode = params.session.screenCalibration.method === "card_touch";
    const needsHScroll = frame.stage.needsHorizontalScroll;
    adapter.updateSink({
      shouldSetResponder: (e) =>
        isTouchMode
          ? true
          : !needsHScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
      shouldMoveResponder: (e) =>
        isTouchMode
          ? true
          : !needsHScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
      onEvent: (event) => {
        if (isTouchMode) {
          dispatchTouchEvent(event);
          return;
        }
        applyNormalizedResizeEvent({
          event,
          acc: resizeAccRef.current,
          currentValue: latestWidthMmRef.current,
          dragDivisor: 4,
          dragMultiplicative: true,
          wheelStep: 1.5,
          onStart: params.onGestureStart,
          onApplyValue: (val) => applyCardTargetWidthMm(val, 0.2),
          onEnd: params.onGestureEnd,
        });
      },
    });
  }, [
    adapter,
    applyCardTargetWidthMm,
    dispatchTouchEvent,
    frame.stage.needsHorizontalScroll,
    params.onGestureEnd,
    params.onGestureStart,
    params.session.screenCalibration.method,
  ]);

  const resetTouch = useCallback(() => {
    const fresh = createCardTouchSession();
    pendingTouchRef.current = fresh;
    touchStateRef.current = fresh;
    setTouchState(fresh);
  }, []);

  const handleSliderChange = useCallback(
    (nextWidthMm: number) => {
      applyCardTargetWidthMm(nextWidthMm, 0.05);
    },
    [applyCardTargetWidthMm],
  );

  const estimatedFromTouch = estimatePxPerMmFromCardPoints(
    touchState.classifiedPoints,
    frame.card.orientationDeg,
  );

  return {
    isDark,
    isRtl,
    frame,
    aspectLock,
    setAspectLock,
    showMoreOptions,
    setShowMoreOptions,
    setStageWidth,
    touchState,
    capturedCorners: Object.keys(touchState.classifiedPoints).length,
    estimatedFromTouch,
    surfaceHandlers: adapter.getSurfaceProps(Platform.OS === "web"),
    resetTouch,
    handleSliderChange,
    screen: params.session.screenCalibration,
    splitMode: params.splitMode,
    canUndo: params.canUndo,
    onSelectMethod: params.onSelectMethod,
    onTogglePivotLock: params.onTogglePivotLock,
    onRotate90: params.onRotate90,
    onGestureStart: params.onGestureStart,
    onGestureEnd: params.onGestureEnd,
    onSwitchToTemplate: params.onSwitchToTemplate,
    onApplyTouchCalibration: params.onApplyTouchCalibration,
    onUndo: params.onUndo,
  };
};

export type CardCalibrationController = ReturnType<
  typeof useCardCalibrationController
>;
