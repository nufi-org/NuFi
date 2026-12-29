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

/** Stage geometry uses stage-local Px; physical measurements use Mm. */
declare const pxBrand: unique symbol;
declare const normalized01Brand: unique symbol;
declare const mmBrand: unique symbol;
declare const degBrand: unique symbol;
declare const radBrand: unique symbol;

export type Px = number & { readonly [pxBrand]: "Px" };
export type Normalized01 = number & {
  readonly [normalized01Brand]: "Normalized01";
};
export type Mm = number & { readonly [mmBrand]: "Mm" };
export type Deg = number & { readonly [degBrand]: "Deg" };
export type Rad = number & { readonly [radBrand]: "Rad" };

/** Shared safety bounds and frame insets for card and silhouette geometry. */
export const CALIBRATION_GEOMETRY_LIMITS = Object.freeze({
  windowHeightPx: { min: 360, max: 2400, fallback: 760 },
  stageWidthPx: { min: 200, max: 1600, fallback: 340 },
  cardWidthMm: { min: 30, max: 120 },
  cardStage: {
    minContentWidthPx: 180,
    minContentHeightPx: 160,
    innerWidthInsetPx: 16,
    innerHeightInsetPx: 36,
    outerWidthInsetPx: 44,
    outerHeightInsetPx: 84,
    scrollTolerancePx: 2,
  },
  calibrationStageHeightPx: {
    split: { min: 300, max: 440, ratio: 0.44 },
    full: { min: 340, max: 540, ratio: 0.5 },
  },
  silhouetteStageHeightPx: {
    split: { min: 360, max: 480, ratio: 0.52 },
    full: { min: 430, max: 600, ratio: 0.6 },
  },
  silhouetteStage: {
    topInsetPx: 36,
    outerWidthInsetPx: 32,
    outerHeightInsetPx: 72,
    scrollTolerancePx: 2,
  },
  rounding: { dimensionScale: 10, ratioScale: 1000 },
});

interface NumericScalarInput {
  readonly value: number;
}

type NumericScalar = number | NumericScalarInput;

const readScalar = (input: NumericScalar): number =>
  typeof input === "number" ? input : input.value;

const assertNonNegativeScalar = (value: number, unit: string): void => {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${unit} must be a finite non-negative number`);
  }
  if (value < 0) {
    throw new RangeError(`${unit} must be a finite non-negative number`);
  }
};

export const px = (input: NumericScalar): Px => {
  const value = readScalar(input);
  assertNonNegativeScalar(value, "Px");
  return value as Px;
};
export const mm = (input: NumericScalar): Mm => {
  const value = readScalar(input);
  assertNonNegativeScalar(value, "Mm");
  return value as Mm;
};
export const normalized01 = (input: NumericScalar): Normalized01 => {
  const value = readScalar(input);
  if (!Number.isFinite(value)) {
    throw new RangeError("Normalized01 must be finite and between 0 and 1");
  }
  if (value < 0) {
    throw new RangeError("Normalized01 must be finite and between 0 and 1");
  }
  if (value > 1) {
    throw new RangeError("Normalized01 must be finite and between 0 and 1");
  }
  return value as Normalized01;
};
export const deg = (input: NumericScalar): Deg => {
  const value = readScalar(input);
  if (!Number.isFinite(value)) throw new RangeError("Deg must be finite");
  return value as Deg;
};
export const rad = (input: NumericScalar): Rad => {
  const value = readScalar(input);
  if (!Number.isFinite(value)) throw new RangeError("Rad must be finite");
  return value as Rad;
};

type RatioInput = number | { readonly pxPerMm: number };

const readRatio = (input: RatioInput): number => {
  if (typeof input === "number") return input;
  return input.pxPerMm;
};

export const mmToPx = (valueMm: Mm, ratioInput: RatioInput): Px => {
  const pxPerMm = readRatio(ratioInput);
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    throw new RangeError("Pixels per millimeter must be finite and positive");
  }
  return px(valueMm * pxPerMm);
};

export const pxToMm = (valuePx: Px, ratioInput: RatioInput): Mm => {
  const pxPerMm = readRatio(ratioInput);
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    throw new RangeError("Pixels per millimeter must be finite and positive");
  }
  return mm(valuePx / pxPerMm);
};

export const degreesToRadians = (value: Deg): Rad =>
  rad((value * Math.PI) / 180);

export const radiansToDegrees = (value: Rad): Deg =>
  deg((value * 180) / Math.PI);

export interface CalibrationShadowRegion {
  readonly shadowOpacity: number;
  readonly shadowBlurRadius: number;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly elevation: number;
}

export interface CalibrationCardGeometry {
  readonly baseWidthMm: Mm;
  readonly baseHeightMm: Mm;
  readonly currentWidthMm: Mm;
  readonly minWidthMm: Mm;
  readonly maxWidthMm: Mm;
  readonly cardScale: number;
  readonly orientationDeg: CalibrationOrientationDeg;
  readonly aspectLock: boolean;
  readonly widthPx: Px;
  readonly heightPx: Px;
  readonly widthMm: Mm;
  readonly heightMm: Mm;
  readonly cornerRadiusPx: Px;
  readonly rulerPxPerMmX: number;
  readonly rulerPxPerMmY: number;
  readonly exceedsStageWidth: boolean;
}

export interface CalibrationStageBounds {
  readonly stageWidthPx: Px;
  readonly stageHeightPx: Px;
  readonly effectiveStageWidthPx: Px;
  readonly effectiveStageHeightPx: Px;
  readonly needsHorizontalScroll: boolean;
  readonly toleranceMm: Mm;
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
    readonly palmWidthMm: Mm;
  };
  readonly shadowRegion: CalibrationShadowRegion;
  readonly stage: CalibrationStageBounds;
}

const roundTo = (params: { value: number; factor: number }): number =>
  Math.round(params.value * params.factor) / params.factor;

interface ClampNumberParams {
  value: number;
  min: number;
  max: number;
  fallback?: number;
}

export const clampNumber = (
  input: number | ClampNumberParams,
  min?: number,
  max?: number,
  fallback?: number,
): number => {
  if (typeof input !== "number") {
    const fallbackValue = input.fallback ?? input.min;
    if (!Number.isFinite(input.value)) return fallbackValue;
    return Math.min(input.max, Math.max(input.min, input.value));
  }
  const minValue = min ?? 0;
  const maxValue = max ?? minValue;
  const fallbackValue = fallback ?? minValue;
  if (!Number.isFinite(input)) return fallbackValue;
  return Math.min(maxValue, Math.max(minValue, input));
};

export const clampAngleDeg = (input: NumericScalar): CalibrationOrientationDeg => {
  const rawDeg = readScalar(input);
  if (!Number.isFinite(rawDeg)) return 0;
  const normalized = Math.abs(Math.round(rawDeg / 90) * 90) % 180;
  return normalized === 90 ? 90 : 0;
};

export const clampCropRatio = (
  input: NumericScalar,
  min = 0,
  max = 1,
): number => clampNumber(readScalar(input), min, max, min);

export const clampStagePoint = (
  xInput: NumericScalar,
  yPx: number,
  widthPx: number,
  heightPx: number,
): { readonly xPx: Px; readonly yPx: Px } => ({
  xPx: px(clampNumber(readScalar(xInput), 0, Math.max(0, widthPx), 0)),
  yPx: px(clampNumber(yPx, 0, Math.max(0, heightPx), 0)),
});

export const clampCardTargetWidthMm = (
  targetInput: NumericScalar,
  baseWidthMm: number,
): number => {
  const { cardWidthMm } = CALIBRATION_GEOMETRY_LIMITS;
  const safeBase = clampNumber(
    baseWidthMm,
    cardWidthMm.min,
    cardWidthMm.max,
    ISO_ID1_CARD.widthMm,
  );
  const minMm = safeBase * CARD_STAGE_SCALE_BOUNDS.minScale;
  const maxMm = safeBase * CARD_STAGE_SCALE_BOUNDS.maxScale;
  return clampNumber(readScalar(targetInput), minMm, maxMm, safeBase);
};

export const convertMmToUnit = (
  valueInput: NumericScalar,
  unit: MeasurementUnit = "mm",
): number => {
  const valueMm = readScalar(valueInput);
  if (!Number.isFinite(valueMm)) return 0;
  return unit === "cm"
    ? roundTo({ value: valueMm / 10, factor: 100 })
    : roundTo({ value: valueMm, factor: 100 });
};

export const formatCalibrationDimension = (
  valueInput: NumericScalar,
  unit: MeasurementUnit = "mm",
  decimals = 1,
): string => {
  const converted = convertMmToUnit(valueInput, unit);
  return converted.toFixed(Math.max(0, Math.min(3, Math.trunc(decimals))));
};

const SHADOW_PRESET_METRICS = {
  alert: { darkOpacity: 0.28, lightOpacity: 0.14, blurRadius: 8, offsetY: 3, elevation: 3 },
  elevated: { darkOpacity: 0.24, lightOpacity: 0.11, blurRadius: 6, offsetY: 2, elevation: 2 },
  subtle: { darkOpacity: 0.18, lightOpacity: 0.08, blurRadius: 4, offsetY: 1, elevation: 1 },
} as const;

export const computeShadowStyleMetrics = (options: {
  needsRecalibration?: boolean;
  isDark?: boolean;
  confidence?: number;
  elevationPreset?: "subtle" | "elevated" | "alert";
}): CalibrationShadowRegion => {
  const isDark = Boolean(options.isDark);
  const safeConfidence = clampNumber(options.confidence ?? 0.9, 0, 1, 0.9);
  const preset =
    options.elevationPreset ?? (options.needsRecalibration ? "alert" : "subtle");
  const spec = SHADOW_PRESET_METRICS[preset];
  const baseOpacity = isDark ? spec.darkOpacity : spec.lightOpacity;
  const confidenceScale = 0.75 + safeConfidence * 0.25;

  return Object.freeze({
    shadowOpacity: roundTo({
      value: clampNumber(baseOpacity * confidenceScale, 0.04, 0.4, 0.08),
      factor: 1000,
    }),
    shadowBlurRadius: spec.blurRadius,
    shadowOffsetX: 0,
    shadowOffsetY: spec.offsetY,
    elevation: spec.elevation,
  });
};

const resolveStageDimensions = (params: {
  windowHeightPxInput: number;
  stageWidthPxInput: number;
  splitMode: boolean;
}) => {
  const { windowHeightPxInput, stageWidthPxInput, splitMode } = params;
  const { windowHeightPx, stageWidthPx, calibrationStageHeightPx } =
    CALIBRATION_GEOMETRY_LIMITS;
  const safeWindowHeight = clampNumber(
    windowHeightPxInput,
    windowHeightPx.min,
    windowHeightPx.max,
    windowHeightPx.fallback,
  );
  const safeStageWidth = clampNumber(
    stageWidthPxInput,
    stageWidthPx.min,
    stageWidthPx.max,
    stageWidthPx.fallback,
  );
  const heightBounds = splitMode
    ? calibrationStageHeightPx.split
    : calibrationStageHeightPx.full;
  const stageHeightPx = Math.min(
    heightBounds.max,
    Math.max(heightBounds.min, Math.round(safeWindowHeight * heightBounds.ratio)),
  );
  return { safeStageWidth, stageHeightPx };
};

const buildCardGeometry = (params: {
  orientationDeg: CalibrationOrientationDeg;
  cardScale: number;
  aspectLock: boolean;
  safeStageWidth: number;
  stageHeightPx: number;
}): CalibrationCardGeometry => {
  const { orientationDeg, aspectLock, safeStageWidth, stageHeightPx } = params;
  const {
    minContentWidthPx,
    minContentHeightPx,
    innerWidthInsetPx,
    innerHeightInsetPx,
  } = CALIBRATION_GEOMETRY_LIMITS.cardStage;
  const baseWidthMm =
    orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const baseHeightMm =
    orientationDeg === 0 ? ISO_ID1_CARD.heightMm : ISO_ID1_CARD.widthMm;
  const safeCardScale = clampNumber(
    params.cardScale,
    CARD_STAGE_SCALE_BOUNDS.minScale,
    CARD_STAGE_SCALE_BOUNDS.maxScale,
    1,
  );
  const scaleFactor = CALIBRATION_GEOMETRY_LIMITS.rounding.dimensionScale;
  const currentWidthMm = Math.round(baseWidthMm * safeCardScale * scaleFactor) / scaleFactor;
  const renderCard = computeCardStageFrameSize({
    orientationDeg,
    cardScale: safeCardScale,
    aspectLock,
    stageInnerWidthPx: Math.max(minContentWidthPx, safeStageWidth - innerWidthInsetPx),
    stageInnerHeightPx: Math.max(minContentHeightPx, stageHeightPx - innerHeightInsetPx),
  });

  return Object.freeze({
    baseWidthMm: mm(baseWidthMm),
    baseHeightMm: mm(baseHeightMm),
    currentWidthMm: mm(currentWidthMm),
    minWidthMm: mm(Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.minScale)),
    maxWidthMm: mm(Math.round(baseWidthMm * CARD_STAGE_SCALE_BOUNDS.maxScale)),
    cardScale: safeCardScale,
    orientationDeg,
    aspectLock,
    widthPx: px(renderCard.widthPx),
    heightPx: px(renderCard.heightPx),
    widthMm: mm(renderCard.widthMm),
    heightMm: mm(renderCard.heightMm),
    cornerRadiusPx: px(renderCard.cornerRadiusPx),
    rulerPxPerMmX: renderCard.rulerPxPerMmX,
    rulerPxPerMmY: renderCard.rulerPxPerMmY,
    exceedsStageWidth: renderCard.exceedsStageWidth,
  });
};

const buildHandRatioGeometry = (session: HandCalibrationSession) => {
  const pxPerMmX = clampNumber(session.screenCalibration.pxPerMmX, 0.5, 50, 3.8);
  const pxPerMmY = clampNumber(session.screenCalibration.pxPerMmY, 0.5, 50, 3.8);
  return Object.freeze({
    pxPerMmX,
    pxPerMmY,
    pixelAspectRatio: roundTo({
      value: pxPerMmX / Math.max(pxPerMmY, 0.001),
      factor: 1000,
    }),
    palmWidthMm: mm(clampNumber(session.handMetrics.palm.widthMm, 30, 180, 85)),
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
  const { outerWidthInsetPx, outerHeightInsetPx, scrollTolerancePx } =
    CALIBRATION_GEOMETRY_LIMITS.cardStage;
  const { safeStageWidth, stageHeightPx } = resolveStageDimensions({
    windowHeightPxInput: params.windowHeightPx,
    stageWidthPxInput: params.stageWidthPx,
    splitMode,
  });
  const screen = session.screenCalibration;
  const card = buildCardGeometry({
    orientationDeg: clampAngleDeg(screen.orientationDeg),
    cardScale: screen.cardScale,
    aspectLock,
    safeStageWidth,
    stageHeightPx,
  });
  const effectiveStageHeightPx = Math.max(
    stageHeightPx,
    Math.ceil(card.heightPx + outerHeightInsetPx),
  );
  const effectiveStageWidthPx = Math.max(
    safeStageWidth,
    Math.ceil(card.widthPx + outerWidthInsetPx),
  );

  return Object.freeze({
    unit: params.unit ?? "mm",
    method: screen.method,
    dominantHand: session.handMetrics.dominantHand,
    card,
    handRatio: buildHandRatioGeometry(session),
    shadowRegion: computeShadowStyleMetrics({
      isDark: params.isDark,
      confidence: screen.confidence,
      needsRecalibration:
        session.state === "needs_recheck" || session.state === "partial_recovery",
    }),
    stage: Object.freeze({
      stageWidthPx: px(safeStageWidth),
      stageHeightPx: px(stageHeightPx),
      effectiveStageWidthPx: px(effectiveStageWidthPx),
      effectiveStageHeightPx: px(effectiveStageHeightPx),
      needsHorizontalScroll:
        screen.method !== "card_touch" &&
        effectiveStageWidthPx > safeStageWidth + scrollTolerancePx,
      toleranceMm: mm(clampNumber(screen.cardFitToleranceMm, 0.2, 8, 1.5)),
    }),
  });
};
