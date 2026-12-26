import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { Platform, useWindowDimensions } from "react-native";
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
  type ShapeHandleConfig,
  type SilhouetteStageGeometry,
} from "./silhouetteGeometry";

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

interface ScaleDraftController {
  draftScale: number | null;
  setDraftScale: (scale: number | null) => void;
  latestDraftRef: MutableRefObject<number>;
  updateDraftOrCommit: (rawScale: number, forceCommit?: boolean) => void;
  endGestureAndFlush: () => void;
  cancelDraft: () => void;
}

const useSilhouetteScaleDraft = (
  committedScale: number,
  onApplySilhouetteScale: (scale: number) => void,
  onGestureEnd?: () => void,
): ScaleDraftController => {
  const [draftScale, setDraftScale] = useState<number | null>(null);
  const latestCommittedRef = useRef(committedScale);
  const latestDraftRef = useRef(draftScale ?? committedScale);

  useEffect(() => {
    latestCommittedRef.current = committedScale;
    latestDraftRef.current = draftScale ?? committedScale;
  }, [committedScale, draftScale]);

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

  return {
    draftScale,
    setDraftScale,
    latestDraftRef,
    updateDraftOrCommit,
    endGestureAndFlush,
    cancelDraft,
  };
};

const useSilhouetteGestureController = (params: {
  scale: number;
  needsHorizontalScroll: boolean;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  updateDraftOrCommit: (rawScale: number, forceCommit?: boolean) => void;
  endGestureAndFlush: () => void;
  cancelDraft: () => void;
  latestDraftRef: MutableRefObject<number>;
}) => {
  const {
    needsHorizontalScroll,
    cancelDraft,
    endGestureAndFlush,
    latestDraftRef,
    onGestureStart,
    updateDraftOrCommit,
  } = params;
  const resizeAccRef = useRef<ResizeGestureAccumulator>(
    createResizeGestureAccumulator(params.scale),
  );
  const [adapter] = useState<PointerResponderAdapter>(() =>
    createPointerResponderAdapter(),
  );

  useEffect(() => {
    adapter.updateSink({
      shouldSetResponder: (e) =>
        !needsHorizontalScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
      shouldMoveResponder: (e) =>
        !needsHorizontalScroll || (e.nativeEvent?.touches?.length ?? 0) >= 2,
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
          wheelStep: 0.03,
          onStart: onGestureStart,
          onApplyValue: (value) =>
            updateDraftOrCommit(value, event.type === "zoom"),
          onEnd: endGestureAndFlush,
        });
      },
    });
  }, [
    adapter,
    cancelDraft,
    endGestureAndFlush,
    latestDraftRef,
    needsHorizontalScroll,
    onGestureStart,
    updateDraftOrCommit,
  ]);

  return adapter;
};

type ThumbArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

const THUMB_ARROW_KEYS = new Set<string>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

const isThumbArrowKey = (key?: string): key is ThumbArrowKey =>
  key !== undefined && THUMB_ARROW_KEYS.has(key);

const createThumbArrowHandler = (params: {
  thumbLengthMm: number;
  onThumbNudgeMm: (nextLengthMm: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
}) => {
  return (event: {
    key?: string;
    shiftKey?: boolean;
    preventDefault?: () => void;
  }) => {
    if (!isThumbArrowKey(event.key)) return;
    event.preventDefault?.();
    params.onGestureStart?.();
    params.onThumbNudgeMm(
      computeThumbTipNudge(
        params.thumbLengthMm,
        event.key,
        Boolean(event.shiftKey),
      ),
    );
    params.onGestureEnd?.();
  };
};

const buildSilhouetteThemePalette = (isDark: boolean) => ({
  outlineColor: isDark ? "#34d399" : "#059669",
  outlineFill: isDark ? "rgba(52, 211, 153, 0.14)" : "rgba(16, 185, 129, 0.12)",
  guideStroke: isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.16)",
});

const buildSilhouetteCallbacks = (params: {
  isLeftHand: boolean;
  scaleDraft: ScaleDraftController;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onQuickToggleHand?: (nextHand: DominantHand) => void;
}) => ({
  applyPreset: (key: HandSilhouettePresetKey) => {
    params.onGestureStart?.();
    params.scaleDraft.updateDraftOrCommit(HAND_SILHOUETTE_PRESETS[key], true);
    params.scaleDraft.setDraftScale(null);
    params.onGestureEnd?.();
  },
  handleSliderChange: params.scaleDraft.updateDraftOrCommit,
  handleSliderStart: params.onGestureStart,
  handleSliderEnd: params.scaleDraft.endGestureAndFlush,
  toggleDominantHand: () =>
    params.onQuickToggleHand?.(params.isLeftHand ? "right" : "left"),
});

const buildThumbKeyboardProps = (params: {
  isWeb: boolean;
  shapeKind: ResizableHandShapeKind;
  config: ShapeHandleConfig;
  handMetrics: HandCalibrationSession["handMetrics"];
  onThumbNudgeMm?: (nextLengthMm: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
}) => {
  const { isWeb, shapeKind, config, handMetrics, onThumbNudgeMm } = params;
  if (!isWeb) return {};
  if (config.supportsThumbKeyboardNudge && onThumbNudgeMm) {
    return {
      tabIndex: 0 as const,
      onKeyDown: createThumbArrowHandler({
        thumbLengthMm: handMetrics.thumb.lengthMm,
        onThumbNudgeMm,
        onGestureStart: params.onGestureStart,
        onGestureEnd: params.onGestureEnd,
      }),
    };
  }
  return shapeKind === "thumb" ? { tabIndex: 0 as const } : {};
};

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
  const { handMetrics, screenCalibration } = session;
  const committedScale = config.deriveScale(handMetrics);
  const [stageWidth, setStageWidth] = useState(340);
  const scaleDraft = useSilhouetteScaleDraft(
    committedScale,
    onApplySilhouetteScale,
    onGestureEnd,
  );
  const currentScale = scaleDraft.draftScale ?? committedScale;
  const stageGeometry: SilhouetteStageGeometry =
    computeSilhouetteStageGeometry({
      shapeKind,
      scale: currentScale,
      cardScale: screenCalibration.cardScale,
      stageWidthPx: stageWidth,
      windowHeightPx: windowHeight,
      splitMode,
    });
  const adapter = useSilhouetteGestureController({
    scale: currentScale,
    needsHorizontalScroll: stageGeometry.needsHorizontalScroll,
    onGestureStart,
    updateDraftOrCommit: scaleDraft.updateDraftOrCommit,
    endGestureAndFlush: scaleDraft.endGestureAndFlush,
    cancelDraft: scaleDraft.cancelDraft,
    latestDraftRef: scaleDraft.latestDraftRef,
  });
  const draftPreviewMetrics: HandSilhouetteMetrics =
    computeHandSilhouetteMetrics(currentScale);
  const committedMetrics: HandSilhouetteMetrics =
    computeHandSilhouetteMetrics(committedScale);
  const footerMetrics = config.useLivePreviewReadout
    ? draftPreviewMetrics
    : handMetrics;
  const isWeb = Platform.OS === "web";
  const keyboardProps = buildThumbKeyboardProps({
    isWeb,
    shapeKind,
    config,
    handMetrics,
    onThumbNudgeMm,
    onGestureStart,
    onGestureEnd,
  });
  const isLeftHand = handMetrics.dominantHand === "left";

  return {
    isDark,
    isRtl,
    config,
    shapeKind,
    isLeftHand,
    currentScale,
    committedScale,
    draftPreviewMetrics,
    committedMetrics,
    stageGeometry,
    setStageWidth,
    ...buildSilhouetteThemePalette(isDark),
    badgeSizeLabel: config.formatBadgeLabel(handMetrics, t),
    footerPalm: footerMetrics.palm,
    footerFist: footerMetrics.fist,
    footerThumb: footerMetrics.thumb,
    cuppedMedianMm: handMetrics.cuppedHand.medianMm,
    pxScaleX: Math.max(screenCalibration.pxPerMmX, 1),
    stageHandlers: {
      ...adapter.getSurfaceProps(isWeb),
      ...keyboardProps,
    },
    ...buildSilhouetteCallbacks({
      isLeftHand,
      scaleDraft,
      onGestureStart,
      onGestureEnd,
      onQuickToggleHand,
    }),
  };
};

export type SilhouetteController = ReturnType<typeof useSilhouetteController>;
