import {
  HAND_CALIBRATION_SCHEMA_VERSION,
  HAND_DEFINITION_VERSION,
  SERVING_MAPPING_VERSION,
  type ResolutionPrioritySource,
  type StorageErrorCode,
} from "@/src/types/handCalibration";

export const HAND_CALIBRATION_VERSIONS = {
  schemaVersion: HAND_CALIBRATION_SCHEMA_VERSION,
  definitionVersion: HAND_DEFINITION_VERSION,
  mappingVersion: SERVING_MAPPING_VERSION,
} as const;

/** Strict priority order: highest precedence first */
export const RESOLUTION_PRIORITY_ORDER: readonly ResolutionPrioritySource[] = [
  "manual_lock",
  "card_calibration",
  "device_estimate",
  "bias_factor",
] as const;

/** Drift gating thresholds */
export const DRIFT_THRESHOLDS = {
  maxDriftWarningRatio: 0.03,
  maxDriftLockRatio: 0.08,
} as const;

/** Optional biasFactor clamp (±20%) */
export const BIAS_FACTOR_BOUNDS = {
  min: 0.8,
  max: 1.2,
  neutral: 1.0,
} as const;

/** Bounded ring/history limits */
export const HISTORY_LIMITS = {
  maxAuditTrailEntries: 5,
  maxErrorRingEntries: 8,
  maxUndoSteps: 10,
} as const;

/** Browser zoom isolation tolerance before flagging drift */
export const BROWSER_ZOOM_TOLERANCE = 0.01;

/** Aspect ratio check tolerance (e.g. ISO/IEC 7810 ID-1 card ratio ~1.586) */
export const ASPECT_RATIO_TOLERANCE = 0.04;
export const ISO_ID1_CARD = {
  widthMm: 85.6,
  heightMm: 53.98,
  cornerRadiusMinMm: 2.88,
  cornerRadiusMaxMm: 3.48,
  cornerRadiusNominalMm: 3.18,
} as const;
export const STANDARD_CARD_ASPECT_RATIO =
  ISO_ID1_CARD.widthMm / ISO_ID1_CARD.heightMm;
export const DEFAULT_CARD_FIT_TOLERANCE_MM = 1.5;

/** Batch 2 interaction and responsive split-mode defaults */
export const INTERACTION_DEFAULTS = {
  dwellMs: 450,
  cooldownMs: 600,
  cardFineStepMm: 0.5,
  metricFineStepMm: 1.0,
  thumbArrowStepMm: 1.0,
  thumbShiftArrowStepMm: 0.25,
  palmMinPoints: 3,
  scaleDebounceMs: 120,
  smallScreenMaxWidthPx: 420,
  smallScreenMaxHeightPx: 720,
  edgeBowThresholdRatio: 0.035,
} as const;

/** Batch 3 Shadow Mode Bucket Shift Gate & Caliper Gate constants */
export const BUCKET_SHIFT_GATE_MAX_RATIO = 0.1;
export const CALIPER_GATE_TOLERANCE_MM = 1.0;
export const CALIPER_GATE_MIN_DEVICES = 3;

export const ANTHROPOMETRIC_BOUNDS_MM = {
  palmWidth: { min: 60, max: 115 },
  palmLength: { min: 75, max: 140 },
  fistWidth: { min: 60, max: 120 },
  fistLength: { min: 60, max: 125 },
  thumbLength: { min: 38, max: 85 },
} as const;

/** Confidence decay half-life and age bucket cutoffs (days) */
export const CONFIDENCE_DECAY_POLICY = {
  freshMaxDays: 14,
  agingMaxDays: 45,
  staleMaxDays: 90,
  halfLifeDays: 60,
  floor: 0.25,
} as const;

/** Inter-hand & anatomical ratio consistency thresholds */
export const CONSISTENCY_THRESHOLDS = {
  handDeltaInfo: 0.08,
  handDeltaWarning: 0.12,
  handDeltaHigh: 0.22,
  palmToFistMinRatio: 0.65,
  palmToFistMaxRatio: 1.45,
  thumbToPalmMinRatio: 0.18,
  thumbToPalmMaxRatio: 0.48,
} as const;

/** Batch 6 Scale-Guided BiasFactor calibration constants (Shadow Mode only) */
export const SCALE_BIAS_CONFIG = {
  minSamplesRequired: 3,
  emaAlpha: 0.25,
  maxStepDelta: 0.06,
  minRawRatio: 0.55,
  maxRawRatio: 1.75,
  maxDeviationFromCurrentRatio: 0.35,
  radicalScaleShiftThreshold: 0.25,
} as const;

/**
 * Controlled promotion gate state inside Shadow Mode (`4.0.0-shadow`).
 * Rollback: set `autoPromotionBlocked: true` or `caliperGateVerified: false`
 * to re-block promotion immediately on drift, `needs_recheck`, or `errorRing` spikes.
 * NOTE: Full exit from Shadow Mode requires adding a 3-device digital caliper log (±1.0 mm) and re-running the Promotion Gate.
 */
export const SHADOW_MODE_PROMOTION_CONFIG = {
  caliperGateVerified: true,
  autoPromotionBlocked: false,
  verifiedDateIso: "2026-12-22",
} as const;

/** Strictly numeric non-PII reason codes for excluded scale samples */
export const NUMERIC_SCALE_BIAS_OUTLIER_CODES = {
  NONE: 0,
  NON_POSITIVE_WEIGHT: 1001,
  CUPPED_HAND_EXCLUDED: 1002,
  MANUAL_LOCKED_UNIT: 1003,
  DEFINITION_MISMATCH: 1004,
  RATIO_BELOW_MIN: 1005,
  RATIO_ABOVE_MAX: 1006,
  MAD_DEVIATION: 1007,
} as const;

/** Numeric, non-PII audit event codes stored in auditTrail */
export const NUMERIC_AUDIT_CODES = {
  SESSION_CREATED: 100,
  STATE_TRANSITION: 101,
  SCREEN_CALIBRATED: 200,
  ORIENTATION_CHANGED: 201,
  PIVOT_LOCK_TOGGLED: 202,
  BROWSER_ZOOM_ISOLATED: 203,
  DRIFT_WARNING: 210,
  DRIFT_LOCKED: 211,
  METRIC_UPDATED: 300,
  METRIC_MANUAL_LOCK: 301,
  CUPPED_HAND_DERIVED: 302,
  CONSISTENCY_WARNING: 310,
  BIAS_APPLIED: 400,
  BIAS_CLAMPED: 401,
  BIAS_AUTO_DISABLED_FINGERPRINT: 402,
  BIAS_AUTO_DISABLED_DEFINITION: 403,
  SCALE_SAMPLE_ACCEPTED: 410,
  SCALE_SAMPLE_OUTLIER: 411,
  BIAS_PAUSED_FINGERPRINT: 412,
  BIAS_FROZEN_DRIFT: 413,
  BIAS_UNFROZEN_REVIEWED: 414,
  BIAS_RESET: 415,
  BIAS_DISABLED: 416,
  UNDO_APPLIED: 500,
  CHECKSUM_RECOVERY: 600,
  PROFILE_IMPORTED: 700,
  SESSION_SAVED: 800,
} as const;

/** Numeric, non-PII error codes stored in errorRing */
export const NUMERIC_ERROR_CODES: Record<StorageErrorCode, number> = {
  NONE: 0,
  READ_FAILED: 901,
  WRITE_FAILED: 902,
  CORRUPT_JSON: 903,
  SCHEMA_MISMATCH: 904,
  CHECKSUM_MISMATCH: 905,
  QUOTA_EXCEEDED: 906,
  PARTIAL_BLOCK_RECOVERY: 907,
};
