import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  INTERACTION_DEFAULTS,
  createCardTouchSession,
  estimatePxPerMmFromCardPoints,
  handleCardPointerCancel,
  handleCardPointerDown,
  handleCardPointerMove,
  handleCardPointerUp,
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
import {
  CardAdvancedOptionsPanel,
  CardContextualNotices,
  CardStageSurface,
  CardTemplateSizeControls,
  CardTouchCaptureControls,
} from "./CardCalibrationSections";

export interface CardCalibrationStageProps {
  session: HandCalibrationSession;
  splitMode: boolean;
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
  canUndo: boolean;
}

export const buildCardStageHint = (
  method: HandCalibrationSession["screenCalibration"]["method"],
  dwellMs: number,
): { key: string; params?: Record<string, number> } =>
  method === "card_touch"
    ? {
        key: "handCalibration.calibration.touchHint",
        params: { ms: dwellMs },
      }
    : { key: "handCalibration.flow.screenStepHint" };

type CardTouchDispatchResult = {
  current: CardTouchSessionState;
  dims: { surfaceWidthPx: number; surfaceHeightPx: number };
};

const applyCardTouchDispatch = (
  current: CardTouchSessionState,
  event: NormalizedGestureEvent,
  dims: CardTouchDispatchResult["dims"],
): CardTouchSessionState => {
  switch (event.type) {
    case "zoom":
      return current;
    case "start":
      return handleCardPointerDown(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dims,
        nowMs: event.nowMs,
        coalescedCount: event.coalescedCount,
      });
    case "move":
      if (current.activePointerId === null) return current;
      return handleCardPointerMove(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dims,
        nowMs: event.nowMs,
        coalescedCount: event.coalescedCount,
      });
    case "end":
      return handleCardPointerUp(current, {
        pointerId: event.pointerId,
        xPx: event.xPx,
        yPx: event.yPx,
        ...dims,
        nowMs: event.nowMs,
      });
    case "cancel":
      if (event.reason === "pointer_leave" && current.activePointerId === null) {
        return current;
      }
      return handleCardPointerCancel(current, event.reason, event.nowMs);
  }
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

  const latestWidthMmRef = useRef<number>(frame.card.currentWidthMm);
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
      const current = pendingTouchRef.current ?? touchStateRef.current;
      const dims = {
        surfaceWidthPx: frame.stage.effectiveStageWidthPx,
        surfaceHeightPx: frame.stage.effectiveStageHeightPx,
      };
      const next = applyCardTouchDispatch(current, event, dims);
      if (next === current && event.type !== "cancel") return;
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

export const CardCalibrationStage: React.FC<CardCalibrationStageProps> = (
  props,
) => {
  const { t } = useTranslation();
  const ctrl = useCardCalibrationController(props);
  const hint = buildCardStageHint(
    ctrl.screen.method,
    INTERACTION_DEFAULTS.dwellMs,
  );

  return (
    <View className={props.splitMode ? "gap-3" : "gap-4"}>
      <Text className="text-xs leading-5 text-neutral-600 dark:text-neutral-400">
        {hint.params ? t(hint.key, hint.params) : t(hint.key)}
      </Text>

      <CardStageSurface ctrl={ctrl} />
      <CardContextualNotices ctrl={ctrl} />

      {ctrl.screen.method === "card_touch" ? (
        <CardTouchCaptureControls ctrl={ctrl} />
      ) : (
        <CardTemplateSizeControls ctrl={ctrl} />
      )}

      <CardAdvancedOptionsPanel ctrl={ctrl} />
    </View>
  );
};

export default CardCalibrationStage;
