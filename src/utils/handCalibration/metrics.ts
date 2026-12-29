import type {
  AspectRatioCheck,
  BiasDisabledReason,
  CalibrationAgeStatus,
  CalibrationOrientationDeg,
  ConsistencyWarning,
  CuppedHandBasisNoteCode,
  CuppedHandMetric,
  DisclaimerTier,
  DriftStatus,
  HandCalibrationSession,
  HandMetricKey,
  HandMetrics,
  MeasurementSource,
  OptionalCorrections,
  PalmMetric,
  ResolutionPrioritySource,
  ScreenCalibration,
  ServingMappingInput,
  UncertaintyBudget,
} from "@/src/types/handCalibration";
import {
  ASPECT_RATIO_TOLERANCE,
  BIAS_FACTOR_BOUNDS,
  BROWSER_ZOOM_TOLERANCE,
  CONFIDENCE_DECAY_POLICY,
  CONSISTENCY_THRESHOLDS,
  DRIFT_THRESHOLDS,
  HAND_CALIBRATION_VERSIONS,
  STANDARD_CARD_ASPECT_RATIO,
} from "./constants";
import { computeCalibrationFingerprint } from "./checksums";

const clamp = ({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): number => Math.min(max, Math.max(min, value));

const roundTo = ({ value, precision }: { value: number; precision: number }): number =>
  Math.round(value * precision) / precision;

export const evaluateDriftStatus = (
  driftRatio: number,
  maxDriftWarningRatio: number = DRIFT_THRESHOLDS.maxDriftWarningRatio,
  maxDriftLockRatio: number = DRIFT_THRESHOLDS.maxDriftLockRatio,
): DriftStatus => {
  if (!Number.isFinite(driftRatio) || driftRatio < 0) return "locked";
  if (driftRatio >= maxDriftLockRatio) return "locked";
  if (driftRatio >= maxDriftWarningRatio) return "warning";
  return "ok";
};

const resolveScreenDriftStatus = (screen: ScreenCalibration): DriftStatus =>
  evaluateDriftStatus(
    screen.driftRatio,
    screen.maxDriftWarningRatio,
    screen.maxDriftLockRatio,
  );

interface CorrectionsForScreenParams {
  corrections: OptionalCorrections;
  screen: ScreenCalibration;
  definitionVersion: string;
  driftStatus: DriftStatus;
}

const resolveCorrectionsForScreen = ({
  corrections,
  screen,
  definitionVersion,
  driftStatus,
}: CorrectionsForScreenParams): OptionalCorrections =>
  evaluateOptionalCorrections(
    corrections,
    screen.calibrationFingerprint,
    definitionVersion,
    driftStatus,
  );

export const computeAspectRatioCheck = ({
  measuredWidthPx,
  measuredHeightPx,
  expectedRatio = STANDARD_CARD_ASPECT_RATIO,
  tolerance = ASPECT_RATIO_TOLERANCE,
}: {
  measuredWidthPx: number;
  measuredHeightPx: number;
  expectedRatio?: number;
  tolerance?: number;
}): AspectRatioCheck => {
  const safeW = Math.max(measuredWidthPx, 1e-6);
  const safeH = Math.max(measuredHeightPx, 1e-6);
  const measuredRatio = safeW / safeH;
  const deltaRatio = Math.abs(measuredRatio - expectedRatio) / expectedRatio;
  return {
    expectedRatio: roundTo({ value: expectedRatio, precision: 10_000 }),
    measuredRatio: roundTo({ value: measuredRatio, precision: 10_000 }),
    deltaRatio: roundTo({ value: deltaRatio, precision: 10_000 }),
    passed: deltaRatio <= tolerance,
  };
};

export const clampBiasFactor = (
  rawBiasFactor: number,
): { biasFactor: number; wasClamped: boolean } => {
  if (!Number.isFinite(rawBiasFactor)) {
    return { biasFactor: BIAS_FACTOR_BOUNDS.neutral, wasClamped: true };
  }
  const clamped = clamp({
    value: rawBiasFactor,
    min: BIAS_FACTOR_BOUNDS.min,
    max: BIAS_FACTOR_BOUNDS.max,
  });
  return {
    biasFactor: roundTo({ value: clamped, precision: 10_000 }),
    wasClamped: Math.abs(clamped - rawBiasFactor) > 1e-9,
  };
};

/**
 * Evaluates optional biasFactor binding against current calibrationFingerprint,
 * definitionVersion, and drift status. Automatically disables on mismatch or drift lock.
 */
export const evaluateOptionalCorrections = (
  corrections: OptionalCorrections,
  currentFingerprint: string,
  currentDefinitionVersion: string,
  driftStatus: DriftStatus,
): OptionalCorrections => {
  const { biasFactor } = clampBiasFactor(corrections.biasFactor);

  if (driftStatus === "locked") {
    return {
      ...corrections,
      biasFactor,
      enabled: false,
      disabledReason: "drift_locked",
    };
  }

  if (
    corrections.boundDefinitionVersion !== null &&
    corrections.boundDefinitionVersion !== currentDefinitionVersion
  ) {
    return {
      ...corrections,
      biasFactor,
      enabled: false,
      disabledReason: "definition_version_changed",
    };
  }

  if (
    corrections.boundCalibrationFingerprint !== null &&
    corrections.boundCalibrationFingerprint !== currentFingerprint
  ) {
    return {
      ...corrections,
      biasFactor,
      enabled: false,
      disabledReason: "fingerprint_changed",
    };
  }

  if (!corrections.enabled) {
    return {
      ...corrections,
      biasFactor,
      disabledReason:
        corrections.disabledReason === "none"
          ? "user_disabled"
          : corrections.disabledReason,
    };
  }

  return {
    ...corrections,
    biasFactor,
    enabled: true,
    boundCalibrationFingerprint: currentFingerprint,
    boundDefinitionVersion: currentDefinitionVersion,
    disabledReason: "none",
  };
};

export interface PriorityCandidateInputs<T> {
  manualLockOnMetric?: boolean;
  manualLockValue?: T;
  cardCalibrationValue?: T;
  deviceEstimateValue?: T;
  biasFactorValue?: T;
}

/**
 * Strict precedence resolution:
 * manualLockOnMetric > card calibration > device estimate > biasFactor
 */
export const resolveByPriority = <T>(
  inputs: PriorityCandidateInputs<T>,
): { value: T | undefined; source: ResolutionPrioritySource } => {
  if (inputs.manualLockOnMetric && inputs.manualLockValue !== undefined) {
    return { value: inputs.manualLockValue, source: "manual_lock" };
  }
  if (inputs.cardCalibrationValue !== undefined) {
    return { value: inputs.cardCalibrationValue, source: "card_calibration" };
  }
  if (inputs.deviceEstimateValue !== undefined) {
    return { value: inputs.deviceEstimateValue, source: "device_estimate" };
  }
  return { value: inputs.biasFactorValue, source: "bias_factor" };
};

const CARD_SCREEN_METHODS = new Set<ScreenCalibration["method"]>([
  "card_template",
  "card_touch",
  "non_standard_card",
]);

const isCardCalibrationSource = ({
  metric,
  screen,
}: {
  metric: { manualLockOnMetric: boolean; source: MeasurementSource };
  screen: Pick<ScreenCalibration, "method">;
}): boolean => {
  if (CARD_SCREEN_METHODS.has(screen.method)) return true;
  return metric.source === "card_calibration";
};

const isDeviceEstimateSource = ({
  metric,
  screen,
}: {
  metric: { manualLockOnMetric: boolean; source: MeasurementSource };
  screen: Pick<ScreenCalibration, "method">;
}): boolean => {
  if (screen.method === "device") return true;
  return metric.source === "device_estimate";
};

export const resolveMetricSource = (
  metric: { manualLockOnMetric: boolean; source: MeasurementSource },
  screen: Pick<ScreenCalibration, "method">,
): ResolutionPrioritySource => {
  if (metric.manualLockOnMetric) {
    return "manual_lock";
  }
  if (isCardCalibrationSource({ metric, screen })) {
    return "card_calibration";
  }
  if (isDeviceEstimateSource({ metric, screen })) {
    return "device_estimate";
  }
  return "bias_factor";
};

export const resolveEffectiveBiasForMetric = ({
  metric,
  screen,
  corrections,
  currentDefinitionVersion,
}: {
  metric: { manualLockOnMetric: boolean; source: MeasurementSource };
  screen: ScreenCalibration;
  corrections: OptionalCorrections;
  currentDefinitionVersion: string;
}): {
  effectiveBiasFactor: number;
  biasApplied: boolean;
  disabledReason: BiasDisabledReason;
  source: ResolutionPrioritySource;
} => {
  const source = resolveMetricSource(metric, screen);
  const driftStatus = resolveScreenDriftStatus(screen);
  const evaluated = resolveCorrectionsForScreen({
    corrections,
    screen,
    definitionVersion: currentDefinitionVersion,
    driftStatus,
  });

  if (metric.manualLockOnMetric) {
    return {
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "superseded_by_higher_priority",
      source: "manual_lock",
    };
  }

  if (!evaluated.enabled) {
    return {
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: evaluated.disabledReason,
      source,
    };
  }

  return {
    effectiveBiasFactor: evaluated.biasFactor,
    biasApplied: Math.abs(evaluated.biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6,
    disabledReason: "none",
    source,
  };
};

interface PivotSafeAreaParams {
  insets: ScreenCalibration["safeAreaInsets"];
  nextOrientationDeg: CalibrationOrientationDeg;
}

const resolvePivotSafeArea = ({
  insets,
  nextOrientationDeg,
}: PivotSafeAreaParams): ScreenCalibration["safeAreaInsets"] => {
  if (nextOrientationDeg === 90) {
    return {
      top: insets.right,
      right: insets.bottom,
      bottom: insets.left,
      left: insets.top,
    };
  }
  return {
    top: insets.left,
    right: insets.top,
    bottom: insets.right,
    left: insets.bottom,
  };
};

interface BrowserZoomLockReasonParams {
  screen: ScreenCalibration;
  driftStatus: DriftStatus;
  drifted: boolean;
}

const resolveBrowserZoomLockReason = ({
  screen,
  driftStatus,
  drifted,
}: BrowserZoomLockReasonParams): ScreenCalibration["lockReason"] => {
  if (driftStatus === "locked") return "drift_locked";
  if (drifted && screen.lockReason === "none") return "browser_zoom_drift";
  if (!drifted && screen.lockReason === "browser_zoom_drift") return "none";
  return screen.lockReason;
};

interface ScreenDecayParams {
  screen: ScreenCalibration;
  nowIso: string;
}

const resolveScreenDecay = ({
  screen,
  nowIso,
}: ScreenDecayParams): ConfidenceDecayResult =>
  computeConfidenceDecay(screen.confidence, screen.verifiedAt, nowIso);

interface EffectiveMappingConfidenceParams {
  decay: ConfidenceDecayResult;
  handMetrics: HandMetrics;
}

const resolveEffectiveMappingConfidence = ({
  decay,
  handMetrics,
}: EffectiveMappingConfidenceParams): number =>
  roundTo({
    value: clamp({
      value: Math.min(decay.effectiveConfidence, handMetrics.palm.confidence),
      min: 0,
      max: 1,
    }),
    precision: 10_000,
  });

/**
 * Rotates screen calibration between 0° and 90°.
 * - When `pivotLock` is true: swaps pxPerMmX/Y, offsetBiasMm X/Y, and rotates safeAreaInsets;
 *   physical `calibrationFingerprint` stays invariant!
 * - When `pivotLock` is false: increments `generationId`, recomputes fingerprint (invalidating
 *   bound biasFactor), unlocks viewport, and flags `orientation_mismatch`.
 */
export const applyOrientationWithPivotLock = (
  screen: ScreenCalibration,
  nextOrientationDeg: CalibrationOrientationDeg,
): ScreenCalibration => {
  if (screen.orientationDeg === nextOrientationDeg) {
    return screen;
  }

  if (screen.pivotLock) {
    const nextSafeArea = resolvePivotSafeArea({
      insets: screen.safeAreaInsets,
      nextOrientationDeg,
    });

    const rotated: ScreenCalibration = {
      ...screen,
      orientationDeg: nextOrientationDeg,
      pxPerMmX: screen.pxPerMmY,
      pxPerMmY: screen.pxPerMmX,
      offsetBiasMm: {
        x: screen.offsetBiasMm.y,
        y: screen.offsetBiasMm.x,
      },
      safeAreaInsets: nextSafeArea,
    };

    return {
      ...rotated,
      calibrationFingerprint: computeCalibrationFingerprint(rotated),
    };
  }

  const next: ScreenCalibration = {
    ...screen,
    orientationDeg: nextOrientationDeg,
    generationId: screen.generationId + 1,
    viewportLocked: false,
    lockReason: "orientation_mismatch",
    confidence: roundTo({ value: Math.max(0.2, screen.confidence * 0.85), precision: 10_000 }),
  };

  return {
    ...next,
    calibrationFingerprint: computeCalibrationFingerprint(next),
  };
};

/**
 * Isolates browser zoom from physical calibration (`pxPerMmX`, `pxPerMmY`, `cardScale`,
 * `offsetBiasMm`, and `calibrationFingerprint` are NEVER mutated by browser zoom).
 */
export const applyBrowserZoomIsolated = ({
  screen,
  nextBrowserZoom,
}: {
  screen: ScreenCalibration;
  nextBrowserZoom: number;
}): {
  screen: ScreenCalibration;
  zoomIsolated: boolean;
  zoomDelta: number;
  physicalMmScalePreserved: true;
  isolatedDisplayScale: number;
} => {
  const safeZoom = clamp({
    value: Number.isFinite(nextBrowserZoom) ? nextBrowserZoom : 1,
    min: 0.25,
    max: 5,
  });
  const zoomDelta = roundTo({ value: Math.abs(safeZoom - 1), precision: 10_000 });
  const drifted = zoomDelta > BROWSER_ZOOM_TOLERANCE;
  const driftStatus = resolveScreenDriftStatus(screen);
  const nextLockReason = resolveBrowserZoomLockReason({
    screen,
    driftStatus,
    drifted,
  });

  return {
    screen: {
      ...screen,
      browserZoom: roundTo({ value: safeZoom, precision: 10_000 }),
      lockReason: nextLockReason,
    },
    zoomIsolated: drifted,
    zoomDelta,
    physicalMmScalePreserved: true,
    isolatedDisplayScale: roundTo({ value: 1 / safeZoom, precision: 10_000 }),
  };
};

/**
 * Converts physical pixels to mm using calibrated pxPerMm while isolating browserZoom.
 * When `applyZoomCompensation` is true, divides out browser zoom so a visually zoomed
 * pointer measurement maps back to the true unzoomed physical mm dimension.
 */
export const pxToMmIsolated = ({
  px,
  axis,
  screen,
  applyZoomCompensation = true,
}: {
  px: number;
  axis: "x" | "y";
  screen: Pick<ScreenCalibration, "pxPerMmX" | "pxPerMmY" | "browserZoom">;
  applyZoomCompensation?: boolean;
}): number => {
  const pxPerMm = axis === "x" ? screen.pxPerMmX : screen.pxPerMmY;
  const zoomFactor = applyZoomCompensation ? screen.browserZoom : 1;
  return roundTo({ value: px / Math.max(pxPerMm * zoomFactor, 1e-6), precision: 10_000 });
};

/**
 * Derives `cuppedHand` range strictly from `palm` (soft dependency, no 3D capture,
 * no food densities or states). Confidence is strictly capped at:
 * `Math.min(palm.confidence, spreadConfidence)`.
 */
export const deriveCuppedHandMetric = ({
  palm,
  spreadConfidence,
  options = {},
}: {
  palm: PalmMetric;
  spreadConfidence: number;
  options?: {
    spreadRatio?: number;
    measuredAt?: string | null;
    manualLockOnMetric?: boolean;
    palmChangedSinceLastCapture?: boolean;
    definitionVersion?: string;
  };
}): CuppedHandMetric => {
  const safeSpreadConfidence = clamp({
    value: Number.isFinite(spreadConfidence) ? spreadConfidence : 0,
    min: 0,
    max: 1,
  });
  const spreadRatio = clamp({
    value: options.spreadRatio ?? 0.14,
    min: 0.05,
    max: 0.35,
  });

  // Geometric equivalent span proxy derived purely from 2D palm dimensions (mm)
  const medianMm = roundTo({ value: palm.widthMm * 0.72 + palm.lengthMm * 0.16, precision: 100 });
  const halfSpread = medianMm * spreadRatio;
  const lowerMm = roundTo({ value: Math.max(10, medianMm - halfSpread), precision: 100 });
  const upperMm = roundTo({ value: medianMm + halfSpread, precision: 100 });

  const cappedConfidence = roundTo({
    value: Math.min(palm.confidence, safeSpreadConfidence),
    precision: 10_000,
  });

  const basisNotes: CuppedHandBasisNoteCode[] = [
    "derived_from_palm_2d",
    "soft_dependency_palm",
    "no_3d_depth_capture",
  ];
  if (safeSpreadConfidence < palm.confidence) {
    basisNotes.push("spread_confidence_capped");
  }
  if (options.palmChangedSinceLastCapture) {
    basisNotes.push("requires_recheck_on_palm_change");
  }

  return {
    mode: "derived_range",
    lowerMm,
    medianMm,
    upperMm,
    basisNotes,
    softDependency: "palm",
    spreadConfidence: roundTo({ value: safeSpreadConfidence, precision: 10_000 }),
    confidence: cappedConfidence,
    source: options.manualLockOnMetric ? "manual_lock" : palm.source,
    manualLockOnMetric: options.manualLockOnMetric ?? false,
    measuredAt: options.measuredAt ?? palm.measuredAt,
    definitionVersion: options.definitionVersion ?? palm.definitionVersion,
  };
};

const relativeDelta = ({ a, b }: { a: number; b: number }): number => {
  const base = Math.max(Math.abs(a), Math.abs(b), 1e-6);
  return Math.abs(a - b) / base;
};

type ConsistencyCheck = {
  code: ConsistencyWarning["code"];
  metric: HandMetricKey;
  delta: number;
};

type PairedConsistencyMetricKey = "palm" | "fist" | "thumb";
type ConsistencyHandMetrics = Pick<
  HandMetrics,
  "palm" | "fist" | "thumb" | "cuppedHand" | "secondaryHandMetrics"
>;

const SECONDARY_PAIR_SPECS: readonly {
  key: PairedConsistencyMetricKey;
  code: ConsistencyWarning["code"];
  metric: HandMetricKey;
}[] = [
  {
    key: "palm",
    code: "dominant_secondary_palm_mismatch",
    metric: "palm",
  },
  {
    key: "fist",
    code: "dominant_secondary_fist_mismatch",
    metric: "fist",
  },
  {
    key: "thumb",
    code: "dominant_secondary_thumb_mismatch",
    metric: "thumb",
  },
];

const computePairDelta = ({
  primary,
  secondary,
}: {
  primary: { widthMm: number; lengthMm: number };
  secondary: { widthMm: number; lengthMm: number };
}): number =>
  Math.max(
    relativeDelta({ a: primary.widthMm, b: secondary.widthMm }),
    relativeDelta({ a: primary.lengthMm, b: secondary.lengthMm }),
  );

const buildSecondaryPairCheck = ({
  handMetrics,
  secondary,
  spec,
}: {
  handMetrics: ConsistencyHandMetrics;
  secondary: NonNullable<HandMetrics["secondaryHandMetrics"]>;
  spec: (typeof SECONDARY_PAIR_SPECS)[number];
}): ConsistencyCheck | null => {
  const secondaryMetric = secondary[spec.key];
  if (!secondaryMetric) return null;
  return {
    code: spec.code,
    metric: spec.metric,
    delta: computePairDelta({
      primary: handMetrics[spec.key],
      secondary: secondaryMetric,
    }),
  };
};

const collectSecondaryChecks = (
  handMetrics: ConsistencyHandMetrics,
): ConsistencyCheck[] => {
  const secondary = handMetrics.secondaryHandMetrics;
  if (!secondary) return [];
  const checks: ConsistencyCheck[] = [];
  for (const spec of SECONDARY_PAIR_SPECS) {
    const check = buildSecondaryPairCheck({ handMetrics, secondary, spec });
    if (check) checks.push(check);
  }
  if (secondary.cuppedHand) {
    checks.push({
      code: "dominant_secondary_cupped_mismatch",
      metric: "cuppedHand",
      delta: relativeDelta({
        a: handMetrics.cuppedHand.medianMm,
        b: secondary.cuppedHand.medianMm,
      }),
    });
  }
  return checks;
};

interface ConsistencySeverityParams {
  delta: number;
}

const resolveConsistencySeverity = ({
  delta,
}: ConsistencySeverityParams): ConsistencyWarning["severity"] => {
  if (delta >= CONSISTENCY_THRESHOLDS.handDeltaHigh) return "high";
  if (delta >= CONSISTENCY_THRESHOLDS.handDeltaWarning) return "warning";
  return "info";
};

const resolveSecondaryConsistencyWarning = (
  checks: ConsistencyCheck[],
): ConsistencyWarning | undefined => {
  if (checks.length === 0) return undefined;
  checks.sort((a, b) => b.delta - a.delta);
  const worst = checks[0];
  if (worst.delta < CONSISTENCY_THRESHOLDS.handDeltaInfo) return undefined;
  const affected = checks
    .filter((c) => c.delta >= CONSISTENCY_THRESHOLDS.handDeltaInfo)
    .map((c) => c.metric);
  return {
    code: worst.code,
    severity: resolveConsistencySeverity({ delta: worst.delta }),
    deltaRatio: roundTo({ value: worst.delta, precision: 10_000 }),
    affectedMetrics: affected,
  };
};

const isRatioOutsideBounds = ({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): boolean => {
  if (value < min) return true;
  return value > max;
};

const resolveIntraHandWarning = (
  handMetrics: ConsistencyHandMetrics,
): ConsistencyWarning | undefined => {
  const palmToFist =
    handMetrics.palm.widthMm / Math.max(handMetrics.fist.widthMm, 1e-6);
  if (
    isRatioOutsideBounds({
      value: palmToFist,
      min: CONSISTENCY_THRESHOLDS.palmToFistMinRatio,
      max: CONSISTENCY_THRESHOLDS.palmToFistMaxRatio,
    })
  ) {
    return {
      code: "palm_fist_ratio_outlier",
      severity: "warning",
      deltaRatio: roundTo({ value: Math.abs(palmToFist - 1), precision: 10_000 }),
      affectedMetrics: ["palm", "fist"],
    };
  }

  const thumbToPalm =
    handMetrics.thumb.widthMm / Math.max(handMetrics.palm.widthMm, 1e-6);
  if (
    isRatioOutsideBounds({
      value: thumbToPalm,
      min: CONSISTENCY_THRESHOLDS.thumbToPalmMinRatio,
      max: CONSISTENCY_THRESHOLDS.thumbToPalmMaxRatio,
    })
  ) {
    return {
      code: "palm_thumb_ratio_outlier",
      severity: "info",
      deltaRatio: roundTo({ value: Math.abs(thumbToPalm - 0.3), precision: 10_000 }),
      affectedMetrics: ["palm", "thumb"],
    };
  }
  return undefined;
};

/**
 * Computes consistencyWarning between dominantHand and secondaryHandMetrics
 * (plus intra-hand anatomical sanity checks).
 */
export const evaluateConsistencyWarning = (
  handMetrics: ConsistencyHandMetrics,
): ConsistencyWarning | undefined => {
  const checks = collectSecondaryChecks(handMetrics);
  const secondaryWarning = resolveSecondaryConsistencyWarning(checks);
  if (secondaryWarning) return secondaryWarning;
  return resolveIntraHandWarning(handMetrics);
};

export interface ConfidenceDecayResult {
  effectiveConfidence: number;
  ageDays: number;
  calibrationAgeStatus: CalibrationAgeStatus;
  decayFactor: number;
}

/**
 * Computes time-based confidence decay with exponential half-life.
 */
export const computeConfidenceDecay = (
  baseConfidence: number,
  verifiedAtIso: string | null,
  nowIso: string,
): ConfidenceDecayResult => {
  const safeBase = clamp({
    value: Number.isFinite(baseConfidence) ? baseConfidence : 0,
    min: 0,
    max: 1,
  });
  if (!verifiedAtIso) {
    return {
      effectiveConfidence: roundTo({ value: Math.min(safeBase, CONFIDENCE_DECAY_POLICY.floor), precision: 10_000 }),
      ageDays: Infinity,
      calibrationAgeStatus: "expired",
      decayFactor: CONFIDENCE_DECAY_POLICY.floor,
    };
  }

  const verifiedMs = Date.parse(verifiedAtIso);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(verifiedMs) || !Number.isFinite(nowMs)) {
    return {
      effectiveConfidence: roundTo({ value: safeBase * CONFIDENCE_DECAY_POLICY.floor, precision: 10_000 }),
      ageDays: Infinity,
      calibrationAgeStatus: "expired",
      decayFactor: CONFIDENCE_DECAY_POLICY.floor,
    };
  }

  const ageDays = Math.max(0, (nowMs - verifiedMs) / (1000 * 60 * 60 * 24));
  const rawDecay = Math.pow(0.5, ageDays / CONFIDENCE_DECAY_POLICY.halfLifeDays);
  const decayFactor = clamp({
    value: rawDecay,
    min: CONFIDENCE_DECAY_POLICY.floor,
    max: 1,
  });
  const effectiveConfidence = roundTo({
    value: clamp({ value: safeBase * decayFactor, min: 0, max: safeBase }),
    precision: 10_000,
  });

  let calibrationAgeStatus: CalibrationAgeStatus = "expired";
  if (ageDays <= CONFIDENCE_DECAY_POLICY.freshMaxDays) {
    calibrationAgeStatus = "fresh";
  } else if (ageDays <= CONFIDENCE_DECAY_POLICY.agingMaxDays) {
    calibrationAgeStatus = "aging";
  } else if (ageDays <= CONFIDENCE_DECAY_POLICY.staleMaxDays) {
    calibrationAgeStatus = "stale";
  }

  return {
    effectiveConfidence,
    ageDays: roundTo({ value: ageDays, precision: 100 }),
    calibrationAgeStatus,
    decayFactor: roundTo({ value: decayFactor, precision: 10_000 }),
  };
};

const METHOD_UNCERTAINTY: Record<ScreenCalibration["method"], number> = {
  card_template: 0.03,
  card_touch: 0.04,
  manual: 0.05,
  non_standard_card: 0.07,
  device: 0.09,
};

const computeUncertaintyBudget = ({
  screen,
  handMetrics,
  evaluatedCorrections,
  decay,
}: {
  screen: ScreenCalibration;
  handMetrics: HandMetrics;
  evaluatedCorrections: OptionalCorrections;
  decay: ConfidenceDecayResult;
}): UncertaintyBudget => {
  const calibrationComponent = roundTo({ value: 1 - screen.confidence, precision: 10_000 });
  const driftComponent = roundTo({ value: Math.min(screen.driftRatio, 0.5), precision: 10_000 });
  const ageComponent = roundTo({ value: 1 - decay.decayFactor, precision: 10_000 });
  const methodComponent = METHOD_UNCERTAINTY[screen.method];
  const spreadComponent = roundTo({
    value:
      (handMetrics.cuppedHand.upperMm - handMetrics.cuppedHand.lowerMm) /
      Math.max(2 * handMetrics.cuppedHand.medianMm, 1e-6),
    precision: 10_000,
  });
  const biasComponent = evaluatedCorrections.enabled
    ? roundTo({ value: Math.abs(evaluatedCorrections.biasFactor - 1) * 0.5, precision: 10_000 })
    : 0;
  const totalRatio = roundTo({
    value: clamp({
      value: Math.sqrt(
        calibrationComponent * calibrationComponent +
          driftComponent * driftComponent +
          ageComponent * ageComponent +
          methodComponent * methodComponent +
          spreadComponent * spreadComponent +
          biasComponent * biasComponent,
      ),
      min: 0,
      max: 1,
    }),
    precision: 10_000,
  });
  return {
    totalRatio,
    calibrationComponent,
    driftComponent,
    ageComponent,
    methodComponent,
    spreadComponent,
    biasComponent,
  };
};

const RECHECK_SESSION_STATES = new Set<HandCalibrationSession["state"]>([
  "needs_recheck",
  "partial_recovery",
]);

const qualifiesRecheckTier = ({
  driftStatus,
  decay,
  session,
}: {
  driftStatus: DriftStatus;
  decay: ConfidenceDecayResult;
  session: HandCalibrationSession;
}): boolean => {
  if (driftStatus === "locked") return true;
  if (decay.calibrationAgeStatus === "expired") return true;
  return RECHECK_SESSION_STATES.has(session.state);
};

const qualifiesReducedConfidenceTier = ({
  driftStatus,
  decay,
  effectiveConfidence,
}: {
  driftStatus: DriftStatus;
  decay: ConfidenceDecayResult;
  effectiveConfidence: number;
}): boolean => {
  if (driftStatus === "warning") return true;
  if (decay.calibrationAgeStatus === "stale") return true;
  return effectiveConfidence < 0.65;
};

const resolveDisclaimerTier = ({
  driftStatus,
  decay,
  session,
  effectiveConfidence,
}: {
  driftStatus: DriftStatus;
  decay: ConfidenceDecayResult;
  session: HandCalibrationSession;
  effectiveConfidence: number;
}): DisclaimerTier => {
  if (qualifiesRecheckTier({ driftStatus, decay, session })) {
    return "recheck_required";
  }
  if (qualifiesReducedConfidenceTier({ driftStatus, decay, effectiveConfidence })) {
    return "reduced_confidence";
  }
  return "standard";
};

const resolveBiasApplied = ({
  evaluatedCorrections,
  handMetrics,
}: {
  evaluatedCorrections: OptionalCorrections;
  handMetrics: HandMetrics;
}): boolean => {
  if (!evaluatedCorrections.enabled) return false;
  if (handMetrics.palm.manualLockOnMetric) return false;
  return Math.abs(evaluatedCorrections.biasFactor - 1) > 1e-6;
};

const buildDimensionsMm = (
  handMetrics: HandMetrics,
): ServingMappingInput["dimensionsMm"] => ({
  palmWidthMm: handMetrics.palm.widthMm,
  palmLengthMm: handMetrics.palm.lengthMm,
  palmAreaMm2: handMetrics.palm.areaMm2,
  fistWidthMm: handMetrics.fist.widthMm,
  fistLengthMm: handMetrics.fist.lengthMm,
  fistAreaMm2: handMetrics.fist.areaMm2,
  thumbWidthMm: handMetrics.thumb.widthMm,
  thumbLengthMm: handMetrics.thumb.lengthMm,
  thumbAreaMm2: handMetrics.thumb.areaMm2,
});

const buildDerivedRangesMm = ({
  handMetrics,
  palmConfidenceCap,
}: {
  handMetrics: HandMetrics;
  palmConfidenceCap: number;
}): ServingMappingInput["derivedRangesMm"] => ({
  cuppedHand: {
    lowerMm: handMetrics.cuppedHand.lowerMm,
    medianMm: handMetrics.cuppedHand.medianMm,
    upperMm: handMetrics.cuppedHand.upperMm,
    softDependency: "palm",
    basisNotes: [...handMetrics.cuppedHand.basisNotes],
    confidence: roundTo({
      value: Math.min(handMetrics.cuppedHand.confidence, palmConfidenceCap),
      precision: 10_000,
    }),
  },
});

const buildResolutionSources = (
  handMetrics: HandMetrics,
  screen: ScreenCalibration,
): ServingMappingInput["resolutionSources"] => ({
  palm: resolveMetricSource(handMetrics.palm, screen),
  fist: resolveMetricSource(handMetrics.fist, screen),
  thumb: resolveMetricSource(handMetrics.thumb, screen),
  cuppedHand: resolveMetricSource(handMetrics.cuppedHand, screen),
});

/**
 * Builds the future-ready `ServingMappingInput` contract, strictly keeping
 * physical mm/mm² dimensions separate from derived ranges (`cuppedHand`).
 */
export const buildServingMappingInput = (
  session: HandCalibrationSession,
  nowIso: string = session.updatedAt,
): ServingMappingInput => {
  const { screenCalibration: screen, handMetrics, optionalCorrections } = session;
  const driftStatus = resolveScreenDriftStatus(screen);
  const decay = resolveScreenDecay({ screen, nowIso });
  const evaluatedCorrections = resolveCorrectionsForScreen({
    corrections: optionalCorrections,
    screen,
    definitionVersion: session.definitionVersion,
    driftStatus,
  });
  const uncertaintyBudget = computeUncertaintyBudget({
    screen,
    handMetrics,
    evaluatedCorrections,
    decay,
  });
  const palmConfidenceCap = Math.min(
    handMetrics.palm.confidence,
    handMetrics.cuppedHand.spreadConfidence,
  );
  const effectiveConfidence = resolveEffectiveMappingConfidence({
    decay,
    handMetrics,
  });
  const disclaimerTier = resolveDisclaimerTier({
    driftStatus,
    decay,
    session,
    effectiveConfidence,
  });
  const biasApplied = resolveBiasApplied({ evaluatedCorrections, handMetrics });

  return {
    mappingVersion: HAND_CALIBRATION_VERSIONS.mappingVersion,
    schemaVersion: session.schemaVersion,
    definitionVersion: session.definitionVersion,
    calibrationId: session.calibrationId,
    ...(session.importedFromId
      ? { importedFromId: session.importedFromId }
      : {}),
    calibrationFingerprint: screen.calibrationFingerprint,
    disclaimerTier,
    calibrationAgeStatus: decay.calibrationAgeStatus,
    uncertaintyBudget,
    effectiveConfidence,
    effectiveBiasFactor: biasApplied ? evaluatedCorrections.biasFactor : 1,
    biasApplied,
    driftStatus,
    dimensionsMm: buildDimensionsMm(handMetrics),
    derivedRangesMm: buildDerivedRangesMm({ handMetrics, palmConfidenceCap }),
    resolutionSources: buildResolutionSources(handMetrics, screen),
  };
};
