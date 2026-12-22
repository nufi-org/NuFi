import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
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
  computeHandSilhouetteMetrics,
  computeThumbTipNudge,
  computeVisualSilhouetteBox,
  deriveScaleFromFistWidthMm,
  deriveScaleFromPalmWidthMm,
  deriveScaleFromThumbLengthMm,
  type HandSilhouettePresetKey,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import { SmoothRangeSlider } from "./SmoothRangeSlider";

export interface ResizableHandSilhouetteProps {
  session: HandCalibrationSession;
  splitMode: boolean;
  isRtl: boolean;
  shapeKind?: ResizableHandShapeKind;
  onApplySilhouetteScale: (scale: number) => void;
  onThumbNudgeMm?: (nextLengthMm: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onQuickToggleHand?: (nextHand: DominantHand) => void;
}

interface ShapeGeometrySpec {
  viewBoxW: number;
  viewBoxH: number;
  outlinePath: string;
  /** Optional secondary contour path (e.g. tucked thumb fold, fingernail) */
  detailPath?: string;
  /** Horizontal width caliper guide */
  hGuide: { x1: number; y: number; x2: number };
  /** Vertical length caliper guide */
  vGuide: { x: number; y1: number; y2: number };
  wristRect?: { x: number; y: number; w: number; h: number };
  thumbAnchors?: { x1: number; y1: number; x2: number; y2: number };
}

/**
 * Tight-bounded SVG silhouettes (right-hand orientation; mirrored cleanly for left hand).
 * Minimal transparent margin inside every viewBox so phone & tablet screens get max size.
 */
const SHAPE_SPECS: Record<ResizableHandShapeKind, ShapeGeometrySpec> = {
  hand: {
    viewBoxW: 200,
    viewBoxH: 220,
    outlinePath:
      "M58 214 L58 172 C42 162 28 143 13 122 C6 112 4 100 11 93 C18 86 29 90 37 101 L49 118 L46 56 C46 45 54 38 62 39 C70 40 75 48 75 58 L77 100 L82 22 C82 10 90 4 99 4 C108 4 115 10 115 22 L117 98 L124 30 C125 19 133 12 142 13 C150 14 156 22 155 33 L148 106 L160 64 C163 54 172 49 180 52 C188 55 191 64 187 74 L173 134 C168 158 159 175 147 188 L147 214 Z",
    hGuide: { x1: 51, y: 136, x2: 171 },
    vGuide: { x: 103, y1: 98, y2: 202 },
    wristRect: { x: 58, y: 210, w: 89, h: 4 },
  },
  palm: {
    viewBoxW: 180,
    viewBoxH: 195,
    // Focused palm contour (finger bases + wrist crease) so palm fills almost full phone width
    outlinePath:
      "M44 186 L44 148 C30 138 18 118 12 96 C9 85 15 74 25 75 C33 76 39 84 44 92 L46 40 C47 25 58 18 70 20 L80 22 C86 15 98 15 106 20 L118 22 C128 19 140 24 144 36 L152 60 C162 63 168 74 166 88 L158 128 C153 150 144 166 134 176 L134 186 Z",
    hGuide: { x1: 30, y: 104, x2: 158 },
    vGuide: { x: 93, y1: 24, y2: 176 },
    wristRect: { x: 44, y: 182, w: 90, h: 4 },
  },
  fist: {
    viewBoxW: 180,
    viewBoxH: 185,
    // Closed fist silhouette: 4 rounded knuckle crests across top + tucked thumb along side
    outlinePath:
      "M46 176 L46 144 C30 136 18 118 16 96 C14 78 22 64 34 58 L36 38 C37 22 50 14 63 16 C70 10 83 9 91 15 C99 9 113 10 120 17 C131 15 144 22 146 36 L150 60 C160 66 165 80 162 98 C158 124 146 140 134 150 L134 176 Z",
    detailPath:
      "M34 62 C52 54 78 60 92 78 C99 88 94 104 82 108 C65 114 44 104 34 90 M54 58 L54 88 M86 58 L86 76 M118 58 L118 82",
    hGuide: { x1: 18, y: 94, x2: 162 },
    vGuide: { x: 90, y1: 18, y2: 164 },
    wristRect: { x: 46, y: 172, w: 88, h: 4 },
  },
  thumb: {
    viewBoxW: 130,
    viewBoxH: 200,
    // Sculpted thumb silhouette from base joint to rounded tip
    outlinePath:
      "M34 188 L34 140 C30 112 31 82 35 54 C38 30 50 14 66 14 C82 14 95 29 97 54 C100 82 99 110 95 138 L95 188 Z",
    detailPath:
      "M49 34 C51 24 58 19 66 19 C74 19 81 24 83 34 L82 48 C74 52 58 52 50 48 Z M46 106 C58 102 74 102 86 106",
    hGuide: { x1: 35, y: 108, x2: 96 },
    vGuide: { x: 66, y1: 18, y2: 176 },
    thumbAnchors: { x1: 66, y1: 18, x2: 66, y2: 176 },
  },
};

const PRESET_KEYS: readonly HandSilhouettePresetKey[] = ["s", "m", "l", "xl"];

export const ResizableHandSilhouette: React.FC<ResizableHandSilhouetteProps> = ({
  session,
  splitMode,
  isRtl,
  shapeKind = "hand",
  onApplySilhouetteScale,
  onThumbNudgeMm,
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
  const spec = SHAPE_SPECS[shapeKind];

  const currentScale =
    shapeKind === "fist"
      ? deriveScaleFromFistWidthMm(handMetrics.fist.widthMm)
      : shapeKind === "thumb"
        ? deriveScaleFromThumbLengthMm(handMetrics.thumb.lengthMm)
        : deriveScaleFromPalmWidthMm(handMetrics.palm.widthMm);

  const latestScaleRef = useRef(currentScale);
  useEffect(() => {
    latestScaleRef.current = currentScale;
  }, [currentScale]);

  const [stageWidth, setStageWidth] = useState(340);
  // Generous responsive canvas (~54–60% viewport height) so real hands & hand parts match comfortably on phones
  const stageHeight = splitMode
    ? Math.min(480, Math.max(360, Math.round(windowHeight * 0.52)))
    : Math.min(600, Math.max(430, Math.round(windowHeight * 0.6)));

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

  // Linear visual sizing anchored at generous ~74% stage height for Medium (1.0×)
  const pxScaleX = Math.max(screen.pxPerMmX, 1);
  const { renderW, renderH } = computeVisualSilhouetteBox({
    viewBoxW: spec.viewBoxW,
    viewBoxH: spec.viewBoxH,
    scale: currentScale,
    stageWidthPx: stageWidth,
    stageHeightPx: stageHeight,
    topInsetPx: 36,
  });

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
              commitScale(dragStartScaleRef.current + deltaY / 240);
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

  // Web wheel + drag resize (+ Arrow/Shift keyboard nudge when in thumb mode)
  const webGestureHandlers =
    Platform.OS === "web"
      ? ({
          ...(shapeKind === "thumb" ? { tabIndex: 0 } : {}),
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
            commitScale(dragStartScaleRef.current + deltaY / 220);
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
          ...(shapeKind === "thumb" && onThumbNudgeMm
            ? {
                onKeyDown: (e: any) => {
                  if (
                    e.key === "ArrowLeft" ||
                    e.key === "ArrowRight" ||
                    e.key === "ArrowUp" ||
                    e.key === "ArrowDown"
                  ) {
                    e.preventDefault?.();
                    onGestureStart?.();
                    const nextLen = computeThumbTipNudge(
                      handMetrics.thumb.lengthMm,
                      e.key,
                      Boolean(e.shiftKey),
                    );
                    onThumbNudgeMm(nextLen);
                    onGestureEnd?.();
                  }
                },
              }
            : {}),
        } as Record<string, unknown>)
      : {};

  const outlineColor = isDark ? "#34d399" : "#059669";
  const outlineFill = isDark
    ? "rgba(52, 211, 153, 0.14)"
    : "rgba(16, 185, 129, 0.12)";
  const guideStroke = isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.16)";

  // Shape-specific copy & readout
  const hintKey =
    shapeKind === "palm"
      ? "handCalibration.silhouette.palmHint"
      : shapeKind === "fist"
        ? "handCalibration.silhouette.fistHint"
        : shapeKind === "thumb"
          ? "handCalibration.silhouette.thumbHint"
          : "handCalibration.silhouette.hint";

  const sliderLabelKey =
    shapeKind === "palm"
      ? "handCalibration.silhouette.palmSliderLabel"
      : shapeKind === "fist"
        ? "handCalibration.silhouette.fistSliderLabel"
        : shapeKind === "thumb"
          ? "handCalibration.silhouette.thumbSliderLabel"
          : "handCalibration.silhouette.sliderLabel";

  const sliderA11yKey =
    shapeKind === "palm"
      ? "handCalibration.silhouette.palmSliderA11y"
      : shapeKind === "fist"
        ? "handCalibration.silhouette.fistSliderA11y"
        : shapeKind === "thumb"
          ? "handCalibration.silhouette.thumbSliderA11y"
          : "handCalibration.silhouette.sliderA11y";

  const badgeSizeLabel =
    shapeKind === "fist"
      ? t("handCalibration.calibration.cardSizeReadout", {
          w: handMetrics.fist.widthMm.toFixed(0),
          h: handMetrics.fist.lengthMm.toFixed(0),
        })
      : shapeKind === "thumb"
        ? t("handCalibration.measurement.mmValue", {
            val: handMetrics.thumb.lengthMm.toFixed(1),
          })
        : t("handCalibration.calibration.cardSizeReadout", {
            w: handMetrics.palm.widthMm.toFixed(0),
            h: handMetrics.palm.lengthMm.toFixed(0),
          });

  const liveMetricsPreview = computeHandSilhouetteMetrics(currentScale);
  const shownPalm =
    shapeKind === "hand" ? liveMetricsPreview.palm : handMetrics.palm;
  const shownFist =
    shapeKind === "hand" ? liveMetricsPreview.fist : handMetrics.fist;
  const shownThumb =
    shapeKind === "hand" ? liveMetricsPreview.thumb : handMetrics.thumb;

  return (
    <View className="gap-3">
      {/* One-line calm instruction + 1-tap Left/Right hand mirror toggle */}
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">
          {t(hintKey)}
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

      {/* Interactive Resizable Silhouette Surface */}
      <View
        onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}
        style={{
          height: stageHeight,
          ...(Platform.OS === "web"
            ? ({
                touchAction: "none",
                userSelect: "none",
                cursor: "ns-resize",
                outlineStyle: "none",
              } as any)
            : undefined),
        }}
        className="items-center justify-end overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 pb-2 dark:border-neutral-800 dark:bg-neutral-900/70"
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
            y2={stageHeight - 10}
            stroke={guideStroke}
            strokeWidth={1}
            strokeDasharray="4,6"
          />
          <Line
            x1={10}
            y1={stageHeight / 2}
            x2={stageWidth - 10}
            y2={stageHeight / 2}
            stroke={guideStroke}
            strokeWidth={1}
            strokeDasharray="4,6"
          />
        </Svg>

        {/* Occlusion-free live badge anchored ABOVE the shape */}
        <View
          pointerEvents="none"
          className="absolute top-2.5 z-10 flex-row items-center gap-2 rounded-full bg-white/95 px-3 py-1 shadow-sm dark:bg-neutral-900/95"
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
            {badgeSizeLabel}
          </Text>
        </View>

        {/* Scaled Vector Silhouette */}
        <View
          pointerEvents="none"
          style={{ width: renderW, height: renderH }}
          className="items-center justify-center"
        >
          <Svg
            width={renderW}
            height={renderH}
            viewBox={`0 0 ${spec.viewBoxW} ${spec.viewBoxH}`}
          >
            <G
              transform={
                isLeftHand
                  ? `translate(${spec.viewBoxW}, 0) scale(-1, 1)`
                  : undefined
              }
            >
              <Path
                d={spec.outlinePath}
                fill={outlineFill}
                stroke={outlineColor}
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {spec.detailPath ? (
                <Path
                  d={spec.detailPath}
                  fill="none"
                  stroke={outlineColor}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={0.55}
                />
              ) : null}
              {/* Horizontal width caliper */}
              <Line
                x1={spec.hGuide.x1}
                y1={spec.hGuide.y}
                x2={spec.hGuide.x2}
                y2={spec.hGuide.y}
                stroke={outlineColor}
                strokeWidth={1.75}
                strokeDasharray="5,4"
                opacity={0.78}
              />
              {/* Vertical length caliper */}
              <Line
                x1={spec.vGuide.x}
                y1={spec.vGuide.y1}
                x2={spec.vGuide.x}
                y2={spec.vGuide.y2}
                stroke={outlineColor}
                strokeWidth={1.75}
                strokeDasharray="5,4"
                opacity={0.68}
              />
              {/* Thumb tip/base explicit markers */}
              {spec.thumbAnchors ? (
                <>
                  <Circle
                    cx={spec.thumbAnchors.x1}
                    cy={spec.thumbAnchors.y1}
                    r={6}
                    fill={outlineColor}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <Circle
                    cx={spec.thumbAnchors.x2}
                    cy={spec.thumbAnchors.y2}
                    r={6}
                    fill={outlineColor}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                </>
              ) : null}
              {/* Wrist base anchor */}
              {spec.wristRect ? (
                <Rect
                  x={spec.wristRect.x}
                  y={spec.wristRect.y}
                  width={spec.wristRect.w}
                  height={spec.wristRect.h}
                  rx={2}
                  fill={outlineColor}
                  opacity={0.6}
                />
              ) : null}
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
        label={t(sliderLabelKey)}
        formatValue={(v) =>
          t("handCalibration.silhouette.scaleReadout", {
            pct: Math.round(v * 100),
          })
        }
        accessibilityLabel={t(sliderA11yKey)}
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
              w: shownPalm.widthMm.toFixed(0),
              h: shownPalm.lengthMm.toFixed(0),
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
              val: shownFist.widthMm.toFixed(0),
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
              val: shownThumb.lengthMm.toFixed(0),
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
        {shapeKind === "thumb" && Platform.OS === "web"
          ? t("handCalibration.silhouette.keyboardThumbNote")
          : t("handCalibration.silhouette.gestureHint")}
        {t("handCalibration.common.separator")}
        {t("handCalibration.silhouette.zoomNote", {
          ratio: pxScaleX.toFixed(1),
        })}
      </Text>
    </View>
  );
};

export default ResizableHandSilhouette;
