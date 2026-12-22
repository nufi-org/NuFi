import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { INTERACTION_DEFAULTS, ISO_ID1_CARD } from "./constants";
import { computeCardFitToleranceMm } from "./touchSession";
import { applyScreenCalibrationUpdate } from "./stateMachine";

export type MeasurementStepKey = "palm" | "fist" | "thumb" | "cuppedHand";

export interface TransientAnchorPoint {
  xMm: number;
  yMm: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round2 = (value: number): number => Math.round(value * 100) / 100;

export const shouldUseSplitMode = (
  viewportWidthPx: number,
  viewportHeightPx: number,
): boolean =>
  viewportWidthPx < INTERACTION_DEFAULTS.smallScreenMaxWidthPx ||
  viewportHeightPx < INTERACTION_DEFAULTS.smallScreenMaxHeightPx;

/**
 * Computes physical card template size (CSS px) respecting orientationDeg,
 * cardScale, Aspect Lock, and keeping `browserZoom` strictly separate.
 */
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
  const baseWidthMm =
    input.orientationDeg === 0 ? ISO_ID1_CARD.widthMm : ISO_ID1_CARD.heightMm;
  const baseHeightMm =
    input.orientationDeg === 0 ? ISO_ID1_CARD.heightMm : ISO_ID1_CARD.widthMm;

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
  const nextWidthMm = clamp(currentWidthMm + deltaMm, baseWidthMm * 0.5, baseWidthMm * 2.0);
  const nextCardScale = Math.round((nextWidthMm / baseWidthMm) * 10_000) / 10_000;

  const nextTolerance = computeCardFitToleranceMm({
    pxPerMmX: screen.pxPerMmX,
    pxPerMmY: screen.pxPerMmY,
    orientationDeg: screen.orientationDeg,
    pivotLock: screen.pivotLock,
    edgeBowFlag: screen.edgeBowFlag,
  });

  const nextPxPerMmX = Math.round((screen.pxPerMmX * (nextCardScale / screen.cardScale)) * 10_000) / 10_000;
  const nextPxPerMmY = aspectLock
    ? Math.round((screen.pxPerMmY * (nextCardScale / screen.cardScale)) * 10_000) / 10_000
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
  currentLengthMm: number,
  key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
  shiftKey: boolean,
): number => {
  const step = shiftKey
    ? INTERACTION_DEFAULTS.thumbShiftArrowStepMm
    : INTERACTION_DEFAULTS.thumbArrowStepMm;
  const delta = key === "ArrowRight" || key === "ArrowUp" ? step : -step;
  return round2(clamp(currentLengthMm + delta, 20, 110));
};

/**
 * Guard: `non_standard_card` stays strictly temporary and cannot be promoted
 * to a reusable multi-profile reference.
 */
export const canExportAsMultiProfileReference = (
  session: Pick<HandCalibrationSession, "screenCalibration">,
): boolean => session.screenCalibration.method !== "non_standard_card";
