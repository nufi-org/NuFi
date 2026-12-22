import React, { useCallback, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import Svg, { G, Line, Path, Rect } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  HAND_SILHOUETTE_DEFAULTS,
  clampHandSilhouetteScale,
  computeHandSilhouetteMetrics,
  deriveScaleFromPalmWidthMm,
} from "@/src/utils/handCalibration";
import { SmoothRangeSlider } from "./SmoothRangeSlider";

export interface ResizableHandSilhouetteProps {
  session: HandCalibrationSession;
  splitMode: boolean;
  isRtl: boolean;
  onApplySilhouetteScale: (scale: number) => void;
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

export const ResizableHandSilhouette: React.FC<ResizableHandSilhouetteProps> = ({
  session,
  splitMode,
  isRtl,
  onApplySilhouetteScale,
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const { handMetrics, screenCalibration: screen } = session;
  const isLeftHand = handMetrics.dominantHand === "left";

  const currentScale = deriveScaleFromPalmWidthMm(handMetrics.palm.widthMm);
  const preview = computeHandSilhouetteMetrics(currentScale);

  const [stageWidth, setStageWidth] = useState(300);
  const stageHeight = splitMode ? 240 : 300;

  // Transient pinch & drag gesture state (never persisted to storage)
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(currentScale);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartScaleRef = useRef<number>(currentScale);

  const commitScale = useCallback(
    (rawScale: number) => {
      const next = clampHandSilhouetteScale(rawScale);
      if (Math.abs(next - currentScale) < 0.005) return;
      onApplySilhouetteScale(next);
    },
    [currentScale, onApplySilhouetteScale],
  );

  // Compute physical silhouette size mapped via calibrated pxPerMm while fitting stage cleanly
  const pxScaleX = Math.max(screen.pxPerMmX, 1);
  const pxScaleY = Math.max(screen.pxPerMmY, 1);
  const rawHandHeightPx = preview.palm.lengthMm * 1.72 * pxScaleY;
  const rawHandWidthPx = (rawHandHeightPx * SILHOUETTE_VIEWBOX_W) / SILHOUETTE_VIEWBOX_H;

  // Display fit factor only prevents clipping off-screen; true mm readouts stay unmutated
  const maxRenderW = Math.max(120, stageWidth - 36);
  const maxRenderH = Math.max(140, stageHeight - 36);
  const fitFactor = Math.min(1, maxRenderW / Math.max(rawHandWidthPx, 1), maxRenderH / Math.max(rawHandHeightPx, 1));
  const renderW = Math.round(rawHandWidthPx * fitFactor);
  const renderH = Math.round(rawHandHeightPx * fitFactor);

  // Two-finger pinch gesture on native touchscreens
  const nativeGestureHandlers =
    Platform.OS !== "web"
      ? {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: any) => {
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              pinchStartDistRef.current = Math.hypot(dx, dy);
              pinchStartScaleRef.current = currentScale;
              dragStartYRef.current = null;
            } else {
              pinchStartDistRef.current = null;
              dragStartYRef.current = e.nativeEvent.pageY ?? 0;
              dragStartScaleRef.current = currentScale;
            }
          },
          onResponderMove: (e: any) => {
            const touches = e.nativeEvent.touches ?? [];
            if (touches.length >= 2 && pinchStartDistRef.current) {
              const dx = touches[0].pageX - touches[1].pageX;
              const dy = touches[0].pageY - touches[1].pageY;
              const dist = Math.hypot(dx, dy);
              const ratio = dist / Math.max(pinchStartDistRef.current, 1);
              commitScale(pinchStartScaleRef.current * ratio);
            } else if (dragStartYRef.current !== null) {
              // Vertical drag up enlarges silhouette, down shrinks it
              const deltaY = dragStartYRef.current - (e.nativeEvent.pageY ?? 0);
              commitScale(dragStartScaleRef.current + deltaY / 260);
            }
          },
          onResponderRelease: () => {
            pinchStartDistRef.current = null;
            dragStartYRef.current = null;
          },
          onResponderTerminate: () => {
            pinchStartDistRef.current = null;
            dragStartYRef.current = null;
          },
        }
      : {};

  // Web wheel + drag resize (touch-action strictly scoped to this surface)
  const webGestureHandlers =
    Platform.OS === "web"
      ? ({
          onWheel: (e: any) => {
            e.preventDefault?.();
            const step = e.deltaY < 0 ? 0.03 : -0.03;
            commitScale(currentScale + step);
          },
          onPointerDown: (e: any) => {
            if (e.button !== undefined && e.button !== 0) return;
            dragStartYRef.current = e.clientY ?? 0;
            dragStartScaleRef.current = currentScale;
            e.currentTarget?.setPointerCapture?.(e.pointerId);
          },
          onPointerMove: (e: any) => {
            if (dragStartYRef.current === null) return;
            const deltaY = dragStartYRef.current - (e.clientY ?? 0);
            commitScale(dragStartScaleRef.current + deltaY / 240);
          },
          onPointerUp: (e: any) => {
            dragStartYRef.current = null;
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
          },
          onPointerCancel: () => {
            dragStartYRef.current = null;
          },
        } as Record<string, unknown>)
      : {};

  const outlineColor = isDark ? "#34d399" : "#059669";
  const outlineFill = isDark
    ? "rgba(52, 211, 153, 0.14)"
    : "rgba(16, 185, 129, 0.12)";
  const guideStroke = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.2)";

  return (
    <View className="gap-3.5">
      {/* One-line calm instruction */}
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">
          {t("handCalibration.silhouette.hint")}
        </Text>
        <Text
          className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.silhouette.handBadge", {
            hand: t(
              isLeftHand
                ? "handCalibration.profile.handLeft"
                : "handCalibration.profile.handRight",
            ),
          })}
        </Text>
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
        {/* Subtle physical grid corners */}
        <Svg
          pointerEvents="none"
          width={stageWidth}
          height={stageHeight}
          style={{ position: "absolute", top: 0, left: 0 }}
        >
          <Line
            x1={stageWidth / 2}
            y1={12}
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

        {/* Scaled Hand Outline */}
        <View
          pointerEvents="none"
          style={{ width: renderW, height: renderH }}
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

        {/* Floating minimal gesture hint at bottom */}
        <View
          pointerEvents="none"
          className="absolute bottom-2.5 flex-row items-center gap-1.5 rounded-full bg-white/85 px-3 py-1 dark:bg-neutral-900/85"
        >
          <Text className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
            {t("handCalibration.silhouette.gestureHint")}
          </Text>
        </View>
      </View>

      {/* Primary continuous slider (replaces multi-button rows) */}
      <SmoothRangeSlider
        value={currentScale}
        min={HAND_SILHOUETTE_DEFAULTS.minScale}
        max={HAND_SILHOUETTE_DEFAULTS.maxScale}
        step={HAND_SILHOUETTE_DEFAULTS.stepScale}
        onChange={commitScale}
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

      {/* Brief zoom-isolation reassurance */}
      <Text className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
        {t("handCalibration.silhouette.zoomNote", {
          ratio: pxScaleX.toFixed(1),
        })}
      </Text>
    </View>
  );
};

export default ResizableHandSilhouette;
