import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { G, Line, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
  DominantHand,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import {
  HAND_SILHOUETTE_DEFAULTS,
  HAND_SILHOUETTE_PRESETS,
  clampHandSilhouetteScale,
  deriveScaleFromPalmWidthMm,
  type HandSilhouettePresetKey,
} from "@/src/utils/handCalibration";
import { SmoothRangeSlider } from "./SmoothRangeSlider";

export interface ResizableHandSilhouetteProps {
  session: HandCalibrationSession;
  splitMode: boolean;
  isRtl: boolean;
  onApplySilhouetteScale: (scale: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onQuickToggleHand?: (nextHand: DominantHand) => void;
}

const SILHOUETTE_VIEWBOX_W = 200;
const SILHOUETTE_VIEWBOX_H = 240;

/**
 * Recognizable right-hand open palm outline (mirrored cleanly when dominantHand === "left").
 * Vector coordinates only — zero image assets stored.
 */
const HAND_OUTLINE_PATH =
  "M68 228 L68 184 C54 176 42 158 29 138 C22 128 19 116 25 109 C31 102 42 106 49 116 L59 131 L56 76 C56 66 64 59 71 60 C78 61 83 68 83 78 L84 114 L87 40 C87 29 94 22 102 22 C110 22 117 29 117 40 L118 112 L123 48 C124 37 131 30 139 31 C147 32 153 39 152 50 L146 118 L155 78 C158 68 166 63 173 66 C180 69 183 77 180 87 L168 142 C164 166 156 184 146 196 L146 228 Z";

/** Horizontal palm width caliper guide across the metacarpal line */
const PALM_GUIDE_Y = 148;
const PALM_GUIDE_X1 = 60;
const PALM_GUIDE_X2 = 160;

/** Vertical palm length guide from wrist crease to middle-finger base */
const PALM_LENGTH_X = 110;
const PALM_LENGTH_Y1 = 112;
const PALM_LENGTH_Y2 = 212;

const PRESET_KEYS: readonly HandSilhouettePresetKey[] = ["s", "m", "l", "xl"];

export const ResizableHandSilhouette: React.FC<ResizableHandSilhouetteProps> = ({
  session,
  splitMode,
  isRtl,
  onApplySilhouetteScale,
  onGestureStart,
  onGestureEnd,
  onQuickToggleHand,
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  const isDark = colorScheme === "dark";

  const { handMetrics, screenCalibration: screen } = session;
  const isLeftHand = handMetrics.dominantHand === "left";

  const currentScale = deriveScaleFromPalmWidthMm(handMetrics.palm.widthMm);
  const latestScaleRef = useRef(currentScale);
  useEffect(() => {
    latestScaleRef.current = currentScale;
  }, [currentScale]);

  const [stageWidth, setStageWidth] = useState(320);
  // Spacious responsive surface (~56% viewport height) so Large & XL hands truly fit on screen
  const stageHeight = splitMode
    ? Math.min(400, Math.max(300, Math.round(windowHeight * 0.48)))
    : Math.min(540, Math.max(380, Math.round(windowHeight * 0.56)));

  // Transient pinch & drag gesture state (never persisted to storage)
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(currentScale);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartScaleRef = useRef<number>(currentScale);

  const commitScale = useCallback(
    (rawScale: number) => {
      const next = clampHandSilhouetteScale(rawScale);
      if (Math.abs(next - latestScaleRef.current) < 0.005) return;
      latestScaleRef.current = next;
      onApplySilhouetteScale(next);
    },
    [onApplySilhouetteScale],
  );

  // Linearly scale the SVG hand silhouette across [minScale..maxScale] so the
  // hand itself visibly shrinks small and grows to fill the stage for XL hands.
  const pxScaleX = Math.max(screen.pxPerMmX, 1);
  const maxFitW = Math.max(180, stageWidth - 20);
  const maxFitH = Math.max(220, stageHeight - 44);
  const widthAtMaxH = (maxFitH * SILHOUETTE_VIEWBOX_W) / SILHOUETTE_VIEWBOX_H;
  const xlRenderH =
    widthAtMaxH <= maxFitW
      ? maxFitH
      : (maxFitW * SILHOUETTE_VIEWBOX_H) / SILHOUETTE_VIEWBOX_W;
  const visualScaleRatio = currentScale / HAND_SILHOUETTE_DEFAULTS.maxScale;
  const renderH = Math.max(96, Math.round(xlRenderH * visualScaleRatio));
  const renderW = Math.round(
    (renderH * SILHOUETTE_VIEWBOX_W) / SILHOUETTE_VIEWBOX_H,
  );

  // Two-finger pinch gesture + single-finger vertical relative drag on native touchscreens
  const nativeGestureHandlers =
    Platform.OS !== "web"
      ? {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: any) => {
            onGestureStart?.();
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              pinchStartDistRef.current = Math.hypot(dx, dy);
              pinchStartScaleRef.current = latestScaleRef.current;
              dragStartYRef.current = null;
            } else {
              pinchStartDistRef.current = null;
              dragStartYRef.current = e.nativeEvent.pageY ?? 0;
              dragStartScaleRef.current = latestScaleRef.current;
            }
          },
          onResponderMove: (e: any) => {
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              const dist = Math.hypot(dx, dy);
              if (!pinchStartDistRef.current) {
                pinchStartDistRef.current = dist;
                pinchStartScaleRef.current = latestScaleRef.current;
                dragStartYRef.current = null;
              } else {
                const ratio = dist / Math.max(pinchStartDistRef.current, 1);
                commitScale(pinchStartScaleRef.current * ratio);
              }
            } else if (dragStartYRef.current !== null) {
              const deltaY = dragStartYRef.current - (e.nativeEvent.pageY ?? 0);
              commitScale(dragStartScaleRef.current + deltaY / 260);
            }
          },
          onResponderRelease: () => {
            pinchStartDistRef.current = null;
            dragStartYRef.current = null;
            onGestureEnd?.();
          },
          onResponderTerminate: () => {
            pinchStartDistRef.current = null;
            dragStartYRef.current = null;
            onGestureEnd?.();
          },
        }
      : {};

  // Web wheel + drag resize (touch-action strictly scoped to this surface)
  const webGestureHandlers =
    Platform.OS === "web"
      ? ({
          onWheel: (e: any) => {
            e.preventDefault?.();
            onGestureStart?.();
            const step = e.deltaY < 0 ? 0.03 : -0.03;
            commitScale(latestScaleRef.current + step);
            onGestureEnd?.();
          },
          onPointerDown: (e: any) => {
            if (e.button !== undefined && e.button !== 0) return;
            onGestureStart?.();
            dragStartYRef.current = e.clientY ?? 0;
            dragStartScaleRef.current = latestScaleRef.current;
            e.currentTarget?.setPointerCapture?.(e.pointerId);
          },
          onPointerMove: (e: any) => {
            if (dragStartYRef.current === null) return;
            const deltaY = dragStartYRef.current - (e.clientY ?? 0);
            commitScale(dragStartScaleRef.current + deltaY / 240);
          },
          onPointerUp: (e: any) => {
            if (dragStartYRef.current !== null) {
              dragStartYRef.current = null;
              onGestureEnd?.();
            }
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
          },
          onPointerCancel: () => {
            if (dragStartYRef.current !== null) {
              dragStartYRef.current = null;
              onGestureEnd?.();
            }
          },
        } as Record<string, unknown>)
      : {};

  const outlineColor = isDark ? "#34d399" : "#059669";
  const outlineFill = isDark
    ? "rgba(52, 211, 153, 0.14)"
    : "rgba(16, 185, 129, 0.12)";
  const guideStroke = isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.16)";

  return (
    <View className="gap-3">
      {/* One-line calm instruction + 1-tap Left/Right hand mirror toggle */}
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">
          {t("handCalibration.silhouette.hint")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("handCalibration.silhouette.flipHandHint")}
          onPress={() => onQuickToggleHand?.(isLeftHand ? "right" : "left")}
          className="min-h-[38px] flex-row items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-2.5 dark:border-neutral-700 dark:bg-neutral-900"
        >
          <Ionicons
            name="swap-horizontal-outline"
            size={14}
            color={isDark ? "#34d399" : "#059669"}
          />
          <Text className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.silhouette.handBadge", {
              hand: t(
                isLeftHand
                  ? "handCalibration.profile.handLeft"
                  : "handCalibration.profile.handRight",
              ),
            })}
          </Text>
        </Pressable>
      </View>

      {/* Interactive Resizable Hand Silhouette Surface */}
      <View
        onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}
        style={{
          height: stageHeight,
          ...(Platform.OS === "web"
            ? ({
                touchAction: "none",
                userSelect: "none",
                cursor: "ns-resize",
              } as any)
            : undefined),
        }}
        className="items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
        {...(nativeGestureHandlers as any)}
        {...(webGestureHandlers as any)}
      >
        {/* Subtle crosshair guides */}
        <Svg
          pointerEvents="none"
          width={stageWidth}
          height={stageHeight}
          style={{ position: "absolute", top: 0, left: 0 }}
        >
          <Line
            x1={stageWidth / 2}
            y1={36}
            x2={stageWidth / 2}
            y2={stageHeight - 12}
            stroke={guideStroke}
            strokeWidth={1}
            strokeDasharray="4,6"
          />
          <Line
            x1={12}
            y1={stageHeight / 2}
            x2={stageWidth - 12}
            y2={stageHeight / 2}
            stroke={guideStroke}
            strokeWidth={1}
            strokeDasharray="4,6"
          />
        </Svg>

        {/* Occlusion-free live badge anchored ABOVE the fingertips (never covered by the palm) */}
        <View
          pointerEvents="none"
          className="absolute top-2.5 flex-row items-center gap-2 rounded-full bg-white/92 px-3 py-1 shadow-sm dark:bg-neutral-900/92"
        >
          <Text
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.silhouette.scaleReadout", {
              pct: Math.round(currentScale * 100),
            })}
          </Text>
          <Text className="text-[11px] text-neutral-400">
            {t("handCalibration.common.separator")}
          </Text>
          <Text
            className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.calibration.cardSizeReadout", {
              w: handMetrics.palm.widthMm.toFixed(0),
              h: handMetrics.palm.lengthMm.toFixed(0),
            })}
          </Text>
        </View>

        {/* Scaled Hand Outline */}
        <View
          pointerEvents="none"
          style={{ width: renderW, height: renderH, marginTop: 18 }}
          className="items-center justify-center"
        >
          <Svg
            width={renderW}
            height={renderH}
            viewBox={`0 0 ${SILHOUETTE_VIEWBOX_W} ${SILHOUETTE_VIEWBOX_H}`}
          >
            <G
              transform={
                isLeftHand
                  ? `translate(${SILHOUETTE_VIEWBOX_W}, 0) scale(-1, 1)`
                  : undefined
              }
            >
              <Path
                d={HAND_OUTLINE_PATH}
                fill={outlineFill}
                stroke={outlineColor}
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Subtle palm measurement calipers */}
              <Line
                x1={PALM_GUIDE_X1}
                y1={PALM_GUIDE_Y}
                x2={PALM_GUIDE_X2}
                y2={PALM_GUIDE_Y}
                stroke={outlineColor}
                strokeWidth={1.5}
                strokeDasharray="5,4"
                opacity={0.75}
              />
              <Line
                x1={PALM_LENGTH_X}
                y1={PALM_LENGTH_Y1}
                x2={PALM_LENGTH_X}
                y2={PALM_LENGTH_Y2}
                stroke={outlineColor}
                strokeWidth={1.5}
                strokeDasharray="5,4"
                opacity={0.6}
              />
              {/* Wrist base anchor */}
              <Rect
                x={68}
                y={224}
                width={78}
                height={4}
                rx={2}
                fill={outlineColor}
                opacity={0.6}
              />
            </G>
          </Svg>
        </View>
      </View>

      {/* One-tap S / M / L / XL quick anchors (Weber's Law: fast coarse jump, then fine slider) */}
      <View className="flex-row gap-1.5">
        {PRESET_KEYS.map((key) => {
          const presetScale = HAND_SILHOUETTE_PRESETS[key];
          const active = Math.abs(currentScale - presetScale) <= 0.06;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => {
                onGestureStart?.();
                commitScale(presetScale);
                onGestureEnd?.();
              }}
              className={`min-h-[42px] flex-1 items-center justify-center rounded-xl border ${
                active
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  active
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t(`handCalibration.silhouette.presets.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Primary continuous slider (replaces multi-button rows) */}
      <SmoothRangeSlider
        value={currentScale}
        min={HAND_SILHOUETTE_DEFAULTS.minScale}
        max={HAND_SILHOUETTE_DEFAULTS.maxScale}
        step={HAND_SILHOUETTE_DEFAULTS.stepScale}
        onChange={commitScale}
        onDragStart={onGestureStart}
        onDragEnd={onGestureEnd}
        isRtl={isRtl}
        label={t("handCalibration.silhouette.sliderLabel")}
        formatValue={(v) =>
          t("handCalibration.silhouette.scaleReadout", {
            pct: Math.round(v * 100),
          })
        }
        accessibilityLabel={t("handCalibration.silhouette.sliderA11y")}
        minusAccessibilityLabel={t("handCalibration.silhouette.shrinkButton")}
        plusAccessibilityLabel={t("handCalibration.silhouette.enlargeButton")}
      />

      {/* Calm live readout row */}
      <View className="flex-row justify-between rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.palm")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.calibration.cardSizeReadout", {
              w: handMetrics.palm.widthMm.toFixed(0),
              h: handMetrics.palm.lengthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.fist")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: handMetrics.fist.widthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.thumb")}
          </Text>
          <Text
            className="text-xs font-semibold text-neutral-900 dark:text-neutral-100"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: handMetrics.thumb.lengthMm.toFixed(0),
            })}
          </Text>
        </View>
        <View className="items-center gap-0.5">
          <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {t("handCalibration.measurement.steps.cuppedHand")}
          </Text>
          <Text
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.measurement.mmValue", {
              val: handMetrics.cuppedHand.medianMm.toFixed(0),
            })}
          </Text>
        </View>
      </View>

      {/* Brief non-occluded gesture + zoom-isolation note */}
      <Text className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
        {t("handCalibration.silhouette.gestureHint")}
        {t("handCalibration.common.separator")}
        {t("handCalibration.silhouette.zoomNote", {
          ratio: pxScaleX.toFixed(1),
        })}
      </Text>
    </View>
  );
};

export default ResizableHandSilhouette;
