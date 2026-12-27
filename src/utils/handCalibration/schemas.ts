import { z } from "zod";
import {
  BIAS_FACTOR_BOUNDS,
  DRIFT_THRESHOLDS,
  HISTORY_LIMITS,
} from "./constants";

const finitePositive = z.number().finite().positive();
const finiteNonNegative = z.number().finite().nonnegative();
const unitInterval = z.number().finite().min(0).max(1);
const isoTimestamp = z.string().datetime({ offset: true });
const hexChecksum = z.string().regex(/^[a-f0-9]{16}$/);
const opaqueId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/);

/** Guard profileLabel against accidental email / phone PII patterns */
const containsPii = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  const digits = value.split("").filter((character) => /[0-9]/.test(character)).length;
  return (at > 0 && dot > at + 1 && dot < value.length - 1) || digits >= 8;
};

export const profileLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .refine((val) => !containsPii(val), {
    message: "PROFILE_LABEL_PII_FORBIDDEN",
  });

export const calibrationMethodSchema = z.enum([
  "device",
  "card_template",
  "card_touch",
  "manual",
  "non_standard_card",
]);

export const orientationDegSchema = z.union([z.literal(0), z.literal(90)]);

export const lockReasonSchema = z.enum([
  "none",
  "drift_locked",
  "aspect_ratio_failed",
  "edge_bow",
  "browser_zoom_drift",
  "orientation_mismatch",
  "viewport_unlocked",
  "manual_lock",
  "storage_error",
]);

export const measurementSourceSchema = z.enum([
  "manual_lock",
  "card_calibration",
  "device_estimate",
]);

export const resolutionPrioritySourceSchema = z.enum([
  "manual_lock",
  "card_calibration",
  "device_estimate",
  "bias_factor",
]);

export const dominantHandSchema = z.enum(["left", "right"]);

export const handMetricKeySchema = z.enum([
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
]);

export const cuppedHandBasisNoteSchema = z.enum([
  "derived_from_palm_2d",
  "soft_dependency_palm",
  "spread_confidence_capped",
  "no_3d_depth_capture",
  "requires_recheck_on_palm_change",
]);

export const biasDisabledReasonSchema = z.enum([
  "none",
  "fingerprint_changed",
  "definition_version_changed",
  "user_disabled",
  "superseded_by_higher_priority",
  "drift_locked",
]);

export const consistencyWarningSchema = z
  .object({
    code: z.enum([
      "dominant_secondary_palm_mismatch",
      "dominant_secondary_fist_mismatch",
      "dominant_secondary_thumb_mismatch",
      "dominant_secondary_cupped_mismatch",
      "palm_fist_ratio_outlier",
      "palm_thumb_ratio_outlier",
      "manual_override",
      "stale_unit",
    ]),
    severity: z.enum(["info", "warning", "high"]),
    deltaRatio: finiteNonNegative,
    affectedMetrics: z.array(handMetricKeySchema).min(1).max(4),
  })
  .strict();

export const stateSchema = z.enum([
  "idle",
  "calibrating",
  "measuring",
  "review",
  "saved",
  "needs_recheck",
  "partial_recovery",
]);

export const storageErrorCodeSchema = z.enum([
  "NONE",
  "READ_FAILED",
  "WRITE_FAILED",
  "CORRUPT_JSON",
  "SCHEMA_MISMATCH",
  "CHECKSUM_MISMATCH",
  "QUOTA_EXCEEDED",
  "PARTIAL_BLOCK_RECOVERY",
]);

export const calibrationBlockKeySchema = z.enum([
  "screen",
  "metrics",
  "corrections",
]);

export const offsetBiasMmSchema = z
  .object({
    x: z.number().finite().min(-50).max(50),
    y: z.number().finite().min(-50).max(50),
  })
  .strict();

export const aspectRatioCheckSchema = z
  .object({
    expectedRatio: finitePositive,
    measuredRatio: finitePositive,
    deltaRatio: finiteNonNegative,
    passed: z.boolean(),
  })
  .strict();

export const safeAreaInsetsSchema = z
  .object({
    top: finiteNonNegative,
    right: finiteNonNegative,
    bottom: finiteNonNegative,
    left: finiteNonNegative,
  })
  .strict();

export const screenCalibrationSchema = z
  .object({
    method: calibrationMethodSchema,
    orientationDeg: orientationDegSchema,
    pivotLock: z.boolean(),
    generationId: z.number().int().positive(),
    calibrationFingerprint: hexChecksum,
    pxPerMmX: finitePositive.min(0.5).max(50),
    pxPerMmY: finitePositive.min(0.5).max(50),
    driftRatio: finiteNonNegative.max(5),
    maxDriftWarningRatio: finitePositive
      .max(DRIFT_THRESHOLDS.maxDriftLockRatio)
      .default(DRIFT_THRESHOLDS.maxDriftWarningRatio),
    maxDriftLockRatio: finitePositive
      .max(0.5)
      .default(DRIFT_THRESHOLDS.maxDriftLockRatio),
    cardFitToleranceMm: finiteNonNegative.max(15),
    edgeBowFlag: z.boolean(),
    browserZoom: finitePositive.min(0.25).max(5),
    cardScale: finitePositive.min(0.25).max(4),
    dwellMs: z.number().int().nonnegative().max(600_000),
    contactPointsOverlay: z.boolean(),
    offsetBiasMm: offsetBiasMmSchema,
    aspectRatioCheck: aspectRatioCheckSchema,
    safeAreaInsets: safeAreaInsetsSchema,
    viewportLocked: z.boolean(),
    lockReason: lockReasonSchema,
    confidence: unitInterval,
    verifiedAt: isoTimestamp.nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.maxDriftWarningRatio >= data.maxDriftLockRatio) {
      ctx.addIssue({
        code: "custom",
        path: ["maxDriftWarningRatio"],
        message: "DRIFT_WARNING_MUST_BE_LESS_THAN_LOCK",
      });
    }
  });

const basePlanarMetricFields = {
  widthMm: finitePositive.max(300),
  lengthMm: finitePositive.max(350),
  areaMm2: finitePositive.max(100_000),
  confidence: unitInterval,
  source: measurementSourceSchema,
  manualLockOnMetric: z.boolean(),
  measuredAt: isoTimestamp.nullable(),
  definitionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
};

export const palmMetricSchema = z
  .object({
    mode: z.literal("2d_contact"),
    ...basePlanarMetricFields,
  })
  .strict();

export const fistMetricSchema = z
  .object({
    mode: z.literal("projected_proxy"),
    ...basePlanarMetricFields,
  })
  .strict();

export const thumbMetricSchema = z
  .object({
    mode: z.enum(["2d_contact", "projected_proxy", "manual"]),
    ...basePlanarMetricFields,
  })
  .strict();

export const cuppedHandMetricSchema = z
  .object({
    mode: z.literal("derived_range"),
    lowerMm: finitePositive.max(300),
    medianMm: finitePositive.max(300),
    upperMm: finitePositive.max(300),
    basisNotes: z.array(cuppedHandBasisNoteSchema).min(1).max(8),
    softDependency: z.literal("palm"),
    spreadConfidence: unitInterval,
    confidence: unitInterval,
    source: measurementSourceSchema,
    manualLockOnMetric: z.boolean(),
    measuredAt: isoTimestamp.nullable(),
    definitionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!(data.lowerMm <= data.medianMm && data.medianMm <= data.upperMm)) {
      ctx.addIssue({
        code: "custom",
        path: ["medianMm"],
        message: "CUPPED_HAND_RANGE_ORDER_INVALID",
      });
    }
    if (data.confidence > data.spreadConfidence + 1e-9) {
      ctx.addIssue({
        code: "custom",
        path: ["confidence"],
        message: "CUPPED_HAND_CONFIDENCE_EXCEEDS_SPREAD_CAP",
      });
    }
  });

export const secondaryHandMetricsSchema = z
  .object({
    palm: palmMetricSchema.optional(),
    fist: fistMetricSchema.optional(),
    thumb: thumbMetricSchema.optional(),
    cuppedHand: cuppedHandMetricSchema.optional(),
  })
  .strict();

export const handMetricsSchema = z
  .object({
    dominantHand: dominantHandSchema,
    palm: palmMetricSchema,
    fist: fistMetricSchema,
    thumb: thumbMetricSchema,
    cuppedHand: cuppedHandMetricSchema,
    secondaryHandMetrics: secondaryHandMetricsSchema.optional(),
    consistencyWarning: consistencyWarningSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const cap = Math.min(data.palm.confidence, data.cuppedHand.spreadConfidence);
    if (data.cuppedHand.confidence > cap + 1e-9) {
      ctx.addIssue({
        code: "custom",
        path: ["cuppedHand", "confidence"],
        message: "CUPPED_HAND_CONFIDENCE_EXCEEDS_PALM_CAP",
      });
    }
  });

export const biasLifecycleStateSchema = z.enum([
  "inactive",
  "collecting",
  "active",
  "paused_fingerprint_mismatch",
  "frozen_drift",
  "disabled",
]);

export const scaleSampleUnitSchema = z.enum(["palm", "fist", "thumb"]);

export const scaleSamplePrepStateSchema = z.enum([
  "raw",
  "cooked",
  "level",
  "heaped",
]);

export const handScaleBiasBucketSchema = z
  .object({
    biasFactor: z
      .number()
      .finite()
      .min(BIAS_FACTOR_BOUNDS.min)
      .max(BIAS_FACTOR_BOUNDS.max),
    sampleCount: z.number().int().nonnegative(),
    acceptedCount: z.number().int().nonnegative(),
    rejectedOutlierCount: z.number().int().nonnegative(),
    emaResidual: z.number().finite().min(-1).max(1),
    lastUpdatedAt: isoTimestamp.nullable(),
    boundCalibrationFingerprint: hexChecksum.nullable(),
    boundDefinitionVersion: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .nullable(),
    lifecycleState: biasLifecycleStateSchema,
    freezeReviewRequired: z.boolean(),
    lastOutlierCode: z.number().int().nonnegative(),
    lastUnit: scaleSampleUnitSchema.nullable(),
    lastPrepState: scaleSamplePrepStateSchema.nullable(),
  })
  .strict();

export const scaleBiasStateSchema = z
  .object({
    minSamplesRequired: z.number().int().min(1).max(20),
    activeHandSide: z.enum(["dominant", "secondary"]),
    dominant: handScaleBiasBucketSchema.optional(),
    secondary: handScaleBiasBucketSchema.optional(),
  })
  .strict();

export const optionalCorrectionsSchema = z
  .object({
    biasFactor: z
      .number()
      .finite()
      .min(BIAS_FACTOR_BOUNDS.min)
      .max(BIAS_FACTOR_BOUNDS.max),
    enabled: z.boolean(),
    boundCalibrationFingerprint: hexChecksum.nullable(),
    boundDefinitionVersion: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .nullable(),
    disabledReason: biasDisabledReasonSchema,
    updatedAt: isoTimestamp.nullable(),
    scaleBias: scaleBiasStateSchema.optional(),
  })
  .strict();

export const blockChecksumsSchema = z
  .object({
    screen: hexChecksum,
    metrics: hexChecksum,
    corrections: hexChecksum,
  })
  .strict();

export const errorRingEntrySchema = z
  .object({
    seq: z.number().int().nonnegative(),
    code: z.number().int().nonnegative(),
    tsMs: z.number().int().nonnegative(),
  })
  .strict();

export const auditTrailEntrySchema = z
  .object({
    seq: z.number().int().nonnegative(),
    code: z.number().int().positive(),
    value: z.number().finite(),
    tsMs: z.number().int().nonnegative(),
  })
  .strict();

export const handCalibrationSessionSchema = z
  .object({
    schemaVersion: z.number().int().positive(),
    definitionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    calibrationId: opaqueId,
    importedFromId: opaqueId.optional(),
    profileLabel: profileLabelSchema,
    state: stateSchema,
    screenCalibration: screenCalibrationSchema,
    handMetrics: handMetricsSchema,
    optionalCorrections: optionalCorrectionsSchema,
    blockChecksums: blockChecksumsSchema,
    storageErrorCode: storageErrorCodeSchema,
    errorRing: z
      .array(errorRingEntrySchema)
      .max(HISTORY_LIMITS.maxErrorRingEntries),
    auditTrail: z
      .array(auditTrailEntrySchema)
      .max(HISTORY_LIMITS.maxAuditTrailEntries),
    recoveredBlocks: z.array(calibrationBlockKeySchema).max(3).optional(),
    updatedAt: isoTimestamp,
  })
  .strict();

export const uncertaintyBudgetSchema = z
  .object({
    totalRatio: finiteNonNegative,
    calibrationComponent: finiteNonNegative,
    driftComponent: finiteNonNegative,
    ageComponent: finiteNonNegative,
    methodComponent: finiteNonNegative,
    spreadComponent: finiteNonNegative,
    biasComponent: finiteNonNegative,
  })
  .strict();

export const servingMappingInputSchema = z
  .object({
    mappingVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    schemaVersion: z.number().int().positive(),
    definitionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    calibrationId: opaqueId,
    importedFromId: opaqueId.optional(),
    calibrationFingerprint: hexChecksum,
    disclaimerTier: z.enum([
      "standard",
      "reduced_confidence",
      "recheck_required",
      "derived_range_only",
    ]),
    calibrationAgeStatus: z.enum(["fresh", "aging", "stale", "expired"]),
    uncertaintyBudget: uncertaintyBudgetSchema,
    effectiveConfidence: unitInterval,
    effectiveBiasFactor: z
      .number()
      .finite()
      .min(BIAS_FACTOR_BOUNDS.min)
      .max(BIAS_FACTOR_BOUNDS.max),
    biasApplied: z.boolean(),
    driftStatus: z.enum(["ok", "warning", "locked"]),
    dimensionsMm: z
      .object({
        palmWidthMm: finitePositive,
        palmLengthMm: finitePositive,
        palmAreaMm2: finitePositive,
        fistWidthMm: finitePositive,
        fistLengthMm: finitePositive,
        fistAreaMm2: finitePositive,
        thumbWidthMm: finitePositive,
        thumbLengthMm: finitePositive,
        thumbAreaMm2: finitePositive,
      })
      .strict(),
    derivedRangesMm: z
      .object({
        cuppedHand: z
          .object({
            lowerMm: finitePositive,
            medianMm: finitePositive,
            upperMm: finitePositive,
            softDependency: z.literal("palm"),
            basisNotes: z.array(cuppedHandBasisNoteSchema).min(1),
            confidence: unitInterval,
          })
          .strict(),
      })
      .strict(),
    resolutionSources: z
      .object({
        palm: resolutionPrioritySourceSchema,
        fist: resolutionPrioritySourceSchema,
        thumb: resolutionPrioritySourceSchema,
        cuppedHand: resolutionPrioritySourceSchema,
      })
      .strict(),
    catalogMapping: z
      .object({
        mappingVersion: z.string().regex(/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$/),
        eligible: z.boolean(),
        defaultUnit: handMetricKeySchema.nullable(),
        exclusionReason: z
          .enum([
            "liquid_beverage",
            "packaged_fixed_value",
            "spice_or_micro_sweetener",
            "powder_or_supplement",
            "heterogeneous_composite",
            "missing_classification",
          ])
          .nullable(),
        shadowModeOnly: z.literal(true),
        disclaimerTier: z.enum([
          "standard",
          "reduced_confidence",
          "recheck_required",
          "derived_range_only",
        ]),
      })
      .strict()
      .optional(),
  })
  .strict();
