import type {
  AuditTrailEntry,
  CalibrationOrientationDeg,
  ErrorRingEntry,
  HandCalibrationSession,
  HandCalibrationState,
  HandMetrics,
  OptionalCorrections,
  PalmMetric,
  ScreenCalibration,
  SecondaryHandMetrics,
  StorageErrorCode,
  UndoSnapshot,
} from "@/src/types/handCalibration";
import {
  BIAS_FACTOR_BOUNDS,
  DEFAULT_CARD_FIT_TOLERANCE_MM,
  DRIFT_THRESHOLDS,
  HAND_CALIBRATION_VERSIONS,
  HISTORY_LIMITS,
  NUMERIC_AUDIT_CODES,
  NUMERIC_ERROR_CODES,
  STANDARD_CARD_ASPECT_RATIO,
} from "./constants";
import {
  computeBlockChecksums,
  computeCalibrationFingerprint,
} from "./checksums";
import {
  applyBrowserZoomIsolated,
  applyOrientationWithPivotLock,
  clampBiasFactor,
  deriveCuppedHandMetric,
  evaluateConsistencyWarning,
  evaluateDriftStatus,
  evaluateOptionalCorrections,
} from "./metrics";

const ALLOWED_TRANSITIONS: Record<
  HandCalibrationState,
  readonly HandCalibrationState[]
> = {
  idle: ["calibrating", "partial_recovery"],
  calibrating: ["idle", "measuring", "needs_recheck", "partial_recovery"],
  measuring: ["calibrating", "review", "needs_recheck", "partial_recovery"],
  review: ["measuring", "saved", "needs_recheck", "partial_recovery"],
  saved: [
    "calibrating",
    "measuring",
    "review",
    "needs_recheck",
    "partial_recovery",
  ],
  needs_recheck: ["calibrating", "measuring", "review", "partial_recovery"],
  partial_recovery: [
    "idle",
    "calibrating",
    "measuring",
    "review",
    "needs_recheck",
  ],
};

const STATE_NUMERIC_CODE: Record<HandCalibrationState, number> = {
  idle: 0,
  calibrating: 1,
  measuring: 2,
  review: 3,
  saved: 4,
  needs_recheck: 5,
  partial_recovery: 6,
};

const parseTsMs = (iso: string): number => {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
};

export const canTransitionState = (
  from: HandCalibrationState,
  to: HandCalibrationState,
): boolean => ALLOWED_TRANSITIONS[from].includes(to);

export const appendAuditEvent = (
  trail: readonly AuditTrailEntry[],
  code: number,
  value: number,
  tsMs: number,
): AuditTrailEntry[] => {
  const nextSeq = trail.length > 0 ? trail[trail.length - 1].seq + 1 : 1;
  return [
    ...trail,
    {
      seq: nextSeq,
      code,
      value: Number.isFinite(value) ? value : 0,
      tsMs: Math.max(0, Math.trunc(tsMs)),
    },
  ].slice(-HISTORY_LIMITS.maxAuditTrailEntries);
};

export const appendErrorEvent = (
  ring: readonly ErrorRingEntry[],
  code: StorageErrorCode,
  tsMs: number,
): ErrorRingEntry[] => {
  const nextSeq = ring.length > 0 ? ring[ring.length - 1].seq + 1 : 1;
  return [
    ...ring,
    {
      seq: nextSeq,
      code: NUMERIC_ERROR_CODES[code],
      tsMs: Math.max(0, Math.trunc(tsMs)),
    },
  ].slice(-HISTORY_LIMITS.maxErrorRingEntries);
};

const finalizeSession = (
  session: Omit<HandCalibrationSession, "blockChecksums">,
): HandCalibrationSession => ({
  ...session,
  blockChecksums: computeBlockChecksums({
    screenCalibration: session.screenCalibration,
    handMetrics: session.handMetrics,
    optionalCorrections: session.optionalCorrections,
  }),
});

export interface CreateDefaultSessionOptions {
  calibrationId: string;
  profileLabel: string;
  nowIso: string;
  dominantHand?: HandMetrics["dominantHand"];
  importedFromId?: string;
}

export const createDefaultHandCalibrationSession = (
  options: CreateDefaultSessionOptions,
): HandCalibrationSession => {
  const tsMs = parseTsMs(options.nowIso);
  const baseScreen: Omit<ScreenCalibration, "calibrationFingerprint"> = {
    method: "device",
    orientationDeg: 0,
    pivotLock: true,
    generationId: 1,
    pxPerMmX: 6.0,
    pxPerMmY: 6.0,
    driftRatio: 0,
    maxDriftWarningRatio: DRIFT_THRESHOLDS.maxDriftWarningRatio,
    maxDriftLockRatio: DRIFT_THRESHOLDS.maxDriftLockRatio,
    cardFitToleranceMm: DEFAULT_CARD_FIT_TOLERANCE_MM,
    edgeBowFlag: false,
    browserZoom: 1,
    cardScale: 1,
    dwellMs: 0,
    contactPointsOverlay: false,
    offsetBiasMm: { x: 0, y: 0 },
    aspectRatioCheck: {
      expectedRatio: Math.round(STANDARD_CARD_ASPECT_RATIO * 10_000) / 10_000,
      measuredRatio: Math.round(STANDARD_CARD_ASPECT_RATIO * 10_000) / 10_000,
      deltaRatio: 0,
      passed: true,
    },
    safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    viewportLocked: false,
    lockReason: "none",
    confidence: 0.72,
    verifiedAt: options.nowIso,
  };

  const screenCalibration: ScreenCalibration = {
    ...baseScreen,
    calibrationFingerprint: computeCalibrationFingerprint(baseScreen),
  };

  const palm: PalmMetric = {
    mode: "2d_contact",
    widthMm: 82,
    lengthMm: 102,
    areaMm2: 8364,
    confidence: 0.72,
    source: "device_estimate",
    manualLockOnMetric: false,
    measuredAt: options.nowIso,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
  };

  const fist = {
    mode: "projected_proxy" as const,
    widthMm: 86,
    lengthMm: 88,
    areaMm2: 7568,
    confidence: 0.68,
    source: "device_estimate" as const,
    manualLockOnMetric: false,
    measuredAt: options.nowIso,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
  };

  const thumb = {
    mode: "2d_contact" as const,
    widthMm: 22,
    lengthMm: 58,
    areaMm2: 1276,
    confidence: 0.7,
    source: "device_estimate" as const,
    manualLockOnMetric: false,
    measuredAt: options.nowIso,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
  };

  const cuppedHand = deriveCuppedHandMetric(palm, 0.65, {
    measuredAt: options.nowIso,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
  });

  const handMetrics: HandMetrics = {
    dominantHand: options.dominantHand ?? "right",
    palm,
    fist,
    thumb,
    cuppedHand,
  };
  const consistencyWarning = evaluateConsistencyWarning(handMetrics);
  if (consistencyWarning) {
    handMetrics.consistencyWarning = consistencyWarning;
  }

  const optionalCorrections: OptionalCorrections = {
    biasFactor: BIAS_FACTOR_BOUNDS.neutral,
    enabled: false,
    boundCalibrationFingerprint: screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
    disabledReason: "user_disabled",
    updatedAt: options.nowIso,
  };

  return finalizeSession({
    schemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
    calibrationId: options.calibrationId,
    ...(options.importedFromId
      ? { importedFromId: options.importedFromId }
      : {}),
    profileLabel: options.profileLabel,
    state: "idle",
    screenCalibration,
    handMetrics,
    optionalCorrections,
    storageErrorCode: "NONE",
    errorRing: [],
    auditTrail: appendAuditEvent(
      [],
      NUMERIC_AUDIT_CODES.SESSION_CREATED,
      1,
      tsMs,
    ),
    updatedAt: options.nowIso,
  });
};

export interface StateTransitionResult {
  session: HandCalibrationSession;
  transitioned: boolean;
  rejectedReason?: "invalid_transition" | "drift_locked";
}

export const transitionSessionState = (
  session: HandCalibrationSession,
  targetState: HandCalibrationState,
  nowIso: string,
): StateTransitionResult => {
  if (!canTransitionState(session.state, targetState)) {
    return {
      session,
      transitioned: false,
      rejectedReason: "invalid_transition",
    };
  }

  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );

  // Hard drift gate: cannot transition directly to `saved` while drift is locked.
  if (targetState === "saved" && driftStatus === "locked") {
    const tsMs = parseTsMs(nowIso);
    const next = finalizeSession({
      ...session,
      state: "needs_recheck",
      screenCalibration: {
        ...session.screenCalibration,
        lockReason: "drift_locked",
        viewportLocked: true,
      },
      optionalCorrections: {
        ...session.optionalCorrections,
        enabled: false,
        disabledReason: "drift_locked",
      },
      auditTrail: appendAuditEvent(
        session.auditTrail,
        NUMERIC_AUDIT_CODES.DRIFT_LOCKED,
        session.screenCalibration.driftRatio,
        tsMs,
      ),
      updatedAt: nowIso,
    });
    return {
      session: next,
      transitioned: false,
      rejectedReason: "drift_locked",
    };
  }

  const tsMs = parseTsMs(nowIso);
  const auditCode =
    targetState === "saved"
      ? NUMERIC_AUDIT_CODES.SESSION_SAVED
      : NUMERIC_AUDIT_CODES.STATE_TRANSITION;

  const next = finalizeSession({
    ...session,
    state: targetState,
    auditTrail: appendAuditEvent(
      session.auditTrail,
      auditCode,
      STATE_NUMERIC_CODE[targetState],
      tsMs,
    ),
    updatedAt: nowIso,
  });

  return { session: next, transitioned: true };
};

export const createUndoSnapshot = (
  session: HandCalibrationSession,
): UndoSnapshot => ({
  state: session.state,
  screenCalibration: {
    ...session.screenCalibration,
    offsetBiasMm: { ...session.screenCalibration.offsetBiasMm },
    aspectRatioCheck: { ...session.screenCalibration.aspectRatioCheck },
    safeAreaInsets: { ...session.screenCalibration.safeAreaInsets },
  },
  handMetrics: {
    ...session.handMetrics,
    palm: { ...session.handMetrics.palm },
    fist: { ...session.handMetrics.fist },
    thumb: { ...session.handMetrics.thumb },
    cuppedHand: {
      ...session.handMetrics.cuppedHand,
      basisNotes: [...session.handMetrics.cuppedHand.basisNotes],
    },
    ...(session.handMetrics.secondaryHandMetrics
      ? {
          secondaryHandMetrics: {
            ...session.handMetrics.secondaryHandMetrics,
          },
        }
      : {}),
    ...(session.handMetrics.consistencyWarning
      ? {
          consistencyWarning: {
            ...session.handMetrics.consistencyWarning,
            affectedMetrics: [
              ...session.handMetrics.consistencyWarning.affectedMetrics,
            ],
          },
        }
      : {}),
  },
  optionalCorrections: { ...session.optionalCorrections },
  blockChecksums: { ...session.blockChecksums },
});

export const pushUndoSnapshot = (
  stack: readonly UndoSnapshot[],
  session: HandCalibrationSession,
): UndoSnapshot[] =>
  [...stack, createUndoSnapshot(session)].slice(-HISTORY_LIMITS.maxUndoSteps);

export const applyUndoStep = (
  session: HandCalibrationSession,
  stack: readonly UndoSnapshot[],
  nowIso: string,
): {
  session: HandCalibrationSession;
  undoStack: UndoSnapshot[];
  applied: boolean;
} => {
  if (stack.length === 0) {
    return { session, undoStack: [], applied: false };
  }
  const previous = stack[stack.length - 1];
  const remaining = stack.slice(0, -1);
  const tsMs = parseTsMs(nowIso);

  const restored = finalizeSession({
    ...session,
    state: previous.state,
    screenCalibration: previous.screenCalibration,
    handMetrics: previous.handMetrics,
    optionalCorrections: previous.optionalCorrections,
    auditTrail: appendAuditEvent(
      session.auditTrail,
      NUMERIC_AUDIT_CODES.UNDO_APPLIED,
      remaining.length,
      tsMs,
    ),
    updatedAt: nowIso,
  });

  return { session: restored, undoStack: remaining, applied: true };
};

export const applyScreenCalibrationUpdate = (
  session: HandCalibrationSession,
  patch: Partial<Omit<ScreenCalibration, "calibrationFingerprint">>,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const merged = {
    ...session.screenCalibration,
    ...patch,
  };
  const nextFingerprint = computeCalibrationFingerprint(merged);
  const driftStatus = evaluateDriftStatus(
    merged.driftRatio,
    merged.maxDriftWarningRatio,
    merged.maxDriftLockRatio,
  );

  const fingerprintChanged =
    nextFingerprint !== session.screenCalibration.calibrationFingerprint;

  let lockReason = merged.lockReason;
  let nextState = session.state;
  let auditTrail = session.auditTrail;

  if (driftStatus === "locked") {
    lockReason = "drift_locked";
    if (session.state !== "needs_recheck") {
      nextState = "needs_recheck";
    }
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.DRIFT_LOCKED,
      merged.driftRatio,
      tsMs,
    );
  } else if (driftStatus === "warning") {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.DRIFT_WARNING,
      merged.driftRatio,
      tsMs,
    );
  } else {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.SCREEN_CALIBRATED,
      merged.generationId,
      tsMs,
    );
  }

  const nextScreen: ScreenCalibration = {
    ...merged,
    lockReason,
    calibrationFingerprint: nextFingerprint,
  };

  const nextCorrections = evaluateOptionalCorrections(
    session.optionalCorrections,
    nextFingerprint,
    session.definitionVersion,
    driftStatus,
  );

  if (
    fingerprintChanged &&
    session.optionalCorrections.enabled &&
    !nextCorrections.enabled &&
    nextCorrections.disabledReason === "fingerprint_changed"
  ) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_FINGERPRINT,
      0,
      tsMs,
    );
  }

  return finalizeSession({
    ...session,
    state: nextState,
    screenCalibration: nextScreen,
    optionalCorrections: nextCorrections,
    auditTrail,
    updatedAt: nowIso,
  });
};

export const rotateSessionOrientation = (
  session: HandCalibrationSession,
  nextOrientationDeg: CalibrationOrientationDeg,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const rotatedScreen = applyOrientationWithPivotLock(
    session.screenCalibration,
    nextOrientationDeg,
  );
  const driftStatus = evaluateDriftStatus(
    rotatedScreen.driftRatio,
    rotatedScreen.maxDriftWarningRatio,
    rotatedScreen.maxDriftLockRatio,
  );
  const nextCorrections = evaluateOptionalCorrections(
    session.optionalCorrections,
    rotatedScreen.calibrationFingerprint,
    session.definitionVersion,
    driftStatus,
  );

  let auditTrail = appendAuditEvent(
    session.auditTrail,
    NUMERIC_AUDIT_CODES.ORIENTATION_CHANGED,
    nextOrientationDeg,
    tsMs,
  );

  const fingerprintChanged =
    rotatedScreen.calibrationFingerprint !==
    session.screenCalibration.calibrationFingerprint;

  if (
    fingerprintChanged &&
    session.optionalCorrections.enabled &&
    !nextCorrections.enabled &&
    nextCorrections.disabledReason === "fingerprint_changed"
  ) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_FINGERPRINT,
      0,
      tsMs,
    );
  }

  return finalizeSession({
    ...session,
    state:
      !rotatedScreen.pivotLock && fingerprintChanged
        ? "needs_recheck"
        : session.state,
    screenCalibration: rotatedScreen,
    optionalCorrections: nextCorrections,
    auditTrail,
    updatedAt: nowIso,
  });
};

export const updateSessionBrowserZoom = (
  session: HandCalibrationSession,
  nextBrowserZoom: number,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const { screen, zoomDelta } = applyBrowserZoomIsolated(
    session.screenCalibration,
    nextBrowserZoom,
  );
  return finalizeSession({
    ...session,
    screenCalibration: screen,
    auditTrail: appendAuditEvent(
      session.auditTrail,
      NUMERIC_AUDIT_CODES.BROWSER_ZOOM_ISOLATED,
      zoomDelta,
      tsMs,
    ),
    updatedAt: nowIso,
  });
};

export const updateSessionPalmMetric = (
  session: HandCalibrationSession,
  palmPatch: Partial<Omit<PalmMetric, "mode">>,
  nowIso: string,
  options: { spreadConfidence?: number } = {},
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const nextPalm: PalmMetric = {
    ...session.handMetrics.palm,
    ...palmPatch,
    mode: "2d_contact",
    measuredAt: nowIso,
  };

  const nextCupped = deriveCuppedHandMetric(
    nextPalm,
    options.spreadConfidence ?? session.handMetrics.cuppedHand.spreadConfidence,
    {
      measuredAt: nowIso,
      manualLockOnMetric: session.handMetrics.cuppedHand.manualLockOnMetric,
      palmChangedSinceLastCapture: true,
      definitionVersion: session.definitionVersion,
    },
  );

  const nextHandMetrics: HandMetrics = {
    ...session.handMetrics,
    palm: nextPalm,
    cuppedHand: nextCupped,
  };
  const warning = evaluateConsistencyWarning(nextHandMetrics);
  if (warning) {
    nextHandMetrics.consistencyWarning = warning;
  } else {
    delete nextHandMetrics.consistencyWarning;
  }

  let auditTrail = appendAuditEvent(
    session.auditTrail,
    nextPalm.manualLockOnMetric
      ? NUMERIC_AUDIT_CODES.METRIC_MANUAL_LOCK
      : NUMERIC_AUDIT_CODES.METRIC_UPDATED,
    nextPalm.widthMm,
    tsMs,
  );
  auditTrail = appendAuditEvent(
    auditTrail,
    NUMERIC_AUDIT_CODES.CUPPED_HAND_DERIVED,
    nextCupped.confidence,
    tsMs,
  );
  if (warning) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.CONSISTENCY_WARNING,
      warning.deltaRatio,
      tsMs,
    );
  }

  return finalizeSession({
    ...session,
    handMetrics: nextHandMetrics,
    auditTrail,
    updatedAt: nowIso,
  });
};

export const updateSessionSecondaryHandMetrics = (
  session: HandCalibrationSession,
  secondaryHandMetrics: SecondaryHandMetrics | undefined,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const nextHandMetrics: HandMetrics = {
    ...session.handMetrics,
    ...(secondaryHandMetrics ? { secondaryHandMetrics } : {}),
  };
  if (!secondaryHandMetrics) {
    delete nextHandMetrics.secondaryHandMetrics;
  }
  const warning = evaluateConsistencyWarning(nextHandMetrics);
  if (warning) {
    nextHandMetrics.consistencyWarning = warning;
  } else {
    delete nextHandMetrics.consistencyWarning;
  }

  const auditTrail = warning
    ? appendAuditEvent(
        session.auditTrail,
        NUMERIC_AUDIT_CODES.CONSISTENCY_WARNING,
        warning.deltaRatio,
        tsMs,
      )
    : session.auditTrail;

  return finalizeSession({
    ...session,
    handMetrics: nextHandMetrics,
    auditTrail,
    updatedAt: nowIso,
  });
};

export const setSessionBiasFactor = (
  session: HandCalibrationSession,
  rawBiasFactor: number,
  enabled: boolean,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const { biasFactor, wasClamped } = clampBiasFactor(rawBiasFactor);
  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );

  const nextCorrections = evaluateOptionalCorrections(
    {
      biasFactor,
      enabled,
      boundCalibrationFingerprint:
        session.screenCalibration.calibrationFingerprint,
      boundDefinitionVersion: session.definitionVersion,
      disabledReason: enabled ? "none" : "user_disabled",
      updatedAt: nowIso,
    },
    session.screenCalibration.calibrationFingerprint,
    session.definitionVersion,
    driftStatus,
  );

  let auditTrail = appendAuditEvent(
    session.auditTrail,
    wasClamped
      ? NUMERIC_AUDIT_CODES.BIAS_CLAMPED
      : NUMERIC_AUDIT_CODES.BIAS_APPLIED,
    nextCorrections.biasFactor,
    tsMs,
  );
  if (driftStatus === "locked") {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.DRIFT_LOCKED,
      session.screenCalibration.driftRatio,
      tsMs,
    );
  }

  return finalizeSession({
    ...session,
    optionalCorrections: nextCorrections,
    auditTrail,
    updatedAt: nowIso,
  });
};

export const upgradeSessionDefinitionVersion = (
  session: HandCalibrationSession,
  nextDefinitionVersion: string,
  nowIso: string,
): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const driftStatus = evaluateDriftStatus(
    session.screenCalibration.driftRatio,
    session.screenCalibration.maxDriftWarningRatio,
    session.screenCalibration.maxDriftLockRatio,
  );
  const nextCorrections = evaluateOptionalCorrections(
    session.optionalCorrections,
    session.screenCalibration.calibrationFingerprint,
    nextDefinitionVersion,
    driftStatus,
  );

  const auditTrail =
    session.optionalCorrections.enabled &&
    !nextCorrections.enabled &&
    nextCorrections.disabledReason === "definition_version_changed"
      ? appendAuditEvent(
          session.auditTrail,
          NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_DEFINITION,
          0,
          tsMs,
        )
      : session.auditTrail;

  return finalizeSession({
    ...session,
    definitionVersion: nextDefinitionVersion,
    optionalCorrections: nextCorrections,
    auditTrail,
    updatedAt: nowIso,
  });
};

export interface ImportAsProfileOptions {
  newCalibrationId: string;
  profileLabel: string;
  nowIso: string;
}

/**
 * Clones a valid source session as a new independent profile, explicitly recording
 * `importedFromId`, regenerating `calibrationId`, clearing transient storage errors,
 * checking drift/bias bindings, and recomputing `blockChecksums`.
 */
export const importAsProfile = (
  source: HandCalibrationSession,
  options: ImportAsProfileOptions,
): HandCalibrationSession => {
  const tsMs = parseTsMs(options.nowIso);
  const driftStatus = evaluateDriftStatus(
    source.screenCalibration.driftRatio,
    source.screenCalibration.maxDriftWarningRatio,
    source.screenCalibration.maxDriftLockRatio,
  );

  const screenCalibration: ScreenCalibration = {
    ...source.screenCalibration,
    generationId: source.screenCalibration.generationId + 1,
    offsetBiasMm: { ...source.screenCalibration.offsetBiasMm },
    aspectRatioCheck: { ...source.screenCalibration.aspectRatioCheck },
    safeAreaInsets: { ...source.screenCalibration.safeAreaInsets },
  };
  screenCalibration.calibrationFingerprint =
    computeCalibrationFingerprint(screenCalibration);

  // Because generationId & calibrationFingerprint changed on import, any prior
  // biasFactor bound to the source fingerprint MUST auto-disable cleanly!
  const optionalCorrections = evaluateOptionalCorrections(
    { ...source.optionalCorrections },
    screenCalibration.calibrationFingerprint,
    source.definitionVersion,
    driftStatus,
  );

  const handMetrics: HandMetrics = {
    ...source.handMetrics,
    palm: { ...source.handMetrics.palm },
    fist: { ...source.handMetrics.fist },
    thumb: { ...source.handMetrics.thumb },
    cuppedHand: {
      ...source.handMetrics.cuppedHand,
      basisNotes: [...source.handMetrics.cuppedHand.basisNotes],
    },
    ...(source.handMetrics.secondaryHandMetrics
      ? { secondaryHandMetrics: { ...source.handMetrics.secondaryHandMetrics } }
      : {}),
    ...(source.handMetrics.consistencyWarning
      ? {
          consistencyWarning: {
            ...source.handMetrics.consistencyWarning,
            affectedMetrics: [
              ...source.handMetrics.consistencyWarning.affectedMetrics,
            ],
          },
        }
      : {}),
  };

  const nextState: HandCalibrationState =
    driftStatus === "locked" || source.state === "partial_recovery"
      ? "needs_recheck"
      : "review";

  let auditTrail = appendAuditEvent(
    [],
    NUMERIC_AUDIT_CODES.PROFILE_IMPORTED,
    screenCalibration.generationId,
    tsMs,
  );
  if (
    source.optionalCorrections.enabled &&
    !optionalCorrections.enabled &&
    optionalCorrections.disabledReason === "fingerprint_changed"
  ) {
    auditTrail = appendAuditEvent(
      auditTrail,
      NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_FINGERPRINT,
      0,
      tsMs,
    );
  }

  return finalizeSession({
    schemaVersion: source.schemaVersion,
    definitionVersion: source.definitionVersion,
    calibrationId: options.newCalibrationId,
    importedFromId: source.calibrationId,
    profileLabel: options.profileLabel,
    state: nextState,
    screenCalibration,
    handMetrics,
    optionalCorrections,
    storageErrorCode: "NONE",
    errorRing: [],
    auditTrail,
    updatedAt: options.nowIso,
  });
};
