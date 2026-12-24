import {
  BIAS_FACTOR_BOUNDS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_SCALE_BIAS_OUTLIER_CODES,
  SCALE_BIAS_CONFIG,
  applyScreenCalibrationUpdate,
  computeScaleSampleWeight,
  createDefaultHandCalibrationSession,
  createEmptyHandScaleBiasBucket,
  evaluateScaleBiasStatus,
  evaluateScaleSampleOutlier,
  rebindPausedScaleBias,
  recordScaleCalibrationSample,
  resetOrDisableScaleBias,
  rotateSessionOrientation,
  unfreezeScaleBiasAfterReview,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
} from "../index";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-02T10:00:00.000Z";
const T2 = "2026-12-03T10:00:00.000Z";
const T3 = "2026-12-04T10:00:00.000Z";

const createBaseSession = () =>
  createDefaultHandCalibrationSession({
    calibrationId: "cal_char_test",
    profileLabel: "Char Profile",
    nowIso: T0,
  });

describe("biasCalibration characterization", () => {
  it("creates neutral empty bucket and computes clamped weights with prep/definition modifiers", () => {
    const empty = createEmptyHandScaleBiasBucket("fp_1", "1.0.0");
    expect(empty).toEqual({
      biasFactor: BIAS_FACTOR_BOUNDS.neutral,
      sampleCount: 0,
      acceptedCount: 0,
      rejectedOutlierCount: 0,
      emaResidual: 0,
      lastUpdatedAt: null,
      boundCalibrationFingerprint: "fp_1",
      boundDefinitionVersion: "1.0.0",
      lifecycleState: "inactive",
      freezeReviewRequired: false,
      lastOutlierCode: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
      lastUnit: null,
      lastPrepState: null,
    });

    // Confidence fallback (0.75) + definitionMatched false (0.85x) + floor clamp (0.15)
    expect(
      computeScaleSampleWeight({
        unit: "palm",
        confidence: Number.NaN,
        prepState: "cooked",
        definitionMatched: true,
      }),
    ).toBe(0.75);

    expect(
      computeScaleSampleWeight({
        unit: "thumb",
        confidence: 0.05,
        prepState: "heaped",
        definitionMatched: false,
      }),
    ).toBe(0.15);

    expect(
      computeScaleSampleWeight({
        unit: "palm",
        confidence: 5,
        prepState: "level",
        definitionMatched: false,
      }),
    ).toBe(0.8075);
  });

  it("evaluates all outlier guard conditions and includesActiveBiasFactor baseline division", () => {
    const session = createBaseSession();
    const bucket = {
      ...createEmptyHandScaleBiasBucket(
        session.screenCalibration.calibrationFingerprint,
        session.definitionVersion,
      ),
      biasFactor: 1.1,
      acceptedCount: 2,
      sampleCount: 2,
    };

    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "f1",
          sampleGrams: 50,
          estimatedGrams: 40,
          unit: "cuppedHand",
        },
        bucket,
        { session, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "cupped_hand_excluded",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.CUPPED_HAND_EXCLUDED,
      rawRatio: null,
      baselineGrams: null,
    });

    const lockedSession = updateSessionPalmMetric(
      session,
      { manualLockOnMetric: true },
      T1,
    );
    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "f1",
          sampleGrams: 100,
          estimatedGrams: 100,
          unit: "palm",
        },
        bucket,
        { session: lockedSession, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "manual_locked_unit",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.MANUAL_LOCKED_UNIT,
    });

    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "   ",
          sampleGrams: 100,
          estimatedGrams: 100,
          unit: "palm",
        },
        bucket,
        { session, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "definition_mismatch",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.DEFINITION_MISMATCH,
    });

    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "f1",
          sampleGrams: 100,
          estimatedGrams: 100,
          unit: "palm",
          definitionId: "d1",
          expectedDefinitionId: "d2",
        },
        bucket,
        { session, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "definition_mismatch",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.DEFINITION_MISMATCH,
    });

    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "f1",
          sampleGrams: -5,
          estimatedGrams: 100,
          unit: "palm",
        },
        bucket,
        { session, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "non_positive_weight",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NON_POSITIVE_WEIGHT,
    });

    expect(
      evaluateScaleSampleOutlier(
        {
          foodId: "f1",
          sampleGrams: 40,
          estimatedGrams: 100,
          unit: "palm",
        },
        bucket,
        { session, handSide: "dominant" },
      ),
    ).toMatchObject({
      isOutlier: true,
      reason: "ratio_below_min",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_BELOW_MIN,
      rawRatio: 0.4,
      baselineGrams: 100,
    });

    // When includesActiveBiasFactor is true, estimatedGrams (110) / biasFactor (1.1) = baselineGrams (100)
    const unbiasedCheck = evaluateScaleSampleOutlier(
      {
        foodId: "f1",
        sampleGrams: 110,
        estimatedGrams: 110,
        includesActiveBiasFactor: true,
        unit: "palm",
      },
      bucket,
      { session, handSide: "dominant" },
    );
    expect(unbiasedCheck).toEqual({
      isOutlier: false,
      reason: "none",
      code: NUMERIC_SCALE_BIAS_OUTLIER_CODES.NONE,
      rawRatio: 1.1,
      baselineGrams: 100,
    });
  });

  it("preserves exact status precedence across cuppedHand, manualLock, freeze, disabled, pause, collecting, and active", () => {
    let session = createBaseSession();

    // Missing bucket yet manualLocked unit -> superseded_by_higher_priority
    const missingBucketLocked = updateSessionPalmMetric(
      session,
      { manualLockOnMetric: true },
      T1,
    );
    expect(
      evaluateScaleBiasStatus(missingBucketLocked, {
        handSide: "dominant",
        unit: "palm",
      }),
    ).toMatchObject({
      lifecycleState: "inactive",
      disabledReason: "superseded_by_higher_priority",
      manualLocked: true,
    });

    // Populate 3 active samples
    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: "chicken",
        sampleGrams: 115,
        estimatedGrams: 100,
        unit: "palm",
        nowIso: T1,
      }).session;
    }

    // cuppedHand check takes precedence even when bucket is active
    expect(
      evaluateScaleBiasStatus(session, {
        handSide: "dominant",
        unit: "cuppedHand",
        previousScalePxPerMm: session.screenCalibration.pxPerMmX * 0.5,
      }),
    ).toMatchObject({
      lifecycleState: "active",
      disabledReason: "cupped_hand_derived_only",
      biasApplied: false,
      effectiveBiasFactor: 1,
    });

    // Radical scale shift triggers scale_shift_frozen
    expect(
      evaluateScaleBiasStatus(session, {
        handSide: "dominant",
        unit: "palm",
        previousScalePxPerMm: session.screenCalibration.pxPerMmX * 0.5,
      }),
    ).toMatchObject({
      lifecycleState: "frozen_drift",
      disabledReason: "scale_shift_frozen",
      freezeReviewRequired: true,
    });

    // High consistency warning freezes without radical scale shift
    const mismatchSession = updateSessionSecondaryHandMetrics(
      session,
      {
        palm: {
          ...session.handMetrics.palm,
          widthMm: session.handMetrics.palm.widthMm * 2.5,
        },
      },
      T2,
    );
    expect(mismatchSession.handMetrics.consistencyWarning?.severity).toBe("high");
    expect(
      evaluateScaleBiasStatus(mismatchSession, {
        handSide: "dominant",
        unit: "palm",
      }),
    ).toMatchObject({
      lifecycleState: "frozen_drift",
      disabledReason: "frozen_drift",
      freezeReviewRequired: true,
    });
    expect(
      unfreezeScaleBiasAfterReview(mismatchSession, "dominant", T2).unfrozen,
    ).toBe(false);

    // Definition mismatch triggers paused_fingerprint_mismatch with definition_version_changed
    const defChangedSession = { ...session, definitionVersion: "9.9.9" };
    expect(
      evaluateScaleBiasStatus(defChangedSession, {
        handSide: "dominant",
        unit: "palm",
      }),
    ).toMatchObject({
      lifecycleState: "paused_fingerprint_mismatch",
      disabledReason: "definition_version_changed",
      freezeReviewRequired: false,
    });

    // Disabled bucket returns user_disabled
    const disabled = resetOrDisableScaleBias(session, "disable", "dominant", T2);
    expect(
      evaluateScaleBiasStatus(disabled, {
        handSide: "dominant",
        unit: "palm",
      }),
    ).toMatchObject({
      lifecycleState: "disabled",
      disabledReason: "user_disabled",
      biasApplied: false,
    });

    // Recording on a disabled bucket transitions back to collecting and binds current fp
    const resumed = recordScaleCalibrationSample(disabled, {
      foodId: "chicken",
      sampleGrams: 112,
      estimatedGrams: 100,
      unit: "palm",
      nowIso: T3,
    });
    expect(resumed.accepted).toBe(true);
    expect(resumed.bucket.lifecycleState).toBe("collecting");
  });

  it("records BIAS_CLAMPED audit entry when bounded step hits BIAS_FACTOR_BOUNDS and keeps pause gate sampleCount > 0 guard", () => {
    let session = createBaseSession();

    // Rotate before ANY sample is recorded (sampleCount === 0) -> no bound mismatch trigger
    session = rotateSessionOrientation(
      applyScreenCalibrationUpdate(session, { pivotLock: false }, T0),
      90,
      T1,
    );
    const firstAfterRotate = recordScaleCalibrationSample(session, {
      foodId: "chicken",
      sampleGrams: 134,
      estimatedGrams: 100,
      unit: "palm",
      confidence: 1,
      prepState: "cooked",
      nowIso: T1,
    });
    expect(firstAfterRotate.accepted).toBe(true);
    expect(firstAfterRotate.bucket.acceptedCount).toBe(1);

    // Push progressive upper samples within MAD tolerance until clamped at 1.20 -> BIAS_CLAMPED audit appears
    let current = firstAfterRotate.session;
    for (const grams of [140, 148, 155, 160, 160, 160]) {
      current = recordScaleCalibrationSample(current, {
        foodId: "chicken",
        sampleGrams: grams,
        estimatedGrams: 100,
        unit: "palm",
        confidence: 1,
        prepState: "cooked",
        nowIso: T2,
      }).session;
    }
    expect(current.optionalCorrections.scaleBias?.dominant?.biasFactor).toBe(
      BIAS_FACTOR_BOUNDS.max,
    );
    expect(
      current.auditTrail.some((e) => e.code === NUMERIC_AUDIT_CODES.BIAS_CLAMPED),
    ).toBe(true);

    // Rebinding a missing bucket is a no-op
    expect(rebindPausedScaleBias(createBaseSession(), "secondary", T3)).toEqual(
      expect.objectContaining({ calibrationId: "cal_char_test" }),
    );
  });

  it("projects optionalCorrections onto secondary hand only when dominant bucket does not exist", () => {
    let session = createBaseSession();
    for (let i = 0; i < SCALE_BIAS_CONFIG.minSamplesRequired; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: "rice",
        sampleGrams: 118,
        estimatedGrams: 100,
        unit: "fist",
        handSide: "secondary",
        nowIso: T1,
      }).session;
    }
    expect(session.optionalCorrections.scaleBias?.dominant).toBeUndefined();
    expect(session.optionalCorrections.enabled).toBe(true);
    expect(session.optionalCorrections.biasFactor).toBeCloseTo(
      session.optionalCorrections.scaleBias!.secondary!.biasFactor,
      4,
    );

    const unfrozenFresh = unfreezeScaleBiasAfterReview(
      session,
      "dominant",
      T2,
    );
    expect(unfrozenFresh.unfrozen).toBe(true);
    expect(unfrozenFresh.bucket.lifecycleState).toBe("inactive");
  });
});
