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

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round4 = (value: number): number => Math.round(value * 10_000) / 10_000;
const round2 = (value: number): number => Math.round(value * 100) / 100;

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

export const computeAspectRatioCheck = (
  measuredWidthPx: number,
  measuredHeightPx: number,
  expectedRatio: number = STANDARD_CARD_ASPECT_RATIO,
  tolerance: number = ASPECT_RATIO_TOLERANCE,
): AspectRatioCheck => {
  const safeW = Math.max(measuredWidthPx, 1e-6);
  const safeH = Math.max(measuredHeightPx, 1e-6);
  const measuredRatio = safeW / safeH;
  const deltaRatio = Math.abs(measuredRatio - expectedRatio) / expectedRatio;
  return {
    expectedRatio: round4(expectedRatio),
    measuredRatio: round4(measuredRatio),
    deltaRatio: round4(deltaRatio),
    passed: deltaRatio <= tolerance,
  };
};

export const clampBiasFactor = (
  rawBiasFactor: number,
): { biasFactor: number; wasClamped: boolean } => {
  if (!Number.isFinite(rawBiasFactor)) {
    return { biasFactor: BIAS_FACTOR_BOUNDS.neutral, wasClamped: true };
  }
  const clamped = clamp(
    rawBiasFactor,
    BIAS_FACTOR_BOUNDS.min,
    BIAS_FACTOR_BOUNDS.max,
  );
  return {
    biasFactor: round4(clamped),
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

export const resolveMetricSource = (
  metric: { manualLockOnMetric: boolean; source: MeasurementSource },
  screen: Pick<ScreenCalibration, "method">,
): ResolutionPrioritySource => {
  if (metric.manualLockOnMetric) {
    return "manual_lock";
  }
  if (
    screen.method === "card_template" ||
    screen.method === "card_touch" ||
    screen.method === "non_standard_card" ||
    metric.source === "card_calibration"
  ) {
    return "card_calibration";
  }
  if (screen.method === "device" || metric.source === "device_estimate") {
    return "device_estimate";
  }
  return "bias_factor";
};

export const resolveEffectiveBiasForMetric = (
  metric: { manualLockOnMetric: boolean; source: MeasurementSource },
  screen: ScreenCalibration,
  corrections: OptionalCorrections,
  currentDefinitionVersion: string,
): {
  effectiveBiasFactor: number;
  biasApplied: boolean;
  disabledReason: BiasDisabledReason;
  source: ResolutionPrioritySource;
} => {
  const source = resolveMetricSource(metric, screen);
  const driftStatus = evaluateDriftStatus(
    screen.driftRatio,
    screen.maxDriftWarningRatio,
    screen.maxDriftLockRatio,
  );
  const evaluated = evaluateOptionalCorrections(
    corrections,
    screen.calibrationFingerprint,
    currentDefinitionVersion,
    driftStatus,
  );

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
    const nextSafeArea =
      nextOrientationDeg === 90
        ? {
            top: screen.safeAreaInsets.right,
            right: screen.safeAreaInsets.bottom,
            bottom: screen.safeAreaInsets.left,
            left: screen.safeAreaInsets.top,
          }
        : {
            top: screen.safeAreaInsets.left,
            right: screen.safeAreaInsets.top,
            bottom: screen.safeAreaInsets.right,
            left: screen.safeAreaInsets.bottom,
          };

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
    confidence: round4(Math.max(0.2, screen.confidence * 0.85)),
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
export const applyBrowserZoomIsolated = (
  screen: ScreenCalibration,
  nextBrowserZoom: number,
): {
  screen: ScreenCalibration;
  zoomIsolated: boolean;
  zoomDelta: number;
  physicalMmScalePreserved: true;
  isolatedDisplayScale: number;
} => {
  const safeZoom = clamp(
    Number.isFinite(nextBrowserZoom) ? nextBrowserZoom : 1,
    0.25,
    5,
  );
  const zoomDelta = round4(Math.abs(safeZoom - 1));
  const drifted = zoomDelta > BROWSER_ZOOM_TOLERANCE;
  const driftStatus = evaluateDriftStatus(
    screen.driftRatio,
    screen.maxDriftWarningRatio,
    screen.maxDriftLockRatio,
  );

  let nextLockReason = screen.lockReason;
  if (driftStatus === "locked") {
    nextLockReason = "drift_locked";
  } else if (drifted && screen.lockReason === "none") {
    nextLockReason = "browser_zoom_drift";
  } else if (!drifted && screen.lockReason === "browser_zoom_drift") {
    nextLockReason = "none";
  }

  return {
    screen: {
      ...screen,
      browserZoom: round4(safeZoom),
      lockReason: nextLockReason,
    },
    zoomIsolated: drifted,
    zoomDelta,
    physicalMmScalePreserved: true,
    isolatedDisplayScale: round4(1 / safeZoom),
  };
};

/**
 * Converts physical pixels to mm using calibrated pxPerMm while isolating browserZoom.
 * When `applyZoomCompensation` is true, divides out browser zoom so a visually zoomed
 * pointer measurement maps back to the true unzoomed physical mm dimension.
 */
export const pxToMmIsolated = (
  px: number,
  axis: "x" | "y",
  screen: Pick<ScreenCalibration, "pxPerMmX" | "pxPerMmY" | "browserZoom">,
  applyZoomCompensation = true,
): number => {
  const pxPerMm = axis === "x" ? screen.pxPerMmX : screen.pxPerMmY;
  const zoomFactor = applyZoomCompensation ? screen.browserZoom : 1;
  return round4(px / Math.max(pxPerMm * zoomFactor, 1e-6));
};

/**
 * Derives `cuppedHand` range strictly from `palm` (soft dependency, no 3D capture,
 * no food densities or states). Confidence is strictly capped at:
 * `Math.min(palm.confidence, spreadConfidence)`.
 */
export const deriveCuppedHandMetric = (
  palm: PalmMetric,
  spreadConfidence: number,
  options: {
    spreadRatio?: number;
    measuredAt?: string | null;
    manualLockOnMetric?: boolean;
    palmChangedSinceLastCapture?: boolean;
    definitionVersion?: string;
  } = {},
): CuppedHandMetric => {
  const safeSpreadConfidence = clamp(
    Number.isFinite(spreadConfidence) ? spreadConfidence : 0,
    0,
    1,
  );
  const spreadRatio = clamp(options.spreadRatio ?? 0.14, 0.05, 0.35);

  // Geometric equivalent span proxy derived purely from 2D palm dimensions (mm)
  const medianMm = round2(palm.widthMm * 0.72 + palm.lengthMm * 0.16);
  const halfSpread = medianMm * spreadRatio;
  const lowerMm = round2(Math.max(10, medianMm - halfSpread));
  const upperMm = round2(medianMm + halfSpread);

  const cappedConfidence = round4(
    Math.min(palm.confidence, safeSpreadConfidence),
  );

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
    spreadConfidence: round4(safeSpreadConfidence),
    confidence: cappedConfidence,
    source: options.manualLockOnMetric ? "manual_lock" : palm.source,
    manualLockOnMetric: options.manualLockOnMetric ?? false,
    measuredAt: options.measuredAt ?? palm.measuredAt,
    definitionVersion: options.definitionVersion ?? palm.definitionVersion,
  };
};

const relativeDelta = (a: number, b: number): number => {
  const base = Math.max(Math.abs(a), Math.abs(b), 1e-6);
  return Math.abs(a - b) / base;
};

/**
 * Computes consistencyWarning between dominantHand and secondaryHandMetrics
 * (plus intra-hand anatomical sanity checks).
 */
export const evaluateConsistencyWarning = (
  handMetrics: Pick<
    HandMetrics,
    "palm" | "fist" | "thumb" | "cuppedHand" | "secondaryHandMetrics"
  >,
): ConsistencyWarning | undefined => {
  const secondary = handMetrics.secondaryHandMetrics;
  if (secondary) {
    const checks: {
      code: ConsistencyWarning["code"];
      metric: HandMetricKey;
      delta: number;
    }[] = [];

    if (secondary.palm) {
      checks.push({
        code: "dominant_secondary_palm_mismatch",
        metric: "palm",
        delta: Math.max(
          relativeDelta(handMetrics.palm.widthMm, secondary.palm.widthMm),
          relativeDelta(handMetrics.palm.lengthMm, secondary.palm.lengthMm),
        ),
      });
    }
    if (secondary.fist) {
      checks.push({
        code: "dominant_secondary_fist_mismatch",
        metric: "fist",
        delta: Math.max(
          relativeDelta(handMetrics.fist.widthMm, secondary.fist.widthMm),
          relativeDelta(handMetrics.fist.lengthMm, secondary.fist.lengthMm),
        ),
      });
    }
    if (secondary.thumb) {
      checks.push({
        code: "dominant_secondary_thumb_mismatch",
        metric: "thumb",
        delta: Math.max(
          relativeDelta(handMetrics.thumb.widthMm, secondary.thumb.widthMm),
          relativeDelta(handMetrics.thumb.lengthMm, secondary.thumb.lengthMm),
        ),
      });
    }
    if (secondary.cuppedHand) {
      checks.push({
        code: "dominant_secondary_cupped_mismatch",
        metric: "cuppedHand",
        delta: relativeDelta(
          handMetrics.cuppedHand.medianMm,
          secondary.cuppedHand.medianMm,
        ),
      });
    }

    checks.sort((a, b) => b.delta - a.delta);
    const worst = checks[0];
    if (worst && worst.delta >= CONSISTENCY_THRESHOLDS.handDeltaInfo) {
      const affected = checks
        .filter((c) => c.delta >= CONSISTENCY_THRESHOLDS.handDeltaInfo)
        .map((c) => c.metric);
      const severity =
        worst.delta >= CONSISTENCY_THRESHOLDS.handDeltaHigh
          ? "high"
          : worst.delta >= CONSISTENCY_THRESHOLDS.handDeltaWarning
            ? "warning"
            : "info";
      return {
        code: worst.code,
        severity,
        deltaRatio: round4(worst.delta),
        affectedMetrics: affected,
      };
    }
  }

  // Intra-hand anatomical ratio checks
  const palmToFist =
    handMetrics.palm.widthMm / Math.max(handMetrics.fist.widthMm, 1e-6);
  if (
    palmToFist < CONSISTENCY_THRESHOLDS.palmToFistMinRatio ||
    palmToFist > CONSISTENCY_THRESHOLDS.palmToFistMaxRatio
  ) {
    return {
      code: "palm_fist_ratio_outlier",
      severity: "warning",
      deltaRatio: round4(Math.abs(palmToFist - 1)),
      affectedMetrics: ["palm", "fist"],
    };
  }

  const thumbToPalm =
    handMetrics.thumb.widthMm / Math.max(handMetrics.palm.widthMm, 1e-6);
  if (
    thumbToPalm < CONSISTENCY_THRESHOLDS.thumbToPalmMinRatio ||
    thumbToPalm > CONSISTENCY_THRESHOLDS.thumbToPalmMaxRatio
  ) {
    return {
      code: "palm_thumb_ratio_outlier",
      severity: "info",
      deltaRatio: round4(Math.abs(thumbToPalm - 0.3)),
      affectedMetrics: ["palm", "thumb"],
    };
  }

  return undefined;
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
  const safeBase = clamp(Number.isFinite(baseConfidence) ? baseConfidence : 0, 0, 1);
  if (!verifiedAtIso) {
    return {
      effectiveConfidence: round4(Math.min(safeBase, CONFIDENCE_DECAY_POLICY.floor)),
      ageDays: Infinity,
      calibrationAgeStatus: "expired",
      decayFactor: CONFIDENCE_DECAY_POLICY.floor,
    };
  }

  const verifiedMs = Date.parse(verifiedAtIso);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(verifiedMs) || !Number.isFinite(nowMs)) {
    return {
      effectiveConfidence: round4(safeBase * CONFIDENCE_DECAY_POLICY.floor),
      ageDays: Infinity,
      calibrationAgeStatus: "expired",
      decayFactor: CONFIDENCE_DECAY_POLICY.floor,
    };
  }

  const ageDays = Math.max(0, (nowMs - verifiedMs) / (1000 * 60 * 60 * 24));
  const rawDecay = Math.pow(0.5, ageDays / CONFIDENCE_DECAY_POLICY.halfLifeDays);
  const decayFactor = clamp(rawDecay, CONFIDENCE_DECAY_POLICY.floor, 1);
  const effectiveConfidence = round4(
    clamp(safeBase * decayFactor, 0, safeBase),
  );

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
    ageDays: round2(ageDays),
    calibrationAgeStatus,
    decayFactor: round4(decayFactor),
  };
};

/**
 * Builds the future-ready `ServingMappingInput` contract, strictly keeping
 * physical mm/mm² dimensions separate from derived ranges (`cuppedHand`).
 */
export const buildServingMappingInput = (
  session: HandCalibrationSession,
  nowIso: string = session.updatedAt,
): ServingMappingInput => {
  const { screenCalibration: screen, handMetrics, optionalCorrections } = session;
  const driftStatus = evaluateDriftStatus(
    screen.driftRatio,
    screen.maxDriftWarningRatio,
    screen.maxDriftLockRatio,
  );
  const decay = computeConfidenceDecay(
    screen.confidence,
    screen.verifiedAt,
    nowIso,
  );
  const evaluatedCorrections = evaluateOptionalCorrections(
    optionalCorrections,
    screen.calibrationFingerprint,
    session.definitionVersion,
    driftStatus,
  );

  const methodUncertainty: Record<ScreenCalibration["method"], number> = {
    card_template: 0.03,
    card_touch: 0.04,
    manual: 0.05,
    non_standard_card: 0.07,
    device: 0.09,
  };

  const calibrationComponent = round4(1 - screen.confidence);
  const driftComponent = round4(Math.min(screen.driftRatio, 0.5));
  const ageComponent = round4(1 - decay.decayFactor);
  const methodComponent = methodUncertainty[screen.method];
  const spreadComponent = round4(
    (handMetrics.cuppedHand.upperMm - handMetrics.cuppedHand.lowerMm) /
      Math.max(2 * handMetrics.cuppedHand.medianMm, 1e-6),
  );
  const biasComponent = evaluatedCorrections.enabled
    ? round4(Math.abs(evaluatedCorrections.biasFactor - 1) * 0.5)
    : 0;

  const totalRatio = round4(
    clamp(
      Math.sqrt(
        calibrationComponent * calibrationComponent +
          driftComponent * driftComponent +
          ageComponent * ageComponent +
          methodComponent * methodComponent +
          spreadComponent * spreadComponent +
          biasComponent * biasComponent,
      ),
      0,
      1,
    ),
  );

  const uncertaintyBudget: UncertaintyBudget = {
    totalRatio,
    calibrationComponent,
    driftComponent,
    ageComponent,
    methodComponent,
    spreadComponent,
    biasComponent,
  };

  const palmConfidenceCap = Math.min(
    handMetrics.palm.confidence,
    handMetrics.cuppedHand.spreadConfidence,
  );
  const effectiveConfidence = round4(
    clamp(Math.min(decay.effectiveConfidence, handMetrics.palm.confidence), 0, 1),
  );

  let disclaimerTier: DisclaimerTier = "standard";
  if (
    driftStatus === "locked" ||
    decay.calibrationAgeStatus === "expired" ||
    session.state === "needs_recheck" ||
    session.state === "partial_recovery"
  ) {
    disclaimerTier = "recheck_required";
  } else if (
    driftStatus === "warning" ||
    decay.calibrationAgeStatus === "stale" ||
    effectiveConfidence < 0.65
  ) {
    disclaimerTier = "reduced_confidence";
  } else if (handMetrics.cuppedHand.mode === "derived_range") {
    disclaimerTier = "standard";
  }

  const biasApplied =
    evaluatedCorrections.enabled &&
    !handMetrics.palm.manualLockOnMetric &&
    Math.abs(evaluatedCorrections.biasFactor - 1) > 1e-6;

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
    dimensionsMm: {
      palmWidthMm: handMetrics.palm.widthMm,
      palmLengthMm: handMetrics.palm.lengthMm,
      palmAreaMm2: handMetrics.palm.areaMm2,
      fistWidthMm: handMetrics.fist.widthMm,
      fistLengthMm: handMetrics.fist.lengthMm,
      fistAreaMm2: handMetrics.fist.areaMm2,
      thumbWidthMm: handMetrics.thumb.widthMm,
      thumbLengthMm: handMetrics.thumb.lengthMm,
      thumbAreaMm2: handMetrics.thumb.areaMm2,
    },
    derivedRangesMm: {
      cuppedHand: {
        lowerMm: handMetrics.cuppedHand.lowerMm,
        medianMm: handMetrics.cuppedHand.medianMm,
        upperMm: handMetrics.cuppedHand.upperMm,
        softDependency: "palm",
        basisNotes: [...handMetrics.cuppedHand.basisNotes],
        confidence: round4(
          Math.min(handMetrics.cuppedHand.confidence, palmConfidenceCap),
        ),
      },
    },
    resolutionSources: {
      palm: resolveMetricSource(handMetrics.palm, screen),
      fist: resolveMetricSource(handMetrics.fist, screen),
      thumb: resolveMetricSource(handMetrics.thumb, screen),
      cuppedHand: resolveMetricSource(handMetrics.cuppedHand, screen),
    },
  };
};
