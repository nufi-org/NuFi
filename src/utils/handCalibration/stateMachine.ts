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

export const canTransitionState = ({
  from,
  to,
}: {
  from: HandCalibrationState;
  to: HandCalibrationState;
}): boolean => ALLOWED_TRANSITIONS[from].includes(to);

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

export const appendErrorEvent = ({
  ring,
  code,
  tsMs,
}: {
  ring: readonly ErrorRingEntry[];
  code: StorageErrorCode;
  tsMs: number;
}): ErrorRingEntry[] => {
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

const cloneScreenCalibrationForSnapshot = (
  screen: ScreenCalibration,
): ScreenCalibration => ({
  ...screen,
  offsetBiasMm: { ...screen.offsetBiasMm },
  aspectRatioCheck: { ...screen.aspectRatioCheck },
  safeAreaInsets: { ...screen.safeAreaInsets },
});

const cloneHandMetricsForSnapshot = (metrics: HandMetrics): HandMetrics => ({
  ...metrics,
  palm: { ...metrics.palm },
  fist: { ...metrics.fist },
  thumb: { ...metrics.thumb },
  cuppedHand: {
    ...metrics.cuppedHand,
    basisNotes: [...metrics.cuppedHand.basisNotes],
  },
  ...(metrics.secondaryHandMetrics
    ? { secondaryHandMetrics: { ...metrics.secondaryHandMetrics } }
    : {}),
  ...(metrics.consistencyWarning
    ? {
        consistencyWarning: {
          ...metrics.consistencyWarning,
          affectedMetrics: [...metrics.consistencyWarning.affectedMetrics],
        },
      }
    : {}),
});

const createDefaultScreenCalibration = ({
  nowIso,
}: {
  nowIso: string;
}): ScreenCalibration => {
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
    verifiedAt: nowIso,
  };
  return {
    ...baseScreen,
    calibrationFingerprint: computeCalibrationFingerprint(baseScreen),
  };
};

const createDefaultPlanarMetric = <TMode extends PalmMetric["mode"] | "projected_proxy">({
  mode,
  widthMm,
  lengthMm,
  areaMm2,
  confidence,
  nowIso,
}: {
  mode: TMode;
  widthMm: number;
  lengthMm: number;
  areaMm2: number;
  confidence: number;
  nowIso: string;
}): Omit<PalmMetric, "mode"> & { mode: TMode } => ({
  mode,
  widthMm,
  lengthMm,
  areaMm2,
  confidence,
  source: "device_estimate",
  manualLockOnMetric: false,
  measuredAt: nowIso,
  definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
});

interface FingerprintAutoDisableAuditParams {
  auditTrail: AuditTrailEntry[];
  wasEnabled: boolean;
  nextCorrections: OptionalCorrections;
  tsMs: number;
}

const appendFingerprintAutoDisableAudit = ({
  auditTrail,
  wasEnabled,
  nextCorrections,
  tsMs,
}: FingerprintAutoDisableAuditParams): AuditTrailEntry[] => {
  if (!wasEnabled) return auditTrail;
  if (nextCorrections.enabled) return auditTrail;
  if (nextCorrections.disabledReason !== "fingerprint_changed") {
    return auditTrail;
  }
  return appendAuditEvent(
    auditTrail,
    NUMERIC_AUDIT_CODES.BIAS_AUTO_DISABLED_FINGERPRINT,
    0,
    tsMs,
  );
};

interface ScreenDriftAuditParams {
  driftStatus: ReturnType<typeof evaluateDriftStatus>;
  driftRatio: number;
  generationId: number;
  mergedLockReason: ScreenCalibration["lockReason"];
  sessionState: HandCalibrationSession["state"];
  auditTrail: AuditTrailEntry[];
  tsMs: number;
}

interface ScreenDriftAuditResult {
  lockReason: ScreenCalibration["lockReason"];
  nextState: HandCalibrationState;
  auditTrail: AuditTrailEntry[];
}

const applyScreenDriftAudit = ({
  driftStatus,
  driftRatio,
  generationId,
  mergedLockReason,
  sessionState,
  auditTrail,
  tsMs,
}: ScreenDriftAuditParams): ScreenDriftAuditResult => {
  let lockReason = mergedLockReason;
  let nextState = sessionState;
  let nextAuditTrail = auditTrail;
  if (driftStatus === "locked") {
    lockReason = "drift_locked";
    if (sessionState !== "needs_recheck") {
      nextState = "needs_recheck";
    }
    nextAuditTrail = appendAuditEvent(
      nextAuditTrail,
      NUMERIC_AUDIT_CODES.DRIFT_LOCKED,
      driftRatio,
      tsMs,
    );
  } else if (driftStatus === "warning") {
    nextAuditTrail = appendAuditEvent(
      nextAuditTrail,
      NUMERIC_AUDIT_CODES.DRIFT_WARNING,
      driftRatio,
      tsMs,
    );
  } else {
    nextAuditTrail = appendAuditEvent(
      nextAuditTrail,
      NUMERIC_AUDIT_CODES.SCREEN_CALIBRATED,
      generationId,
      tsMs,
    );
  }
  return { lockReason, nextState, auditTrail: nextAuditTrail };
};

export interface CreateDefaultSessionOptions {
  calibrationId: string;
  profileLabel: string;
  nowIso: string;
  dominantHand?: HandMetrics["dominantHand"];
  importedFromId?: string;
}

function createDefaultHandMetrics(options: CreateDefaultSessionOptions): HandMetrics {
  const palm: PalmMetric = createDefaultPlanarMetric({
    mode: "2d_contact", widthMm: 82, lengthMm: 102, areaMm2: 8364,
    confidence: 0.72, nowIso: options.nowIso,
  });
  const fist = createDefaultPlanarMetric({
    mode: "projected_proxy", widthMm: 86, lengthMm: 88, areaMm2: 7568,
    confidence: 0.68, nowIso: options.nowIso,
  });
  const thumb = createDefaultPlanarMetric({
    mode: "2d_contact", widthMm: 22, lengthMm: 58, areaMm2: 1276,
    confidence: 0.7, nowIso: options.nowIso,
  });
  const cuppedHand = deriveCuppedHandMetric({
    palm,
    spreadConfidence: 0.65,
    options: {
      measuredAt: options.nowIso,
      definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
    },
  });
  const handMetrics: HandMetrics = {
    dominantHand: options.dominantHand ?? "right",
    palm,
    fist,
    thumb,
    cuppedHand,
  };
  const consistencyWarning = evaluateConsistencyWarning(handMetrics);
  if (consistencyWarning) handMetrics.consistencyWarning = consistencyWarning;
  return handMetrics;
}

function createDefaultOptionalCorrections(
  screenCalibration: ReturnType<typeof createDefaultScreenCalibration>,
  nowIso: string,
): OptionalCorrections {
  return {
    biasFactor: BIAS_FACTOR_BOUNDS.neutral,
    enabled: false,
    boundCalibrationFingerprint: screenCalibration.calibrationFingerprint,
    boundDefinitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
    disabledReason: "user_disabled",
    updatedAt: nowIso,
  };
}

function resolveImportedSessionFields(options: CreateDefaultSessionOptions) {
  return options.importedFromId ? { importedFromId: options.importedFromId } : {};
}

export const createDefaultHandCalibrationSession = (
  options: CreateDefaultSessionOptions,
): HandCalibrationSession => {
  const tsMs = parseTsMs(options.nowIso);
  const screenCalibration = createDefaultScreenCalibration({ nowIso: options.nowIso });
  const handMetrics = createDefaultHandMetrics(options);
  const optionalCorrections = createDefaultOptionalCorrections(screenCalibration, options.nowIso);
  return finalizeSession({
    schemaVersion: HAND_CALIBRATION_VERSIONS.schemaVersion,
    definitionVersion: HAND_CALIBRATION_VERSIONS.definitionVersion,
    calibrationId: options.calibrationId,
    ...resolveImportedSessionFields(options),
    profileLabel: options.profileLabel,
    state: "idle",
    screenCalibration,
    handMetrics,
    optionalCorrections,
    storageErrorCode: "NONE",
    errorRing: [],
    auditTrail: appendAuditEvent([], NUMERIC_AUDIT_CODES.SESSION_CREATED, 1, tsMs),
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
  if (!canTransitionState({ from: session.state, to: targetState })) {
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
  screenCalibration: cloneScreenCalibrationForSnapshot(session.screenCalibration),
  handMetrics: cloneHandMetricsForSnapshot(session.handMetrics),
  optionalCorrections: { ...session.optionalCorrections },
  blockChecksums: { ...session.blockChecksums },
});

export const pushUndoSnapshot = (
  stack: readonly UndoSnapshot[],
  session: HandCalibrationSession,
): UndoSnapshot[] =>
  [...stack, createUndoSnapshot(session)].slice(-HISTORY_LIMITS.maxUndoSteps);

export const applyUndoStep = ({
  session,
  stack,
  nowIso,
}: {
  session: HandCalibrationSession;
  stack: readonly UndoSnapshot[];
  nowIso: string;
}): {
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
  const driftAudit = applyScreenDriftAudit({
    driftStatus,
    driftRatio: merged.driftRatio,
    generationId: merged.generationId,
    mergedLockReason: merged.lockReason,
    sessionState: session.state,
    auditTrail: session.auditTrail,
    tsMs,
  });
  const nextScreen: ScreenCalibration = {
    ...merged,
    lockReason: driftAudit.lockReason,
    calibrationFingerprint: nextFingerprint,
  };
  const nextCorrections = evaluateOptionalCorrections(
    session.optionalCorrections,
    nextFingerprint,
    session.definitionVersion,
    driftStatus,
  );
  const fingerprintChanged =
    nextFingerprint !== session.screenCalibration.calibrationFingerprint;
  const auditTrail = fingerprintChanged
    ? appendFingerprintAutoDisableAudit({
        auditTrail: driftAudit.auditTrail,
        wasEnabled: session.optionalCorrections.enabled,
        nextCorrections,
        tsMs,
      })
    : driftAudit.auditTrail;

  return finalizeSession({
    ...session,
    state: driftAudit.nextState,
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

  const orientationAudit = appendAuditEvent(
    session.auditTrail,
    NUMERIC_AUDIT_CODES.ORIENTATION_CHANGED,
    nextOrientationDeg,
    tsMs,
  );
  const fingerprintChanged =
    rotatedScreen.calibrationFingerprint !==
    session.screenCalibration.calibrationFingerprint;
  const auditTrail = fingerprintChanged
    ? appendFingerprintAutoDisableAudit({
        auditTrail: orientationAudit,
        wasEnabled: session.optionalCorrections.enabled,
        nextCorrections,
        tsMs,
      })
    : orientationAudit;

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

export const updateSessionBrowserZoom = ({
  session,
  nextBrowserZoom,
  nowIso,
}: {
  session: HandCalibrationSession;
  nextBrowserZoom: number;
  nowIso: string;
}): HandCalibrationSession => {
  const tsMs = parseTsMs(nowIso);
  const { screen, zoomDelta } = applyBrowserZoomIsolated({
    screen: session.screenCalibration,
    nextBrowserZoom,
  });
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

  const nextCupped = deriveCuppedHandMetric({
    palm: nextPalm,
    spreadConfidence:
      options.spreadConfidence ?? session.handMetrics.cuppedHand.spreadConfidence,
    options: {
      measuredAt: nowIso,
      manualLockOnMetric: session.handMetrics.cuppedHand.manualLockOnMetric,
      palmChangedSinceLastCapture: true,
      definitionVersion: session.definitionVersion,
    },
  });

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

export const upgradeSessionDefinitionVersion = ({
  session,
  nextDefinitionVersion,
  nowIso,
}: {
  session: HandCalibrationSession;
  nextDefinitionVersion: string;
  nowIso: string;
}): HandCalibrationSession => {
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

  const screenCalibration = cloneScreenCalibrationForSnapshot({
    ...source.screenCalibration,
    generationId: source.screenCalibration.generationId + 1,
  });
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

  const handMetrics = cloneHandMetricsForSnapshot(source.handMetrics);

  const nextState: HandCalibrationState =
    driftStatus === "locked" || source.state === "partial_recovery"
      ? "needs_recheck"
      : "review";

  const importAudit = appendAuditEvent(
    [],
    NUMERIC_AUDIT_CODES.PROFILE_IMPORTED,
    screenCalibration.generationId,
    tsMs,
  );
  const auditTrail = appendFingerprintAutoDisableAudit({
    auditTrail: importAudit,
    wasEnabled: source.optionalCorrections.enabled,
    nextCorrections: optionalCorrections,
    tsMs,
  });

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
