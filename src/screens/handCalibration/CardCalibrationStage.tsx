import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  CARD_STAGE_SCALE_BOUNDS,
  INTERACTION_DEFAULTS,
  ISO_ID1_CARD,
  computeCardStageFrameSize,
  createCardTouchSession,
  estimatePxPerMmFromCardPoints,
  extractCoalescedSampleCount,
  handleCardPointerCancel,
  handleCardPointerDown,
  handleCardPointerMove,
  handleCardPointerUp,
  type CardTouchSessionState,
} from "@/src/utils/handCalibration";
import { DualRulersOverlay } from "./DualRulersOverlay";
import { SmoothRangeSlider } from "./SmoothRangeSlider";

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

export const CardCalibrationStage: React.FC<CardCalibrationStageProps> = ({
  session,
  splitMode,
  onSelectMethod,
  onTogglePivotLock,
  onRotate90,
  onTuneCardMm,
  onGestureStart,
  onGestureEnd,
  onSwitchToTemplate,
  onApplyTouchCalibration,
  onUndo,
  canUndo,
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  const isRtl = i18n.dir() === "rtl";
  const isDark = colorScheme === "dark";

  const [aspectLock, setAspectLock] = useState(true);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [stageWidth, setStageWidth] = useState(340);
  // Generous responsive stage so the card frame itself matches real card scale on phones & desktop
  const stageHeight = splitMode
    ? Math.min(440, Math.max(300, Math.round(windowHeight * 0.44)))
    : Math.min(540, Math.max(340, Math.round(windowHeight * 0.5)));

  const [touchState, setTouchState] = useState<CardTouchSessionState>(() =>
    createCardTouchSession(),
  );
  const rafRef = useRef<number | null>(null);
  const pendingTouchRef = useRef<CardTouchSessionState | null>(null);
  const surfaceRef = useRef<View | null>(null);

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

  // Progress dwell animation loop while a single pointer is held down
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

  const screen = session.screenCalibration;
  const baseWidthMm =
    screen.orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const currentCardWidthMm = Math.round(baseWidthMm * screen.cardScale * 10) / 10;

  // Keep latest card width in a ref (updated in effect) for smooth direct pinch/drag gestures
  const latestWidthMmRef = useRef(currentCardWidthMm);
  useEffect(() => {
    latestWidthMmRef.current = currentCardWidthMm;
  }, [currentCardWidthMm]);
  const cardPinchStartDistRef = useRef<number | null>(null);
  const cardPinchStartMmRef = useRef<number>(currentCardWidthMm);
  const cardDragStartYRef = useRef<number | null>(null);
  const cardDragStartMmRef = useRef<number>(currentCardWidthMm);

  const applyCardTargetWidthMm = useCallback(
    (targetMm: number) => {
      const clampedMm = Math.min(
        baseWidthMm * CARD_STAGE_SCALE_BOUNDS.maxScale,
        Math.max(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.minScale, targetMm),
      );
      const deltaMm = clampedMm - latestWidthMmRef.current;
      if (Math.abs(deltaMm) < 0.2) return;
      latestWidthMmRef.current = clampedMm;
      onTuneCardMm(deltaMm, aspectLock);
    },
    [baseWidthMm, aspectLock, onTuneCardMm],
  );

  const renderCard = computeCardStageFrameSize({
    orientationDeg: screen.orientationDeg,
    cardScale: screen.cardScale,
    aspectLock,
    stageInnerWidthPx: Math.max(180, stageWidth - 16),
    stageInnerHeightPx: Math.max(160, stageHeight - 36),
  });

  const effectiveStageHeight = Math.max(
    stageHeight,
    Math.ceil(renderCard.heightPx + 84),
  );
  const effectiveStageWidth = Math.max(
    stageWidth,
    Math.ceil(renderCard.widthPx + 44),
  );
  const needsHorizontalScroll =
    screen.method !== "card_touch" && effectiveStageWidth > stageWidth + 2;

  const capturedCorners = Object.keys(touchState.classifiedPoints).length;
  const estimatedFromTouch = estimatePxPerMmFromCardPoints(
    touchState.classifiedPoints,
    screen.orientationDeg,
  );

  const webPointerHandlers =
    Platform.OS === "web" && screen.method === "card_touch"
      ? ({
          onPointerDown: (e: any) => {
            const rect = e.currentTarget?.getBoundingClientRect?.();
            const x = rect ? e.clientX - rect.left : (e.nativeEvent?.locationX ?? 0);
            const y = rect ? e.clientY - rect.top : (e.nativeEvent?.locationY ?? 0);
            const next = handleCardPointerDown(
              pendingTouchRef.current ?? touchState,
              {
                pointerId: typeof e.pointerId === "number" ? e.pointerId : 1,
                xPx: x,
                yPx: y,
                surfaceWidthPx: effectiveStageWidth,
                surfaceHeightPx: effectiveStageHeight,
                nowMs: Date.now(),
                coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
              },
            );
            scheduleTouchRender(next);
          },
          onPointerMove: (e: any) => {
            const current = pendingTouchRef.current ?? touchState;
            if (current.activePointerId === null) return;
            const rect = e.currentTarget?.getBoundingClientRect?.();
            const x = rect ? e.clientX - rect.left : (e.nativeEvent?.locationX ?? 0);
            const y = rect ? e.clientY - rect.top : (e.nativeEvent?.locationY ?? 0);
            const next = handleCardPointerMove(current, {
              pointerId: typeof e.pointerId === "number" ? e.pointerId : 1,
              xPx: x,
              yPx: y,
              surfaceWidthPx: effectiveStageWidth,
              surfaceHeightPx: effectiveStageHeight,
              nowMs: Date.now(),
              coalescedCount: extractCoalescedSampleCount(e.nativeEvent ?? e),
            });
            scheduleTouchRender(next);
          },
          onPointerUp: (e: any) => {
            const current = pendingTouchRef.current ?? touchState;
            const rect = e.currentTarget?.getBoundingClientRect?.();
            const x = rect ? e.clientX - rect.left : (e.nativeEvent?.locationX ?? 0);
            const y = rect ? e.clientY - rect.top : (e.nativeEvent?.locationY ?? 0);
            const next = handleCardPointerUp(current, {
              pointerId: typeof e.pointerId === "number" ? e.pointerId : 1,
              xPx: x,
              yPx: y,
              surfaceWidthPx: effectiveStageWidth,
              surfaceHeightPx: effectiveStageHeight,
              nowMs: Date.now(),
            });
            scheduleTouchRender(next);
          },
          onPointerCancel: () => {
            const next = handleCardPointerCancel(
              pendingTouchRef.current ?? touchState,
              "pointer_cancel",
              Date.now(),
            );
            scheduleTouchRender(next);
          },
          onPointerLeave: () => {
            const current = pendingTouchRef.current ?? touchState;
            if (current.activePointerId === null) return;
            const next = handleCardPointerCancel(
              current,
              "pointer_leave",
              Date.now(),
            );
            scheduleTouchRender(next);
          },
        } as Record<string, unknown>)
      : {};

  const nativeTouchHandlers =
    Platform.OS !== "web" && screen.method === "card_touch"
      ? {
          onStartShouldSetResponder: () => true,
          onResponderGrant: (e: any) => {
            const touch = e.nativeEvent;
            const next = handleCardPointerDown(
              pendingTouchRef.current ?? touchState,
              {
                pointerId: Number(touch.identifier ?? 1),
                xPx: touch.locationX ?? 0,
                yPx: touch.locationY ?? 0,
                surfaceWidthPx: effectiveStageWidth,
                surfaceHeightPx: effectiveStageHeight,
                nowMs: Date.now(),
              },
            );
            scheduleTouchRender(next);
          },
          onResponderMove: (e: any) => {
            const touch = e.nativeEvent;
            const next = handleCardPointerMove(
              pendingTouchRef.current ?? touchState,
              {
                pointerId: Number(touch.identifier ?? 1),
                xPx: touch.locationX ?? 0,
                yPx: touch.locationY ?? 0,
                surfaceWidthPx: effectiveStageWidth,
                surfaceHeightPx: effectiveStageHeight,
                nowMs: Date.now(),
              },
            );
            scheduleTouchRender(next);
          },
          onResponderRelease: (e: any) => {
            const touch = e.nativeEvent;
            const next = handleCardPointerUp(
              pendingTouchRef.current ?? touchState,
              {
                pointerId: Number(touch.identifier ?? 1),
                xPx: touch.locationX ?? 0,
                yPx: touch.locationY ?? 0,
                surfaceWidthPx: effectiveStageWidth,
                surfaceHeightPx: effectiveStageHeight,
                nowMs: Date.now(),
              },
            );
            scheduleTouchRender(next);
          },
          onResponderTerminate: () => {
            const next = handleCardPointerCancel(
              pendingTouchRef.current ?? touchState,
              "pointer_cancel",
              Date.now(),
            );
            scheduleTouchRender(next);
          },
        }
      : {};

  const webTemplateResizeHandlers =
    Platform.OS === "web" && screen.method !== "card_touch"
      ? ({
          onWheel: (e: any) => {
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
            e.preventDefault?.();
            onGestureStart?.();
            applyCardTargetWidthMm(
              latestWidthMmRef.current + (e.deltaY < 0 ? 1.5 : -1.5),
            );
            onGestureEnd?.();
          },
          onPointerDown: (e: any) => {
            if (e.button !== undefined && e.button !== 0) return;
            onGestureStart?.();
            cardDragStartYRef.current = e.clientY ?? 0;
            cardDragStartMmRef.current = latestWidthMmRef.current;
            e.currentTarget?.setPointerCapture?.(e.pointerId);
          },
          onPointerMove: (e: any) => {
            if (cardDragStartYRef.current === null) return;
            const deltaY = cardDragStartYRef.current - (e.clientY ?? 0);
            applyCardTargetWidthMm(cardDragStartMmRef.current + deltaY * 0.25);
          },
          onPointerUp: (e: any) => {
            if (cardDragStartYRef.current !== null) {
              cardDragStartYRef.current = null;
              onGestureEnd?.();
            }
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
          },
          onPointerCancel: () => {
            if (cardDragStartYRef.current !== null) {
              cardDragStartYRef.current = null;
              onGestureEnd?.();
            }
          },
        } as Record<string, unknown>)
      : {};

  const nativeTemplateResizeHandlers =
    Platform.OS !== "web" && screen.method !== "card_touch"
      ? {
          onStartShouldSetResponder: (e: any) =>
            !needsHorizontalScroll || (e.nativeEvent.touches?.length ?? 0) >= 2,
          onMoveShouldSetResponder: (e: any) =>
            !needsHorizontalScroll || (e.nativeEvent.touches?.length ?? 0) >= 2,
          onResponderGrant: (e: any) => {
            onGestureStart?.();
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              cardPinchStartDistRef.current = Math.hypot(dx, dy);
              cardPinchStartMmRef.current = latestWidthMmRef.current;
              cardDragStartYRef.current = null;
            } else {
              cardPinchStartDistRef.current = null;
              cardDragStartYRef.current = e.nativeEvent.pageY ?? 0;
              cardDragStartMmRef.current = latestWidthMmRef.current;
            }
          },
          onResponderMove: (e: any) => {
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              const dist = Math.hypot(dx, dy);
              if (!cardPinchStartDistRef.current) {
                cardPinchStartDistRef.current = dist;
                cardPinchStartMmRef.current = latestWidthMmRef.current;
                cardDragStartYRef.current = null;
              } else {
                const ratio = dist / Math.max(cardPinchStartDistRef.current, 1);
                applyCardTargetWidthMm(cardPinchStartMmRef.current * ratio);
              }
            } else if (cardDragStartYRef.current !== null) {
              const deltaY =
                cardDragStartYRef.current - (e.nativeEvent.pageY ?? 0);
              applyCardTargetWidthMm(cardDragStartMmRef.current + deltaY * 0.25);
            }
          },
          onResponderRelease: () => {
            cardPinchStartDistRef.current = null;
            cardDragStartYRef.current = null;
            onGestureEnd?.();
          },
          onResponderTerminate: () => {
            cardPinchStartDistRef.current = null;
            cardDragStartYRef.current = null;
            onGestureEnd?.();
          },
        }
      : {};

  const methodOptions: (
    | "card_template"
    | "card_touch"
    | "device"
    | "non_standard_card"
  )[] = ["card_template", "card_touch", "device", "non_standard_card"];

  return (
    <View className={splitMode ? "gap-3" : "gap-4"}>
      {/* Concise one-line prompt (reduces cognitive load) */}
      <Text className="text-xs leading-5 text-neutral-600 dark:text-neutral-400">
        {screen.method === "card_touch"
          ? t("handCalibration.calibration.touchHint", {
              ms: INTERACTION_DEFAULTS.dwellMs,
            })
          : t("handCalibration.flow.screenStepHint")}
      </Text>

      {/* Auto-expanding calibration stage surface with Dual cm/mm rulers */}
      <View
        onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}
        className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
      >
        {/* Occlusion-free live readout pill pinned centered over the visible stage */}
        <View
          pointerEvents="none"
          className="absolute left-0 right-0 top-6 z-10 items-center"
        >
          <View className="flex-row items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 shadow-sm dark:bg-neutral-900/95">
            <Text
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.calibration.cardSizeReadout", {
                w: renderCard.widthMm.toFixed(1),
                h: renderCard.heightMm.toFixed(1),
              })}
            </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          scrollEnabled={needsHorizontalScroll}
          showsHorizontalScrollIndicator={needsHorizontalScroll}
          bounces={false}
          contentContainerStyle={{
            minWidth: "100%",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            ref={surfaceRef}
            style={{
              width: effectiveStageWidth,
              height: effectiveStageHeight,
              ...(Platform.OS === "web"
                ? ({
                    touchAction:
                      screen.method === "card_touch"
                        ? "none"
                        : needsHorizontalScroll
                          ? "pan-x"
                          : "none",
                    userSelect: "none",
                    cursor:
                      screen.method === "card_touch" ? "crosshair" : "ns-resize",
                  } as any)
                : undefined),
            }}
            className="items-center justify-center"
            {...(screen.method === "card_touch"
              ? (nativeTouchHandlers as any)
              : (nativeTemplateResizeHandlers as any))}
            {...(screen.method === "card_touch"
              ? (webPointerHandlers as any)
              : (webTemplateResizeHandlers as any))}
          >
            <DualRulersOverlay
              widthPx={effectiveStageWidth}
              heightPx={effectiveStageHeight}
              pxPerMmX={renderCard.rulerPxPerMmX}
              pxPerMmY={renderCard.rulerPxPerMmY}
              safeAreaInsets={screen.safeAreaInsets}
              isRtl={isRtl}
            />

        {/* ISO/IEC 7810 ID-1 card frame with corner alignment brackets */}
        <View
          pointerEvents="none"
          style={{
            width: renderCard.widthPx,
            height: renderCard.heightPx,
            borderRadius: renderCard.cornerRadiusPx,
            marginTop: 12,
          }}
          className="items-center justify-center border-2 border-emerald-600 bg-emerald-500/10 px-3"
        >
          <View
            style={{
              position: "absolute",
              top: -2,
              left: -2,
              width: 14,
              height: 14,
              borderTopWidth: 4,
              borderLeftWidth: 4,
              borderTopLeftRadius: Math.max(4, renderCard.cornerRadiusPx),
            }}
            className="border-emerald-700 dark:border-emerald-400"
          />
          <View
            style={{
              position: "absolute",
              top: -2,
              right: -2,
              width: 14,
              height: 14,
              borderTopWidth: 4,
              borderRightWidth: 4,
              borderTopRightRadius: Math.max(4, renderCard.cornerRadiusPx),
            }}
            className="border-emerald-700 dark:border-emerald-400"
          />
          <View
            style={{
              position: "absolute",
              bottom: -2,
              left: -2,
              width: 14,
              height: 14,
              borderBottomWidth: 4,
              borderLeftWidth: 4,
              borderBottomLeftRadius: Math.max(4, renderCard.cornerRadiusPx),
            }}
            className="border-emerald-700 dark:border-emerald-400"
          />
          <View
            style={{
              position: "absolute",
              bottom: -2,
              right: -2,
              width: 14,
              height: 14,
              borderBottomWidth: 4,
              borderRightWidth: 4,
              borderBottomRightRadius: Math.max(4, renderCard.cornerRadiusPx),
            }}
            className="border-emerald-700 dark:border-emerald-400"
          />

          <Text
            className="text-center text-xs font-semibold text-emerald-800 dark:text-emerald-300"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.calibration.cardSizeReadout", {
              w: renderCard.widthMm.toFixed(1),
              h: renderCard.heightMm.toFixed(1),
            })}
          </Text>
          <Text className="mt-1 text-center text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
            {t("handCalibration.calibration.cornerRangeLabel")}
          </Text>
        </View>

        {/* Render transient classified touch anchors in card_touch mode */}
        {screen.method === "card_touch"
          ? Object.values(touchState.classifiedPoints).map((pt) =>
              pt ? (
                <View
                  key={pt.classification}
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: pt.xPx - 7,
                    top: pt.yPx - 7,
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                  }}
                  className="border-2 border-white bg-emerald-600"
                />
              ) : null,
            )
          : null}
          </View>
        </ScrollView>
      </View>

      {/* Contextual warnings only when relevant */}
      {screen.orientationDeg === 0 &&
      renderCard.exceedsStageWidth &&
      screen.method !== "card_touch" ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRotate90}
          className="min-h-[40px] flex-row items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 dark:border-emerald-800/60 dark:bg-emerald-950/30"
        >
          <Ionicons
            name="refresh-outline"
            size={15}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {t("handCalibration.flow.rotateForPhoneFit")}
          </Text>
        </Pressable>
      ) : null}
      {screen.method === "device" ? (
        <Text className="text-xs text-amber-700 dark:text-amber-400">
          {t("handCalibration.calibration.deviceFallbackNote")}
        </Text>
      ) : null}
      {screen.method === "non_standard_card" ? (
        <Text className="text-xs text-amber-700 dark:text-amber-400">
          {t("handCalibration.calibration.nonStandardNote")}
        </Text>
      ) : null}
      {splitMode ? (
        <Text className="text-xs text-neutral-500 dark:text-neutral-400">
          {t("handCalibration.calibration.splitModeNote")}
        </Text>
      ) : null}

      {/* Primary control: Touch mode vs calm single Slider */}
      {screen.method === "card_touch" ? (
        <View className="gap-3">
          <View className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <View
              style={{ width: `${Math.round(touchState.dwellProgress * 100)}%` }}
              className="h-full bg-emerald-600"
            />
          </View>

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text
              className="text-xs text-neutral-700 dark:text-neutral-300"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("handCalibration.calibration.cornersCaptured", {
                count: capturedCorners,
              })}
            </Text>
            <Text className="text-xs text-neutral-600 dark:text-neutral-400">
              {t(
                `handCalibration.calibration.cancelReasons.${touchState.cancelReason}`,
                {
                  ms:
                    touchState.cancelReason === "cooldown_active"
                      ? INTERACTION_DEFAULTS.cooldownMs
                      : INTERACTION_DEFAULTS.dwellMs,
                },
              )}
            </Text>
          </View>

          {touchState.edgeBowFlag ? (
            <View className="flex-row items-center gap-2">
              <Ionicons
                name="warning-outline"
                size={16}
                color={isDark ? "#fbbf24" : "#b45309"}
              />
              <Text className="text-xs font-medium text-amber-700 dark:text-amber-400">
                {t("handCalibration.calibration.edgeBowFlagged")}
              </Text>
            </View>
          ) : null}

          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={onSwitchToTemplate}
              className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-emerald-600 px-3"
            >
              <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t("handCalibration.calibration.switchToTemplate")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const fresh = createCardTouchSession();
                pendingTouchRef.current = fresh;
                setTouchState(fresh);
              }}
              className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
            >
              <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {t("handCalibration.calibration.resetTouch")}
              </Text>
            </Pressable>
          </View>

          {estimatedFromTouch ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                onApplyTouchCalibration(
                  estimatedFromTouch.pxPerMmX,
                  estimatedFromTouch.pxPerMmY,
                  touchState.edgeBowFlag,
                )
              }
              className="min-h-[48px] items-center justify-center rounded-xl bg-emerald-600 px-4"
            >
              <Text className="text-sm font-semibold text-white">
                {t("handCalibration.calibration.applyTouchResult")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View className="gap-3">
          {/* Continuous slider replaces multi-button ±0.5 mm rows */}
          <SmoothRangeSlider
            value={currentCardWidthMm}
            min={Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.minScale)}
            max={Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.maxScale)}
            step={INTERACTION_DEFAULTS.cardFineStepMm}
            isRtl={isRtl}
            label={t("handCalibration.flow.cardSizeSliderLabel")}
            formatValue={(val) =>
              t("handCalibration.measurement.mmValue", {
                val: val.toFixed(1),
              })
            }
            accessibilityLabel={t("handCalibration.flow.cardSizeSliderA11y")}
            minusAccessibilityLabel={t("handCalibration.calibration.fineMinus")}
            plusAccessibilityLabel={t("handCalibration.calibration.finePlus")}
            onDragStart={onGestureStart}
            onDragEnd={onGestureEnd}
            onChange={(nextWidthMm) => {
              const deltaMm = nextWidthMm - latestWidthMmRef.current;
              if (Math.abs(deltaMm) >= 0.05) {
                latestWidthMmRef.current = nextWidthMm;
                onTuneCardMm(deltaMm, aspectLock);
              }
            }}
          />

          <Text className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.flow.cardGestureHint")}
          </Text>

          {/* Compact 2-action secondary strip: Rotate & Undo */}
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={onRotate90}
              className="min-h-[44px] flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900"
            >
              <Ionicons
                name="refresh-outline"
                size={16}
                color={isDark ? "#e5e5e5" : "#262626"}
              />
              <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                {t("handCalibration.calibration.rotate90")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={!canUndo}
              onPress={onUndo}
              className={`min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-xl border px-4 ${
                canUndo
                  ? "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
                  : "border-neutral-200 opacity-40 dark:border-neutral-800"
              }`}
            >
              <Ionicons
                name="arrow-undo-outline"
                size={16}
                color={isDark ? "#e5e5e5" : "#262626"}
              />
              <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                {t("handCalibration.measurement.undo")}
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Progressive Disclosure: Advanced Calibration Options */}
      <View className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showMoreOptions }}
          onPress={() => setShowMoreOptions((prev) => !prev)}
          className="min-h-[44px] flex-row items-center justify-between px-1"
        >
          <Text className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            {t("handCalibration.flow.moreCalibrationOptions")}
          </Text>
          <Ionicons
            name={showMoreOptions ? "chevron-up" : "chevron-down"}
            size={18}
            color={isDark ? "#a3a3a3" : "#525252"}
          />
        </Pressable>

        {showMoreOptions ? (
          <View className="gap-3 pt-2">
            {/* Alternative calibration methods */}
            <View className="flex-row flex-wrap gap-2">
              {methodOptions.map((method) => {
                const active = screen.method === method;
                return (
                  <Pressable
                    key={method}
                    accessibilityRole="button"
                    onPress={() => onSelectMethod(method)}
                    className={`min-h-[44px] min-w-[46%] flex-1 items-center justify-center rounded-xl border px-3 ${
                      active
                        ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                        : "border-neutral-300 dark:border-neutral-700"
                    }`}
                  >
                    <Text
                      numberOfLines={1}
                      className={`text-xs font-semibold ${
                        active
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-neutral-700 dark:text-neutral-300"
                      }`}
                    >
                      {t(`handCalibration.methods.${method}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Aspect Lock & Pivot Lock */}
            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={() => setAspectLock((prev) => !prev)}
                className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
                  aspectLock
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 dark:border-neutral-700"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    aspectLock
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {t("handCalibration.calibration.aspectLock")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={onTogglePivotLock}
                className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
                  screen.pivotLock
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 dark:border-neutral-700"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    screen.pivotLock
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {t("handCalibration.calibration.pivotLock")}
                </Text>
              </Pressable>
            </View>

            {/* Isolated zoom & technical specs */}
            <View className="gap-1 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/70">
              <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                <Text
                  className="text-[11px] text-neutral-600 dark:text-neutral-400"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handCalibration.calibration.browserZoomLabel", {
                    zoom: screen.browserZoom.toFixed(2),
                  })}
                </Text>
                <Text className="text-[11px] text-neutral-400">
                  {t("handCalibration.common.separator")}
                </Text>
                <Text
                  className="text-[11px] text-neutral-600 dark:text-neutral-400"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handCalibration.calibration.cardScaleLabel", {
                    scale: screen.cardScale.toFixed(2),
                  })}
                </Text>
              </View>
              <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                <Text
                  className="text-[11px] text-neutral-500 dark:text-neutral-400"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handCalibration.calibration.toleranceLabel", {
                    mm: screen.cardFitToleranceMm.toFixed(2),
                  })}
                </Text>
                <Text className="text-[11px] text-neutral-400">
                  {t("handCalibration.common.separator")}
                </Text>
                <Text
                  className="text-[11px] text-neutral-500 dark:text-neutral-400"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handCalibration.calibration.generationLabel", {
                    gen: screen.generationId,
                  })}
                </Text>
              </View>
              <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {t("handCalibration.calibration.zoomSeparatedNote")}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

export default CardCalibrationStage;
