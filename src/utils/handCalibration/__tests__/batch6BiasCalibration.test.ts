import fs from "node:fs";
import path from "node:path";
import { strFromU8, unzlibSync } from "fflate";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import {
  BIAS_FACTOR_BOUNDS,
  CATALOG_HAND_MAPPING_VERSION,
  NUMERIC_AUDIT_CODES,
  NUMERIC_SCALE_BIAS_OUTLIER_CODES,
  SCALE_BIAS_CONFIG,
  SERVING_MAPPING_VERSION,
  applyScreenCalibrationUpdate,
  computeScaleSampleWeight,
  createDefaultHandCalibrationSession,
  createInMemoryStorageDriver,
  evaluateCatalogShadowMode,
  evaluateHandPortionEstimate,
  evaluateScaleBiasStatus,
  loadHandCalibrationSession,
  rebindPausedScaleBias,
  recordScaleCalibrationSample,
  recoverSessionBlocks,
  resetOrDisableScaleBias,
  rotateSessionOrientation,
  saveHandCalibrationSession,
  unfreezeScaleBiasAfterReview,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
  usdaPackedRowToEligibilityInput,
  verifyBlockChecksums,
} from "../index";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-02T10:00:00.000Z";
const T2 = "2026-12-03T10:00:00.000Z";
const T3 = "2026-12-04T10:00:00.000Z";

const CHICKEN = {
  id: "usda_chicken_b6",
  categoryId: 5,
  nameEn: "Chicken breast, grilled",
  nameAr: "صدر دجاج مشوي",
};

const RICE = {
  id: "usda_rice_b6",
  categoryId: 20,
  nameEn: "Rice, white, cooked",
  nameAr: "أرز أبيض مطبوخ",
};

const ALMONDS = {
  id: "usda_almonds_b6",
  categoryId: 12,
  nameEn: "Almonds, raw",
  nameAr: "لوز نيء",
};

function loadRealUsdaSearchRows() {
  const binPath = path.resolve(
    process.cwd(),
    "src/assets/data/usda_search_index.bin",
  );
  const bytes = fs.readFileSync(binPath);
  const json = strFromU8(unzlibSync(new Uint8Array(bytes)));
  return JSON.parse(json) as [
    number,
    number,
    string,
    string,
    string[],
    number,
    number,
    number,
    number,
    "foundation" | "sr_legacy" | "fndds" | undefined,
  ][];
}

describe("Batch 6 — Scale-Guided BiasFactor Calibration inside Shadow Mode", () => {
  it("requires minimum sample count before activating, weights units/confidence/prepState, and clamps within [0.80, 1.20]", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_ema",
      profileLabel: "EMA Profile",
      nowIso: T0,
    });

    // Weight ordering check: palm > fist > thumb and cooked > heaped
    const wPalmCooked = computeScaleSampleWeight({
      unit: "palm",
      confidence: 0.9,
      prepState: "cooked",
      definitionMatched: true,
    });
    const wFistCooked = computeScaleSampleWeight({
      unit: "fist",
      confidence: 0.9,
      prepState: "cooked",
      definitionMatched: true,
    });
    const wThumbHeaped = computeScaleSampleWeight({
      unit: "thumb",
      confidence: 0.9,
      prepState: "heaped",
      definitionMatched: true,
    });
    expect(wPalmCooked).toBeGreaterThan(wFistCooked);
    expect(wFistCooked).toBeGreaterThan(wThumbHeaped);

    // Baseline estimate before any samples
    const baseEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      nowIso: T1,
    });
    expect(baseEst.biasLifecycleState).toBe("inactive");
    expect(baseEst.biasApplied).toBe(false);
    expect(baseEst.effectiveBiasFactor).toBe(1);

    // Sample 1 (< minSamples 3): remains in "collecting", bias not active yet
    const s1 = recordScaleCalibrationSample(session, {
      foodId: CHICKEN.id,
      sampleGrams: 120,
      estimatedGrams: 100,
      unit: "palm",
      confidence: 0.95,
      definitionId: "hand_def_1",
      expectedDefinitionId: "hand_def_1",
      definitionVersion: session.definitionVersion,
      prepState: "cooked",
      nowIso: T1,
    });
    expect(s1.accepted).toBe(true);
    expect(s1.bucket.acceptedCount).toBe(1);
    expect(s1.status.lifecycleState).toBe("collecting");
    expect(s1.status.biasApplied).toBe(false);
    expect(s1.status.effectiveBiasFactor).toBe(1);
    session = s1.session;

    // Sample 2: still "collecting"
    const s2 = recordScaleCalibrationSample(session, {
      foodId: CHICKEN.id,
      sampleGrams: 122,
      estimatedGrams: 100,
      unit: "palm",
      confidence: 0.95,
      definitionVersion: session.definitionVersion,
      prepState: "cooked",
      nowIso: T2,
    });
    expect(s2.accepted).toBe(true);
    expect(s2.bucket.acceptedCount).toBe(2);
    expect(s2.status.lifecycleState).toBe("collecting");
    expect(s2.status.biasApplied).toBe(false);
    session = s2.session;

    // Sample 3: hits minSamplesRequired (3) -> activates bounded EMA factor!
    const s3 = recordScaleCalibrationSample(session, {
      foodId: CHICKEN.id,
      sampleGrams: 124,
      estimatedGrams: 100,
      unit: "palm",
      confidence: 0.95,
      definitionVersion: session.definitionVersion,
      prepState: "cooked",
      nowIso: T3,
    });
    expect(s3.accepted).toBe(true);
    expect(s3.bucket.acceptedCount).toBe(3);
    expect(s3.status.lifecycleState).toBe("active");
    expect(s3.status.biasApplied).toBe(true);
    expect(s3.status.effectiveBiasFactor).toBeGreaterThan(1);
    expect(s3.status.effectiveBiasFactor).toBeLessThanOrEqual(BIAS_FACTOR_BOUNDS.max);
    session = s3.session;

    // Verify bridge reflects active bias & bounded increment
    const activeEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      nowIso: T3,
    });
    expect(activeEst.biasApplied).toBe(true);
    expect(activeEst.biasLifecycleState).toBe("active");
    expect(activeEst.acceptedScaleSampleCount).toBe(3);
    expect(activeEst.estimatedGrams!).toBeGreaterThan(baseEst.estimatedGrams!);
    expect(activeEst.shadowMode).toBe(true);
    expect(activeEst.autoPromotionBlocked).toBe(false);

    // Repeated high samples strictly clamp at [0.80, 1.20]
    for (let i = 0; i < 12; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: CHICKEN.id,
        sampleGrams: 145,
        estimatedGrams: 100,
        unit: "palm",
        confidence: 1,
        definitionVersion: session.definitionVersion,
        prepState: "cooked",
        nowIso: T3,
      }).session;
    }
    expect(session.optionalCorrections.scaleBias?.dominant?.biasFactor).toBeLessThanOrEqual(
      BIAS_FACTOR_BOUNDS.max,
    );
    expect(session.optionalCorrections.scaleBias?.dominant?.biasFactor).toBeGreaterThanOrEqual(
      BIAS_FACTOR_BOUNDS.min,
    );
    expect(verifyBlockChecksums(session)).toEqual({
      screen: true,
      metrics: true,
      corrections: true,
    });
  });

  it("resists poisoning via outlier guard (extreme ratio & MAD deviation) without corrupting biasFactor", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_poison",
      profileLabel: "Poison Guard",
      nowIso: T0,
    });

    // Establish 3 consistent samples (~1.10x)
    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: CHICKEN.id,
        sampleGrams: 112,
        estimatedGrams: 100,
        unit: "palm",
        confidence: 0.9,
        definitionVersion: session.definitionVersion,
        nowIso: T1,
      }).session;
    }
    const cleanFactor = session.optionalCorrections.scaleBias!.dominant!.biasFactor;
    expect(cleanFactor).toBeGreaterThan(1.0);

    // Inject extreme high poisoning sample (350g vs 100g -> ratio 3.5 > 1.75)
    const extremeHigh = recordScaleCalibrationSample(session, {
      foodId: CHICKEN.id,
      sampleGrams: 350,
      estimatedGrams: 100,
      unit: "palm",
      definitionVersion: session.definitionVersion,
      nowIso: T2,
    });
    expect(extremeHigh.accepted).toBe(false);
    expect(extremeHigh.outlierReason).toBe("ratio_above_max");
    expect(extremeHigh.outlierCode).toBe(
      NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_ABOVE_MAX,
    );
    expect(extremeHigh.bucket.biasFactor).toBe(cleanFactor);
    expect(extremeHigh.bucket.rejectedOutlierCount).toBe(1);

    // Inject stealth poisoning sample inside raw range [0.55, 1.75] yet >35% from established EMA
    const stealthOutlier = recordScaleCalibrationSample(extremeHigh.session, {
      foodId: CHICKEN.id,
      sampleGrams: 165,
      estimatedGrams: 100,
      unit: "palm",
      definitionVersion: session.definitionVersion,
      nowIso: T2,
    });
    expect(stealthOutlier.accepted).toBe(false);
    expect(stealthOutlier.outlierReason).toBe("mad_deviation");
    expect(stealthOutlier.outlierCode).toBe(
      NUMERIC_SCALE_BIAS_OUTLIER_CODES.MAD_DEVIATION,
    );
    expect(stealthOutlier.bucket.biasFactor).toBe(cleanFactor);
    expect(stealthOutlier.bucket.rejectedOutlierCount).toBe(2);

    // Reject definition mismatch & non-positive weights cleanly
    const defMismatch = recordScaleCalibrationSample(stealthOutlier.session, {
      foodId: CHICKEN.id,
      sampleGrams: 110,
      estimatedGrams: 100,
      unit: "palm",
      definitionVersion: "9.9.9",
      nowIso: T2,
    });
    expect(defMismatch.accepted).toBe(false);
    expect(defMismatch.outlierCode).toBe(
      NUMERIC_SCALE_BIAS_OUTLIER_CODES.DEFINITION_MISMATCH,
    );
    expect(defMismatch.session.auditTrail.length).toBeLessThanOrEqual(5);
    expect(
      defMismatch.session.auditTrail.some(
        (e) => e.code === NUMERIC_AUDIT_CODES.SCALE_SAMPLE_OUTLIER,
      ),
    ).toBe(true);
  });

  it("enforces per-unit manualLockOnMetric and keeps cuppedHand derived_range_only", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_lock_cupped",
      profileLabel: "Lock & Cupped",
      nowIso: T0,
    });

    // Build 3 fist samples so bias becomes active (~1.10x) on dominant hand
    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: RICE.id,
        sampleGrams: 145,
        estimatedGrams: 125,
        unit: "fist",
        definitionVersion: session.definitionVersion,
        nowIso: T1,
      }).session;
    }

    // Lock ONLY palm manually — fist stays unlocked and still uses bias, while palm ignores bias!
    session = updateSessionPalmMetric(session, { manualLockOnMetric: true }, T1);

    const palmEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      nowIso: T1,
    });
    expect(palmEst.manualLocked).toBe(true);
    expect(palmEst.biasApplied).toBe(false);
    expect(palmEst.effectiveBiasFactor).toBe(1);
    expect(palmEst.biasDisabledReason).toBe("superseded_by_higher_priority");

    const fistEst = evaluateHandPortionEstimate({
      food: RICE,
      session,
      nowIso: T1,
    });
    expect(fistEst.manualLocked).toBe(false);
    expect(fistEst.biasApplied).toBe(true);
    expect(fistEst.effectiveBiasFactor).toBeGreaterThan(1);

    // Submitting a sample targeting cuppedHand MUST be rejected with numeric code
    const cuppedAttempt = recordScaleCalibrationSample(session, {
      foodId: ALMONDS.id,
      sampleGrams: 40,
      estimatedGrams: 35,
      unit: "cuppedHand",
      definitionVersion: session.definitionVersion,
      nowIso: T2,
    });
    expect(cuppedAttempt.accepted).toBe(false);
    expect(cuppedAttempt.outlierReason).toBe("cupped_hand_excluded");
    expect(cuppedAttempt.outlierCode).toBe(
      NUMERIC_SCALE_BIAS_OUTLIER_CODES.CUPPED_HAND_EXCLUDED,
    );

    // Evaluation for cuppedHand MUST remain derived_range_only with (min–max) and no scalar bias
    const cuppedEst = evaluateHandPortionEstimate({
      food: ALMONDS,
      session: cuppedAttempt.session,
      nowIso: T2,
    });
    expect(cuppedEst.unit).toBe("cuppedHand");
    expect(cuppedEst.disclaimerTier).toBe("derived_range_only");
    expect(cuppedEst.rangeGrams).not.toBeNull();
    expect(cuppedEst.rangeGrams!.min).toBeLessThan(cuppedEst.rangeGrams!.median);
    expect(cuppedEst.rangeGrams!.median).toBeLessThan(cuppedEst.rangeGrams!.max);
    expect(cuppedEst.biasApplied).toBe(false);
    expect(cuppedEst.effectiveBiasFactor).toBe(1);
  });

  it("cleanly separates paused_fingerprint_mismatch vs frozen_drift, and requires explicit review to unfreeze", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_pause_freeze",
      profileLabel: "Pause Freeze",
      nowIso: T0,
    });

    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: CHICKEN.id,
        sampleGrams: 115,
        estimatedGrams: 100,
        unit: "palm",
        definitionVersion: session.definitionVersion,
        nowIso: T1,
      }).session;
    }
    expect(
      evaluateScaleBiasStatus(session, { handSide: "dominant", unit: "palm" })
        .lifecycleState,
    ).toBe("active");

    // 1) PAUSE: Fingerprint change without pivotLock -> paused_fingerprint_mismatch (NOT frozen_drift!)
    const pausedSession = rotateSessionOrientation(
      applyScreenCalibrationUpdate(session, { pivotLock: false }, T1),
      90,
      T2,
    );
    const pausedStatus = evaluateScaleBiasStatus(pausedSession, {
      handSide: "dominant",
      unit: "palm",
    });
    expect(pausedStatus.lifecycleState).toBe("paused_fingerprint_mismatch");
    expect(pausedStatus.freezeReviewRequired).toBe(false);
    expect(pausedStatus.biasApplied).toBe(false);

    // Rebinding a paused session resumes cleanly without requiring unfreeze
    const reboundSession = rebindPausedScaleBias(pausedSession, "dominant", T2);
    expect(
      evaluateScaleBiasStatus(reboundSession, { handSide: "dominant", unit: "palm" })
        .lifecycleState,
    ).toBe("active");

    // 2) FREEZE: Radical scale shift (> 25%) OR drift lock -> frozen_drift requiring review!
    const radicalShiftSample = recordScaleCalibrationSample(reboundSession, {
      foodId: CHICKEN.id,
      sampleGrams: 115,
      estimatedGrams: 100,
      unit: "palm",
      previousScalePxPerMm: reboundSession.screenCalibration.pxPerMmX * 0.6,
      nowIso: T3,
    });
    expect(radicalShiftSample.accepted).toBe(false);
    expect(radicalShiftSample.status.lifecycleState).toBe("frozen_drift");
    expect(radicalShiftSample.status.freezeReviewRequired).toBe(true);
    expect(radicalShiftSample.status.biasApplied).toBe(false);

    // New samples remain blocked while freezeReviewRequired is true
    const blockedWhileFrozen = recordScaleCalibrationSample(
      radicalShiftSample.session,
      {
        foodId: CHICKEN.id,
        sampleGrams: 115,
        estimatedGrams: 100,
        unit: "palm",
        nowIso: T3,
      },
    );
    expect(blockedWhileFrozen.accepted).toBe(false);
    expect(blockedWhileFrozen.status.lifecycleState).toBe("frozen_drift");

    // Explicit unfreeze restores active state when drift is ok
    const unfrozen = unfreezeScaleBiasAfterReview(
      blockedWhileFrozen.session,
      "dominant",
      T3,
    );
    expect(unfrozen.unfrozen).toBe(true);
    expect(
      evaluateScaleBiasStatus(unfrozen.session, { handSide: "dominant", unit: "palm" })
        .lifecycleState,
    ).toBe("active");

    // Drift locked keeps unfreeze blocked until screen drift is resolved
    const driftLockedSession = applyScreenCalibrationUpdate(
      unfrozen.session,
      { driftRatio: 0.12 },
      T3,
    );
    expect(
      evaluateScaleBiasStatus(driftLockedSession, { handSide: "dominant", unit: "palm" })
        .lifecycleState,
    ).toBe("frozen_drift");
    const stillLockedUnfreeze = unfreezeScaleBiasAfterReview(
      driftLockedSession,
      "dominant",
      T3,
    );
    expect(stillLockedUnfreeze.unfrozen).toBe(false);

    // Rebinding must NEVER bypass frozen_drift or drift_locked
    const rebindAttemptFrozen = rebindPausedScaleBias(
      blockedWhileFrozen.session,
      "dominant",
      T3,
    );
    expect(
      evaluateScaleBiasStatus(rebindAttemptFrozen, {
        handSide: "dominant",
        unit: "palm",
      }).lifecycleState,
    ).toBe("frozen_drift");
    const rebindAttemptDriftLocked = rebindPausedScaleBias(
      driftLockedSession,
      "dominant",
      T3,
    );
    expect(
      evaluateScaleBiasStatus(rebindAttemptDriftLocked, {
        handSide: "dominant",
        unit: "palm",
      }).lifecycleState,
    ).toBe("frozen_drift");
  });

  it("strictly isolates dominantHand vs secondaryHandMetrics bias state (zero leakage)", () => {
    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_isolation",
      profileLabel: "Hand Isolation",
      nowIso: T0,
    });
    session = updateSessionSecondaryHandMetrics(
      session,
      {
        palm: {
          ...session.handMetrics.palm,
          widthMm: 90,
          lengthMm: 110,
          areaMm2: 9900,
        },
      },
      T0,
    );

    // Calibrate dominant hand with 3 samples
    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: CHICKEN.id,
        sampleGrams: 118,
        estimatedGrams: 100,
        unit: "palm",
        handSide: "dominant",
        definitionVersion: session.definitionVersion,
        nowIso: T1,
      }).session;
    }

    const domEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      handSelection: "dominant",
      nowIso: T1,
    });
    expect(domEst.activeHand).toBe("dominant");
    expect(domEst.biasApplied).toBe(true);
    expect(domEst.biasLifecycleState).toBe("active");
    expect(domEst.effectiveBiasFactor).toBeGreaterThan(1.0);

    // Switching to secondary hand MUST have ZERO leakage from dominant!
    const secEst = evaluateHandPortionEstimate({
      food: CHICKEN,
      session,
      handSelection: "secondary",
      secondaryHandConfirmed: true,
      nowIso: T1,
    });
    expect(secEst.activeHand).toBe("secondary");
    expect(secEst.biasApplied).toBe(false);
    expect(secEst.effectiveBiasFactor).toBe(1);
    expect(secEst.biasLifecycleState).toBe("inactive");
    expect(secEst.scaleSampleCount).toBe(0);

    // Resetting dominant affects ONLY dominant even after secondary gets samples
    for (let i = 0; i < 3; i += 1) {
      session = recordScaleCalibrationSample(session, {
        foodId: CHICKEN.id,
        sampleGrams: 85,
        estimatedGrams: 100,
        unit: "palm",
        handSide: "secondary",
        definitionVersion: session.definitionVersion,
        nowIso: T2,
      }).session;
    }
    expect(session.optionalCorrections.scaleBias?.secondary?.biasFactor).toBeLessThan(1.0);

    const domReset = resetOrDisableScaleBias(session, "reset", "dominant", T3);
    expect(domReset.optionalCorrections.scaleBias?.dominant?.acceptedCount).toBe(0);
    expect(domReset.optionalCorrections.scaleBias?.dominant?.biasFactor).toBe(1);
    expect(domReset.optionalCorrections.scaleBias?.secondary?.acceptedCount).toBe(3);
    expect(domReset.optionalCorrections.scaleBias?.secondary?.biasFactor).toBeLessThan(1.0);

    // Disabling secondary leaves dominant (and top-level projection) intact
    const domFactorBeforeSecDisable =
      domReset.optionalCorrections.scaleBias?.dominant?.biasFactor;
    const secDisabled = resetOrDisableScaleBias(domReset, "disable", "secondary", T3);
    expect(secDisabled.optionalCorrections.scaleBias?.secondary?.lifecycleState).toBe("disabled");
    expect(secDisabled.optionalCorrections.scaleBias?.secondary?.biasFactor).toBe(1);
    expect(secDisabled.optionalCorrections.biasFactor).toBe(domFactorBeforeSecDisable);
    expect(secDisabled.optionalCorrections.scaleBias?.dominant?.biasFactor).toBe(
      domFactorBeforeSecDisable,
    );
  });

  it("supports partial_recovery of a corrupted corrections block without losing valid screenCalibration or handMetrics", () => {
    const driver = createInMemoryStorageDriver();
    let validSession = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_recovery",
      profileLabel: "Recovery Profile",
      nowIso: T0,
    });
    validSession = updateSessionPalmMetric(
      validSession,
      { widthMm: 94, lengthMm: 114, areaMm2: 94 * 114 },
      T0,
    );
    for (let i = 0; i < 3; i += 1) {
      validSession = recordScaleCalibrationSample(validSession, {
        foodId: CHICKEN.id,
        sampleGrams: 114,
        estimatedGrams: 100,
        unit: "palm",
        definitionVersion: validSession.definitionVersion,
        nowIso: T1,
      }).session;
    }

    const saveRes = saveHandCalibrationSession(driver, validSession, [], {
      nowIso: T1,
    });
    expect(saveRes.saved).toBe(true);

    // Corrupt ONLY the corrections block while keeping screenCalibration and handMetrics valid
    const corruptedActive = {
      ...validSession,
      optionalCorrections: {
        ...validSession.optionalCorrections,
        biasFactor: 9.99, // invalid > 1.20 + checksum mismatch
      },
    };
    const recovered = recoverSessionBlocks(corruptedActive, validSession, {
      previousValidSessions: [validSession],
      nowIso: T2,
    });

    expect(recovered.status).toBe("partial_recovery");
    expect(recovered.recoveredBlocks).toEqual(["corrections"]);
    expect(recovered.checksumResults.screen).toBe(true);
    expect(recovered.checksumResults.metrics).toBe(true);
    expect(recovered.checksumResults.corrections).toBe(false);
    expect(recovered.session.handMetrics.palm.widthMm).toBe(94);
    expect(recovered.session.optionalCorrections.scaleBias?.dominant?.acceptedCount).toBe(3);
    expect(
      recovered.session.optionalCorrections.scaleBias?.dominant?.biasFactor,
    ).toBeCloseTo(
      validSession.optionalCorrections.scaleBias!.dominant!.biasFactor,
      4,
    );
    expect(verifyBlockChecksums(recovered.session)).toEqual({
      screen: true,
      metrics: true,
      corrections: true,
    });

    // Also verify envelope roundtrip recovery
    const parsedRaw = JSON.parse(driver.getItem()!);
    parsedRaw.active.optionalCorrections.biasFactor = 4.2;
    driver.setItem(JSON.stringify(parsedRaw));
    const reloaded = loadHandCalibrationSession(driver, { nowIso: T2 });
    expect(reloaded.status).toBe("partial_recovery");
    expect(reloaded.recoveredBlocks).toEqual(["corrections"]);
    expect(reloaded.session.handMetrics.palm.widthMm).toBe(94);
    expect(reloaded.session.errorRing.length).toBeGreaterThan(0);
  });

  it("maintains Bucket Shift Gate <= 10% across all +13,000 USDA catalog items in Shadow Mode with active scaleBias", () => {
    const rows = loadRealUsdaSearchRows();
    expect(rows.length).toBeGreaterThanOrEqual(13_000);
    const items = rows.map(usdaPackedRowToEligibilityInput);

    const baseline = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_gate",
      profileLabel: "Gate Baseline",
      nowIso: T0,
    });

    let shadowWithScaleBias = baseline;
    for (let i = 0; i < SCALE_BIAS_CONFIG.minSamplesRequired; i += 1) {
      shadowWithScaleBias = recordScaleCalibrationSample(shadowWithScaleBias, {
        foodId: CHICKEN.id,
        sampleGrams: 112,
        estimatedGrams: 100,
        unit: "palm",
        definitionVersion: baseline.definitionVersion,
        nowIso: T1,
      }).session;
    }

    const report = evaluateCatalogShadowMode(
      items,
      baseline,
      shadowWithScaleBias,
      {
        nowIso: T1,
      },
    );

    expect(report.totalItems).toBe(rows.length);
    expect(report.mappingVersion).toBe("4.0.0-shadow");
    expect(SERVING_MAPPING_VERSION).toBe("1.0.0");
    expect(CATALOG_HAND_MAPPING_VERSION).toBe("4.0.0-shadow");
    expect(report.shadowMode).toBe(true);
    expect(report.caliperGatePassed).toBe(true);
    expect(report.autoPromotionBlocked).toBe(false);
    expect(report.bucketShiftGate.passed).toBe(true);
    expect(report.bucketShiftGate.shiftRatio).toBeLessThanOrEqual(0.1);

    // Explicit rollback simulation re-blocks immediately
    const rollbackReport = evaluateCatalogShadowMode(
      items,
      baseline,
      shadowWithScaleBias,
      {
        nowIso: T1,
        caliperGatePassed: false,
      },
    );
    expect(rollbackReport.autoPromotionBlocked).toBe(true);
    expect(rollbackReport.blockReasons).toContain("caliper_gate_pending");
  });

  it("maintains 100% EN and AR i18n key parity for handPortionWidget.scaleBias and contains zero PII", () => {
    const collect = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === "string"
          ? [prefix ? `${prefix}.${k}` : k]
          : v && typeof v === "object"
            ? collect(v as Record<string, unknown>, prefix ? `${prefix}.${k}` : k)
            : [],
      );

    expect(collect(en.handPortionWidget.scaleBias).sort()).toEqual(
      collect(ar.handPortionWidget.scaleBias).sort(),
    );

    let session = createDefaultHandCalibrationSession({
      calibrationId: "cal_b6_pii",
      profileLabel: "Safe Profile",
      nowIso: T0,
    });
    session = recordScaleCalibrationSample(session, {
      foodId: CHICKEN.id,
      sampleGrams: 112,
      estimatedGrams: 100,
      unit: "palm",
      definitionVersion: session.definitionVersion,
      nowIso: T1,
    }).session;

    const json = JSON.stringify(session.optionalCorrections);
    expect(json).not.toMatch(/touch|image|screenshot|@|deviceId/i);
  });
});
