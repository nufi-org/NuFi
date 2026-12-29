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

type Session = ReturnType<typeof createDefaultHandCalibrationSession>;
type SampleInput = Parameters<typeof recordScaleCalibrationSample>[1];
type SampleOverride = Partial<SampleInput>;

function newSession(calibrationId: string, profileLabel: string): Session {
  return createDefaultHandCalibrationSession({
    calibrationId,
    profileLabel,
    nowIso: T0,
  });
}

function recordSample(
  session: Session,
  extra: SampleOverride & { sampleGrams: number; nowIso: string },
) {
  const input: SampleInput = {
    foodId: CHICKEN.id,
    estimatedGrams: 100,
    unit: "palm",
    definitionVersion: session.definitionVersion,
    ...extra,
  };
  return recordScaleCalibrationSample(session, input);
}

function recordSamples(
  session: Session,
  extra: SampleOverride & {
    count: number;
    sampleGrams: number;
    nowIso: string;
  },
): Session {
  const { count, ...sample } = extra;
  let next = session;
  for (let i = 0; i < count; i += 1) {
    next = recordSample(next, sample).session;
  }
  return next;
}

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

function checkWeightOrderingAndBaseline() {
  const session = newSession("cal_b6_ema", "EMA Profile");
  const weight = (extra: {
    unit: "palm" | "fist" | "thumb";
    prepState: "cooked" | "heaped";
  }) =>
    computeScaleSampleWeight({
      ...extra,
      confidence: 0.9,
      definitionMatched: true,
    });
  const wPalmCooked = weight({ unit: "palm", prepState: "cooked" });
  const wFistCooked = weight({ unit: "fist", prepState: "cooked" });
  const wThumbHeaped = weight({ unit: "thumb", prepState: "heaped" });
  expect(wPalmCooked).toBeGreaterThan(wFistCooked);
  expect(wFistCooked).toBeGreaterThan(wThumbHeaped);

  const baseEst = evaluateHandPortionEstimate({
    food: CHICKEN,
    session,
    nowIso: T1,
  });
  expect(baseEst.biasLifecycleState).toBe("inactive");
  expect(baseEst.biasApplied).toBe(false);
  expect(baseEst.effectiveBiasFactor).toBe(1);
  return { session, baseEst };
}

function checkActivationSamples(
  session: Session,
  baseEst: ReturnType<typeof evaluateHandPortionEstimate>,
) {
  const s1 = recordSample(session, {
    sampleGrams: 120,
    confidence: 0.95,
    definitionId: "hand_def_1",
    expectedDefinitionId: "hand_def_1",
    prepState: "cooked",
    nowIso: T1,
  });
  expect(s1.accepted).toBe(true);
  expect(s1.bucket.acceptedCount).toBe(1);
  expect(s1.status.lifecycleState).toBe("collecting");
  expect(s1.status.biasApplied).toBe(false);
  expect(s1.status.effectiveBiasFactor).toBe(1);

  const s2 = recordSample(s1.session, {
    sampleGrams: 122,
    confidence: 0.95,
    prepState: "cooked",
    nowIso: T2,
  });
  expect(s2.accepted).toBe(true);
  expect(s2.bucket.acceptedCount).toBe(2);
  expect(s2.status.lifecycleState).toBe("collecting");
  expect(s2.status.biasApplied).toBe(false);

  const s3 = recordSample(s2.session, {
    sampleGrams: 124,
    confidence: 0.95,
    prepState: "cooked",
    nowIso: T3,
  });
  expect(s3.accepted).toBe(true);
  expect(s3.bucket.acceptedCount).toBe(3);
  expect(s3.status.lifecycleState).toBe("active");
  expect(s3.status.biasApplied).toBe(true);
  expect(s3.status.effectiveBiasFactor).toBeGreaterThan(1);
  expect(s3.status.effectiveBiasFactor).toBeLessThanOrEqual(
    BIAS_FACTOR_BOUNDS.max,
  );

  const activeEst = evaluateHandPortionEstimate({
    food: CHICKEN,
    session: s3.session,
    nowIso: T3,
  });
  expect(activeEst.biasApplied).toBe(true);
  expect(activeEst.biasLifecycleState).toBe("active");
  expect(activeEst.acceptedScaleSampleCount).toBe(3);
  expect(activeEst.estimatedGrams!).toBeGreaterThan(baseEst.estimatedGrams!);
  expect(activeEst.shadowMode).toBe(true);
  expect(activeEst.autoPromotionBlocked).toBe(false);
  return s3.session;
}

function checkClampedRepeatedSamples(session: Session): Session {
  const next = recordSamples(session, {
    count: 12,
    sampleGrams: 145,
    confidence: 1,
    prepState: "cooked",
    nowIso: T3,
  });
  expect(
    next.optionalCorrections.scaleBias?.dominant?.biasFactor,
  ).toBeLessThanOrEqual(BIAS_FACTOR_BOUNDS.max);
  expect(
    next.optionalCorrections.scaleBias?.dominant?.biasFactor,
  ).toBeGreaterThanOrEqual(BIAS_FACTOR_BOUNDS.min);
  expect(verifyBlockChecksums(next)).toEqual({
    screen: true,
    metrics: true,
    corrections: true,
  });
  return next;
}

function establishCleanBias() {
  const session = recordSamples(newSession("cal_b6_poison", "Poison Guard"), {
    count: 3,
    sampleGrams: 112,
    confidence: 0.9,
    nowIso: T1,
  });
  const cleanFactor = session.optionalCorrections.scaleBias!.dominant!.biasFactor;
  expect(cleanFactor).toBeGreaterThan(1.0);
  return { session, cleanFactor };
}

function checkExtremeHighRejected(session: Session, cleanFactor: number) {
  const extremeHigh = recordSample(session, {
    sampleGrams: 350,
    nowIso: T2,
  });
  expect(extremeHigh.accepted).toBe(false);
  expect(extremeHigh.outlierReason).toBe("ratio_above_max");
  expect(extremeHigh.outlierCode).toBe(
    NUMERIC_SCALE_BIAS_OUTLIER_CODES.RATIO_ABOVE_MAX,
  );
  expect(extremeHigh.bucket.biasFactor).toBe(cleanFactor);
  expect(extremeHigh.bucket.rejectedOutlierCount).toBe(1);
  return extremeHigh;
}

function checkStealthAndDefinitionOutlier(
  session: Session,
  cleanFactor: number,
) {
  const stealthOutlier = recordSample(session, {
    sampleGrams: 165,
    nowIso: T2,
  });
  expect(stealthOutlier.accepted).toBe(false);
  expect(stealthOutlier.outlierReason).toBe("mad_deviation");
  expect(stealthOutlier.outlierCode).toBe(
    NUMERIC_SCALE_BIAS_OUTLIER_CODES.MAD_DEVIATION,
  );
  expect(stealthOutlier.bucket.biasFactor).toBe(cleanFactor);
  expect(stealthOutlier.bucket.rejectedOutlierCount).toBe(2);

  const defMismatch = recordSample(stealthOutlier.session, {
    sampleGrams: 110,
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
}

function setupLockAndCupped(session: Session) {
  const withFists = recordSamples(session, {
    count: 3,
    foodId: RICE.id,
    sampleGrams: 145,
    estimatedGrams: 125,
    unit: "fist",
    nowIso: T1,
  });
  const locked = updateSessionPalmMetric(
    withFists,
    { manualLockOnMetric: true },
    T1,
  );

  const palmEst = evaluateHandPortionEstimate({
    food: CHICKEN,
    session: locked,
    nowIso: T1,
  });
  expect(palmEst.manualLocked).toBe(true);
  expect(palmEst.biasApplied).toBe(false);
  expect(palmEst.effectiveBiasFactor).toBe(1);
  expect(palmEst.biasDisabledReason).toBe("superseded_by_higher_priority");

  const fistEst = evaluateHandPortionEstimate({
    food: RICE,
    session: locked,
    nowIso: T1,
  });
  expect(fistEst.manualLocked).toBe(false);
  expect(fistEst.biasApplied).toBe(true);
  expect(fistEst.effectiveBiasFactor).toBeGreaterThan(1);

  const cuppedAttempt = recordSample(locked, {
    foodId: ALMONDS.id,
    sampleGrams: 40,
    estimatedGrams: 35,
    unit: "cuppedHand",
    nowIso: T2,
  });
  expect(cuppedAttempt.accepted).toBe(false);
  expect(cuppedAttempt.outlierReason).toBe("cupped_hand_excluded");
  expect(cuppedAttempt.outlierCode).toBe(
    NUMERIC_SCALE_BIAS_OUTLIER_CODES.CUPPED_HAND_EXCLUDED,
  );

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
}

function setupActivePalmSession(): Session {
  const session = recordSamples(
    newSession("cal_b6_pause_freeze", "Pause Freeze"),
    { count: 3, sampleGrams: 115, nowIso: T1 },
  );
  expect(
    evaluateScaleBiasStatus(session, { handSide: "dominant", unit: "palm" })
      .lifecycleState,
  ).toBe("active");
  return session;
}

function pauseAndRebind(session: Session): Session {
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

  const reboundSession = rebindPausedScaleBias(pausedSession, "dominant", T2);
  expect(
    evaluateScaleBiasStatus(reboundSession, {
      handSide: "dominant",
      unit: "palm",
    }).lifecycleState,
  ).toBe("active");
  return reboundSession;
}

function freezeOnRadicalShift(session: Session) {
  const radicalShiftSample = recordSample(session, {
    sampleGrams: 115,
    previousScalePxPerMm: session.screenCalibration.pxPerMmX * 0.6,
    nowIso: T3,
  });
  expect(radicalShiftSample.accepted).toBe(false);
  expect(radicalShiftSample.status.lifecycleState).toBe("frozen_drift");
  expect(radicalShiftSample.status.freezeReviewRequired).toBe(true);
  expect(radicalShiftSample.status.biasApplied).toBe(false);

  const blockedWhileFrozen = recordSample(radicalShiftSample.session, {
    sampleGrams: 115,
    nowIso: T3,
  });
  expect(blockedWhileFrozen.accepted).toBe(false);
  expect(blockedWhileFrozen.status.lifecycleState).toBe("frozen_drift");
  return blockedWhileFrozen.session;
}

function unfreezeAndDriftLock(blockedSession: Session) {
  const unfrozen = unfreezeScaleBiasAfterReview(
    blockedSession,
    "dominant",
    T3,
  );
  expect(unfrozen.unfrozen).toBe(true);
  expect(
    evaluateScaleBiasStatus(unfrozen.session, {
      handSide: "dominant",
      unit: "palm",
    }).lifecycleState,
  ).toBe("active");

  const driftLockedSession = applyScreenCalibrationUpdate(
    unfrozen.session,
    { driftRatio: 0.12 },
    T3,
  );
  expect(
    evaluateScaleBiasStatus(driftLockedSession, {
      handSide: "dominant",
      unit: "palm",
    }).lifecycleState,
  ).toBe("frozen_drift");
  const stillLockedUnfreeze = unfreezeScaleBiasAfterReview(
    driftLockedSession,
    "dominant",
    T3,
  );
  expect(stillLockedUnfreeze.unfrozen).toBe(false);
  return driftLockedSession;
}

function checkRebindDoesNotBypassDrift(
  blockedSession: Session,
  driftLockedSession: Session,
) {
  const rebindAttemptFrozen = rebindPausedScaleBias(
    blockedSession,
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
}

function setupIsolatedHands(): Session {
  let session = newSession("cal_b6_isolation", "Hand Isolation");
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
  return recordSamples(session, {
    count: 3,
    sampleGrams: 118,
    handSide: "dominant",
    nowIso: T1,
  });
}

function checkDominantSecondaryIsolation(session: Session) {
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
}

function handScaleBias(session: Session, hand: "dominant" | "secondary") {
  return session.optionalCorrections.scaleBias?.[hand];
}

function resetDominantAndCheckSecondary(session: Session): Session {
  const withSecondary = recordSamples(session, {
    count: 3,
    sampleGrams: 85,
    handSide: "secondary",
    nowIso: T2,
  });
  expect(handScaleBias(withSecondary, "secondary")?.biasFactor).toBeLessThan(
    1.0,
  );

  const domReset = resetOrDisableScaleBias(
    withSecondary,
    "reset",
    "dominant",
    T3,
  );
  expect(handScaleBias(domReset, "dominant")?.acceptedCount).toBe(0);
  expect(handScaleBias(domReset, "dominant")?.biasFactor).toBe(1);
  expect(handScaleBias(domReset, "secondary")?.acceptedCount).toBe(3);
  expect(handScaleBias(domReset, "secondary")?.biasFactor).toBeLessThan(1.0);
  return domReset;
}

function disableSecondaryAndCheckDominant(domReset: Session) {
  const domFactorBeforeSecDisable = handScaleBias(
    domReset,
    "dominant",
  )?.biasFactor;
  const secDisabled = resetOrDisableScaleBias(
    domReset,
    "disable",
    "secondary",
    T3,
  );
  expect(handScaleBias(secDisabled, "secondary")?.lifecycleState).toBe(
    "disabled",
  );
  expect(handScaleBias(secDisabled, "secondary")?.biasFactor).toBe(1);
  expect(secDisabled.optionalCorrections.biasFactor).toBe(
    domFactorBeforeSecDisable,
  );
  expect(handScaleBias(secDisabled, "dominant")?.biasFactor).toBe(
    domFactorBeforeSecDisable,
  );
}

function checkResetAndDisableIsolation(session: Session) {
  disableSecondaryAndCheckDominant(resetDominantAndCheckSecondary(session));
}

function buildValidRecoverySession(): Session {
  let session = newSession("cal_b6_recovery", "Recovery Profile");
  session = updateSessionPalmMetric(
    session,
    { widthMm: 94, lengthMm: 114, areaMm2: 94 * 114 },
    T0,
  );
  return recordSamples(session, { count: 3, sampleGrams: 114, nowIso: T1 });
}

function checkPartialRecovery(validSession: Session) {
  const driver = createInMemoryStorageDriver();
  const saveRes = saveHandCalibrationSession(driver, validSession, [], {
    nowIso: T1,
  });
  expect(saveRes.saved).toBe(true);

  const corruptedActive = {
    ...validSession,
    optionalCorrections: {
      ...validSession.optionalCorrections,
      biasFactor: 9.99,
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
  expect(
    recovered.session.optionalCorrections.scaleBias?.dominant?.acceptedCount,
  ).toBe(3);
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

  const parsedRaw = JSON.parse(driver.getItem()!);
  parsedRaw.active.optionalCorrections.biasFactor = 4.2;
  driver.setItem(JSON.stringify(parsedRaw));
  const reloaded = loadHandCalibrationSession(driver, { nowIso: T2 });
  expect(reloaded.status).toBe("partial_recovery");
  expect(reloaded.recoveredBlocks).toEqual(["corrections"]);
  expect(reloaded.session.handMetrics.palm.widthMm).toBe(94);
  expect(reloaded.session.errorRing.length).toBeGreaterThan(0);
}

function runCatalogShadowGate() {
  const rows = loadRealUsdaSearchRows();
  expect(rows.length).toBeGreaterThanOrEqual(13_000);
  const items = rows.map(usdaPackedRowToEligibilityInput);
  const baseline = newSession("cal_b6_gate", "Gate Baseline");
  let shadowWithScaleBias = baseline;
  for (let i = 0; i < SCALE_BIAS_CONFIG.minSamplesRequired; i += 1) {
    shadowWithScaleBias = recordSample(shadowWithScaleBias, {
      sampleGrams: 112,
      definitionVersion: baseline.definitionVersion,
      nowIso: T1,
    }).session;
  }
  return { rows, items, baseline, shadowWithScaleBias };
}

function checkCatalogShadowGate(
  context: ReturnType<typeof runCatalogShadowGate>,
) {
  const { rows, items, baseline, shadowWithScaleBias } = context;
  const report = evaluateCatalogShadowMode(
    items,
    baseline,
    shadowWithScaleBias,
    { nowIso: T1 },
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

  const rollbackReport = evaluateCatalogShadowMode(
    items,
    baseline,
    shadowWithScaleBias,
    { nowIso: T1, caliperGatePassed: false },
  );
  expect(rollbackReport.autoPromotionBlocked).toBe(true);
  expect(rollbackReport.blockReasons).toContain("caliper_gate_pending");
}

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    if (typeof v === "string") {
      return [prefix ? `${prefix}.${k}` : k];
    }
    if (v && typeof v === "object") {
      const nextPrefix = prefix ? `${prefix}.${k}` : k;
      return collectLeafKeys(v as Record<string, unknown>, nextPrefix);
    }
    return [];
  });
}

function checkI18nAndPii() {
  expect(collectLeafKeys(en.handPortionWidget.scaleBias).sort()).toEqual(
    collectLeafKeys(ar.handPortionWidget.scaleBias).sort(),
  );
  let session = newSession("cal_b6_pii", "Safe Profile");
  session = recordSample(session, { sampleGrams: 112, nowIso: T1 }).session;
  const json = JSON.stringify(session.optionalCorrections);
  expect(json).not.toMatch(/touch|image|screenshot|@|deviceId/i);
}

describe("Batch 6 — Scale-Guided BiasFactor Calibration inside Shadow Mode", () => {
  it("requires minimum sample count before activating, weights units/confidence/prepState, and clamps within [0.80, 1.20]", () => {
    const { session, baseEst } = checkWeightOrderingAndBaseline();
    const activeSession = checkActivationSamples(session, baseEst);
    checkClampedRepeatedSamples(activeSession);
  });

  it("resists poisoning via outlier guard (extreme ratio & MAD deviation) without corrupting biasFactor", () => {
    const { session, cleanFactor } = establishCleanBias();
    const extremeHigh = checkExtremeHighRejected(session, cleanFactor);
    checkStealthAndDefinitionOutlier(extremeHigh.session, cleanFactor);
  });

  it("enforces per-unit manualLockOnMetric and keeps cuppedHand derived_range_only", () => {
    setupLockAndCupped(newSession("cal_b6_lock_cupped", "Lock & Cupped"));
  });

  it("cleanly separates paused_fingerprint_mismatch vs frozen_drift, and requires explicit review to unfreeze", () => {
    const active = setupActivePalmSession();
    const rebound = pauseAndRebind(active);
    const blockedSession = freezeOnRadicalShift(rebound);
    const driftLockedSession = unfreezeAndDriftLock(blockedSession);
    checkRebindDoesNotBypassDrift(blockedSession, driftLockedSession);
  });

  it("strictly isolates dominantHand vs secondaryHandMetrics bias state (zero leakage)", () => {
    const session = setupIsolatedHands();
    checkDominantSecondaryIsolation(session);
    checkResetAndDisableIsolation(session);
  });

  it("supports partial_recovery of a corrupted corrections block without losing valid screenCalibration or handMetrics", () => {
    checkPartialRecovery(buildValidRecoverySession());
  });

  it("maintains Bucket Shift Gate <= 10% across all +13,000 USDA catalog items in Shadow Mode with active scaleBias", () => {
    checkCatalogShadowGate(runCatalogShadowGate());
  });

  it("maintains 100% EN and AR i18n key parity for handPortionWidget.scaleBias and contains zero PII", () => {
    checkI18nAndPii();
  });
});
