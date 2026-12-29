import {
  BIAS_FACTOR_BOUNDS,
  DRIFT_THRESHOLDS,
  HAND_CALIBRATION_VERSIONS,
  HISTORY_LIMITS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_ERROR_CODES,
  applyBrowserZoomIsolated,
  applyScreenCalibrationUpdate,
  applyUndoStep,
  buildServingMappingInput,
  clampBiasFactor,
  computeAspectRatioCheck,
  computeBlockChecksums,
  computeCalibrationFingerprint,
  computeConfidenceDecay,
  createDefaultHandCalibrationSession,
  deriveCuppedHandMetric,
  evaluateConsistencyWarning,
  evaluateDriftStatus,
  evaluateOptionalCorrections,
  handCalibrationSessionSchema,
  importAsProfile,
  pushUndoSnapshot,
  pxToMmIsolated,
  recoverSessionBlocks,
  resolveByPriority,
  resolveEffectiveBiasForMetric,
  rotateSessionOrientation,
  servingMappingInputSchema,
  setSessionBiasFactor,
  transitionSessionState,
  updateSessionBrowserZoom,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
  upgradeSessionDefinitionVersion,
  verifyBlockChecksums,
} from "../index";
import type { HandCalibrationSession, UndoSnapshot } from "../index";

const BASE_TIME = "2026-12-01T10:00:00.000Z";
const LATER_TIME = "2026-12-10T10:00:00.000Z";
const STALE_TIME = "2027-02-01T10:00:00.000Z";
const EXPIRED_TIME = "2027-05-01T10:00:00.000Z";

const buildCardCalibratedFixture = (): HandCalibrationSession => {
  let session = createDefaultHandCalibrationSession({
    calibrationId: "cal_golden_001",
    profileLabel: "Primary Profile",
    nowIso: BASE_TIME,
    dominantHand: "right",
  });
  session = transitionSessionState(session, "calibrating", BASE_TIME).session;
  session = applyScreenCalibrationUpdate(
    session,
    {
      method: "card_template",
      orientationDeg: 0,
      pivotLock: true,
      pxPerMmX: 6.25,
      pxPerMmY: 6.0,
      offsetBiasMm: { x: 0.4, y: -0.2 },
      safeAreaInsets: { top: 44, right: 0, bottom: 34, left: 0 },
      driftRatio: 0.01,
      cardFitToleranceMm: 1.2,
      cardScale: 1.0,
      browserZoom: 1.0,
      viewportLocked: true,
      lockReason: "none",
      confidence: 0.94,
      verifiedAt: BASE_TIME,
      aspectRatioCheck: computeAspectRatioCheck({ measuredWidthPx: 85.6 * 6.25, measuredHeightPx: 53.98 * 6.0 }),
    },
    BASE_TIME,
  );
  session = transitionSessionState(session, "measuring", BASE_TIME).session;
  session = updateSessionPalmMetric(
    session,
    {
      widthMm: 84,
      lengthMm: 104,
      areaMm2: 8736,
      confidence: 0.92,
      source: "card_calibration",
      manualLockOnMetric: false,
    },
    BASE_TIME,
    { spreadConfidence: 0.8 },
  );
  session = setSessionBiasFactor(session, 1.08, true, BASE_TIME);
  session = transitionSessionState(session, "review", BASE_TIME).session;
  return session;
};

describe("Hand Calibration Batch 1 — Golden Fixture Set", () => {
  describe("Contract & strict privacy/hard-ban enforcement", () => {
    it("validates a complete golden session and matching blockChecksums", () => {
      const session = buildCardCalibratedFixture();
      const parsed = handCalibrationSessionSchema.safeParse(session);
      expect(parsed.success).toBe(true);
      expect(verifyBlockChecksums(session)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });
    });

    it("rejects forbidden image, raw touch log, device ID, PII, and food-catalog fields", () => {
      const session = buildCardCalibratedFixture();

      const forbiddenPayloads: unknown[] = [
        { ...session, imageBase64: "data:image/png;base64,AAA" },
        { ...session, photoUri: "file:///hand.jpg" },
        { ...session, rawTouchPoints: [{ x: 10, y: 20 }] },
        { ...session, deviceId: "IMEI-1234567890" },
        { ...session, email: "user@example.com" },
        { ...session, foodDensity: 0.92 },
        { ...session, foodState: "cooked" },
        { ...session, catalogId: "usda_13000" },
        { ...session, profileLabel: "user@example.com" },
        { ...session, profileLabel: "+1 (555) 123-4567" },
      ];

      for (const payload of forbiddenPayloads) {
        expect(handCalibrationSessionSchema.safeParse(payload).success).toBe(
          false,
        );
      }
    });

    it("enforces auditTrail max 5 strictly numeric non-PII entries", () => {
      let session = createDefaultHandCalibrationSession({
        calibrationId: "cal_audit_001",
        profileLabel: "Audit Test",
        nowIso: BASE_TIME,
      });

      for (let i = 0; i < 12; i += 1) {
        session = updateSessionBrowserZoom({ session, nextBrowserZoom: 1 + i * 0.01, nowIso: LATER_TIME });
      }

      expect(session.auditTrail).toHaveLength(
        HISTORY_LIMITS.maxAuditTrailEntries,
      );
      for (const entry of session.auditTrail) {
        expect(typeof entry.seq).toBe("number");
        expect(typeof entry.code).toBe("number");
        expect(typeof entry.value).toBe("number");
        expect(typeof entry.tsMs).toBe("number");
        expect(Object.keys(entry).sort()).toEqual([
          "code",
          "seq",
          "tsMs",
          "value",
        ]);
      }

      const oversized = {
        ...session,
        auditTrail: [...session.auditTrail, session.auditTrail[0]],
      };
      expect(handCalibrationSessionSchema.safeParse(oversized).success).toBe(
        false,
      );
    });
  });

  describe("Golden Fixture 1: 0°/90° rotation + pivotLock", () => {
    it("preserves calibrationFingerprint and bound biasFactor across 0° <-> 90° when pivotLock is true", () => {
      const portrait = buildCardCalibratedFixture();
      expect(portrait.screenCalibration.orientationDeg).toBe(0);
      expect(portrait.screenCalibration.pivotLock).toBe(true);
      expect(portrait.optionalCorrections.enabled).toBe(true);

      const originalFingerprint =
        portrait.screenCalibration.calibrationFingerprint;

      const landscape = rotateSessionOrientation(portrait, 90, LATER_TIME);
      expect(landscape.screenCalibration.orientationDeg).toBe(90);
      expect(landscape.screenCalibration.pxPerMmX).toBe(
        portrait.screenCalibration.pxPerMmY,
      );
      expect(landscape.screenCalibration.pxPerMmY).toBe(
        portrait.screenCalibration.pxPerMmX,
      );
      expect(landscape.screenCalibration.offsetBiasMm).toEqual({
        x: portrait.screenCalibration.offsetBiasMm.y,
        y: portrait.screenCalibration.offsetBiasMm.x,
      });
      expect(landscape.screenCalibration.safeAreaInsets).toEqual({
        top: 0,
        right: 34,
        bottom: 0,
        left: 44,
      });
      expect(landscape.screenCalibration.calibrationFingerprint).toBe(
        originalFingerprint,
      );
      expect(landscape.optionalCorrections.enabled).toBe(true);
      expect(landscape.optionalCorrections.disabledReason).toBe("none");
      expect(verifyBlockChecksums(landscape)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });

      const backToPortrait = rotateSessionOrientation(landscape, 0, LATER_TIME);
      expect(backToPortrait.screenCalibration.pxPerMmX).toBe(
        portrait.screenCalibration.pxPerMmX,
      );
      expect(backToPortrait.screenCalibration.pxPerMmY).toBe(
        portrait.screenCalibration.pxPerMmY,
      );
      expect(backToPortrait.screenCalibration.safeAreaInsets).toEqual(
        portrait.screenCalibration.safeAreaInsets,
      );
      expect(backToPortrait.screenCalibration.calibrationFingerprint).toBe(
        originalFingerprint,
      );
    });

    it("invalidates fingerprint, transitions to needs_recheck, and auto-disables biasFactor when pivotLock is false", () => {
      let unlocked = buildCardCalibratedFixture();
      unlocked = applyScreenCalibrationUpdate(
        unlocked,
        { pivotLock: false },
        LATER_TIME,
      );
      expect(unlocked.optionalCorrections.enabled).toBe(true);
      const prevFingerprint = unlocked.screenCalibration.calibrationFingerprint;
      const prevGen = unlocked.screenCalibration.generationId;

      const rotated = rotateSessionOrientation(unlocked, 90, LATER_TIME);
      expect(rotated.state).toBe("needs_recheck");
      expect(rotated.screenCalibration.generationId).toBe(prevGen + 1);
      expect(rotated.screenCalibration.viewportLocked).toBe(false);
      expect(rotated.screenCalibration.lockReason).toBe("orientation_mismatch");
      expect(rotated.screenCalibration.calibrationFingerprint).not.toBe(
        prevFingerprint,
      );
      expect(rotated.optionalCorrections.enabled).toBe(false);
      expect(rotated.optionalCorrections.disabledReason).toBe(
        "fingerprint_changed",
      );
      expect(
        rotated.auditTrail.some(
          (e) => e.code === NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_FINGERPRINT,
        ),
      ).toBe(true);
    });
  });

  describe("Golden Fixture 2: browserZoom isolation", () => {
    it("isolates browser zoom without mutating pxPerMm, cardScale, offsetBiasMm, or fingerprint", () => {
      const base = buildCardCalibratedFixture();
      const physicalCardWidthMm = 85.6;
      const unzoomedPx = physicalCardWidthMm * base.screenCalibration.pxPerMmX;

      const zoomedResult = applyBrowserZoomIsolated({
        screen: base.screenCalibration,
        nextBrowserZoom: 1.25,
      });
      expect(zoomedResult.zoomIsolated).toBe(true);
      expect(zoomedResult.zoomDelta).toBeCloseTo(0.25, 4);
      expect(zoomedResult.physicalMmScalePreserved).toBe(true);
      expect(zoomedResult.screen.pxPerMmX).toBe(
        base.screenCalibration.pxPerMmX,
      );
      expect(zoomedResult.screen.pxPerMmY).toBe(
        base.screenCalibration.pxPerMmY,
      );
      expect(zoomedResult.screen.cardScale).toBe(
        base.screenCalibration.cardScale,
      );
      expect(zoomedResult.screen.offsetBiasMm).toEqual(
        base.screenCalibration.offsetBiasMm,
      );
      expect(zoomedResult.screen.lockReason).toBe("browser_zoom_drift");
      expect(computeCalibrationFingerprint(zoomedResult.screen)).toBe(
        base.screenCalibration.calibrationFingerprint,
      );

      // Zoomed visual pointer spans 1.25x CSS px, yet isolated mm equals true card width
      const zoomedPointerPx = unzoomedPx * 1.25;
      expect(
        pxToMmIsolated({ px: zoomedPointerPx, axis: "x", screen: zoomedResult.screen }),
      ).toBeCloseTo(
        physicalCardWidthMm,
        3,
      );

      // Returning to 1.0 clears browser_zoom_drift cleanly
      const restored = applyBrowserZoomIsolated({ screen: zoomedResult.screen, nextBrowserZoom: 1.0 });
      expect(restored.zoomIsolated).toBe(false);
      expect(restored.screen.lockReason).toBe("none");
      expect(restored.screen.pxPerMmX).toBe(base.screenCalibration.pxPerMmX);
    });
  });

  describe("Golden Fixture 3: partial_recovery & blockChecksums (latest valid after upgrade)", () => {
    it("recovers only the corrupted block from the latest valid historical snapshot", () => {
      const olderValid = updateSessionPalmMetric(
        buildCardCalibratedFixture(),
        { widthMm: 79, lengthMm: 99, areaMm2: 7821 },
        "2026-12-02T10:00:00.000Z",
      );
      const newerValid = updateSessionPalmMetric(
        buildCardCalibratedFixture(),
        { widthMm: 86, lengthMm: 106, areaMm2: 9116 },
        "2026-12-08T10:00:00.000Z",
      );
      const baseline = createDefaultHandCalibrationSession({
        calibrationId: "cal_baseline",
        profileLabel: "Baseline",
        nowIso: BASE_TIME,
      });

      // Corrupt ONLY handMetrics block (checksum mismatch + tampered width)
      const corruptedCandidate = {
        ...newerValid,
        handMetrics: {
          ...newerValid.handMetrics,
          palm: { ...newerValid.handMetrics.palm, widthMm: 299 },
        },
      };

      const recovery = recoverSessionBlocks(corruptedCandidate, baseline, {
        currentSchemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
        previousValidSessions: [olderValid, newerValid],
        nowIso: LATER_TIME,
      });

      expect(recovery.status).toBe("partial_recovery");
      expect(recovery.recoveredBlocks).toEqual(["metrics"]);
      expect(recovery.checksumResults).toEqual({
        screen: true,
        metrics: false,
        corrections: true,
      });
      expect(recovery.session.state).toBe("partial_recovery");
      expect(recovery.session.handMetrics.palm.widthMm).toBe(86);
      expect(recovery.session.storageErrorCode).toBe("PARTIAL_BLOCK_RECOVERY");
      expect(
        recovery.session.errorRing.some(
          (e) => e.code === NUMERIC_ERROR_CODES.PARTIAL_BLOCK_RECOVERY,
        ),
      ).toBe(true);
      expect(verifyBlockChecksums(recovery.session)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });
      expect(
        handCalibrationSessionSchema.safeParse(recovery.session).success,
      ).toBe(true);
    });

    it("upgrades schemaVersion cleanly when all blocks pass checksums and handles corrupt JSON fallback", () => {
      const validV1 = buildCardCalibratedFixture();
      const baseline = createDefaultHandCalibrationSession({
        calibrationId: "cal_baseline_v2",
        profileLabel: "Baseline",
        nowIso: BASE_TIME,
      });

      const upgraded = recoverSessionBlocks(validV1, baseline, {
        currentSchemaVersion: 2,
        previousValidSessions: [validV1],
        nowIso: LATER_TIME,
      });
      expect(upgraded.status).toBe("upgraded");
      expect(upgraded.session.schemaVersion).toBe(2);
      expect(upgraded.recoveredBlocks).toEqual([]);
      expect(verifyBlockChecksums(upgraded.session)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });

      // Simulate schema bump with tampered screen block -> latest valid after upgrade
      const tamperedV1 = {
        ...validV1,
        screenCalibration: {
          ...validV1.screenCalibration,
          pxPerMmX: -5,
        },
      };
      const recoveredAfterUpgrade = recoverSessionBlocks(tamperedV1, baseline, {
        currentSchemaVersion: 2,
        previousValidSessions: [validV1],
        nowIso: LATER_TIME,
      });
      expect(recoveredAfterUpgrade.status).toBe("partial_recovery");
      expect(recoveredAfterUpgrade.storageErrorCode).toBe("SCHEMA_MISMATCH");
      expect(recoveredAfterUpgrade.recoveredBlocks).toEqual(["screen"]);
      expect(recoveredAfterUpgrade.session.screenCalibration.pxPerMmX).toBe(
        validV1.screenCalibration.pxPerMmX,
      );

      // Corrupt non-object JSON falls back safely
      const corruptFallback = recoverSessionBlocks("NOT_JSON", baseline, {
        currentSchemaVersion: 2,
        previousValidSessions: [validV1],
        nowIso: LATER_TIME,
      });
      expect(corruptFallback.status).toBe("fallback");
      expect(corruptFallback.storageErrorCode).toBe("CORRUPT_JSON");
      expect(corruptFallback.session.state).toBe("partial_recovery");
    });
  });

  describe("Golden Fixture 4: importAsProfile with importedFromId", () => {
    it("clones profile with importedFromId, regenerates fingerprint, clears errors, and auto-disables old bias", () => {
      const source = {
        ...buildCardCalibratedFixture(),
        storageErrorCode: "CHECKSUM_MISMATCH" as const,
        errorRing: [{ seq: 1, code: NUMERIC_ERROR_CODES.CHECKSUM_MISMATCH, tsMs: 1000 }],
      };
      source.blockChecksums = computeBlockChecksums(source);

      const imported = importAsProfile(source, {
        newCalibrationId: "cal_imported_002",
        profileLabel: "Guest Hand Profile",
        nowIso: LATER_TIME,
      });

      expect(imported.calibrationId).toBe("cal_imported_002");
      expect(imported.importedFromId).toBe(source.calibrationId);
      expect(imported.profileLabel).toBe("Guest Hand Profile");
      expect(imported.state).toBe("review");
      expect(imported.storageErrorCode).toBe("NONE");
      expect(imported.errorRing).toEqual([]);
      expect(imported.screenCalibration.generationId).toBe(
        source.screenCalibration.generationId + 1,
      );
      expect(imported.screenCalibration.calibrationFingerprint).not.toBe(
        source.screenCalibration.calibrationFingerprint,
      );
      expect(imported.optionalCorrections.enabled).toBe(false);
      expect(imported.optionalCorrections.disabledReason).toBe(
        "fingerprint_changed",
      );
      expect(verifyBlockChecksums(imported)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });
      expect(handCalibrationSessionSchema.safeParse(imported).success).toBe(
        true,
      );
      expect(
        imported.auditTrail.some(
          (e) => e.code === NUMERIC_AUDIT_CODES.PROFILE_IMPORTED,
        ),
      ).toBe(true);
    });

    it("marks imported profile needs_recheck if source was drift-locked", () => {
      const lockedSource = applyScreenCalibrationUpdate(
        buildCardCalibratedFixture(),
        { driftRatio: 0.09 },
        LATER_TIME,
      );
      const imported = importAsProfile(lockedSource, {
        newCalibrationId: "cal_imported_locked",
        profileLabel: "Locked Import",
        nowIso: LATER_TIME,
      });
      expect(imported.state).toBe("needs_recheck");
      expect(imported.importedFromId).toBe(lockedSource.calibrationId);
    });
  });

  describe("Priority order, biasFactor clamp/auto-disable, and drift gating", () => {
    it("enforces manualLockOnMetric > card calibration > device estimate > biasFactor", () => {
      expect(
        resolveByPriority({
          manualLockOnMetric: true,
          manualLockValue: 90,
          cardCalibrationValue: 84,
          deviceEstimateValue: 80,
          biasFactorValue: 78,
        }),
      ).toEqual({ value: 90, source: "manual_lock" });

      expect(
        resolveByPriority({
          manualLockOnMetric: false,
          manualLockValue: 90,
          cardCalibrationValue: 84,
          deviceEstimateValue: 80,
          biasFactorValue: 78,
        }),
      ).toEqual({ value: 84, source: "card_calibration" });

      expect(
        resolveByPriority({
          deviceEstimateValue: 80,
          biasFactorValue: 78,
        }),
      ).toEqual({ value: 80, source: "device_estimate" });

      expect(resolveByPriority({ biasFactorValue: 78 })).toEqual({
        value: 78,
        source: "bias_factor",
      });

      const session = buildCardCalibratedFixture();
      const lockedPalm = {
        ...session.handMetrics.palm,
        manualLockOnMetric: true,
      };
      const resolvedBias = resolveEffectiveBiasForMetric({
        metric: lockedPalm,
        screen: session.screenCalibration,
        corrections: session.optionalCorrections,
        currentDefinitionVersion: session.definitionVersion,
      });
      expect(resolvedBias.effectiveBiasFactor).toBe(1);
      expect(resolvedBias.biasApplied).toBe(false);
      expect(resolvedBias.source).toBe("manual_lock");
      expect(resolvedBias.disabledReason).toBe("superseded_by_higher_priority");
    });

    it("clamps biasFactor to 0.80–1.20 and auto-disables on fingerprint or definitionVersion change", () => {
      expect(clampBiasFactor(1.45)).toEqual({
        biasFactor: BIAS_FACTOR_BOUNDS.max,
        wasClamped: true,
      });
      expect(clampBiasFactor(0.5)).toEqual({
        biasFactor: BIAS_FACTOR_BOUNDS.min,
        wasClamped: true,
      });

      const session = buildCardCalibratedFixture();
      const upgraded = upgradeSessionDefinitionVersion({
        session,
        nextDefinitionVersion: "2.0.0",
        nowIso: LATER_TIME,
      });
      expect(upgraded.optionalCorrections.enabled).toBe(false);
      expect(upgraded.optionalCorrections.disabledReason).toBe(
        "definition_version_changed",
      );

      const fpMismatch = evaluateOptionalCorrections(
        session.optionalCorrections,
        "ffffffffffffffff",
        session.definitionVersion,
        "ok",
      );
      expect(fpMismatch.enabled).toBe(false);
      expect(fpMismatch.disabledReason).toBe("fingerprint_changed");
    });

    it("gates driftRatio at 0.03 warning and 0.08 lock and blocks saving when locked", () => {
      expect(DRIFT_THRESHOLDS.maxDriftWarningRatio).toBe(0.03);
      expect(DRIFT_THRESHOLDS.maxDriftLockRatio).toBe(0.08);
      expect(evaluateDriftStatus(0.029)).toBe("ok");
      expect(evaluateDriftStatus(0.03)).toBe("warning");
      expect(evaluateDriftStatus(0.079)).toBe("warning");
      expect(evaluateDriftStatus(0.08)).toBe("locked");

      const base = buildCardCalibratedFixture();
      const locked = applyScreenCalibrationUpdate(
        base,
        { driftRatio: 0.085 },
        LATER_TIME,
      );
      expect(locked.state).toBe("needs_recheck");
      expect(locked.screenCalibration.lockReason).toBe("drift_locked");
      expect(locked.optionalCorrections.enabled).toBe(false);
      expect(locked.optionalCorrections.disabledReason).toBe("drift_locked");

      // Even attempting review -> saved while drift locked fails safely
      const inReview = transitionSessionState(locked, "review", LATER_TIME).session;
      const saveAttempt = transitionSessionState(inReview, "saved", LATER_TIME);
      expect(saveAttempt.transitioned).toBe(false);
      expect(saveAttempt.rejectedReason).toBe("drift_locked");
      expect(saveAttempt.session.state).toBe("needs_recheck");
    });
  });

  describe("cuppedHand cap, consistencyWarning, confidence decay, Undo, and ServingMappingInput", () => {
    it("caps cuppedHand.confidence strictly at min(palm.confidence, spreadConfidence)", () => {
      const session = buildCardCalibratedFixture();
      const derived = deriveCuppedHandMetric({ palm: session.handMetrics.palm, spreadConfidence: 0.55 });
      expect(derived.mode).toBe("derived_range");
      expect(derived.softDependency).toBe("palm");
      expect(derived.confidence).toBe(0.55);
      expect(derived.basisNotes).toContain("spread_confidence_capped");
      expect(derived.lowerMm).toBeLessThanOrEqual(derived.medianMm);
      expect(derived.medianMm).toBeLessThanOrEqual(derived.upperMm);

      const palmLimited = deriveCuppedHandMetric({
        palm: { ...session.handMetrics.palm, confidence: 0.42 },
        spreadConfidence: 0.95,
      });
      expect(palmLimited.confidence).toBe(0.42);

      // Schema rejects forged confidence above cap
      const forged = {
        ...session,
        handMetrics: {
          ...session.handMetrics,
          cuppedHand: {
            ...session.handMetrics.cuppedHand,
            confidence: 0.99,
            spreadConfidence: 0.6,
          },
        },
      };
      expect(handCalibrationSessionSchema.safeParse(forged).success).toBe(
        false,
      );
    });

    it("detects dominant vs secondary hand consistencyWarning and intra-hand outliers", () => {
      const session = buildCardCalibratedFixture();
      const withMismatch = updateSessionSecondaryHandMetrics(
        session,
        {
          palm: {
            ...session.handMetrics.palm,
            widthMm: 105,
            lengthMm: 120,
            areaMm2: 12600,
          },
        },
        LATER_TIME,
      );
      expect(withMismatch.handMetrics.consistencyWarning?.code).toBe(
        "dominant_secondary_palm_mismatch",
      );
      expect(withMismatch.handMetrics.consistencyWarning?.severity).toBe("warning");

      const ratioOutlier = evaluateConsistencyWarning({
        ...session.handMetrics,
        palm: { ...session.handMetrics.palm, widthMm: 140 },
        fist: { ...session.handMetrics.fist, widthMm: 80 },
        secondaryHandMetrics: undefined,
      });
      expect(ratioOutlier?.code).toBe("palm_fist_ratio_outlier");
    });

    it("decays confidence across fresh/aging/stale/expired windows and supports Undo steps", () => {
      expect(
        computeConfidenceDecay(0.95, BASE_TIME, LATER_TIME).calibrationAgeStatus,
      ).toBe("fresh");
      expect(
        computeConfidenceDecay(0.95, BASE_TIME, "2026-12-30T10:00:00.000Z")
          .calibrationAgeStatus,
      ).toBe("aging");
      const stale = computeConfidenceDecay(0.95, BASE_TIME, STALE_TIME);
      expect(stale.calibrationAgeStatus).toBe("stale");
      expect(stale.effectiveConfidence).toBeLessThan(0.95);
      const expired = computeConfidenceDecay(0.95, BASE_TIME, EXPIRED_TIME);
      expect(expired.calibrationAgeStatus).toBe("expired");
      expect(expired.effectiveConfidence).toBeLessThanOrEqual(stale.effectiveConfidence);

      let session = buildCardCalibratedFixture();
      let undoStack: UndoSnapshot[] = [];
      undoStack = pushUndoSnapshot(undoStack, session);
      const originalWidth = session.handMetrics.palm.widthMm;

      session = updateSessionPalmMetric(session, { widthMm: 95 }, LATER_TIME);
      expect(session.handMetrics.palm.widthMm).toBe(95);

      const undone = applyUndoStep({ session, stack: undoStack, nowIso: LATER_TIME });
      expect(undone.applied).toBe(true);
      expect(undone.session.handMetrics.palm.widthMm).toBe(originalWidth);
      expect(undone.undoStack).toHaveLength(0);
      expect(verifyBlockChecksums(undone.session)).toEqual({
        screen: true,
        metrics: true,
        corrections: true,
      });
    });

    it("completes idle -> calibrating -> measuring -> review -> saved and rejects illegal jumps", () => {
      const idle = createDefaultHandCalibrationSession({
        calibrationId: "cal_flow_001",
        profileLabel: "Flow Profile",
        nowIso: BASE_TIME,
      });
      expect(transitionSessionState(idle, "saved", BASE_TIME).transitioned).toBe(
        false,
      );
      const calibrating = transitionSessionState(
        idle,
        "calibrating",
        BASE_TIME,
      ).session;
      const measuring = transitionSessionState(
        calibrating,
        "measuring",
        BASE_TIME,
      ).session;
      const review = transitionSessionState(
        measuring,
        "review",
        BASE_TIME,
      ).session;
      const saved = transitionSessionState(review, "saved", BASE_TIME);
      expect(saved.transitioned).toBe(true);
      expect(saved.session.state).toBe("saved");
    });

    it("builds ServingMappingInput keeping mm/mm² dimensions strictly separate from derivedRangesMm", () => {
      const session = buildCardCalibratedFixture();
      const input = buildServingMappingInput(session, LATER_TIME);
      expect(servingMappingInputSchema.safeParse(input).success).toBe(true);
      expect(input.mappingVersion).toBe(HAND_CALIBRATION_VERSIONS.mappingVersion);
      expect(input.calibrationAgeStatus).toBe("fresh");
      expect(input.disclaimerTier).toBe("standard");
      expect(input.dimensionsMm.palmWidthMm).toBe(84);
      expect(input.dimensionsMm.palmAreaMm2).toBe(8736);
      expect(input.derivedRangesMm.cuppedHand.softDependency).toBe("palm");
      expect(input.derivedRangesMm.cuppedHand.confidence).toBeLessThanOrEqual(
        Math.min(
          session.handMetrics.palm.confidence,
          session.handMetrics.cuppedHand.spreadConfidence,
        ),
      );
      // Ensure no derived cuppedHand keys leak into physical dimensionsMm
      expect("cuppedHand" in input.dimensionsMm).toBe(false);
    });
  });
});
