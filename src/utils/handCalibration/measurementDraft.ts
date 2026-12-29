import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { INTERACTION_DEFAULTS, ISO_ID1_CARD } from "./constants";
import { computeCardFitToleranceMm } from "./touchSession";
import { applyScreenCalibrationUpdate } from "./stateMachine";

export type MeasurementStepKey = "palm" | "fist" | "thumb" | "cuppedHand";

export interface TransientAnchorPoint {
  xMm: number;
  yMm: number;
}

interface ScalarInput {
  readonly value: number;
}

type ScalarLike = number | ScalarInput;

const readScalar = (input: ScalarLike): number =>
  typeof input === "number" ? input : input.value;

const clamp = (input: ScalarLike, min: number, max: number): number =>
  Math.min(max, Math.max(min, readScalar(input)));

const round2 = (input: ScalarLike): number =>
  Math.round(readScalar(input) * 100) / 100;

export const shouldUseSplitMode = (
  viewportWidthInput: ScalarLike,
  viewportHeightPx: number,
): boolean =>
  readScalar(viewportWidthInput) < INTERACTION_DEFAULTS.smallScreenMaxWidthPx ||
  viewportHeightPx < INTERACTION_DEFAULTS.smallScreenMaxHeightPx;

/**
 * Computes physical card template size (CSS px) respecting orientationDeg,
 * cardScale, Aspect Lock, and keeping `browserZoom` strictly separate.
 *
 * Uses `pxPerMm` directly for physical readouts; `displayScaleFactor` only
 * caps overflowing cards cleanly at the stage edge.
 */
const resolveBaseCardDimensionsMm = (params: { orientationDeg: 0 | 90 }) =>
  params.orientationDeg === 0
    ? { baseWidthMm: ISO_ID1_CARD.widthMm, baseHeightMm: ISO_ID1_CARD.heightMm }
    : { baseWidthMm: ISO_ID1_CARD.heightMm, baseHeightMm: ISO_ID1_CARD.widthMm };

const resolveCssBaselinePxPerMm = (params: { safeInnerW: number }): number =>
  params.safeInnerW < 420 ? 4.0 : 3.78;

const resolveStageBasePxPerMm = (params: {
  orientationDeg: 0 | 90;
  safeInnerW: number;
}): number => {
  const { orientationDeg, safeInnerW } = params;
  const cssBaselinePxPerMm = resolveCssBaselinePxPerMm({ safeInnerW });
  if (orientationDeg !== 0) return cssBaselinePxPerMm;
  if (safeInnerW >= 420) return cssBaselinePxPerMm;
  const maxFitAtOneX = safeInnerW / Math.max(ISO_ID1_CARD.widthMm, 1);
  return Math.min(cssBaselinePxPerMm, Math.max(3.15, maxFitAtOneX * 0.94));
};

export const computeCardTemplateRenderSize = (input: {
  pxPerMmX: number;
  pxPerMmY: number;
  orientationDeg: 0 | 90;
  cardScale: number;
  aspectLock: boolean;
  maxWidthPx: number;
  maxHeightPx: number;
}): {
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
  cornerRadiusPx: number;
  displayScaleFactor: number;
} => {
  const { baseWidthMm, baseHeightMm } = resolveBaseCardDimensionsMm({
    orientationDeg: input.orientationDeg,
  });

  const widthMm = round2(baseWidthMm * input.cardScale);
  const heightMm = input.aspectLock
    ? round2(baseHeightMm * input.cardScale)
    : round2(baseHeightMm);

  const rawWidthPx = widthMm * input.pxPerMmX;
  const rawHeightPx = heightMm * input.pxPerMmY;

  const fitX = input.maxWidthPx > 0 ? input.maxWidthPx / Math.max(rawWidthPx, 1) : 1;
  const fitY =
    input.maxHeightPx > 0 ? input.maxHeightPx / Math.max(rawHeightPx, 1) : 1;
  const displayScaleFactor = Math.min(1, fitX, fitY);

  return {
    widthPx: round2(rawWidthPx * displayScaleFactor),
    heightPx: round2(rawHeightPx * displayScaleFactor),
    widthMm,
    heightMm,
    cornerRadiusPx: round2(
      ISO_ID1_CARD.cornerRadiusNominalMm *
        Math.min(input.pxPerMmX, input.pxPerMmY) *
        displayScaleFactor,
    ),
    displayScaleFactor: Math.round(displayScaleFactor * 10_000) / 10_000,
  };
};

export const CARD_STAGE_SCALE_BOUNDS = {
  minScale: 0.45,
  maxScale: 2.2,
} as const;

/**
 * Computes the on-screen card frame size (CSS px) anchored to a realistic
 * physical CSS baseline (~3.78 px/mm on desktop, ~4.0 px/mm on compact viewports)
 * WITHOUT shrinking 1.0× down by `maxScale`. This keeps 1.0× true-to-life
 * while allowing the card to grow large enough on high-DPI phones and desktops,
 * with `rulerPxPerMmX/Y` always locked to the rendered ISO ID-1 dimensions.
 */
export const computeCardStageFrameSize = (input: {
  orientationDeg: 0 | 90;
  cardScale: number;
  aspectLock: boolean;
  stageInnerWidthPx: number;
  stageInnerHeightPx: number;
}): {
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
  cornerRadiusPx: number;
  rulerPxPerMmX: number;
  rulerPxPerMmY: number;
  exceedsStageWidth: boolean;
} => {
  const { baseWidthMm, baseHeightMm } = resolveBaseCardDimensionsMm({
    orientationDeg: input.orientationDeg,
  });

  const safeScale = clamp(
    Number.isFinite(input.cardScale) ? input.cardScale : 1,
    CARD_STAGE_SCALE_BOUNDS.minScale,
    CARD_STAGE_SCALE_BOUNDS.maxScale,
  );
  const safeInnerW = Math.max(180, input.stageInnerWidthPx);
  const safeInnerH = Math.max(160, input.stageInnerHeightPx);

  const basePxPerMm = resolveStageBasePxPerMm({
    orientationDeg: input.orientationDeg,
    safeInnerW,
  });

  const widthMm = round2(baseWidthMm * safeScale);
  const heightMm = input.aspectLock
    ? round2(baseHeightMm * safeScale)
    : round2(baseHeightMm);

  const widthPx = round2(widthMm * basePxPerMm);
  const heightPx = round2(heightMm * basePxPerMm);

  return {
    widthPx,
    heightPx,
    widthMm,
    heightMm,
    cornerRadiusPx: round2(
      Math.max(
        4,
        ISO_ID1_CARD.cornerRadiusNominalMm *
          basePxPerMm *
          (input.aspectLock ? safeScale : 1),
      ),
    ),
    // Keep rulers synced to the rendered ISO card size (85.60 × 53.98 mm)
    rulerPxPerMmX: round2(Math.max(1, widthPx / baseWidthMm)),
    rulerPxPerMmY: round2(Math.max(1, heightPx / baseHeightMm)),
    exceedsStageWidth: widthPx > safeInnerW || heightPx > safeInnerH,
  };
};

/**
 * Fine-tunes ISO ID-1 card calibration by ±0.5 mm (adjusting pxPerMm/cardScale
 * without touching browserZoom).
 */
export const tuneCardWidthByMm = (
  session: HandCalibrationSession,
  deltaMm: number,
  aspectLock: boolean,
  nowIso: string,
): HandCalibrationSession => {
  const { screenCalibration: screen } = session;
  const baseWidthMm =
    screen.orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const currentWidthMm = baseWidthMm * screen.cardScale;
  const nextWidthMm = clamp(
    currentWidthMm + deltaMm,
    baseWidthMm * CARD_STAGE_SCALE_BOUNDS.minScale,
    baseWidthMm * CARD_STAGE_SCALE_BOUNDS.maxScale,
  );
  const nextCardScale = Math.round((nextWidthMm / baseWidthMm) * 10_000) / 10_000;

  const nextTolerance = computeCardFitToleranceMm({
    pxPerMmX: screen.pxPerMmX,
    pxPerMmY: screen.pxPerMmY,
    orientationDeg: screen.orientationDeg,
    pivotLock: screen.pivotLock,
    edgeBowFlag: screen.edgeBowFlag,
  });

  const nextPxPerMmX =
    Math.round(screen.pxPerMmX * (nextCardScale / screen.cardScale) * 10_000) /
    10_000;
  const nextPxPerMmY = aspectLock
    ? Math.round(
        screen.pxPerMmY * (nextCardScale / screen.cardScale) * 10_000,
      ) / 10_000
    : screen.pxPerMmY;

  return applyScreenCalibrationUpdate(
    session,
    {
      pxPerMmX: clamp(nextPxPerMmX, 0.5, 50),
      pxPerMmY: clamp(nextPxPerMmY, 0.5, 50),
      cardScale: nextCardScale,
      cardFitToleranceMm: nextTolerance,
      dwellMs: INTERACTION_DEFAULTS.dwellMs,
    },
    nowIso,
  );
};

/**
 * Instant "Switch to template" fallback preserving draft measurements and scale.
 */
export const switchToTemplatePreservingDraft = (
  session: HandCalibrationSession,
  nowIso: string,
): HandCalibrationSession => {
  const nextTolerance = computeCardFitToleranceMm({
    pxPerMmX: session.screenCalibration.pxPerMmX,
    pxPerMmY: session.screenCalibration.pxPerMmY,
    orientationDeg: session.screenCalibration.orientationDeg,
    pivotLock: session.screenCalibration.pivotLock,
    edgeBowFlag: session.screenCalibration.edgeBowFlag,
  });

  return applyScreenCalibrationUpdate(
    session,
    {
      method: "card_template",
      cardFitToleranceMm: nextTolerance,
      dwellMs: INTERACTION_DEFAULTS.dwellMs,
    },
    nowIso,
  );
};

/**
 * Derives transient palm width/length/area (mm / mm²) once at least 3 points
 * are placed. Points live ONLY in React draft state and are never persisted.
 */
export const computePalmBoundsFromPoints = (
  points: readonly TransientAnchorPoint[],
): { widthMm: number; lengthMm: number; areaMm2: number } | null => {
  if (points.length < INTERACTION_DEFAULTS.palmMinPoints) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const pt of points) {
    if (pt.xMm < minX) minX = pt.xMm;
    if (pt.xMm > maxX) maxX = pt.xMm;
    if (pt.yMm < minY) minY = pt.yMm;
    if (pt.yMm > maxY) maxY = pt.yMm;
  }

  const widthMm = round2(clamp(maxX - minX, 30, 180));
  const lengthMm = round2(clamp(maxY - minY, 40, 220));
  return {
    widthMm,
    lengthMm,
    areaMm2: Math.round(widthMm * lengthMm),
  };
};

/**
 * Keyboard nudge calculation for thumb explicit tip separation.
 * Normal Arrow keys step by 1.0 mm; Shift + Arrow uses 0.25 mm fine step.
 */
export const computeThumbTipNudge = (
  currentLengthInput: ScalarLike,
  key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
  shiftKey: boolean,
): number => {
  const step = shiftKey
    ? INTERACTION_DEFAULTS.thumbShiftArrowStepMm
    : INTERACTION_DEFAULTS.thumbArrowStepMm;
  const delta = key === "ArrowRight" || key === "ArrowUp" ? step : -step;
  return round2(clamp(readScalar(currentLengthInput) + delta, 20, 110));
};

/**
 * Guard: `non_standard_card` stays strictly temporary and cannot be promoted
 * to a reusable multi-profile reference.
 */
export const canExportAsMultiProfileReference = (
  session: Pick<HandCalibrationSession, "screenCalibration">,
): boolean => session.screenCalibration.method !== "non_standard_card";

/**
 * Resizable hand silhouette calibration bounds and nominal adult hand baseline (mm).
 * Strictly anthropometric mm dimensions only — no food catalog, densities, or states.
 */
export const HAND_SILHOUETTE_DEFAULTS = {
  basePalmWidthMm: 85,
  basePalmLengthMm: 105,
  baseFistWidthRatio: 1.04,
  baseFistLengthRatio: 0.92,
  baseThumbWidthRatio: 0.28,
  baseThumbLengthRatio: 0.57,
  minScale: 0.65,
  maxScale: 1.75,
  stepScale: 0.02,
} as const;

export const HAND_SILHOUETTE_PRESETS = {
  s: 0.85,
  m: 1.0,
  l: 1.3,
  xl: 1.65,
} as const;

export type HandSilhouettePresetKey = keyof typeof HAND_SILHOUETTE_PRESETS;
export type ResizableHandShapeKind = "hand" | "palm" | "fist" | "thumb";

export interface HandSilhouetteMetrics {
  scale: number;
  palm: {
    widthMm: number;
    lengthMm: number;
    areaMm2: number;
  };
  fist: {
    widthMm: number;
    lengthMm: number;
    areaMm2: number;
  };
  thumb: {
    widthMm: number;
    lengthMm: number;
    areaMm2: number;
  };
}

export const clampHandSilhouetteScale = (input: ScalarLike): number => {
  const scale = readScalar(input);
  if (!Number.isFinite(scale)) return 1;
  return round2(
    clamp(
      scale,
      HAND_SILHOUETTE_DEFAULTS.minScale,
      HAND_SILHOUETTE_DEFAULTS.maxScale,
    ),
  );
};

export const deriveScaleFromPalmWidthMm = (
  palmWidthInput: ScalarLike,
): number => {
  const palmWidthMm = readScalar(palmWidthInput);
  if (!Number.isFinite(palmWidthMm) || palmWidthMm <= 0) return 1;
  return clampHandSilhouetteScale(
    palmWidthMm / HAND_SILHOUETTE_DEFAULTS.basePalmWidthMm,
  );
};

export const deriveScaleFromFistWidthMm = (
  fistWidthInput: ScalarLike,
): number => {
  const fistWidthMm = readScalar(fistWidthInput);
  if (!Number.isFinite(fistWidthMm) || fistWidthMm <= 0) return 1;
  const baseFistW =
    HAND_SILHOUETTE_DEFAULTS.basePalmWidthMm *
    HAND_SILHOUETTE_DEFAULTS.baseFistWidthRatio;
  return clampHandSilhouetteScale(fistWidthMm / baseFistW);
};

export const deriveScaleFromThumbLengthMm = (
  thumbLengthInput: ScalarLike,
): number => {
  const thumbLengthMm = readScalar(thumbLengthInput);
  if (!Number.isFinite(thumbLengthMm) || thumbLengthMm <= 0) return 1;
  const baseThumbL =
    HAND_SILHOUETTE_DEFAULTS.basePalmLengthMm *
    HAND_SILHOUETTE_DEFAULTS.baseThumbLengthRatio;
  return clampHandSilhouetteScale(thumbLengthMm / baseThumbL);
};

/**
 * Derives proportional physical hand dimensions (mm / mm²) from a silhouette
 * scale factor (0.65–1.75×). Keeps measurements strictly inside safe bounds.
 */
export const computeHandSilhouetteMetrics = (
  rawScaleInput: ScalarLike,
  options?: {
    basePalmWidthMm?: number;
    basePalmLengthMm?: number;
  },
): HandSilhouetteMetrics => {
  const scale = clampHandSilhouetteScale(rawScaleInput);
  const baseW = options?.basePalmWidthMm ?? HAND_SILHOUETTE_DEFAULTS.basePalmWidthMm;
  const baseL = options?.basePalmLengthMm ?? HAND_SILHOUETTE_DEFAULTS.basePalmLengthMm;

  const palmWidthMm = round2(clamp(baseW * scale, 30, 180));
  const palmLengthMm = round2(clamp(baseL * scale, 40, 220));
  const fistWidthMm = round2(
    clamp(palmWidthMm * HAND_SILHOUETTE_DEFAULTS.baseFistWidthRatio, 40, 180),
  );
  const fistLengthMm = round2(
    clamp(palmLengthMm * HAND_SILHOUETTE_DEFAULTS.baseFistLengthRatio, 40, 180),
  );
  const thumbWidthMm = round2(
    clamp(palmWidthMm * HAND_SILHOUETTE_DEFAULTS.baseThumbWidthRatio, 12, 50),
  );
  const thumbLengthMm = round2(
    clamp(palmLengthMm * HAND_SILHOUETTE_DEFAULTS.baseThumbLengthRatio, 20, 110),
  );

  return {
    scale,
    palm: {
      widthMm: palmWidthMm,
      lengthMm: palmLengthMm,
      areaMm2: Math.round(palmWidthMm * palmLengthMm),
    },
    fist: {
      widthMm: fistWidthMm,
      lengthMm: fistLengthMm,
      areaMm2: Math.round(fistWidthMm * fistLengthMm),
    },
    thumb: {
      widthMm: thumbWidthMm,
      lengthMm: thumbLengthMm,
      areaMm2: Math.round(thumbWidthMm * thumbLengthMm),
    },
  };
};

/**
 * Computes generous, life-sized visual pixel dimensions for hand, palm, fist,
 * and thumb silhouettes. Uses physical-like baseline proportions (scaled gently
 * with calibrated cardScale) instead of squeezing down to narrow phone widths,
 * while the surrounding stage box expands automatically to avoid clipping.
 */
export const computeVisualSilhouetteBox = (input: {
  viewBoxW: number;
  viewBoxH: number;
  scale: number;
  stageWidthPx: number;
  stageHeightPx: number;
  shapeKind?: ResizableHandShapeKind;
  cardScale?: number;
  topInsetPx?: number;
}): {
  renderW: number;
  renderH: number;
} => {
  const safeScale = clampHandSilhouetteScale(input.scale);
  const safeCardScale = clamp(
    Number.isFinite(input.cardScale) ? (input.cardScale as number) : 1,
    0.75,
    1.55,
  );
  const topReserve = input.topInsetPx ?? 36;
  const availH = Math.max(280, input.stageHeightPx - topReserve);

  const aspect = input.viewBoxW / Math.max(1, input.viewBoxH);
  // Real-world visual height target (CSS px at 1.0× Medium) per shape kind
  const kind: ResizableHandShapeKind = input.shapeKind ?? "hand";
  const baseMediumByKind: Record<ResizableHandShapeKind, number> = {
    hand: Math.max(460, availH * 0.92),
    palm: Math.max(380, availH * 0.8),
    fist: Math.max(350, availH * 0.76),
    thumb: Math.max(310, availH * 0.68),
  };

  const mediumH = baseMediumByKind[kind] * safeCardScale;
  const renderH = Math.max(200, Math.round(mediumH * safeScale));
  const renderW = Math.round(renderH * aspect);
  return { renderW, renderH };
};


