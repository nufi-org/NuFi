import type {
  BiasDisabledReason,
  BiasLifecycleState,
  HandCalibrationSession,
  HandScaleBiasBucket,
  HandSelectionSide,
  OptionalCorrections,
  ScaleBiasState,
  ScaleSamplePrepState,
  ScaleSampleUnit,
} from "@/src/types/handCalibration";
import { computeBlockChecksums } from "./checksums";
import {
  BIAS_FACTOR_BOUNDS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_SCALE_BIAS_OUTLIER_CODES,
} from "./constants";
import { clampBiasFactor } from "./metrics";
import {
  CALIBRATION_THRESHOLDS,
  clamp,
  createEmptyHandScaleBiasBucket,
  evaluateScaleBiasStatus,
  evaluateScaleSampleOutlier,
  getHandMetricsForSide,
  isSessionDriftOrConsistencyFrozen,
  parseTsMs,
  round4,
  computeScaleSampleWeight,
  type RecordScaleSampleResult,
  type ScaleCalibrationSampleInput,
  type UnfreezeScaleBiasResult,
} from "./outlierAndStatus";
import { appendAuditEvent } from "./stateMachine";

type TransitionReason =
  | "sample_frozen"
  | "sample_paused"
  | "sample_outlier"
  | "sample_accepted"
  | "unfrozen_reviewed"
  | "rebound_paused"
  | "reset_bucket"
  | "disabled_bucket";

const LIFECYCLE_DISABLED_REASON_MAP: Record<
  BiasLifecycleState,
  BiasDisabledReason | null
> = {
  frozen_drift: "drift_locked",
  paused_fingerprint_mismatch: "fingerprint_changed",
  active: null,
  inactive: "user_disabled",
  collecting: "user_disabled",
  disabled: "user_disabled",
};

const syncOptionalCorrectionsWithScaleBias = (params: {
  session: HandCalibrationSession;
  nextScaleBias: ScaleBiasState;
  handSide: HandSelectionSide;
  nowIso: string;
}): OptionalCorrections => {
  const { session, nextScaleBias, handSide, nowIso } = params;
  // Project top-level optionalCorrections from dominant (falling back to edited
  // side only when no dominant bucket exists) so secondary updates never leak.
  const projectedBucket = nextScaleBias.dominant ?? nextScaleBias[handSide];
  const activeReady =
    Boolean(projectedBucket) &&
    projectedBucket!.lifecycleState === "active" &&
    projectedBucket!.acceptedCount >= nextScaleBias.minSamplesRequired;

  const topLevelDisabledReason: BiasDisabledReason = activeReady
    ? "none"
    : projectedBucket
      ? (LIFECYCLE_DISABLED_REASON_MAP[projectedBucket.lifecycleState] ??
        "user_disabled")
      : "user_disabled";

  return {
    biasFactor: projectedBucket?.biasFactor ?? BIAS_FACTOR_BOUNDS.neutral,
    enabled: activeReady,
    boundCalibrationFingerprint:
      projectedBucket?.boundCalibrationFingerprint ??
      session.screenCalibration.calibrationFingerprint,
    boundDefinitionVersion:
      projectedBucket?.boundDefinitionVersion ?? session.definitionVersion,
    disabledReason: topLevelDisabledReason,
    updatedAt: nowIso,
    scaleBias: nextScaleBias,
  };
};

const finalizeCorrectionsUpdate = (params: {
  session: HandCalibrationSession;
  optionalCorrections: OptionalCorrections;
  auditTrail: HandCalibrationSession["auditTrail"];
  nowIso: string;
}): HandCalibrationSession => ({
  ...params.session,
  optionalCorrections: params.optionalCorrections,
  blockChecksums: computeBlockChecksums({
    screenCalibration: params.session.screenCalibration,
    handMetrics: params.session.handMetrics,
    optionalCorrections: params.optionalCorrections,
  }),
  auditTrail: params.auditTrail,
  updatedAt: params.nowIso,
});

const commitBucketTransition = (params: {
  session: HandCalibrationSession;
  handSide: HandSelectionSide;
  minSamplesRequired: number;
  nextBucket: HandScaleBiasBucket;
  auditTrail: HandCalibrationSession["auditTrail"];
  transitionReason: TransitionReason;
  nowIso: string;
}): {
  nextSession: HandCalibrationSession;
  nextBucket: HandScaleBiasBucket;
  transitionReason: TransitionReason;
} => {
  const existingScaleBias = params.session.optionalCorrections.scaleBias;
  const nextScaleBias: ScaleBiasState = {
    minSamplesRequired: params.minSamplesRequired,
    activeHandSide: params.handSide,
    ...(existingScaleBias?.dominant
      ? { dominant: existingScaleBias.dominant }
      : {}),
    ...(existingScaleBias?.secondary
      ? { secondary: existingScaleBias.secondary }
      : {}),
    [params.handSide]: params.nextBucket,
  };

  const syncedCorrections = syncOptionalCorrectionsWithScaleBias({
    session: params.session,
    nextScaleBias,
    handSide: params.handSide,
    nowIso: params.nowIso,
  });

  return {
    nextSession: finalizeCorrectionsUpdate({
      session: params.session,
      optionalCorrections: syncedCorrections,
      auditTrail: params.auditTrail,
      nowIso: params.nowIso,
    }),
    nextBucket: params.nextBucket,
    transitionReason: params.transitionReason,
  };
};

const resolveRestoredLifecycle = (
  acceptedCount: number,
  minSamplesRequired: number,
): BiasLifecycleState => {
  if (acceptedCount >= minSamplesRequired) return "active";
  if (acceptedCount > 0) return "collecting";
  return "inactive";
};

interface BlockingTransition {
  nextBucket: HandScaleBiasBucket;
  transitionReason: "sample_frozen" | "sample_paused";
  auditCode: number;
  auditValue: number;
  includePreviousScale: boolean;
}

const isFreezeBlocked = ({
  bucket,
  driftFrozen,
}: {
  bucket: HandScaleBiasBucket;
  driftFrozen: boolean;
}): boolean => {
  if (bucket.freezeReviewRequired) return true;
  if (bucket.lifecycleState === "frozen_drift") return true;
  return driftFrozen;
};

const hasBoundContextMismatch = ({
  session,
  bucket,
}: {
  session: HandCalibrationSession;
  bucket: HandScaleBiasBucket;
}): boolean => {
  if (bucket.sampleCount <= 0) return false;
  if (
    bucket.boundCalibrationFingerprint !== null &&
    bucket.boundCalibrationFingerprint !==
      session.screenCalibration.calibrationFingerprint
  ) {
    return true;
  }
  return (
    bucket.boundDefinitionVersion !== null &&
    bucket.boundDefinitionVersion !== session.definitionVersion
  );
};

const resolveFreezeTransition = ({
  session,
  bucket,
  input,
  nowIso,
}: {
  session: HandCalibrationSession;
  bucket: HandScaleBiasBucket;
  input: ScaleCalibrationSampleInput;
  nowIso: string;
}): BlockingTransition | null => {
  const freezeCheck = isSessionDriftOrConsistencyFrozen(
    session,
    input.previousScalePxPerMm,
  );
  if (isFreezeBlocked({ bucket, driftFrozen: freezeCheck.frozen })) {
    return {
      nextBucket: {
        ...bucket,
        lifecycleState: "frozen_drift",
        freezeReviewRequired: true,
        lastUpdatedAt: nowIso,
      },
      transitionReason: "sample_frozen",
      auditCode: NUMERIC_AUDIT_CODES.BIAS_FROZEN_DRIFT,
      auditValue: bucket.biasFactor,
      includePreviousScale: true,
    };
  }
  return null;
};

const resolvePauseTransition = ({
  session,
  bucket,
  nowIso,
}: {
  session: HandCalibrationSession;
  bucket: HandScaleBiasBucket;
  nowIso: string;
}): BlockingTransition | null => {
  const shouldPause =
    bucket.lifecycleState === "paused_fingerprint_mismatch" ||
    hasBoundContextMismatch({ session, bucket });
  if (!shouldPause) return null;
  return {
    nextBucket: {
      ...bucket,
      lifecycleState: "paused_fingerprint_mismatch",
      lastUpdatedAt: nowIso,
    },
    transitionReason: "sample_paused",
    auditCode: NUMERIC_AUDIT_CODES.BIAS_PAUSED_FINGERPRINT,
    auditValue: bucket.acceptedCount,
    includePreviousScale: false,
  };
};

const resolveSampleBlockingTransition = (params: {
  session: HandCalibrationSession;
  bucket: HandScaleBiasBucket;
  input: ScaleCalibrationSampleInput;
  nowIso: string;
}): BlockingTransition | null => {
  const freeze = resolveFreezeTransition(params);
  if (freeze) return freeze;
  return resolvePauseTransition(params);
};

const resolveSampleUnitConfidence = ({
  input,
  handMetrics,
  validUnit,
}: {
  input: ScaleCalibrationSampleInput;
  handMetrics: ReturnType<typeof getHandMetricsForSide>;
  validUnit: ScaleSampleUnit;
}): number => {
  if (typeof input.confidence === "number" && Number.isFinite(input.confidence)) {
    return input.confidence;
  }
  return handMetrics[validUnit].confidence;
};

const resolveDefinitionMatched = (
  input: ScaleCalibrationSampleInput,
): boolean => {
  if (!input.definitionId) return true;
  if (!input.expectedDefinitionId) return true;
  return input.definitionId === input.expectedDefinitionId;
};

const computeAcceptedBiasParams = ({
  existingBiasFactor,
  rawRatio,
  sampleWeight,
}: {
  existingBiasFactor: number;
  rawRatio: number;
  sampleWeight: number;
}): {
  effectiveAlpha: number;
  clampedBias: number;
  wasClamped: boolean;
} => {
  const effectiveAlpha = clamp(
    CALIBRATION_THRESHOLDS.emaAlpha * sampleWeight,
    CALIBRATION_THRESHOLDS.minEffectiveAlpha,
    CALIBRATION_THRESHOLDS.maxEffectiveAlpha,
  );
  const boundedDelta = clamp(
    effectiveAlpha * (rawRatio - existingBiasFactor),
    -CALIBRATION_THRESHOLDS.maxStepDelta,
    CALIBRATION_THRESHOLDS.maxStepDelta,
  );
  const { biasFactor: clampedBias, wasClamped } = clampBiasFactor(
    existingBiasFactor + boundedDelta,
  );
  return { effectiveAlpha, clampedBias, wasClamped };
};

const computeNextEmaResidual = ({
  existingResidual,
  rawRatio,
  effectiveAlpha,
}: {
  existingResidual: number;
  rawRatio: number;
  effectiveAlpha: number;
}): number =>
  round4(
    clamp(
      existingResidual * (1 - effectiveAlpha) + (rawRatio - 1) * effectiveAlpha,
      -1,
      1,
    ),
  );

const resolveNextLifecycle = ({
  existingBucket,
  nextAcceptedCount,
  minSamplesRequired,
}: {
  existingBucket: HandScaleBiasBucket;
  nextAcceptedCount: number;
  minSamplesRequired: number;
}): BiasLifecycleState => {
  if (existingBucket.lifecycleState === "disabled") return "collecting";
  return resolveRestoredLifecycle(nextAcceptedCount, minSamplesRequired);
};

const computeAcceptedSampleBucket = (params: {
  session: HandCalibrationSession;
  existingBucket: HandScaleBiasBucket;
  input: ScaleCalibrationSampleInput;
  rawRatio: number;
  handSide: HandSelectionSide;
  minSamplesRequired: number;
  nowIso: string;
}): { nextBucket: HandScaleBiasBucket; sampleWeight: number; wasClamped: boolean } => {
  const { session, existingBucket, input, rawRatio, handSide, minSamplesRequired, nowIso } =
    params;
  const validUnit = input.unit as ScaleSampleUnit;
  const prepState: ScaleSamplePrepState = input.prepState ?? "cooked";
  const handMetrics = getHandMetricsForSide(session, handSide);
  const unitConfidence = resolveSampleUnitConfidence({
    input,
    handMetrics,
    validUnit,
  });
  const sampleWeight = computeScaleSampleWeight({
    unit: validUnit,
    confidence: unitConfidence,
    prepState,
    definitionMatched: resolveDefinitionMatched(input),
  });
  const { effectiveAlpha, clampedBias, wasClamped } = computeAcceptedBiasParams({
    existingBiasFactor: existingBucket.biasFactor,
    rawRatio,
    sampleWeight,
  });
  const nextAcceptedCount = existingBucket.acceptedCount + 1;
  const nextLifecycle = resolveNextLifecycle({
    existingBucket,
    nextAcceptedCount,
    minSamplesRequired,
  });

  return {
    sampleWeight,
    wasClamped,
    nextBucket: {
      biasFactor: clampedBias,
      sampleCount: existingBucket.sampleCount + 1,
      acceptedCount: nextAcceptedCount,
      rejectedOutlierCount: existingBucket.rejectedOutlierCount,
      emaResidual: computeNextEmaResidual({
        existingResidual: existingBucket.emaResidual,
        rawRatio,
        effectiveAlpha,
      }),
      lastUpdatedAt: nowIso,
      boundCalibrationFingerprint: session.screenCalibration.calibrationFingerprint,
      boundDefinitionVersion: session.definitionVersion,
      lifecycleState: nextLifecycle,
      freezeReviewRequired: false,
      lastOutlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
      lastUnit: validUnit,
      lastPrepState: prepState,
    },
  };
};

interface SampleExecutionContext {
  session: HandCalibrationSession;
  input: ScaleCalibrationSampleInput;
  existingBucket: HandScaleBiasBucket;
  handSide: HandSelectionSide;
  minSamplesRequired: number;
  nowIso: string;
  tsMs: number;
}

const recordBlockedSample = (
  ctx: SampleExecutionContext,
  blocked: BlockingTransition,
): RecordScaleSampleResult => {
  const auditTrail = appendAuditEvent(
    ctx.session.auditTrail,
    blocked.auditCode,
    blocked.auditValue,
    ctx.tsMs,
  );
  const committed = commitBucketTransition({
    session: ctx.session,
    handSide: ctx.handSide,
    minSamplesRequired: ctx.minSamplesRequired,
    nextBucket: blocked.nextBucket,
    auditTrail,
    transitionReason: blocked.transitionReason,
    nowIso: ctx.nowIso,
  });
  return {
    session: committed.nextSession,
    accepted: false,
    outlierReason: "none",
    outlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    sampleWeight: 0,
    rawRatio: null,
    bucket: committed.nextBucket,
    status: evaluateScaleBiasStatus(committed.nextSession, {
      handSide: ctx.handSide,
      unit: ctx.input.unit,
      ...(blocked.includePreviousScale
        ? { previousScalePxPerMm: ctx.input.previousScalePxPerMm }
        : {}),
    }),
  };
};

const recordRejectedOutlierSample = (
  ctx: SampleExecutionContext,
  outlierEval: ReturnType<typeof evaluateScaleSampleOutlier>,
): RecordScaleSampleResult => {
  const rejectedBucket: HandScaleBiasBucket = {
    ...ctx.existingBucket,
    sampleCount: ctx.existingBucket.sampleCount + 1,
    rejectedOutlierCount: ctx.existingBucket.rejectedOutlierCount + 1,
    lastOutlierCode: outlierEval.code,
    lastUpdatedAt: ctx.nowIso,
  };
  const auditTrail = appendAuditEvent(
    ctx.session.auditTrail,
    NUMERIC_AUDIT_CODES.SCALE_SAMPLE_OUTLIER,
    outlierEval.code,
    ctx.tsMs,
  );
  const committed = commitBucketTransition({
    session: ctx.session,
    handSide: ctx.handSide,
    minSamplesRequired: ctx.minSamplesRequired,
    nextBucket: rejectedBucket,
    auditTrail,
    transitionReason: "sample_outlier",
    nowIso: ctx.nowIso,
  });
  return {
    session: committed.nextSession,
    accepted: false,
    outlierReason: outlierEval.reason,
    outlierCode: outlierEval.code,
    sampleWeight: 0,
    rawRatio: outlierEval.rawRatio,
    bucket: committed.nextBucket,
    status: evaluateScaleBiasStatus(committed.nextSession, {
      handSide: ctx.handSide,
      unit: ctx.input.unit,
    }),
  };
};

const recordAcceptedSample = (
  ctx: SampleExecutionContext,
  rawRatio: number,
): RecordScaleSampleResult => {
  const accepted = computeAcceptedSampleBucket({
    session: ctx.session,
    existingBucket: ctx.existingBucket,
    input: ctx.input,
    rawRatio,
    handSide: ctx.handSide,
    minSamplesRequired: ctx.minSamplesRequired,
    nowIso: ctx.nowIso,
  });
  let auditTrail = appendAuditEvent(
    ctx.session.auditTrail,
    NUMERIC_AUDIT_CODES.SCALE_SAMPLE_ACCEPTED,
    accepted.nextBucket.biasFactor,
    ctx.tsMs,
  );
  if (accepted.wasClamped) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_CLAMPED,
      accepted.nextBucket.biasFactor,
      ctx.tsMs,
    );
  }
  const committed = commitBucketTransition({
    session: ctx.session,
    handSide: ctx.handSide,
    minSamplesRequired: ctx.minSamplesRequired,
    nextBucket: accepted.nextBucket,
    auditTrail,
    transitionReason: "sample_accepted",
    nowIso: ctx.nowIso,
  });
  return {
    session: committed.nextSession,
    accepted: true,
    outlierReason: "none",
    outlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
    sampleWeight: accepted.sampleWeight,
    rawRatio,
    bucket: committed.nextBucket,
    status: evaluateScaleBiasStatus(committed.nextSession, {
      handSide: ctx.handSide,
      unit: ctx.input.unit,
    }),
  };
};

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
  const handSide: HandSelectionSide = input.handSide ?? "dominant";
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ??
    CALIBRATION_THRESHOLDS.minSamplesRequired;
  const existingBucket =
    existingScaleBias?.[handSide] ??
    createEmptyHandScaleBiasBucket(
      session.screenCalibration.calibrationFingerprint,
      session.definitionVersion,
    );
  const ctx: SampleExecutionContext = {
    session,
    input,
    existingBucket,
    handSide,
    minSamplesRequired,
    nowIso,
    tsMs: parseTsMs(nowIso),
  };

  const blocked = resolveSampleBlockingTransition({
    session,
    bucket: existingBucket,
    input,
    nowIso,
  });
  if (blocked) return recordBlockedSample(ctx, blocked);

  const outlierEval = evaluateScaleSampleOutlier(input, existingBucket, {
    session,
    handSide,
  });
  if (outlierEval.isOutlier || outlierEval.rawRatio === null) {
    return recordRejectedOutlierSample(ctx, outlierEval);
  }

  return recordAcceptedSample(ctx, outlierEval.rawRatio);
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
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ??
    CALIBRATION_THRESHOLDS.minSamplesRequired;
  const existingBucket =
    existingScaleBias?.[handSide] ??
    createEmptyHandScaleBiasBucket(
      session.screenCalibration.calibrationFingerprint,
      session.definitionVersion,
    );

  if (isSessionDriftOrConsistencyFrozen(session).frozen) {
    return { session, unfrozen: false, bucket: existingBucket };
  }

  const nextBucket: HandScaleBiasBucket = {
    ...existingBucket,
    lifecycleState: resolveRestoredLifecycle(
      existingBucket.acceptedCount,
      minSamplesRequired,
    ),
    freezeReviewRequired: false,
    boundCalibrationFingerprint: session.screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: session.definitionVersion,
    lastUpdatedAt: nowIso,
  };
  const auditTrail = appendAuditEvent(
    session.auditTrail,
    NUMERIC_AUDIT_CODES.BIAS_UNFROZEN_REVIEWED,
    nextBucket.biasFactor,
    parseTsMs(nowIso),
  );
  const committed = commitBucketTransition({
    session,
    handSide,
    minSamplesRequired,
    nextBucket,
    auditTrail,
    transitionReason: "unfrozen_reviewed",
    nowIso,
  });

  return {
    session: committed.nextSession,
    unfrozen: true,
    bucket: committed.nextBucket,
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
    existingScaleBias?.minSamplesRequired ??
    CALIBRATION_THRESHOLDS.minSamplesRequired;
  const existingBucket = existingScaleBias?.[handSide];

  if (!existingBucket) {
    return session;
  }
  if (
    isFreezeBlocked({
      bucket: existingBucket,
      driftFrozen: isSessionDriftOrConsistencyFrozen(session).frozen,
    })
  ) {
    return session;
  }

  const nextBucket: HandScaleBiasBucket = {
    ...existingBucket,
    boundCalibrationFingerprint: session.screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: session.definitionVersion,
    lifecycleState: resolveRestoredLifecycle(
      existingBucket.acceptedCount,
      minSamplesRequired,
    ),
    lastUpdatedAt: nowIso,
  };

  return commitBucketTransition({
    session,
    handSide,
    minSamplesRequired,
    nextBucket,
    auditTrail: session.auditTrail,
    transitionReason: "rebound_paused",
    nowIso,
  }).nextSession;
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
  const existingScaleBias = session.optionalCorrections.scaleBias;
  const minSamplesRequired =
    existingScaleBias?.minSamplesRequired ??
    CALIBRATION_THRESHOLDS.minSamplesRequired;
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

  const auditTrail = appendAuditEvent(
    session.auditTrail,
    action === "reset"
      ? NUMERIC_AUDIT_CODES.BIAS_RESET
      : NUMERIC_AUDIT_CODES.BIAS_DISABLED,
    BIAS_FACTOR_BOUNDS.neutral,
    parseTsMs(nowIso),
  );

  return commitBucketTransition({
    session,
    handSide,
    minSamplesRequired,
    nextBucket,
    auditTrail,
    transitionReason: action === "reset" ? "reset_bucket" : "disabled_bucket",
    nowIso,
  }).nextSession;
};
