import type {
  BiasLifecycleState,
  HandCalibrationSession,
  HandMeasurementSet,
  HandMetricKey,
  HandScaleBiasBucket,
  HandSelectionSide,
  ScaleBiasOutlierReason,
  ScaleSamplePrepState,
  ScaleSampleUnit,
} from "@/src/types/handCalibration";
import {
  BIAS_FACTOR_BOUNDS,
  NUMERIC_SCALE_BIAS_OUTLIER_CODES,
  SCALE_BIAS_CONFIG,
} from "./constants";
import { resolveActiveMetricsForHand } from "./activeMetrics";
import { clampBiasFactor, evaluateDriftStatus } from "./metrics";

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

export const CALIBRATION_THRESHOLDS = {
  minSamplesRequired: SCALE_BIAS_CONFIG.minSamplesRequired,
  emaAlpha: SCALE_BIAS_CONFIG.emaAlpha,
  maxStepDelta: SCALE_BIAS_CONFIG.maxStepDelta,
  minRawRatio: SCALE_BIAS_CONFIG.minRawRatio,
  maxRawRatio: SCALE_BIAS_CONFIG.maxRawRatio,
  maxDeviationFromCurrentRatio: SCALE_BIAS_CONFIG.maxDeviationFromCurrentRatio,
  radicalScaleShiftThreshold: SCALE_BIAS_CONFIG.radicalScaleShiftThreshold,
  minConfidence: 0.2,
  maxConfidence: 1.0,
  defaultConfidence: 0.75,
  definitionMismatchWeightMultiplier: 0.85,
  minSampleWeight: 0.15,
  maxSampleWeight: 1.0,
  minEffectiveAlpha: 0.04,
  maxEffectiveAlpha: 0.35,
} as const;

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

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const round4 = (value: number): number =>
  Math.round(value * 10_000) / 10_000;

export const parseTsMs = (iso: string): number => {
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

export const getHandMetricsForSide = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide,
): HandMeasurementSet => {
  const { palm, fist, thumb, cuppedHand } = resolveActiveMetricsForHand(session, handSide);
  return { palm, fist, thumb, cuppedHand };
};

export const isUnitManuallyLocked = (
  session: HandCalibrationSession,
  handSide: HandSelectionSide,
  unit: HandMetricKey,
): boolean => getHandMetricsForSide(session, handSide)[unit].manualLockOnMetric === true;

export const hasRadicalScaleShift = (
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
    CALIBRATION_THRESHOLDS.radicalScaleShiftThreshold
  );
};

export const isSessionDriftOrConsistencyFrozen = (
  session: HandCalibrationSession,
  previousScalePxPerMm?: number,
): { frozen: boolean; driftLocked: boolean; radicalShift: boolean } => {
  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const driftLocked = driftStatus === "locked";
  const radicalShift = hasRadicalScaleShift(session, previousScalePxPerMm);
  const highConsistencyRisk =
    session.handMetrics.consistencyWarning?.severity === "high";
  return {
    frozen: driftLocked || radicalShift || highConsistencyRisk,
    driftLocked,
    radicalShift,
  };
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
      : CALIBRATION_THRESHOLDS.defaultConfidence,
    CALIBRATION_THRESHOLDS.minConfidence,
    CALIBRATION_THRESHOLDS.maxConfidence,
  );
  const definitionMultiplier =
    params.definitionMatched === false
      ? CALIBRATION_THRESHOLDS.definitionMismatchWeightMultiplier
      : 1.0;
  return round4(
    clamp(
      unitWeight * prepWeight * safeConfidence * definitionMultiplier,
      CALIBRATION_THRESHOLDS.minSampleWeight,
      CALIBRATION_THRESHOLDS.maxSampleWeight,
    ),
  );
};

const makeOutlierResult = (params: {
  reason: ScaleBiasOutlierReason;
  code: number;
  rawRatio?: number | null;
  baselineGrams?: number | null;
}): ScaleSampleOutlierEvaluation => ({
  isOutlier: params.reason !== "none",
  reason: params.reason,
  code: params.code,
  rawRatio: params.rawRatio ?? null,
  baselineGrams: params.baselineGrams ?? null,
});

const hasValidFoodId = (foodId: string): boolean =>
  typeof foodId === "string" && foodId.trim().length > 0;

const isDefinitionVersionCompatible = (
  input: ScaleCalibrationSampleInput,
  session: HandCalibrationSession,
): boolean =>
  !input.definitionVersion || input.definitionVersion === session.definitionVersion;

const isDefinitionIdCompatible = (input: ScaleCalibrationSampleInput): boolean =>
  !input.expectedDefinitionId ||
  !input.definitionId ||
  input.definitionId === input.expectedDefinitionId;

const hasNonPositiveWeight = (input: ScaleCalibrationSampleInput): boolean =>
  !Number.isFinite(input.sampleGrams) ||
  !Number.isFinite(input.estimatedGrams) ||
  input.sampleGrams <= 0 ||
  input.estimatedGrams <= 0;

const evaluatePreRatioOutlier = (
  input: ScaleCalibrationSampleInput,
  session: HandCalibrationSession,
  handSide: HandSelectionSide,
): ScaleSampleOutlierEvaluation | null => {
  if (input.unit === "cuppedHand") {
    return makeOutlierResult({
      reason: "cupped_hand_excluded",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.CUPPED_HAND_EXCLUDED,
    });
  }
  if (isUnitManuallyLocked(session, handSide, input.unit)) {
    return makeOutlierResult({
      reason: "manual_locked_unit",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.MANUAL_LOCKED_UNIT,
    });
  }
  const definitionMismatch =
    !hasValidFoodId(input.foodId) ||
    !isDefinitionVersionCompatible(input, session) ||
    !isDefinitionIdCompatible(input);
  if (definitionMismatch) {
    return makeOutlierResult({
      reason: "definition_mismatch",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.DEFINITION_MISMATCH,
    });
  }
  if (hasNonPositiveWeight(input)) {
    return makeOutlierResult({
      reason: "non_positive_weight",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NON_POSITIVE_WEIGHT,
    });
  }
  return null;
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
  const preCheck = evaluatePreRatioOutlier(input, options.session, options.handSide);
  if (preCheck) return preCheck;

  const activeDivisor =
    input.includesActiveBiasFactor === true && currentBucket.biasFactor > 0
      ? currentBucket.biasFactor
      : 1;
  const baselineGrams = round4(input.estimatedGrams / activeDivisor);
  const rawRatio = round4(input.sampleGrams / Math.max(baselineGrams, 1e-6));

  if (rawRatio < CALIBRATION_THRESHOLDS.minRawRatio) {
    return makeOutlierResult({
      reason: "ratio_below_min",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_BELOW_MIN,
      rawRatio,
      baselineGrams,
    });
  }
  if (rawRatio > CALIBRATION_THRESHOLDS.maxRawRatio) {
    return makeOutlierResult({
      reason: "ratio_above_max",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_ABOVE_MAX,
      rawRatio,
      baselineGrams,
    });
  }
  if (currentBucket.acceptedCount >= 1) {
    const deviation =
      Math.abs(rawRatio - currentBucket.biasFactor) /
      Math.max(currentBucket.biasFactor, 1e-6);
    if (deviation > CALIBRATION_THRESHOLDS.maxDeviationFromCurrentRatio) {
      return makeOutlierResult({
        reason: "mad_deviation",
        code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.MAD_DEVIATION,
        rawRatio,
        baselineGrams,
      });
    }
  }

  return makeOutlierResult({
    reason: "none",
    code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    rawRatio,
    baselineGrams,
  });
};

interface StatusBaseContext {
  handSide: HandSelectionSide;
  bucket: HandScaleBiasBucket;
  minSamplesRequired: number;
}

const buildStatusResult = (
  ctx: StatusBaseContext,
  overrides: Partial<ScaleBiasStatusResult>,
): ScaleBiasStatusResult => ({
  handSide: ctx.handSide,
  lifecycleState: ctx.bucket.lifecycleState,
  effectiveBiasFactor: BIAS_FACTOR_BOUNDS.neutral,
  biasApplied: false,
  disabledReason: "none",
  manualLocked: false,
  freezeReviewRequired: false,
  sampleCount: ctx.bucket.sampleCount,
  acceptedCount: ctx.bucket.acceptedCount,
  rejectedOutlierCount: ctx.bucket.rejectedOutlierCount,
  minSamplesRequired: ctx.minSamplesRequired,
  lastOutlierCode: ctx.bucket.lastOutlierCode,
  ...overrides,
});

const resolveFrozenDisabledReason = (
  driftLocked: boolean,
  radicalShift: boolean,
): string => {
  if (driftLocked) return "drift_locked";
  if (radicalShift) return "scale_shift_frozen";
  return "frozen_drift";
};

const isBucketFrozen = (
  bucket: HandScaleBiasBucket,
  freezeCheck: { frozen: boolean },
): boolean =>
  bucket.freezeReviewRequired ||
  bucket.lifecycleState === "frozen_drift" ||
  freezeCheck.frozen;

const isDefinitionVersionMismatch = (
  bucket: HandScaleBiasBucket,
  session: HandCalibrationSession,
): boolean =>
  bucket.boundDefinitionVersion !== null &&
  bucket.boundDefinitionVersion !== session.definitionVersion;

const isFingerprintMismatch = (
  bucket: HandScaleBiasBucket,
  session: HandCalibrationSession,
): boolean =>
  bucket.boundCalibrationFingerprint !== null &&
  bucket.boundCalibrationFingerprint !==
    session.screenCalibration.calibrationFingerprint;

const resolvePausedDisabledReason = (
  versionMismatch: boolean,
): "definition_version_changed" | "fingerprint_changed" =>
  versionMismatch ? "definition_version_changed" : "fingerprint_changed";

const needsPausedStatus = (
  bucket: HandScaleBiasBucket,
  versionMismatch: boolean,
  fingerprintMismatch: boolean,
): boolean =>
  versionMismatch ||
  fingerprintMismatch ||
  bucket.lifecycleState === "paused_fingerprint_mismatch";

const evaluateBlockedBucketStatus = (params: {
  session: HandCalibrationSession;
  ctx: StatusBaseContext;
  options: { unit?: HandMetricKey; previousScalePxPerMm?: number };
  manualLocked: boolean;
}): ScaleBiasStatusResult | null => {
  const { session, ctx, options, manualLocked } = params;
  if (options.unit === "cuppedHand") {
    return buildStatusResult(ctx, {
      disabledReason: "cupped_hand_derived_only",
      manualLocked,
      freezeReviewRequired: ctx.bucket.freezeReviewRequired,
    });
  }
  if (manualLocked) {
    return buildStatusResult(ctx, {
      disabledReason: "superseded_by_higher_priority",
      manualLocked: true,
      freezeReviewRequired: ctx.bucket.freezeReviewRequired,
    });
  }
  const freezeCheck = isSessionDriftOrConsistencyFrozen(
    session,
    options.previousScalePxPerMm,
  );
  if (isBucketFrozen(ctx.bucket, freezeCheck)) {
    return buildStatusResult(ctx, {
      lifecycleState: "frozen_drift",
      disabledReason: resolveFrozenDisabledReason(
        freezeCheck.driftLocked,
        freezeCheck.radicalShift,
      ),
      freezeReviewRequired: true,
    });
  }
  return null;
};

const evaluateExistingBucketStatus = (params: {
  session: HandCalibrationSession;
  ctx: StatusBaseContext;
  options: { unit?: HandMetricKey; previousScalePxPerMm?: number };
  manualLocked: boolean;
}): ScaleBiasStatusResult => {
  const blocked = evaluateBlockedBucketStatus(params);
  if (blocked) return blocked;

  const { session, ctx } = params;
  const { bucket, minSamplesRequired } = ctx;
  if (bucket.lifecycleState === "disabled") {
    return buildStatusResult(ctx, {
      lifecycleState: "disabled",
      disabledReason: "user_disabled",
    });
  }

  const versionMismatch = isDefinitionVersionMismatch(bucket, session);
  const fingerprintMismatch = isFingerprintMismatch(bucket, session);

  if (needsPausedStatus(bucket, versionMismatch, fingerprintMismatch)) {
    return buildStatusResult(ctx, {
      lifecycleState: "paused_fingerprint_mismatch",
      disabledReason: resolvePausedDisabledReason(versionMismatch),
    });
  }

  if (bucket.acceptedCount < minSamplesRequired) {
    return buildStatusResult(ctx, {
      lifecycleState: bucket.acceptedCount === 0 ? "inactive" : "collecting",
      disabledReason: "insufficient_samples",
    });
  }

  const { biasFactor } = clampBiasFactor(bucket.biasFactor);
  return buildStatusResult(ctx, {
    lifecycleState: "active",
    effectiveBiasFactor: biasFactor,
    biasApplied: Math.abs(biasFactor - BIAS_FACTOR_BOUNDS.neutral) > 1e-6,
  });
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
    scaleBias?.minSamplesRequired ?? CALIBRATION_THRESHOLDS.minSamplesRequired;
  const bucket = scaleBias?.[options.handSide];
  const manualLocked = options.unit
    ? isUnitManuallyLocked(session, options.handSide, options.unit)
    : false;

  if (!bucket) {
    return buildStatusResult(
      {
        handSide: options.handSide,
        bucket: createEmptyHandScaleBiasBucket(),
        minSamplesRequired,
      },
      {
        manualLocked,
        disabledReason: manualLocked
          ? "superseded_by_higher_priority"
          : "insufficient_samples",
      },
    );
  }

  return evaluateExistingBucketStatus({
    session,
    ctx: { handSide: options.handSide, bucket, minSamplesRequired },
    options,
    manualLocked,
  });
};
