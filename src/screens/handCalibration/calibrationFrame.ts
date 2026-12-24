import type {
  CalibrationMethod,
  CalibrationOrientationDeg,
  DominantHand,
  HandCalibrationSession,
} from "@/src/types/handCalibration";
import {
  CARD_STAGE_SCALE_BOUNDS,
  ISO_ID1_CARD,
  computeCardStageFrameSize,
} from "@/src/utils/handCalibration";

export type MeasurementUnit = "mm" | "cm";

export interface CalibrationShadowRegion {
  readonly shadowOpacity: number;
  readonly shadowBlurRadius: number;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly elevation: number;
}

export interface CalibrationCardGeometry {
  readonly baseWidthMm: number;
  readonly baseHeightMm: number;
  readonly currentWidthMm: number;
  readonly minWidthMm: number;
  readonly maxWidthMm: number;
  readonly cardScale: number;
  readonly orientationDeg: CalibrationOrientationDeg;
  readonly aspectLock: boolean;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly cornerRadiusPx: number;
  readonly rulerPxPerMmX: number;
  readonly rulerPxPerMmY: number;
  readonly exceedsStageWidth: boolean;
}

export interface CalibrationStageBounds {
  readonly stageWidthPx: number;
  readonly stageHeightPx: number;
  readonly effectiveStageWidthPx: number;
  readonly effectiveStageHeightPx: number;
  readonly needsHorizontalScroll: boolean;
  readonly toleranceMm: number;
}

export interface CalibrationFrame {
  readonly unit: MeasurementUnit;
  readonly method: CalibrationMethod;
  readonly dominantHand: DominantHand;
  readonly card: CalibrationCardGeometry;
  readonly handRatio: {
    readonly pxPerMmX: number;
    readonly pxPerMmY: number;
    readonly pixelAspectRatio: number;
    readonly palmWidthMm: number;
  };
  readonly shadowRegion: CalibrationShadowRegion;
  readonly stage: CalibrationStageBounds;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

export const clampNumber = (
  value: number,
  min: number,
  max: number,
  fallback: number = min,
): number => {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

export const clampAngleDeg = (rawDeg: number): CalibrationOrientationDeg => {
  if (!Number.isFinite(rawDeg)) return 0;
  const normalized = Math.abs(Math.round(rawDeg / 90) * 90) % 180;
  return normalized === 90 ? 90 : 0;
};

export const clampCropRatio = (
  value: number,
  min = 0,
  max = 1,
): number => clampNumber(value, min, max, min);

export const clampStagePoint = (
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number,
): { readonly xPx: number; readonly yPx: number } => ({
  xPx: clampNumber(xPx, 0, Math.max(0, widthPx), 0),
  yPx: clampNumber(yPx, 0, Math.max(0, heightPx), 0),
});

export const clampCardTargetWidthMm = (
  targetMm: number,
  baseWidthMm: number,
): number => {
  const safeBase = clampNumber(baseWidthMm, 30, 120, ISO_ID1_CARD.widthMm);
  const minMm = safeBase * CARD_STAGE_SCALE_BOUNDS.minScale;
  const maxMm = safeBase * CARD_STAGE_SCALE_BOUNDS.maxScale;
  return clampNumber(targetMm, minMm, maxMm, safeBase);
};

export const convertMmToUnit = (
  valueMm: number,
  unit: MeasurementUnit = "mm",
): number => {
  if (!Number.isFinite(valueMm)) return 0;
  return unit === "cm" ? round2(valueMm / 10) : round2(valueMm);
};

export const formatCalibrationDimension = (
  valueMm: number,
  unit: MeasurementUnit = "mm",
  decimals = 1,
): string => {
  const converted = convertMmToUnit(valueMm, unit);
  return converted.toFixed(Math.max(0, Math.min(3, Math.trunc(decimals))));
};

export const computeShadowStyleMetrics = (options: {
  needsRecalibration?: boolean;
  isDark?: boolean;
  confidence?: number;
  elevationPreset?: "subtle" | "elevated" | "alert";
}): CalibrationShadowRegion => {
  const isDark = Boolean(options.isDark);
  const needsRecalibration = Boolean(options.needsRecalibration);
  const safeConfidence = clampNumber(options.confidence ?? 0.9, 0, 1, 0.9);
  const preset = options.elevationPreset ?? (needsRecalibration ? "alert" : "subtle");

  const baseOpacity =
    preset === "alert"
      ? isDark
        ? 0.28
        : 0.14
      : preset === "elevated"
        ? isDark
          ? 0.24
          : 0.11
        : isDark
          ? 0.18
          : 0.08;
  const confidenceScale = 0.75 + safeConfidence * 0.25;

  return Object.freeze({
    shadowOpacity: round3(clampNumber(baseOpacity * confidenceScale, 0.04, 0.4, 0.08)),
    shadowBlurRadius: preset === "alert" ? 8 : preset === "elevated" ? 6 : 4,
    shadowOffsetX: 0,
    shadowOffsetY: preset === "alert" ? 3 : preset === "elevated" ? 2 : 1,
    elevation: preset === "alert" ? 3 : preset === "elevated" ? 2 : 1,
  });
};

export const buildCalibrationFrame = (params: {
  session: HandCalibrationSession;
  splitMode: boolean;
  windowHeightPx: number;
  stageWidthPx: number;
  aspectLock: boolean;
  unit?: MeasurementUnit;
  isDark?: boolean;
}): CalibrationFrame => {
  const { session, splitMode, aspectLock } = params;
  const safeWindowHeight = clampNumber(params.windowHeightPx, 360, 2400, 760);
  const safeStageWidth = clampNumber(params.stageWidthPx, 200, 1600, 340);
  const stageHeightPx = splitMode
    ? Math.min(440, Math.max(300, Math.round(safeWindowHeight * 0.44)))
    : Math.min(540, Math.max(340, Math.round(safeWindowHeight * 0.5)));

  const screen = session.screenCalibration;
  const orientationDeg = clampAngleDeg(screen.orientationDeg);
  const baseWidthMm =
    orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const baseHeightMm =
    orientationDeg === 0 ? ISO_ID1_CARD.heightMm : ISO_ID1_CARD.widthMm;
  const safeCardScale = clampNumber(
    screen.cardScale,
    CARD_STAGE_SCALE_BOUNDS.minScale,
    CARD_STAGE_SCALE_BOUNDS.maxScale,
    1,
  );
  const currentWidthMm = Math.round(baseWidthMm * safeCardScale * 10) / 10;

  const renderCard = computeCardStageFrameSize({
    orientationDeg,
    cardScale: safeCardScale,
    aspectLock,
    stageInnerWidthPx: Math.max(180, safeStageWidth - 16),
    stageInnerHeightPx: Math.max(160, stageHeightPx - 36),
  });

  const effectiveStageHeightPx = Math.max(
    stageHeightPx,
    Math.ceil(renderCard.heightPx + 84),
  );
  const effectiveStageWidthPx = Math.max(
    safeStageWidth,
    Math.ceil(renderCard.widthPx + 44),
  );

  const pxPerMmX = clampNumber(screen.pxPerMmX, 0.5, 50, 3.8);
  const pxPerMmY = clampNumber(screen.pxPerMmY, 0.5, 50, 3.8);

  return Object.freeze({
    unit: params.unit ?? "mm",
    method: screen.method,
    dominantHand: session.handMetrics.dominantHand,
    card: Object.freeze({
      baseWidthMm,
      baseHeightMm,
      currentWidthMm,
      minWidthMm: Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.minScale),
      maxWidthMm: Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.maxScale),
      cardScale: safeCardScale,
      orientationDeg,
      aspectLock,
      widthPx: renderCard.widthPx,
      heightPx: renderCard.heightPx,
      widthMm: renderCard.widthMm,
      heightMm: renderCard.heightMm,
      cornerRadiusPx: renderCard.cornerRadiusPx,
      rulerPxPerMmX: renderCard.rulerPxPerMmX,
      rulerPxPerMmY: renderCard.rulerPxPerMmY,
      exceedsStageWidth: renderCard.exceedsStageWidth,
    }),
    handRatio: Object.freeze({
      pxPerMmX,
      pxPerMmY,
      pixelAspectRatio: round3(pxPerMmX / Math.max(pxPerMmY, 0.001)),
      palmWidthMm: clampNumber(session.handMetrics.palm.widthMm, 30, 180, 85),
    }),
    shadowRegion: computeShadowStyleMetrics({
      isDark: params.isDark,
      confidence: screen.confidence,
      needsRecalibration:
        session.state === "needs_recheck" || session.state === "partial_recovery",
    }),
    stage: Object.freeze({
      stageWidthPx: safeStageWidth,
      stageHeightPx,
      effectiveStageWidthPx,
      effectiveStageHeightPx,
      needsHorizontalScroll:
        screen.method !== "card_touch" &&
        effectiveStageWidthPx > safeStageWidth + 2,
      toleranceMm: clampNumber(screen.cardFitToleranceMm, 0.2, 8, 1.5),
    }),
  });
};
