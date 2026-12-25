import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
  DominantHand,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import {
  HAND_SILHOUETTE_PRESETS,
  clampHandSilhouetteScale,
  computeHandSilhouetteMetrics,
  computeThumbTipNudge,
  type HandSilhouetteMetrics,
  type HandSilhouettePresetKey,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import {
  applyNormalizedResizeEvent,
  createPointerResponderAdapter,
  createResizeGestureAccumulator,
  type PointerResponderAdapter,
  type ResizeGestureAccumulator,
} from "./cardCalibrationGestures";
import {
  computeSilhouetteStageGeometry,
  RESIZE_STABILITY_THRESHOLD,
  SHAPE_HANDLE_CONFIGS,
  type SilhouetteStageGeometry,
} from "./silhouetteGeometry";
import {
  SilhouetteCanvas,
  SilhouettePresetsAndReadout,
  SilhouetteTopBar,
} from "./SilhouetteSections";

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

export const useSilhouetteController = (
  props: ResizableHandSilhouetteProps,
) => {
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

  const stageGeometry: SilhouetteStageGeometry =
    computeSilhouetteStageGeometry({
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

export const ResizableHandSilhouette: React.FC<ResizableHandSilhouetteProps> = (
  props,
) => {
  const ctrl = useSilhouetteController(props);

  return (
    <View className="gap-3">
      <SilhouetteTopBar ctrl={ctrl} />
      <SilhouetteCanvas ctrl={ctrl} />
      <SilhouettePresetsAndReadout ctrl={ctrl} />
    </View>
  );
};

export default ResizableHandSilhouette;
