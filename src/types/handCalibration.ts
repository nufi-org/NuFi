export const HAND_CALIBRATION_SCHEMA_VERSION = 1 as const;
export const HAND_DEFINITION_VERSION = "1.0.0" as const;
export const SERVING_MAPPING_VERSION = "1.0.0" as const;
/** Independent version for Batch 4 catalog hand-eligibility mapping (Shadow Mode only). */
export const CATALOG_HAND_MAPPING_VERSION = "4.0.0-shadow" as const;

export type CalibrationMethod =
  | "device"
  | "card_template"
  | "card_touch"
  | "manual"
  | "non_standard_card";

export type CalibrationOrientationDeg = 0 | 90;

export type CalibrationLockReason =
  | "none"
  | "drift_locked"
  | "aspect_ratio_failed"
  | "edge_bow"
  | "browser_zoom_drift"
  | "orientation_mismatch"
  | "viewport_unlocked"
  | "manual_lock"
  | "storage_error";

export type ResolutionPrioritySource =
  | "manual_lock"
  | "card_calibration"
  | "device_estimate"
  | "bias_factor";

export type MeasurementSource =
  | "manual_lock"
  | "card_calibration"
  | "device_estimate";

export type DominantHand = "left" | "right";

export type HandMetricKey = "palm" | "fist" | "thumb" | "cuppedHand";

export type CuppedHandBasisNoteCode =
  | "derived_from_palm_2d"
  | "soft_dependency_palm"
  | "spread_confidence_capped"
  | "no_3d_depth_capture"
  | "requires_recheck_on_palm_change";

export type BiasDisabledReason =
  | "none"
  | "fingerprint_changed"
  | "definition_version_changed"
  | "user_disabled"
  | "superseded_by_higher_priority"
  | "drift_locked";

export type ConsistencyWarningCode =
  | "dominant_secondary_palm_mismatch"
  | "dominant_secondary_fist_mismatch"
  | "dominant_secondary_thumb_mismatch"
  | "dominant_secondary_cupped_mismatch"
  | "palm_fist_ratio_outlier"
  | "palm_thumb_ratio_outlier"
  | "manual_override"
  | "stale_unit";

export type ConsistencyWarningSeverity = "info" | "warning" | "high";

export type StorageBackendTier = "mmkv" | "sqlite" | "localstorage" | "memory";

export type HandCalibrationState =
  | "idle"
  | "calibrating"
  | "measuring"
  | "review"
  | "saved"
  | "needs_recheck"
  | "partial_recovery";

export type StorageErrorCode =
  | "NONE"
  | "READ_FAILED"
  | "WRITE_FAILED"
  | "CORRUPT_JSON"
  | "SCHEMA_MISMATCH"
  | "CHECKSUM_MISMATCH"
  | "QUOTA_EXCEEDED"
  | "PARTIAL_BLOCK_RECOVERY";

export type CalibrationBlockKey = "screen" | "metrics" | "corrections";

export type CalibrationAgeStatus = "fresh" | "aging" | "stale" | "expired";

export type DisclaimerTier =
  | "standard"
  | "reduced_confidence"
  | "recheck_required"
  | "derived_range_only";

export type DriftStatus = "ok" | "warning" | "locked";

export interface OffsetBiasMm {
  x: number;
  y: number;
}

export interface AspectRatioCheck {
  expectedRatio: number;
  measuredRatio: number;
  deltaRatio: number;
  passed: boolean;
}

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ScreenCalibration {
  method: CalibrationMethod;
  orientationDeg: CalibrationOrientationDeg;
  pivotLock: boolean;
  generationId: number;
  calibrationFingerprint: string;
  pxPerMmX: number;
  pxPerMmY: number;
  driftRatio: number;
  maxDriftWarningRatio: number;
  maxDriftLockRatio: number;
  cardFitToleranceMm: number;
  edgeBowFlag: boolean;
  browserZoom: number;
  cardScale: number;
  dwellMs: number;
  contactPointsOverlay: boolean;
  offsetBiasMm: OffsetBiasMm;
  aspectRatioCheck: AspectRatioCheck;
  safeAreaInsets: SafeAreaInsets;
  viewportLocked: boolean;
  lockReason: CalibrationLockReason;
  confidence: number;
  verifiedAt: string | null;
}

export interface PlanarHandMetric {
  mode: "2d_contact" | "projected_proxy" | "manual";
  widthMm: number;
  lengthMm: number;
  areaMm2: number;
  confidence: number;
  source: MeasurementSource;
  manualLockOnMetric: boolean;
  measuredAt: string | null;
  definitionVersion: string;
}

export interface PalmMetric extends PlanarHandMetric {
  mode: "2d_contact";
}

export interface FistMetric extends PlanarHandMetric {
  mode: "projected_proxy";
}

export interface ThumbMetric extends PlanarHandMetric {
  mode: "2d_contact" | "projected_proxy" | "manual";
}

export interface CuppedHandMetric {
  mode: "derived_range";
  lowerMm: number;
  medianMm: number;
  upperMm: number;
  basisNotes: CuppedHandBasisNoteCode[];
  softDependency: "palm";
  spreadConfidence: number;
  /** Always capped at Math.min(palm.confidence, spreadConfidence) */
  confidence: number;
  source: MeasurementSource;
  manualLockOnMetric: boolean;
  measuredAt: string | null;
  definitionVersion: string;
}

export interface HandMeasurementSet {
  palm: PalmMetric;
  fist: FistMetric;
  thumb: ThumbMetric;
  cuppedHand: CuppedHandMetric;
}

export interface SecondaryHandMetrics {
  palm?: PalmMetric;
  fist?: FistMetric;
  thumb?: ThumbMetric;
  cuppedHand?: CuppedHandMetric;
}

export interface ConsistencyWarning {
  code: ConsistencyWarningCode;
  severity: ConsistencyWarningSeverity;
  deltaRatio: number;
  affectedMetrics: HandMetricKey[];
}

export interface HandMetrics {
  dominantHand: DominantHand;
  palm: PalmMetric;
  fist: FistMetric;
  thumb: ThumbMetric;
  cuppedHand: CuppedHandMetric;
  secondaryHandMetrics?: SecondaryHandMetrics;
  consistencyWarning?: ConsistencyWarning;
}

export type BiasLifecycleState =
  | "inactive"
  | "collecting"
  | "active"
  | "paused_fingerprint_mismatch"
  | "frozen_drift"
  | "disabled";

export type ScaleSampleUnit = "palm" | "fist" | "thumb";

export type ScaleSamplePrepState = "raw" | "cooked" | "level" | "heaped";

export type ScaleBiasOutlierReason =
  | "none"
  | "non_positive_weight"
  | "cupped_hand_excluded"
  | "manual_locked_unit"
  | "definition_mismatch"
  | "ratio_below_min"
  | "ratio_above_max"
  | "mad_deviation";

export type HandSelectionSide = "dominant" | "secondary";

export interface HandScaleBiasBucket {
  biasFactor: number;
  sampleCount: number;
  acceptedCount: number;
  rejectedOutlierCount: number;
  emaResidual: number;
  lastUpdatedAt: string | null;
  boundCalibrationFingerprint: string | null;
  boundDefinitionVersion: string | null;
  lifecycleState: BiasLifecycleState;
  freezeReviewRequired: boolean;
  lastOutlierCode: number;
  lastUnit: ScaleSampleUnit | null;
  lastPrepState: ScaleSamplePrepState | null;
}

export interface ScaleBiasState {
  minSamplesRequired: number;
  activeHandSide: HandSelectionSide;
  dominant?: HandScaleBiasBucket;
  secondary?: HandScaleBiasBucket;
}

export interface OptionalCorrections {
  biasFactor: number;
  enabled: boolean;
  boundCalibrationFingerprint: string | null;
  boundDefinitionVersion: string | null;
  disabledReason: BiasDisabledReason;
  updatedAt: string | null;
  /** Optional Batch 6 per-hand scale calibration state (strictly non-PII numeric). */
  scaleBias?: ScaleBiasState;
}

export interface BlockChecksums {
  screen: string;
  metrics: string;
  corrections: string;
}

/**
 * Strictly numeric, non-PII error ring entry.
 * `code` maps to NUMERIC_ERROR_CODES in constants.ts.
 */
export interface ErrorRingEntry {
  seq: number;
  code: number;
  tsMs: number;
}

/**
 * Strictly numeric, non-PII audit trail entry (max 5 retained).
 * `code` maps to NUMERIC_AUDIT_CODES in constants.ts.
 */
export interface AuditTrailEntry {
  seq: number;
  code: number;
  value: number;
  tsMs: number;
}

export interface HandCalibrationSession {
  schemaVersion: number;
  definitionVersion: string;
  calibrationId: string;
  importedFromId?: string;
  profileLabel: string;
  state: HandCalibrationState;
  screenCalibration: ScreenCalibration;
  handMetrics: HandMetrics;
  optionalCorrections: OptionalCorrections;
  blockChecksums: BlockChecksums;
  storageErrorCode: StorageErrorCode;
  errorRing: ErrorRingEntry[];
  auditTrail: AuditTrailEntry[];
  recoveredBlocks?: CalibrationBlockKey[];
  updatedAt: string;
}

export interface UncertaintyBudget {
  totalRatio: number;
  calibrationComponent: number;
  driftComponent: number;
  ageComponent: number;
  methodComponent: number;
  spreadComponent: number;
  biasComponent: number;
}

export interface ServingMappingPhysicalDimensionsMm {
  palmWidthMm: number;
  palmLengthMm: number;
  palmAreaMm2: number;
  fistWidthMm: number;
  fistLengthMm: number;
  fistAreaMm2: number;
  thumbWidthMm: number;
  thumbLengthMm: number;
  thumbAreaMm2: number;
}

export interface ServingMappingDerivedRangesMm {
  cuppedHand: {
    lowerMm: number;
    medianMm: number;
    upperMm: number;
    softDependency: "palm";
    basisNotes: CuppedHandBasisNoteCode[];
    confidence: number;
  };
}

export interface ServingMappingInput {
  mappingVersion: string;
  schemaVersion: number;
  definitionVersion: string;
  calibrationId: string;
  importedFromId?: string;
  calibrationFingerprint: string;
  disclaimerTier: DisclaimerTier;
  calibrationAgeStatus: CalibrationAgeStatus;
  uncertaintyBudget: UncertaintyBudget;
  effectiveConfidence: number;
  effectiveBiasFactor: number;
  biasApplied: boolean;
  driftStatus: DriftStatus;
  dimensionsMm: ServingMappingPhysicalDimensionsMm;
  derivedRangesMm: ServingMappingDerivedRangesMm;
  resolutionSources: Record<HandMetricKey, ResolutionPrioritySource>;
  /** Optional Batch 4 Shadow Mode attachment — kept optional for Batch 1/3 compatibility. */
  catalogMapping?: CatalogServingMappingSummary;
}

export type HandEligibilityStatus = "eligible" | "excluded";

export type HandExclusionReason =
  | "liquid_beverage"
  | "packaged_fixed_value"
  | "spice_or_micro_sweetener"
  | "powder_or_supplement"
  | "heterogeneous_composite"
  | "missing_classification";

export interface CatalogServingMappingSummary {
  mappingVersion: string;
  eligible: boolean;
  defaultUnit: HandMetricKey | null;
  exclusionReason: HandExclusionReason | null;
  shadowModeOnly: true;
  disclaimerTier: DisclaimerTier;
}

export interface CatalogHandEligibilityInput {
  id: string;
  fdcId?: number | null;
  categoryId: number;
  nameEn: string;
  nameAr?: string;
  source?: "foundation" | "sr_legacy" | "fndds" | "branded" | "local_catalog" | "custom_user" | "addon";
  brandOwner?: string | null;
  ingredients?: string | null;
}

export interface CatalogHandEligibilityResult {
  id: string;
  fdcId: number | null;
  categoryId: number;
  status: HandEligibilityStatus;
  defaultUnit: HandMetricKey | null;
  exclusionReason: HandExclusionReason | null;
  mappingVersion: string;
  disclaimerTier: DisclaimerTier;
  shadowMode: true;
  matchedRule: string;
}

export type CatalogPromotionBlockReason =
  | "caliper_gate_pending"
  | "bucket_shift_gate_exceeded"
  | "shadow_mode_locked";

export interface UndoSnapshot {
  state: HandCalibrationState;
  screenCalibration: ScreenCalibration;
  handMetrics: HandMetrics;
  optionalCorrections: OptionalCorrections;
  blockChecksums: BlockChecksums;
}
