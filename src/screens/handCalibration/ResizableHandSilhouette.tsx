import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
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
  /** Subtle anatomical joint / palmar / nail contour lines */
  detailPath?: string;
  /** Horizontal width caliper guide */
  hGuide: { x1: number; y: number; x2: number };
  /** Vertical length caliper guide */
  vGuide: { x: number; y1: number; y2: number };
  wristRect?: { x: number; y: number; w: number; h: number };
  thumbAnchors?: { x1: number; y1: number; x2: number; y2: number };
}

/**
 * Anatomical vector silhouettes (right-hand orientation; mirrored cleanly for left hand).
 * Proportions follow natural human hand anthropometry (palm ~54% of total hand length,
 * tapered thenar/hypothenar curves, realistic finger web saddles, and asymmetric thumb).
 */
const SHAPE_SPECS: Record<ResizableHandShapeKind, ShapeGeometrySpec> = {
  hand: {
    viewBoxW: 240,
    viewBoxH: 300,
    outlinePath:
      "M 78 292 C 74 268, 66 248, 54 228 C 38 206, 22 182, 16 158 C 12 146, 20 138, 30 142 C 39 146, 48 158, 56 172 C 62 182, 68 186, 71 182 L 71 74 C 71 58, 78 50, 84 50 C 90 50, 97 58, 97 74 L 98 132 L 102 32 C 102 16, 109 10, 116 10 C 123 10, 130 16, 130 32 L 133 130 L 139 44 C 139 28, 146 22, 152 22 C 159 22, 165 29, 165 45 L 165 138 L 176 82 C 176 66, 183 61, 189 61 C 196 61, 201 68, 201 84 L 194 154 C 194 192, 184 222, 170 244 C 160 260, 156 276, 154 292 Z",
    detailPath:
      "M 76 168 Q 132 156, 188 172 M 74 192 C 94 208, 100 234, 94 258 M 78 272 Q 116 280, 152 272",
    hGuide: { x1: 71, y: 176, x2: 192 },
    vGuide: { x: 120, y1: 132, y2: 272 },
    wristRect: { x: 78, y: 288, w: 76, h: 4 },
  },
  palm: {
    viewBoxW: 220,
    viewBoxH: 240,
    // Focused anatomical palm: metacarpal knuckle ridge + thumb-base saddle + thenar/hypothenar curves + wrist
    outlinePath:
      "M 64 230 C 60 206, 52 186, 36 164 C 24 148, 22 132, 32 124 C 42 116, 54 126, 62 140 C 64 106, 66 72, 74 52 C 80 42, 92 40, 100 44 C 106 34, 122 34, 128 44 C 136 38, 150 40, 156 50 C 166 48, 178 56, 182 72 C 188 108, 186 154, 172 190 C 162 210, 158 220, 156 230 Z",
    detailPath:
      "M 70 76 Q 124 66, 176 82 M 64 114 Q 120 116, 178 136 M 64 114 C 94 130, 104 164, 96 206 M 66 212 Q 110 220, 154 212",
    hGuide: { x1: 58, y: 118, x2: 185 },
    vGuide: { x: 114, y1: 38, y2: 214 },
    wristRect: { x: 64, y: 226, w: 92, h: 4 },
  },
  fist: {
    viewBoxW: 220,
    viewBoxH: 220,
    // Closed fist with 4 distinct curled finger knuckle crests, wrapped thumb, and wrist cuff
    outlinePath:
      "M 66 210 C 62 186, 52 172, 38 156 C 24 138, 22 110, 32 86 C 36 74, 44 66, 54 62 C 54 40, 66 26, 82 26 C 90 16, 110 16, 118 26 C 128 18, 146 20, 152 32 C 166 30, 180 42, 182 64 C 190 88, 190 122, 180 150 C 172 172, 160 184, 156 210 Z",
    detailPath:
      "M 82 26 C 84 52, 84 74, 82 94 M 118 26 C 119 54, 119 76, 117 96 M 152 32 C 152 56, 150 76, 148 94 M 54 92 C 88 102, 142 100, 180 88 M 34 114 C 54 98, 92 102, 112 118 C 122 128, 116 146, 94 150 C 72 154, 48 144, 34 128",
    hGuide: { x1: 28, y: 114, x2: 186 },
    vGuide: { x: 110, y1: 20, y2: 190 },
    wristRect: { x: 66, y: 206, w: 90, h: 4 },
  },
  thumb: {
    viewBoxW: 180,
    viewBoxH: 240,
    // Asymmetric anatomical thumb with nail bed, IP joint waist, pad curve, and thenar base flare
    outlinePath:
      "M 48 228 C 46 196, 48 164, 54 134 C 56 116, 54 98, 56 76 C 58 46, 72 20, 92 18 C 114 16, 128 36, 128 64 C 128 86, 118 106, 114 124 C 112 140, 120 162, 134 188 C 142 204, 146 216, 146 228 Z",
    detailPath:
      "M 64 46 C 65 29, 75 23, 86 23 C 97 23, 104 30, 104 46 C 100 56, 68 56, 64 46 Z M 56 112 Q 86 104, 114 114 M 58 122 Q 86 116, 112 124 M 50 184 Q 90 176, 132 186",
    hGuide: { x1: 55, y: 116, x2: 116 },
    vGuide: { x: 91, y1: 19, y2: 182 },
    thumbAnchors: { x1: 91, y1: 19, x2: 91, y2: 182 },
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
  const baseStageHeight = splitMode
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

  // Life-sized visual dimensions; the stage box automatically expands to never clip the shape
  const pxScaleX = Math.max(screen.pxPerMmX, 1);
  const { renderW, renderH } = computeVisualSilhouetteBox({
    viewBoxW: spec.viewBoxW,
    viewBoxH: spec.viewBoxH,
    scale: currentScale,
    stageWidthPx: stageWidth,
    stageHeightPx: baseStageHeight,
    shapeKind,
    cardScale: screen.cardScale,
    topInsetPx: 36,
  });

  const effectiveStageHeight = Math.max(
    baseStageHeight,
    Math.ceil(renderH + 72),
  );
  const effectiveStageWidth = Math.max(stageWidth, Math.ceil(renderW + 32));
  const needsHorizontalScroll = effectiveStageWidth > stageWidth + 2;

  // Two-finger pinch gesture (always active) + single-finger vertical drag when not scrolling horizontally
  const nativeGestureHandlers =
    Platform.OS !== "web"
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

  // Web wheel + vertical drag resize (+ Arrow/Shift keyboard nudge when in thumb mode)
  const webGestureHandlers =
    Platform.OS === "web"
      ? ({
          ...(shapeKind === "thumb" ? { tabIndex: 0 } : {}),
          onWheel: (e: any) => {
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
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

      {/* Auto-expanding outer shell with sticky top readout badge */}
      <View
        onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}
        className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
      >
        {/* Occlusion-free live badge pinned centered over the visible stage */}
        <View
          pointerEvents="none"
          className="absolute left-0 right-0 top-2.5 z-10 items-center"
        >
          <View className="flex-row items-center gap-2 rounded-full bg-white/95 px-3 py-1 shadow-sm dark:bg-neutral-900/95">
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
          {/* Expanding inner gesture surface — grows automatically so the shape is never clipped */}
          <View
            style={{
              width: effectiveStageWidth,
              height: effectiveStageHeight,
              ...(Platform.OS === "web"
                ? ({
                    touchAction: needsHorizontalScroll ? "pan-x" : "none",
                    userSelect: "none",
                    cursor: "ns-resize",
                    outlineStyle: "none",
                  } as any)
                : undefined),
            }}
            className="items-center justify-end pb-3"
            {...(nativeGestureHandlers as any)}
            {...(webGestureHandlers as any)}
          >
            {/* Subtle crosshair guides across the full expanded surface */}
            <Svg
              pointerEvents="none"
              width={effectiveStageWidth}
              height={effectiveStageHeight}
              style={{ position: "absolute", top: 0, left: 0 }}
            >
              <Line
                x1={effectiveStageWidth / 2}
                y1={38}
                x2={effectiveStageWidth / 2}
                y2={effectiveStageHeight - 10}
                stroke={guideStroke}
                strokeWidth={1}
                strokeDasharray="4,6"
              />
              <Line
                x1={10}
                y1={effectiveStageHeight / 2}
                x2={effectiveStageWidth - 10}
                y2={effectiveStageHeight / 2}
                stroke={guideStroke}
                strokeWidth={1}
                strokeDasharray="4,6"
              />
            </Svg>

            {/* Scaled Anatomical Vector Silhouette */}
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
                      opacity={0.48}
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
        </ScrollView>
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
