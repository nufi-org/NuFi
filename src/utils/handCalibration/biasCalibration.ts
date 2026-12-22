import type {
  BiasLifecycleState,
  HandCalibrationSession,
  HandMetricKey,
  HandScaleBiasBucket,
  HandSelectionSide,
  OptionalCorrections,
  ScaleBiasOutlierReason,
  ScaleBiasState,
  ScaleSamplePrepState,
  ScaleSampleUnit,
} from "@/src/types/handCalibration";
import { computeBlockChecksums } from "./checksums";
import {
  BIAS_FACTOR_BOUNDS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_SCALE_BIAS_OUTLIER_CODES,
  SCALE_BIAS_CONFIG,
} from "./constants";
import { clampBiasFactor, evaluateDriftStatus } from "./metrics";
import { appendAuditEvent } from "./stateMachine";

export interface ScaleCalibrationSampleInput {
  foodId: string;
  sampleGrams: number;
  /** Unbiased baseline weight in grams for the measured hand unit & prep state. */
  estimatedGrams: number;
  /** Set true only if `estimatedGrams` already includes the active `biasFactor`. */
  includesActiveBiasFactor?: boolean;
  unit: HandMetricKey;
  confidence?: number;
  definitionId?: string;
  expectedDefinitionId?: string;
  definitionVersion?: string;
  prepState?: ScaleSamplePrepState;
  handSide?: HandSelectionSide;
  previousScalePxPerMm?: number;
  nowIso?: string;
}

export interface ScaleSampleOutlierEvaluation {
  isOutlier: boolean;
  reason: ScaleBiasOutlierReason;
  code: number;
  rawRatio: number | null;
  baselineGrams: number | null;
}

export interface ScaleBiasStatusResult {
  handSide: HandSelectionSide;
  lifecycleState: BiasLifecycleState;
  effectiveBiasFactor: number;
  biasApplied: boolean;
  disabledReason: string;
  manualLocked: boolean;
  freezeReviewRequired: boolean;
  sampleCount: number;
  acceptedCount: number;
  rejectedOutlierCount: number;
  minSamplesRequired: number;
  lastOutlierCode: number;
}

export interface RecordScaleSampleResult {
  session: HandCalibrationSession;
  accepted: boolean;
  outlierReason: ScaleBiasOutlierReason;
  outlierCode: number;
  sampleWeight: number;
  rawRatio: number | null;
  bucket: HandScaleBiasBucket;
  status: ScaleBiasStatusResult;
}

export interface UnfreezeScaleBiasResult {
  session: HandCalibrationSession;
  unfrozen: boolean;
  bucket: HandScaleBiasBucket;
}

const UNIT_WEIGHTS: Record<ScaleSampleUnit, number> = {
  palm: 1.0,
  fist: 0.85,
  thumb: 0.7,
};

const PREP_STATE_WEIGHTS: Record<ScaleSamplePrepState, number> = {
  cooked: 1.0,
  level: 0.95,
  raw: 0.85,
  heaped: 0.65,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round4 = (value: number): number => Math.round(value * 10_000) / 10_000;

const parseTsMs = (iso: string): number => {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
};

export const createEmptyHandScaleBiasBucket = (
  fingerprint: string | null = null,
  definitionVersion: string | null = null,
): HandScaleBiasBucket => ({
  biasFactor: BIAS_FACTOR_BOUNDS.neutral,
  sampleCount: 0,
  acceptedCount: 0,
  rejectedOutlierCount: 0,
  emaResidual: 0,
  lastUpdatedAt: null,
  boundCalibrationFingerprint: fingerprint,
  boundDefinitionVersion: definitionVersion,
  lifecycleState: "inactive",
  freezeReviewRequired: false,
  lastOutlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
  lastUnit: null,
  lastPrepState: null,
});

const getHandMetricsForSide = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide,
) => {
  const secondary = session.handMetrics.secondaryHandMetrics;
  const useSecondary = handSide === "secondary" && Boolean(secondary);
  return {
    palm: useSecondary && secondary?.palm ? secondary.palm : session.handMetrics.palm,
    fist: useSecondary && secondary?.fist ? secondary.fist : session.handMetrics.fist,
    thumb: useSecondary && secondary?.thumb ? secondary.thumb : session.handMetrics.thumb,
    cuppedHand:
      useSecondary && secondary?.cuppedHand
        ? secondary.cuppedHand
        : session.handMetrics.cuppedHand,
  };
};

const isUnitManuallyLocked = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide,
  unit: HandMetricKey,
): boolean => {
  const metrics = getHandMetricsForSide(session, handSide);
  return metrics[unit].manualLockOnMetric === true;
};

const hasRadicalScaleShift = (
  session: HandCalibrationSession,
  previousScalePxPerMm?: number,
): boolean => {
  if (typeof previousScalePxPerMm !== "number" || previousScalePxPerMm <= 0) {
    return false;
  }
  const currentPxPerMm =
    (session.screenCalibration.pxPerMmX + session.screenCalibration.pxPerMmY) / 2;
  return (
    Math.abs(currentPxPerMm - previousScalePxPerMm) / previousScalePxPerMm >
    SCALE_BIAS_CONFIG.radicalScaleShiftThreshold
  );
};

/**
 * Pure weighting helper combining unit reliability, metric confidence,
 * preparation packing certainty, and definition/food matching.
 */
export const computeScaleSampleWeight = (params: {
  unit: ScaleSampleUnit;
  confidence?: number;
  prepState?: ScaleSamplePrepState;
  definitionMatched?: boolean;
}): number => {
  const unitWeight = UNIT_WEIGHTS[params.unit];
  const prepWeight = PREP_STATE_WEIGHTS[params.prepState ?? "cooked"];
  const safeConfidence = clamp(
    typeof params.confidence === "number" && Number.isFinite(params.confidence)
      ? params.confidence
      : 0.75,
    0.2,
    1.0,
  );
  const definitionMultiplier = params.definitionMatched === false ? 0.85 : 1.0;
  return round4(
    clamp(unitWeight * prepWeight * safeConfidence * definitionMultiplier, 0.15, 1.0),
  );
};

/**
 * Outlier & poisoning guard evaluated prior to updating `biasFactor`.
 */
export const evaluateScaleSampleOutlier = (
  input: ScaleCalibrationSampleInput,
  currentBucket: HandScaleBiasBucket,
  options: {
    session: HandCalibrationSession;
    handSide: HandSelectionSide;
  },
): ScaleSampleOutlierEvaluation => {
  if (input.unit === "cuppedHand") {
    return {
      isOutlier: true,
      reason: "cupped_hand_excluded",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.CUPPED_HAND_EXCLUDED,
      rawRatio: null,
      baselineGrams: null,
    };
  }

  if (isUnitManuallyLocked(options.session, options.handSide, input.unit)) {
    return {
      isOutlier: true,
      reason: "manual_locked_unit",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.MANUAL_LOCKED_UNIT,
      rawRatio: null,
      baselineGrams: null,
    };
  }

  const foodIdOk = typeof input.foodId === "string" && input.foodId.trim().length > 0;
  const defVersionOk =
    !input.definitionVersion ||
    input.definitionVersion === options.session.definitionVersion;
  const defIdOk =
    !input.expectedDefinitionId ||
    !input.definitionId ||
    input.definitionId === input.expectedDefinitionId;

  if (!foodIdOk || !defVersionOk || !defIdOk) {
    return {
      isOutlier: true,
      reason: "definition_mismatch",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.DEFINITION_MISMATCH,
      rawRatio: null,
      baselineGrams: null,
    };
  }

  if (
    !Number.isFinite(input.sampleGrams) ||
    !Number.isFinite(input.estimatedGrams) ||
    input.sampleGrams <= 0 ||
    input.estimatedGrams <= 0
  ) {
    return {
      isOutlier: true,
      reason: "non_positive_weight",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NON_POSITIVE_WEIGHT,
      rawRatio: null,
      baselineGrams: null,
    };
  }

  const activeDivisor =
    input.includesActiveBiasFactor === true && currentBucket.biasFactor > 0
      ? currentBucket.biasFactor
      : 1;
  const baselineGrams = round4(input.estimatedGrams / activeDivisor);
  const rawRatio = round4(input.sampleGrams / Math.max(baselineGrams, 1e-6));

  if (rawRatio < SCALE_BIAS_CONFIG.minRawRatio) {
    return {
      isOutlier: true,
      reason: "ratio_below_min",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_BELOW_MIN,
      rawRatio,
      baselineGrams,
    };
  }

  if (rawRatio > SCALE_BIAS_CONFIG.maxRawRatio) {
    return {
      isOutlier: true,
      reason: "ratio_above_max",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_ABOVE_MAX,
      rawRatio,
      baselineGrams,
    };
  }

  if (currentBucket.acceptedCount >= 1) {
    const deviation =
      Math.abs(rawRatio - currentBucket.biasFactor) /
      Math.max(currentBucket.biasFactor, 1e-6);
    if (deviation > SCALE_BIAS_CONFIG.maxDeviationFromCurrentRatio) {
      return {
        isOutlier: true,
        reason: "mad_deviation",
        code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.MAD_DEVIATION,
        rawRatio,
        baselineGrams,
      };
    }
  }

  return {
    isOutlier: false,
    reason: "none",
    code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    rawRatio,
    baselineGrams,
  };
};

/**
 * Evaluates current per-hand & per-unit scale-guided biasFactor status,
 * strictly isolating dominant vs secondary hand buckets and cleanly separating
 * `paused_fingerprint_mismatch` from `frozen_drift`.
 */
export const evaluateScaleBiasStatus = (
  session: HandCalibrationSession,
  options: {
    handSide: HandSelectionSide;
    unit?: HandMetricKey;
    previousScalePxPerMm?: number;
  },
): ScaleBiasStatusResult => {
  const scaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    scaleBias?.minSamplesRequired ?? SCALE_BIAS_CONFIG.minSamplesRequired;
  const bucket = scaleBias?.[options.handSide];
  const manualLocked = options.unit
    ? isUnitManuallyLocked(session, options.handSide, options.unit)
    : false;

  if (!bucket) {
    return {
      handSide: options.handSide,
      lifecycleState: "inactive",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: manualLocked
        ? "superseded_by_higher_priority"
        : "insufficient_samples",
      manualLocked,
      freezeReviewRequired: false,
      sampleCount: 0,
      acceptedCount: 0,
      rejectedOutlierCount: 0,
      minSamplesRequired,
      lastOutlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    };
  }

  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const radicalShift = hasRadicalScaleShift(session, options.previousScalePxPerMm);
  const highConsistencyRisk =
    session.handMetrics.consistencyWarning?.severity === "high";

  if (options.unit === "cuppedHand") {
    return {
      handSide: options.handSide,
      lifecycleState: bucket.lifecycleState,
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "cupped_hand_derived_only",
      manualLocked,
      freezeReviewRequired: bucket.freezeReviewRequired,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  if (manualLocked) {
    return {
      handSide: options.handSide,
      lifecycleState: bucket.lifecycleState,
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "superseded_by_higher_priority",
      manualLocked: true,
      freezeReviewRequired: bucket.freezeReviewRequired,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  if (
    bucket.freezeReviewRequired ||
    bucket.lifecycleState === "frozen_drift" ||
    driftStatus === "locked" ||
    radicalShift ||
    highConsistencyRisk
  ) {
    const reason =
      driftStatus === "locked"
        ? "drift_locked"
        : radicalShift
          ? "scale_shift_frozen"
          : "frozen_drift";
    return {
      handSide: options.handSide,
      lifecycleState: "frozen_drift",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: reason,
      manualLocked: false,
      freezeReviewRequired: true,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  if (bucket.lifecycleState === "disabled") {
    return {
      handSide: options.handSide,
      lifecycleState: "disabled",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "user_disabled",
      manualLocked: false,
      freezeReviewRequired: false,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  const versionMismatch =
    bucket.boundDefinitionVersion !== null &&
    bucket.boundDefinitionVersion !== session.definitionVersion;
  const fingerprintMismatch =
    bucket.boundCalibrationFingerprint !== null &&
    bucket.boundCalibrationFingerprint !==
      session.screenCalibration.calibrationFingerprint;

  if (
    versionMismatch ||
    fingerprintMismatch ||
    bucket.lifecycleState === "paused_fingerprint_mismatch"
  ) {
    return {
      handSide: options.handSide,
      lifecycleState: "paused_fingerprint_mismatch",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: versionMismatch
        ? "definition_version_changed"
        : "fingerprint_changed",
      manualLocked: false,
      freezeReviewRequired: false,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  if (bucket.acceptedCount === 0) {
    return {
      handSide: options.handSide,
      lifecycleState: "inactive",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "insufficient_samples",
      manualLocked: false,
      freezeReviewRequired: false,
      sampleCount: bucket.sampleCount,
      acceptedCount: 0,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  if (bucket.acceptedCount < minSamplesRequired) {
    return {
      handSide: options.handSide,
      lifecycleState: "collecting",
      effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
      biasApplied: false,
      disabledReason: "insufficient_samples",
      manualLocked: false,
      freezeReviewRequired: false,
      sampleCount: bucket.sampleCount,
      acceptedCount: bucket.acceptedCount,
      rejectedOutlierCount: bucket.rejectedOutlierCount,
      minSamplesRequired,
      lastOutlierCode: bucket.lastOutlierCode,
    };
  }

  const { biasFactor } = clampBiasFactor(bucket.biasFactor);
  return {
    handSide: options.handSide,
    lifecycleState: "active",
    effectiveBiasFactor: biasFactor,
    biasApplied: Math.abs(biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6,
    disabledReason: "none",
    manualLocked: false,
    freezeReviewRequired: false,
    sampleCount: bucket.sampleCount,
    acceptedCount: bucket.acceptedCount,
    rejectedOutlierCount: bucket.rejectedOutlierCount,
    minSamplesRequired,
    lastOutlierCode: bucket.lastOutlierCode,
  };
};

const syncOptionalCorrectionsWithScaleBias = (
  session: HandCalibrationSession,
  nextScaleBias: ScaleBiasState,
  handSide: HandSelectionSide,
  nowIso: string,
): OptionalCorrections => {
  // Always project top-level optionalCorrections from the dominant hand bucket
  // (falling back to the edited side only when no dominant bucket exists) so
  // secondary-hand updates never leak into dominant-hand consumers such as
  // buildServingMappingInput.
  const projectedBucket = nextScaleBias.dominant ?? nextScaleBias[handSide];
  const minSamples = nextScaleBias.minSamplesRequired;
  const activeReady =
    Boolean(projectedBucket) &&
    projectedBucket!.lifecycleState === "active" &&
    projectedBucket!.acceptedCount >= minSamples;

  const topLevelDisabledReason =
    projectedBucket?.lifecycleState === "frozen_drift"
      ? "drift_locked"
      : projectedBucket?.lifecycleState === "paused_fingerprint_mismatch"
        ? "fingerprint_changed"
        : activeReady
          ? "none"
          : "user_disabled";

  const boundFp =
    projectedBucket?.boundCalibrationFingerprint ??
    session.screenCalibration.calibrationFingerprint;
  const boundDef =
    projectedBucket?.boundDefinitionVersion ?? session.definitionVersion;

  return {
    biasFactor: projectedBucket?.biasFactor ?? BIAS_FACTOR_BOUNDS.neutral,
    enabled: activeReady,
    boundCalibrationFingerprint: boundFp,
    boundDefinitionVersion: boundDef,
    disabledReason: topLevelDisabledReason,
    updatedAt: nowIso,
    scaleBias: nextScaleBias,
  };
};

const finalizeCorrectionsUpdate = (
  session: HandCalibrationSession,
  optionalCorrections: OptionalCorrections,
  auditTrail: HandCalibrationSession["auditTrail"],
  nowIso: string,
): HandCalibrationSession => ({
  ...session,
  optionalCorrections,
  blockChecksums: computeBlockChecksums({
    screenCalibration: session.screenCalibration,
    handMetrics: session.handMetrics,
    optionalCorrections,
  }),
  auditTrail,
  updatedAt: nowIso,
});

/**
 * Records a real kitchen-scale weight sample in Shadow Mode inside the active hand's
 * isolated `HandScaleBiasBucket`, enforcing outlier guards, bounded EMA clamping
 * `[0.80, 1.20]`, min sample threshold (`3`), and pause vs freeze gates.
 */
export const recordScaleCalibrationSample = (
  session: HandCalibrationSession,
  input: ScaleCalibrationSampleInput,
): RecordScaleSampleResult => {
  const nowIso = input.nowIso ?? session.updatedAt;
  const tsMs = parseTsMs(nowIso);
  const handSide: HandSelectionSide = input.handSide ?? "dominant";
  const prepState: ScaleSamplePrepState = input.prepState ?? "cooked";
  const currentFp = session.screenCalibration.calibrationFingerprint;
  const currentDef = session.definitionVersion;

  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ?? SCALE_BIAS_CONFIG.minSamplesRequired;
  const existingBucket =
    existingScaleBias?.[handSide] ??
    createEmptyHandScaleBiasBucket(currentFp, currentDef);

  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const radicalShift = hasRadicalScaleShift(session, input.previousScalePxPerMm);
  const highConsistencyRisk =
    session.handMetrics.consistencyWarning?.severity === "high";

  // Freeze guard takes strict precedence over updates and requires user review
  if (
    existingBucket.freezeReviewRequired ||
    existingBucket.lifecycleState === "frozen_drift" ||
    driftStatus === "locked" ||
    radicalShift ||
    highConsistencyRisk
  ) {
    const frozenBucket: HandScaleBiasBucket = {
      ...existingBucket,
      lifecycleState: "frozen_drift",
      freezeReviewRequired: true,
      lastUpdatedAt: nowIso,
    };
    const nextScaleBias: ScaleBiasState = {
      minSamplesRequired,
      activeHandSide: handSide,
      ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
      ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
      [handSide]: frozenBucket,
    };
    const auditTrail = appendAuditEvent(
      session.auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_FROZEN_DRIFT,
      frozenBucket.biasFactor,
      tsMs,
    );
    const nextSession = finalizeCorrectionsUpdate(
      session,
      syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
      auditTrail,
      nowIso,
    );
    return {
      session: nextSession,
      accepted: false,
      outlierReason: "none",
      outlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
      sampleWeight: 0,
      rawRatio: null,
      bucket: frozenBucket,
      status: evaluateScaleBiasStatus(nextSession, {
        handSide,
        unit: input.unit,
        previousScalePxPerMm: input.previousScalePxPerMm,
      }),
    };
  }

  // Pause guard when calibrationFingerprint or definitionVersion changed since binding
  const boundFpChanged =
    existingBucket.sampleCount > 0 &&
    existingBucket.boundCalibrationFingerprint !== null &&
    existingBucket.boundCalibrationFingerprint !== currentFp;
  const boundDefChanged =
    existingBucket.sampleCount > 0 &&
    existingBucket.boundDefinitionVersion !== null &&
    existingBucket.boundDefinitionVersion !== currentDef;

  if (boundFpChanged || boundDefChanged || existingBucket.lifecycleState === "paused_fingerprint_mismatch") {
    const pausedBucket: HandScaleBiasBucket = {
      ...existingBucket,
      lifecycleState: "paused_fingerprint_mismatch",
      lastUpdatedAt: nowIso,
    };
    const nextScaleBias: ScaleBiasState = {
      minSamplesRequired,
      activeHandSide: handSide,
      ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
      ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
      [handSide]: pausedBucket,
    };
    const auditTrail = appendAuditEvent(
      session.auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_PAUSED_FINGERPRINT,
      pausedBucket.acceptedCount,
      tsMs,
    );
    const nextSession = finalizeCorrectionsUpdate(
      session,
      syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
      auditTrail,
      nowIso,
    );
    return {
      session: nextSession,
      accepted: false,
      outlierReason: "none",
      outlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
      sampleWeight: 0,
      rawRatio: null,
      bucket: pausedBucket,
      status: evaluateScaleBiasStatus(nextSession, { handSide, unit: input.unit }),
    };
  }

  // Outlier & poisoning check
  const outlierEval = evaluateScaleSampleOutlier(input, existingBucket, {
    session,
    handSide,
  });
  if (outlierEval.isOutlier || outlierEval.rawRatio === null) {
    const rejectedBucket: HandScaleBiasBucket = {
      ...existingBucket,
      sampleCount: existingBucket.sampleCount + 1,
      rejectedOutlierCount: existingBucket.rejectedOutlierCount + 1,
      lastOutlierCode: outlierEval.code,
      lastUpdatedAt: nowIso,
    };
    const nextScaleBias: ScaleBiasState = {
      minSamplesRequired,
      activeHandSide: handSide,
      ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
      ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
      [handSide]: rejectedBucket,
    };
    const auditTrail = appendAuditEvent(
      session.auditTrail,
      NUMERIC_AUDIT_CODES.SCALE_SAMPLE_OUTLIER,
      outlierEval.code,
      tsMs,
    );
    const nextSession = finalizeCorrectionsUpdate(
      session,
      syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
      auditTrail,
      nowIso,
    );
    return {
      session: nextSession,
      accepted: false,
      outlierReason: outlierEval.reason,
      outlierCode: outlierEval.code,
      sampleWeight: 0,
      rawRatio: outlierEval.rawRatio,
      bucket: rejectedBucket,
      status: evaluateScaleBiasStatus(nextSession, { handSide, unit: input.unit }),
    };
  }

  // Accepted sample -> compute weighted bounded EMA step
  const validUnit = input.unit as ScaleSampleUnit;
  const handMetrics = getHandMetricsForSide(session, handSide);
  const unitConfidence =
    typeof input.confidence === "number" && Number.isFinite(input.confidence)
      ? input.confidence
      : handMetrics[validUnit].confidence;

  const definitionMatched = input.definitionId
    ? !input.expectedDefinitionId ||
      input.definitionId === input.expectedDefinitionId
    : true;
  const sampleWeight = computeScaleSampleWeight({
    unit: validUnit,
    confidence: unitConfidence,
    prepState,
    definitionMatched,
  });
  const effectiveAlpha = clamp(
    SCALE_BIAS_CONFIG.emaAlpha * sampleWeight,
    0.04,
    0.35,
  );

  const rawDelta = effectiveAlpha * (outlierEval.rawRatio - existingBucket.biasFactor);
  const boundedDelta = clamp(
    rawDelta,
    -SCALE_BIAS_CONFIG.maxStepDelta,
    SCALE_BIAS_CONFIG.maxStepDelta,
  );
  const candidateBias = existingBucket.biasFactor + boundedDelta;
  const { biasFactor: clampedBias, wasClamped } = clampBiasFactor(candidateBias);

  const nextAcceptedCount = existingBucket.acceptedCount + 1;
  const nextLifecycle: BiasLifecycleState =
    existingBucket.lifecycleState === "disabled"
      ? "collecting"
      : nextAcceptedCount >= minSamplesRequired
        ? "active"
        : "collecting";

  const nextEmaResidual = round4(
    clamp(
      existingBucket.emaResidual * (1 - effectiveAlpha) +
        (outlierEval.rawRatio - 1) * effectiveAlpha,
      -1,
      1,
    ),
  );

  const nextBucket: HandScaleBiasBucket = {
    biasFactor: clampedBias,
    sampleCount: existingBucket.sampleCount + 1,
    acceptedCount: nextAcceptedCount,
    rejectedOutlierCount: existingBucket.rejectedOutlierCount,
    emaResidual: nextEmaResidual,
    lastUpdatedAt: nowIso,
    boundCalibrationFingerprint: currentFp,
    boundDefinitionVersion: currentDef,
    lifecycleState: nextLifecycle,
    freezeReviewRequired: false,
    lastOutlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    lastUnit: validUnit,
    lastPrepState: prepState,
  };

  const nextScaleBias: ScaleBiasState = {
    minSamplesRequired,
    activeHandSide: handSide,
    ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
    ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
    [handSide]: nextBucket,
  };

  let auditTrail = appendAuditEvent(
    session.auditTrail,
    NUMERIC_AUDIT_CODES.SCALE_SAMPLE_ACCEPTED,
    nextBucket.biasFactor,
    tsMs,
  );
  if (wasClamped) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_CLAMPED,
      nextBucket.biasFactor,
      tsMs,
    );
  }

  const nextSession = finalizeCorrectionsUpdate(
    session,
    syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
    auditTrail,
    nowIso,
  );

  return {
    session: nextSession,
    accepted: true,
    outlierReason: "none",
    outlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    sampleWeight,
    rawRatio: outlierEval.rawRatio,
    bucket: nextBucket,
    status: evaluateScaleBiasStatus(nextSession, { handSide, unit: input.unit }),
  };
};

/**
 * Explicit user review action to clear a `frozen_drift` state.
 * Remains blocked if screen drift is still `"locked"` or consistency is `"high"`.
 */
export const unfreezeScaleBiasAfterReview = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide = "dominant",
  nowIso: string = session.updatedAt,
): UnfreezeScaleBiasResult => {
  const tsMs = parseTsMs(nowIso);
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ?? SCALE_BIAS_CONFIG.minSamplesRequired;
  const existingBucket =
    existingScaleBias?.[handSide] ??
    createEmptyHandScaleBiasBucket(
      session.screenCalibration.calibrationFingerprint,
      session.definitionVersion,
    );

  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const highConsistencyRisk =
    session.handMetrics.consistencyWarning?.severity === "high";

  if (driftStatus === "locked" || highConsistencyRisk) {
    return {
      session,
      unfrozen: false,
      bucket: existingBucket,
    };
  }

  const restoredState: BiasLifecycleState =
    existingBucket.acceptedCount >= minSamplesRequired
      ? "active"
      : existingBucket.acceptedCount > 0
        ? "collecting"
        : "inactive";

  const nextBucket: HandScaleBiasBucket = {
    ...existingBucket,
    lifecycleState: restoredState,
    freezeReviewRequired: false,
    boundCalibrationFingerprint: session.screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: session.definitionVersion,
    lastUpdatedAt: nowIso,
  };

  const nextScaleBias: ScaleBiasState = {
    minSamplesRequired,
    activeHandSide: handSide,
    ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
    ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
    [handSide]: nextBucket,
  };

  const auditTrail = appendAuditEvent(
    session.auditTrail,
    NUMERIC_AUDIT_CODES.BIAS_UNFROZEN_REVIEWED,
    nextBucket.biasFactor,
    tsMs,
  );

  const nextSession = finalizeCorrectionsUpdate(
    session,
    syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
    auditTrail,
    nowIso,
  );

  return {
    session: nextSession,
    unfrozen: true,
    bucket: nextBucket,
  };
};

/**
 * Re-binds a `paused_fingerprint_mismatch` bucket onto the current
 * `calibrationFingerprint` and `definitionVersion` after fingerprint/definition change.
 */
export const rebindPausedScaleBias = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide = "dominant",
  nowIso: string = session.updatedAt,
): HandCalibrationSession => {
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ?? SCALE_BIAS_CONFIG.minSamplesRequired;
  const existingBucket = existingScaleBias?.[handSide];
  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const highConsistencyRisk =
    session.handMetrics.consistencyWarning?.severity === "high";
  if (
    !existingBucket ||
    existingBucket.freezeReviewRequired ||
    existingBucket.lifecycleState === "frozen_drift" ||
    driftStatus === "locked" ||
    highConsistencyRisk
  ) {
    return session;
  }

  const nextState: BiasLifecycleState =
    existingBucket.acceptedCount >= minSamplesRequired
      ? "active"
      : existingBucket.acceptedCount > 0
        ? "collecting"
        : "inactive";

  const nextBucket: HandScaleBiasBucket = {
    ...existingBucket,
    boundCalibrationFingerprint: session.screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: session.definitionVersion,
    lifecycleState: nextState,
    lastUpdatedAt: nowIso,
  };

  const nextScaleBias: ScaleBiasState = {
    minSamplesRequired,
    activeHandSide: handSide,
    ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
    ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
    [handSide]: nextBucket,
  };

  return finalizeCorrectionsUpdate(
    session,
    syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
    session.auditTrail,
    nowIso,
  );
};

/**
 * Explicitly resets (clears samples and restores 1.00x) or disables
 * scale-guided biasFactor ONLY for the targeted `handSide`, never affecting the other hand.
 */
export const resetOrDisableScaleBias = (
  session: HandCalibrationSession,
  action: "reset" | "disable",
  handSide: HandSelectionSide = "dominant",
  nowIso: string = session.updatedAt,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ?? SCALE_BIAS_CONFIG.minSamplesRequired;
  const existingBucket =
    existingScaleBias?.[handSide] ??
    createEmptyHandScaleBiasBucket(
      session.screenCalibration.calibrationFingerprint,
      session.definitionVersion,
    );

  const nextBucket: HandScaleBiasBucket =
    action === "reset"
      ? {
          ...createEmptyHandScaleBiasBucket(
            session.screenCalibration.calibrationFingerprint,
            session.definitionVersion,
          ),
          lastUpdatedAt: nowIso,
        }
      : {
          ...existingBucket,
          biasFactor: BIAS_FACTOR_BOUNDS.neutral,
          lifecycleState: "disabled",
          freezeReviewRequired: false,
          lastUpdatedAt: nowIso,
        };

  const nextScaleBias: ScaleBiasState = {
    minSamplesRequired,
    activeHandSide: handSide,
    ...(existingScaleBias?.dominant ? { dominant: existingScaleBias.dominant } : {}),
    ...(existingScaleBias?.secondary ? { secondary: existingScaleBias.secondary } : {}),
    [handSide]: nextBucket,
  };

  const auditTrail = appendAuditEvent(
    session.auditTrail,
    action === "reset"
      ? NUMERIC_AUDIT_CODES.BIAS_RESET
      : NUMERIC_AUDIT_CODES.BIAS_DISABLED,
    BIAS_FACTOR_BOUNDS.neutral,
    tsMs,
  );

  return finalizeCorrectionsUpdate(
    session,
    syncOptionalCorrectionsWithScaleBias(session, nextScaleBias, handSide, nowIso),
    auditTrail,
    nowIso,
  );
};
