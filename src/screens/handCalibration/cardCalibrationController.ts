import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import {
  createCardTouchSession,
  estimatePxPerMmFromCardPoints,
  type CardTouchSessionState,
} from "@/src/utils/handCalibration";
import {
  applyNormalizedResizeEvent,
  createPointerResponderAdapter,
  createResizeGestureAccumulator,
  type CardStageControllerParams,
  type NormalizedGestureEvent,
  type PointerResponderAdapter,
  type ResizeGestureAccumulator,
} from "./cardCalibrationGestures";
import {
  buildCalibrationFrame,
  clampCardTargetWidthMm,
  type CalibrationFrame,
} from "./calibrationFrame";
import { applyCardTouchDispatch } from "./touchDispatch";

const scheduleFrame = (callback: FrameRequestCallback): number => {
  const raf =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) =>
          setTimeout(() => cb(Date.now()), 16) as unknown as number;
  return raf(callback);
};

const useRafTouchScheduler = (
  setTouchState: React.Dispatch<React.SetStateAction<CardTouchSessionState>>,
) => {
  const rafRef = useRef<number | null>(null);
  const pendingTouchRef = useRef<CardTouchSessionState | null>(null);

  const scheduleTouchRender = useCallback(
    (next: CardTouchSessionState) => {
      pendingTouchRef.current = next;
      if (rafRef.current !== null) return;
      rafRef.current = scheduleFrame(() => {
        rafRef.current = null;
        if (pendingTouchRef.current) {
          setTouchState(pendingTouchRef.current);
        }
      });
    },
    [setTouchState],
  );

  useEffect(
    () => () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(rafRef.current);
      }
    },
    [],
  );

  return { pendingTouchRef, scheduleTouchRender };
};

const shouldUseDwellLoop = (
  activePointerId: number | null,
  pointerDownAtMs: number | null,
): boolean => {
  if (typeof requestAnimationFrame !== "function") return false;
  if (activePointerId === null) return false;
  return pointerDownAtMs !== null;
};

const useDwellProgressLoop = (
  touchState: CardTouchSessionState,
  setTouchState: React.Dispatch<React.SetStateAction<CardTouchSessionState>>,
) => {
  useEffect(() => {
    if (!shouldUseDwellLoop(touchState.activePointerId, touchState.pointerDownAtMs)) return;
    let active = true;
    const tick = () => {
      if (!active) return;
      const now = Date.now();
      const elapsed = Math.max(0, now - (touchState.pointerDownAtMs ?? now));
      const progress = Math.min(1, elapsed / Math.max(touchState.dwellMs, 1));
      setTouchState((previous) =>
        previous.activePointerId === null
          ? previous
          : { ...previous, dwellProgress: Math.round(progress * 100) / 100 },
      );
      if (progress < 1) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
    return () => {
      active = false;
    };
  }, [
    setTouchState,
    touchState.activePointerId,
    touchState.dwellMs,
    touchState.pointerDownAtMs,
  ]);
};

const shouldClaimCardSurface = (
  isTouchMode: boolean,
  needsHScroll: boolean,
  event: { nativeEvent?: { touches?: readonly unknown[] } },
): boolean =>
  isTouchMode || !needsHScroll || (event.nativeEvent?.touches?.length ?? 0) >= 2;

const useCardTouchController = (params: {
  surfaceWidthPx: number;
  surfaceHeightPx: number;
  orientationDeg: CalibrationFrame["card"]["orientationDeg"];
}) => {
  const [touchState, setTouchState] = useState<CardTouchSessionState>(() =>
    createCardTouchSession(),
  );
  const touchStateRef = useRef(touchState);
  const { pendingTouchRef, scheduleTouchRender } =
    useRafTouchScheduler(setTouchState);

  useEffect(() => {
    touchStateRef.current = touchState;
  }, [touchState]);

  useDwellProgressLoop(touchState, setTouchState);

  const dispatchTouchEvent = useCallback(
    (event: NormalizedGestureEvent) => {
      const current = pendingTouchRef.current ?? touchStateRef.current;
      const next = applyCardTouchDispatch(current, event, {
        surfaceWidthPx: params.surfaceWidthPx,
        surfaceHeightPx: params.surfaceHeightPx,
      });
      if (next === current && event.type !== "cancel") return;
      scheduleTouchRender(next);
    },
    [
      params.surfaceHeightPx,
      params.surfaceWidthPx,
      pendingTouchRef,
      scheduleTouchRender,
    ],
  );

  const resetTouch = useCallback(() => {
    const fresh = createCardTouchSession();
    pendingTouchRef.current = fresh;
    touchStateRef.current = fresh;
    setTouchState(fresh);
  }, [pendingTouchRef]);

  return {
    touchState,
    dispatchTouchEvent,
    resetTouch,
    capturedCorners: Object.keys(touchState.classifiedPoints).length,
    estimatedFromTouch: estimatePxPerMmFromCardPoints(
      touchState.classifiedPoints,
      params.orientationDeg,
    ),
  };
};

const useResizeSurfaceAdapter = (params: {
  adapter: PointerResponderAdapter;
  method: CardStageControllerParams["session"]["screenCalibration"]["method"];
  stageNeedsHorizontalScroll: boolean;
  latestWidthMmRef: React.MutableRefObject<number>;
  resizeAccRef: React.MutableRefObject<ResizeGestureAccumulator>;
  applyCardTargetWidthMm: (targetMm: number, minDelta?: number) => void;
  dispatchTouchEvent: (event: NormalizedGestureEvent) => void;
  onGestureStart?: CardStageControllerParams["onGestureStart"];
  onGestureEnd?: CardStageControllerParams["onGestureEnd"];
}) => {
  const {
    adapter,
    method,
    stageNeedsHorizontalScroll,
    latestWidthMmRef,
    resizeAccRef,
    applyCardTargetWidthMm,
    dispatchTouchEvent,
    onGestureStart,
    onGestureEnd,
  } = params;
  useEffect(() => {
    const isTouchMode = method === "card_touch";
    const claimSurface = (event: {
      nativeEvent?: { touches?: readonly unknown[] };
    }) => shouldClaimCardSurface(isTouchMode, stageNeedsHorizontalScroll, event);
    adapter.updateSink({
      shouldSetResponder: claimSurface,
      shouldMoveResponder: claimSurface,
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
          wheelStep: 1.5,
          onStart: onGestureStart,
          onApplyValue: (value) => applyCardTargetWidthMm(value, 0.2),
          onEnd: onGestureEnd,
        });
      },
    });
  }, [
    adapter,
    applyCardTargetWidthMm,
    dispatchTouchEvent,
    onGestureEnd,
    onGestureStart,
    method,
    resizeAccRef,
    latestWidthMmRef,
    stageNeedsHorizontalScroll,
  ]);
};

const useCardResizeController = (params: {
  frame: CalibrationFrame;
  method: CardStageControllerParams["session"]["screenCalibration"]["method"];
  aspectLock: boolean;
  onTuneCardMm: CardStageControllerParams["onTuneCardMm"];
  onGestureStart?: CardStageControllerParams["onGestureStart"];
  onGestureEnd?: CardStageControllerParams["onGestureEnd"];
  dispatchTouchEvent: (event: NormalizedGestureEvent) => void;
}) => {
  const {
    frame,
    method,
    aspectLock,
    onTuneCardMm,
    onGestureStart,
    onGestureEnd,
    dispatchTouchEvent,
  } = params;
  const latestWidthMmRef = useRef<number>(frame.card.currentWidthMm);
  const resizeAccRef = useRef<ResizeGestureAccumulator>(
    createResizeGestureAccumulator(frame.card.currentWidthMm),
  );
  const [adapter] = useState<PointerResponderAdapter>(() =>
    createPointerResponderAdapter(),
  );

  useEffect(() => {
    latestWidthMmRef.current = frame.card.currentWidthMm;
  }, [frame.card.currentWidthMm]);

  const applyCardTargetWidthMm = useCallback(
    (targetMm: number, minDelta = 0.2) => {
      const clampedMm = clampCardTargetWidthMm(targetMm, frame.card.baseWidthMm);
      const deltaMm = clampedMm - latestWidthMmRef.current;
      if (Math.abs(deltaMm) < minDelta) return;
      latestWidthMmRef.current = clampedMm;
      onTuneCardMm(deltaMm, aspectLock);
    },
    [aspectLock, frame.card.baseWidthMm, onTuneCardMm],
  );

  useResizeSurfaceAdapter({
    adapter,
    method,
    stageNeedsHorizontalScroll: frame.stage.needsHorizontalScroll,
    latestWidthMmRef,
    resizeAccRef,
    applyCardTargetWidthMm,
    dispatchTouchEvent,
    onGestureStart,
    onGestureEnd,
  });

  const handleSliderChange = useCallback(
    (nextWidthMm: number) => applyCardTargetWidthMm(nextWidthMm, 0.05),
    [applyCardTargetWidthMm],
  );

  return {
    surfaceHandlers: adapter.getSurfaceProps(Platform.OS === "web"),
    handleSliderChange,
  };
};

export const useCardCalibrationController = (
  params: CardStageControllerParams,
) => {
  const { i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  const isRtl = i18n.dir() === "rtl";
  const isDark = colorScheme === "dark";
  const [aspectLock, setAspectLock] = useState(true);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [stageWidth, setStageWidth] = useState(340);
  const frame: CalibrationFrame = buildCalibrationFrame({
    session: params.session,
    splitMode: params.splitMode,
    windowHeightPx: windowHeight,
    stageWidthPx: stageWidth,
    aspectLock,
    isDark,
  });
  const touch = useCardTouchController({
    surfaceWidthPx: frame.stage.effectiveStageWidthPx,
    surfaceHeightPx: frame.stage.effectiveStageHeightPx,
    orientationDeg: frame.card.orientationDeg,
  });
  const resize = useCardResizeController({
    frame,
    method: params.session.screenCalibration.method,
    aspectLock,
    onTuneCardMm: params.onTuneCardMm,
    onGestureStart: params.onGestureStart,
    onGestureEnd: params.onGestureEnd,
    dispatchTouchEvent: touch.dispatchTouchEvent,
  });

  return {
    isDark,
    isRtl,
    frame,
    aspectLock,
    setAspectLock,
    showMoreOptions,
    setShowMoreOptions,
    setStageWidth,
    touchState: touch.touchState,
    capturedCorners: touch.capturedCorners,
    estimatedFromTouch: touch.estimatedFromTouch,
    surfaceHandlers: resize.surfaceHandlers,
    resetTouch: touch.resetTouch,
    handleSliderChange: resize.handleSliderChange,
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
