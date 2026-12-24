import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
  DominantHand,
  HandCalibrationSession,
  HandMetrics,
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
  type HandSilhouetteMetrics,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import { clampNumber } from "./calibrationFrame";
import {
  applyNormalizedResizeEvent,
  createPointerResponderAdapter,
  createResizeGestureAccumulator,
  type PointerResponderAdapter,
  type ResizeGestureAccumulator,
} from "./cardCalibrationGestures";

export interface ShapeGeometrySpec {
  readonly viewBoxW: number;
  readonly viewBoxH: number;
  readonly outlinePath: string;
  readonly detailPath?: string;
  readonly hGuide: { readonly x1: number; readonly y: number; readonly x2: number };
  readonly vGuide: { readonly x: number; readonly y1: number; readonly y2: number };
  readonly wristRect?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly thumbAnchors?: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number };
}

export interface ShapeHandleConfig {
  readonly shapeKind: ResizableHandShapeKind;
  readonly spec: ShapeGeometrySpec;
  readonly minScale: number;
  readonly maxScale: number;
  readonly stepScale: number;
  readonly hintKey: string;
  readonly sliderLabelKey: string;
  readonly sliderA11yKey: string;
  readonly supportsThumbKeyboardNudge: boolean;
  readonly useLivePreviewReadout: boolean;
  readonly deriveScale: (metrics: HandMetrics) => number;
  readonly formatBadgeLabel: (metrics: HandMetrics, t: TFunction) => string;
}

export const RESIZE_STABILITY_THRESHOLD = 0.005;
export const SILHOUETTE_PRESET_KEYS: readonly HandSilhouettePresetKey[] = [
  "s",
  "m",
  "l",
  "xl",
];

export const SHAPE_HANDLE_CONFIGS: Record<
  ResizableHandShapeKind,
  ShapeHandleConfig
> = {
  hand: {
    shapeKind: "hand",
    spec: {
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
    minScale: HAND_SILHOUETTE_DEFAULTS.minScale,
    maxScale: HAND_SILHOUETTE_DEFAULTS.maxScale,
    stepScale: HAND_SILHOUETTE_DEFAULTS.stepScale,
    hintKey: "handCalibration.silhouette.hint",
    sliderLabelKey: "handCalibration.silhouette.sliderLabel",
    sliderA11yKey: "handCalibration.silhouette.sliderA11y",
    supportsThumbKeyboardNudge: false,
    useLivePreviewReadout: true,
    deriveScale: (m) => deriveScaleFromPalmWidthMm(m.palm.widthMm),
    formatBadgeLabel: (m, t) =>
      t("handCalibration.calibration.cardSizeReadout", {
        w: m.palm.widthMm.toFixed(0),
        h: m.palm.lengthMm.toFixed(0),
      }),
  },
  palm: {
    shapeKind: "palm",
    spec: {
      viewBoxW: 220,
      viewBoxH: 240,
      outlinePath:
        "M 64 230 C 60 206, 52 186, 36 164 C 24 148, 22 132, 32 124 C 42 116, 54 126, 62 140 C 64 106, 66 72, 74 52 C 80 42, 92 40, 100 44 C 106 34, 122 34, 128 44 C 136 38, 150 40, 156 50 C 166 48, 178 56, 182 72 C 188 108, 186 154, 172 190 C 162 210, 158 220, 156 230 Z",
      detailPath:
        "M 70 76 Q 124 66, 176 82 M 64 114 Q 120 116, 178 136 M 64 114 C 94 130, 104 164, 96 206 M 66 212 Q 110 220, 154 212",
      hGuide: { x1: 58, y: 118, x2: 185 },
      vGuide: { x: 114, y1: 38, y2: 214 },
      wristRect: { x: 64, y: 226, w: 92, h: 4 },
    },
    minScale: HAND_SILHOUETTE_DEFAULTS.minScale,
    maxScale: HAND_SILHOUETTE_DEFAULTS.maxScale,
    stepScale: HAND_SILHOUETTE_DEFAULTS.stepScale,
    hintKey: "handCalibration.silhouette.palmHint",
    sliderLabelKey: "handCalibration.silhouette.palmSliderLabel",
    sliderA11yKey: "handCalibration.silhouette.palmSliderA11y",
    supportsThumbKeyboardNudge: false,
    useLivePreviewReadout: false,
    deriveScale: (m) => deriveScaleFromPalmWidthMm(m.palm.widthMm),
    formatBadgeLabel: (m, t) =>
      t("handCalibration.calibration.cardSizeReadout", {
        w: m.palm.widthMm.toFixed(0),
        h: m.palm.lengthMm.toFixed(0),
      }),
  },
  fist: {
    shapeKind: "fist",
    spec: {
      viewBoxW: 220,
      viewBoxH: 220,
      outlinePath:
        "M 66 210 C 62 186, 52 172, 38 156 C 24 138, 22 110, 32 86 C 36 74, 44 66, 54 62 C 54 40, 66 26, 82 26 C 90 16, 110 16, 118 26 C 128 18, 146 20, 152 32 C 166 30, 180 42, 182 64 C 190 88, 190 122, 180 150 C 172 172, 160 184, 156 210 Z",
      detailPath:
        "M 82 26 C 84 52, 84 74, 82 94 M 118 26 C 119 54, 119 76, 117 96 M 152 32 C 152 56, 150 76, 148 94 M 54 92 C 88 102, 142 100, 180 88 M 34 114 C 54 98, 92 102, 112 118 C 122 128, 116 146, 94 150 C 72 154, 48 144, 34 128",
      hGuide: { x1: 28, y: 114, x2: 186 },
      vGuide: { x: 110, y1: 20, y2: 190 },
      wristRect: { x: 66, y: 206, w: 90, h: 4 },
    },
    minScale: HAND_SILHOUETTE_DEFAULTS.minScale,
    maxScale: HAND_SILHOUETTE_DEFAULTS.maxScale,
    stepScale: HAND_SILHOUETTE_DEFAULTS.stepScale,
    hintKey: "handCalibration.silhouette.fistHint",
    sliderLabelKey: "handCalibration.silhouette.fistSliderLabel",
    sliderA11yKey: "handCalibration.silhouette.fistSliderA11y",
    supportsThumbKeyboardNudge: false,
    useLivePreviewReadout: false,
    deriveScale: (m) => deriveScaleFromFistWidthMm(m.fist.widthMm),
    formatBadgeLabel: (m, t) =>
      t("handCalibration.calibration.cardSizeReadout", {
        w: m.fist.widthMm.toFixed(0),
        h: m.fist.lengthMm.toFixed(0),
      }),
  },
  thumb: {
    shapeKind: "thumb",
    spec: {
      viewBoxW: 180,
      viewBoxH: 240,
      outlinePath:
        "M 48 228 C 46 196, 48 164, 54 134 C 56 116, 54 98, 56 76 C 58 46, 72 20, 92 18 C 114 16, 128 36, 128 64 C 128 86, 118 106, 114 124 C 112 140, 120 162, 134 188 C 142 204, 146 216, 146 228 Z",
      detailPath:
        "M 64 46 C 65 29, 75 23, 86 23 C 97 23, 104 30, 104 46 C 100 56, 68 56, 64 46 Z M 56 112 Q 86 104, 114 114 M 58 122 Q 86 116, 112 124 M 50 184 Q 90 176, 132 186",
      hGuide: { x1: 55, y: 116, x2: 116 },
      vGuide: { x: 91, y1: 19, y2: 182 },
      thumbAnchors: { x1: 91, y1: 19, x2: 91, y2: 182 },
    },
    minScale: HAND_SILHOUETTE_DEFAULTS.minScale,
    maxScale: HAND_SILHOUETTE_DEFAULTS.maxScale,
    stepScale: HAND_SILHOUETTE_DEFAULTS.stepScale,
    hintKey: "handCalibration.silhouette.thumbHint",
    sliderLabelKey: "handCalibration.silhouette.thumbSliderLabel",
    sliderA11yKey: "handCalibration.silhouette.thumbSliderA11y",
    supportsThumbKeyboardNudge: true,
    useLivePreviewReadout: false,
    deriveScale: (m) => deriveScaleFromThumbLengthMm(m.thumb.lengthMm),
    formatBadgeLabel: (m, t) =>
      t("handCalibration.measurement.mmValue", {
        val: m.thumb.lengthMm.toFixed(1),
      }),
  },
};

export interface SilhouetteStageGeometry {
  readonly scale: number;
  readonly renderW: number;
  readonly renderH: number;
  readonly effectiveStageWidthPx: number;
  readonly effectiveStageHeightPx: number;
  readonly needsHorizontalScroll: boolean;
}

export const computeSilhouetteStageGeometry = (params: {
  shapeKind: ResizableHandShapeKind;
  scale: number;
  cardScale: number;
  stageWidthPx: number;
  windowHeightPx: number;
  splitMode: boolean;
}): SilhouetteStageGeometry => {
  const config = SHAPE_HANDLE_CONFIGS[params.shapeKind];
  const safeScale = clampHandSilhouetteScale(params.scale);
  const safeStageWidth = clampNumber(params.stageWidthPx, 200, 1600, 340);
  const safeWinHeight = clampNumber(params.windowHeightPx, 360, 2400, 760);
  const baseStageHeight = params.splitMode
    ? Math.min(480, Math.max(360, Math.round(safeWinHeight * 0.52)))
    : Math.min(600, Math.max(430, Math.round(safeWinHeight * 0.6)));

  const { renderW, renderH } = computeVisualSilhouetteBox({
    viewBoxW: config.spec.viewBoxW,
    viewBoxH: config.spec.viewBoxH,
    scale: safeScale,
    stageWidthPx: safeStageWidth,
    stageHeightPx: baseStageHeight,
    shapeKind: params.shapeKind,
    cardScale: params.cardScale,
    topInsetPx: 36,
  });

  const effectiveStageHeightPx = Math.max(
    baseStageHeight,
    Math.ceil(renderH + 72),
  );
  const effectiveStageWidthPx = Math.max(safeStageWidth, Math.ceil(renderW + 32));

  return {
    scale: safeScale,
    renderW,
    renderH,
    effectiveStageWidthPx,
    effectiveStageHeightPx,
    needsHorizontalScroll: effectiveStageWidthPx > safeStageWidth + 2,
  };
};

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

export const useSilhouetteController = (props: ResizableHandSilhouetteProps) => {
  const {
    session,
    splitMode,
    isRtl,
    shapeKind = "hand",
    onApplySilhouetteScale,
    onThumbNudgeMm,
    onGestureStart,
    onGestureEnd,
    onQuickToggleHand,
  } = props;
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { height: windowHeight } = useWindowDimensions();
  const isDark = colorScheme === "dark";

  const config = SHAPE_HANDLE_CONFIGS[shapeKind];
  const { handMetrics, screenCalibration: screen } = session;
  const committedScale = config.deriveScale(handMetrics);

  const [draftScale, setDraftScale] = useState<number | null>(null);
  const [stageWidth, setStageWidth] = useState(340);

  const latestCommittedRef = useRef(committedScale);
  const latestDraftRef = useRef(draftScale ?? committedScale);
  useEffect(() => {
    latestCommittedRef.current = committedScale;
    latestDraftRef.current = draftScale ?? committedScale;
  }, [committedScale, draftScale]);

  const effectiveScale = draftScale ?? committedScale;

  const updateDraftOrCommit = useCallback(
    (rawScale: number, forceCommit = false) => {
      const next = clampHandSilhouetteScale(rawScale);
      setDraftScale(next);
      latestDraftRef.current = next;
      const delta = Math.abs(next - latestCommittedRef.current);
      if (forceCommit ? delta >= 0.001 : delta >= RESIZE_STABILITY_THRESHOLD) {
        latestCommittedRef.current = next;
        onApplySilhouetteScale(next);
      }
    },
    [onApplySilhouetteScale],
  );

  const endGestureAndFlush = useCallback(() => {
    const pending = latestDraftRef.current;
    if (Math.abs(pending - latestCommittedRef.current) >= 0.001) {
      latestCommittedRef.current = pending;
      onApplySilhouetteScale(pending);
    }
    setDraftScale(null);
    onGestureEnd?.();
  }, [onApplySilhouetteScale, onGestureEnd]);

  const cancelDraft = useCallback(() => {
    setDraftScale(null);
    onGestureEnd?.();
  }, [onGestureEnd]);

  const resizeAccRef = useRef<ResizeGestureAccumulator>(
    createResizeGestureAccumulator(effectiveScale),
  );
  const [adapter] = useState<PointerResponderAdapter>(() =>
    createPointerResponderAdapter(),
  );

  const stageGeometry = computeSilhouetteStageGeometry({
    shapeKind,
    scale: effectiveScale,
    cardScale: screen.cardScale,
    stageWidthPx: stageWidth,
    windowHeightPx: windowHeight,
    splitMode,
  });

  useEffect(() => {
    const needsHScroll = stageGeometry.needsHorizontalScroll;
    adapter.updateSink({
      shouldSetResponder: (e) =>
        !needsHScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
      shouldMoveResponder: (e) =>
        !needsHScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
      onEvent: (event) => {
        if (event.type === "cancel") {
          resizeAccRef.current.dragStartY = null;
          resizeAccRef.current.pinchStartDistPx = null;
          cancelDraft();
          return;
        }
        applyNormalizedResizeEvent({
          event,
          acc: resizeAccRef.current,
          currentValue: latestDraftRef.current,
          dragDivisor: event.channel === "pointer" ? 220 : 240,
          dragMultiplicative: true,
          wheelStep: 0.03,
          onStart: onGestureStart,
          onApplyValue: (val) => updateDraftOrCommit(val, event.type === "zoom"),
          onEnd: endGestureAndFlush,
        });
      },
    });
  }, [
    adapter,
    cancelDraft,
    endGestureAndFlush,
    onGestureStart,
    stageGeometry.needsHorizontalScroll,
    updateDraftOrCommit,
  ]);

  const draftPreviewMetrics: HandSilhouetteMetrics =
    computeHandSilhouetteMetrics(effectiveScale);
  const committedMetrics: HandSilhouetteMetrics =
    computeHandSilhouetteMetrics(committedScale);

  const footerPalm = config.useLivePreviewReadout
    ? draftPreviewMetrics.palm
    : handMetrics.palm;
  const footerFist = config.useLivePreviewReadout
    ? draftPreviewMetrics.fist
    : handMetrics.fist;
  const footerThumb = config.useLivePreviewReadout
    ? draftPreviewMetrics.thumb
    : handMetrics.thumb;

  const isWeb = Platform.OS === "web";
  const keyboardProps =
    isWeb && config.supportsThumbKeyboardNudge && onThumbNudgeMm
      ? {
          tabIndex: 0 as const,
          onKeyDown: (e: {
            key?: string;
            shiftKey?: boolean;
            preventDefault?: () => void;
          }) => {
            if (
              e.key === "ArrowLeft" ||
              e.key === "ArrowRight" ||
              e.key === "ArrowUp" ||
              e.key === "ArrowDown"
            ) {
              e.preventDefault?.();
              onGestureStart?.();
              onThumbNudgeMm(
                computeThumbTipNudge(
                  handMetrics.thumb.lengthMm,
                  e.key,
                  Boolean(e.shiftKey),
                ),
              );
              onGestureEnd?.();
            }
          },
        }
      : isWeb && shapeKind === "thumb"
        ? { tabIndex: 0 as const }
        : {};

  const isLeftHand = handMetrics.dominantHand === "left";

  return {
    isDark,
    isRtl,
    config,
    shapeKind,
    isLeftHand,
    currentScale: effectiveScale,
    committedScale,
    draftPreviewMetrics,
    committedMetrics,
    stageGeometry,
    setStageWidth,
    outlineColor: isDark ? "#34d399" : "#059669",
    outlineFill: isDark ? "rgba(52, 211, 153, 0.14)" : "rgba(16, 185, 129, 0.12)",
    guideStroke: isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.16)",
    badgeSizeLabel: config.formatBadgeLabel(handMetrics, t),
    footerPalm,
    footerFist,
    footerThumb,
    cuppedMedianMm: handMetrics.cuppedHand.medianMm,
    pxScaleX: Math.max(screen.pxPerMmX, 1),
    stageHandlers: {
      ...adapter.getSurfaceProps(isWeb),
      ...keyboardProps,
    },
    applyPreset: (key: HandSilhouettePresetKey) => {
      onGestureStart?.();
      updateDraftOrCommit(HAND_SILHOUETTE_PRESETS[key], true);
      setDraftScale(null);
      onGestureEnd?.();
    },
    handleSliderChange: (nextScale: number) => updateDraftOrCommit(nextScale, false),
    handleSliderStart: onGestureStart,
    handleSliderEnd: endGestureAndFlush,
    toggleDominantHand: () => onQuickToggleHand?.(isLeftHand ? "right" : "left"),
  };
};

export type SilhouetteController = ReturnType<typeof useSilhouetteController>;
