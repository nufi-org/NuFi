import type {
  CalibrationAgeStatus,
  ConsistencyWarning,
  HandCalibrationSession,
  HandMetricKey,
} from "@/src/types/handCalibration";
import { ANTHROPOMETRIC_BOUNDS_MM } from "./constants";
import { computeBlockChecksums, verifyBlockChecksums } from "./checksums";
import {
  computeConfidenceDecay,
  evaluateConsistencyWarning,
} from "./metrics";
import { handCalibrationSessionSchema, profileLabelSchema } from "./schemas";
import {
  importAsProfile,
  type ImportAsProfileOptions,
} from "./stateMachine";

export interface PiiStrippedExportPayload {
  exportVersion: 1;
  schemaVersion: number;
  definitionVersion: string;
  calibrationId: string;
  importedFromId?: string;
  state: HandCalibrationSession["state"];
  screenCalibration: HandCalibrationSession["screenCalibration"];
  handMetrics: HandCalibrationSession["handMetrics"];
  optionalCorrections: HandCalibrationSession["optionalCorrections"];
  blockChecksums: HandCalibrationSession["blockChecksums"];
  auditTrail: HandCalibrationSession["auditTrail"];
  updatedAt: string;
}

const containsPii = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  const digits = value.split("").filter((character) => /[0-9]/.test(character)).length;
  return (at > 0 && dot > at + 1 && dot < value.length - 1) || digits >= 8;
};

const sanitizeExportLabel = (label: string): string => {
  const parsed = profileLabelSchema.safeParse(label);
  if (!parsed.success) return "Exported Profile";
  if (containsPii(parsed.data)) {
    return "Exported Profile";
  }
  return parsed.data;
};

/**
 * Produces a strictly PII-stripped JSON export string.
 * Omits profileLabel, email/phone patterns, images, raw touch logs, and device IDs.
 */
export const exportProfilePiiStrippedJson = (
  session: HandCalibrationSession,
): string => {
  const checksums = computeBlockChecksums({
    screenCalibration: session.screenCalibration,
    handMetrics: session.handMetrics,
    optionalCorrections: session.optionalCorrections,
  });
  const payload: PiiStrippedExportPayload = {
    exportVersion: 1,
    schemaVersion: session.schemaVersion,
    definitionVersion: session.definitionVersion,
    calibrationId: session.calibrationId,
    ...(session.importedFromId
      ? { importedFromId: session.importedFromId }
      : {}),
    state: session.state,
    screenCalibration: session.screenCalibration,
    handMetrics: session.handMetrics,
    optionalCorrections: session.optionalCorrections,
    blockChecksums: checksums,
    auditTrail: session.auditTrail.slice(-5),
    updatedAt: session.updatedAt,
  };
  return JSON.stringify(payload, null, 2);
};

export interface ImportJsonResult {
  ok: boolean;
  session?: HandCalibrationSession;
  errorCode?:
    | "INVALID_JSON"
    | "SCHEMA_MISMATCH"
    | "CHECKSUM_MISMATCH"
    | "TEMPORARY_CARD_FORBIDDEN";
}

/**
 * Parses a PII-stripped export JSON payload, validates schema & block checksums,
 * rejects `non_standard_card` multi-profile reference imports, and imports via
 * `importAsProfile` with a new `calibrationId` and explicit `importedFromId`.
 */
const isRecordObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null) return false;
  if (typeof value !== "object") return false;
  return !Array.isArray(value);
};

const parseJsonRecord = (rawJson: string): Record<string, unknown> | null => {
  try {
    const parsedJson: unknown = JSON.parse(rawJson);
    return isRecordObject(parsedJson) ? parsedJson : null;
  } catch {
    return null;
  }
};

const buildImportCandidate = (options: {
  record: Record<string, unknown>;
  safeLabel: string;
}) => {
  const { record, safeLabel } = options;
  const base = {
    schemaVersion: record.schemaVersion,
    definitionVersion: record.definitionVersion,
    calibrationId: record.calibrationId,
    profileLabel: safeLabel,
    state: record.state,
    screenCalibration: record.screenCalibration,
    handMetrics: record.handMetrics,
    optionalCorrections: record.optionalCorrections,
    blockChecksums: record.blockChecksums,
    storageErrorCode: "NONE",
    errorRing: [],
    auditTrail: Array.isArray(record.auditTrail) ? record.auditTrail.slice(-5) : [],
    updatedAt: record.updatedAt,
  };
  if (record.importedFromId === undefined) return base;
  return { ...base, importedFromId: record.importedFromId };
};

const hasValidBlockChecksums = (
  session: HandCalibrationSession,
): boolean => {
  const checks = verifyBlockChecksums(session);
  if (!checks.screen) return false;
  if (!checks.metrics) return false;
  return checks.corrections;
};

export const importProfileFromJson = (
  rawJson: string,
  options: ImportAsProfileOptions,
): ImportJsonResult => {
  const record = parseJsonRecord(rawJson);
  if (!record) {
    return { ok: false, errorCode: "INVALID_JSON" };
  }

  const safeLabel = sanitizeExportLabel(options.profileLabel);
  // Reconstruct candidate strictly without allowing arbitrary unknown keys
  const candidate = buildImportCandidate({ record, safeLabel });

  const validated = handCalibrationSessionSchema.safeParse(candidate);
  if (!validated.success) {
    return { ok: false, errorCode: "SCHEMA_MISMATCH" };
  }

  if (validated.data.screenCalibration.method === "non_standard_card") {
    return { ok: false, errorCode: "TEMPORARY_CARD_FORBIDDEN" };
  }

  if (!hasValidBlockChecksums(validated.data)) {
    return { ok: false, errorCode: "CHECKSUM_MISMATCH" };
  }

  const imported = importAsProfile(validated.data, {
    ...options,
    profileLabel: safeLabel,
  });

  return { ok: true, session: imported };
};

/**
 * Exact 3-line human summary structure (localized via formatter passed from UI).
 */
export const buildThreeLineHumanSummary = (
  session: HandCalibrationSession,
  nowIso: string,
  formatters: {
    line1: (params: {
      label: string;
      method: string;
      deg: number;
      state: string;
    }) => string;
    line2: (params: {
      palmW: string;
      palmL: string;
      fistW: string;
      thumbL: string;
      cupMed: string;
    }) => string;
    line3: (params: {
      confidencePct: number;
      ageStatus: CalibrationAgeStatus;
      bias: string;
    }) => string;
  },
): [string, string, string] => {
  const decay = computeConfidenceDecay(
    session.screenCalibration.confidence,
    session.screenCalibration.verifiedAt,
    nowIso,
  );
  const { handMetrics, optionalCorrections } = session;

  return [
    formatters.line1({
      label: session.profileLabel,
      method: session.screenCalibration.method,
      deg: session.screenCalibration.orientationDeg,
      state: session.state,
    }),
    formatters.line2({
      palmW: handMetrics.palm.widthMm.toFixed(1),
      palmL: handMetrics.palm.lengthMm.toFixed(1),
      fistW: handMetrics.fist.widthMm.toFixed(1),
      thumbL: handMetrics.thumb.lengthMm.toFixed(1),
      cupMed: handMetrics.cuppedHand.medianMm.toFixed(1),
    }),
    formatters.line3({
      confidencePct: Math.round(decay.effectiveConfidence * 100),
      ageStatus: decay.calibrationAgeStatus,
      bias: optionalCorrections.enabled
        ? optionalCorrections.biasFactor.toFixed(2)
        : "1.00",
    }),
  ];
};

/**
 * Hard rule: double confirmation on delete/replace is required ONLY if the
 * target profile is currently active OR carrying an enabled `biasFactor`.
 */
export const requiresDoubleConfirmForDeleteOrReplace = (
  target: Pick<HandCalibrationSession, "calibrationId" | "optionalCorrections">,
  activeCalibrationId: string,
): boolean =>
  target.calibrationId === activeCalibrationId ||
  target.optionalCorrections.enabled;

interface MetricBoundRange {
  min: number;
  max: number;
}

interface MetricAnthropometricBounds {
  width?: MetricBoundRange;
  length?: MetricBoundRange;
}

const METRIC_ANTHROPOMETRIC_BOUNDS: Partial<
  Record<HandMetricKey, MetricAnthropometricBounds>
> = {
  palm: {
    width: ANTHROPOMETRIC_BOUNDS_MM.palmWidth,
    length: ANTHROPOMETRIC_BOUNDS_MM.palmLength,
  },
  fist: {
    width: ANTHROPOMETRIC_BOUNDS_MM.fistWidth,
    length: ANTHROPOMETRIC_BOUNDS_MM.fistLength,
  },
  thumb: { length: ANTHROPOMETRIC_BOUNDS_MM.thumbLength },
};

const isOutsideBoundRange = (options: {
  value: number;
  range?: MetricBoundRange;
}): boolean => {
  const { value, range } = options;
  if (!range) return false;
  if (value < range.min) return true;
  return value > range.max;
};

export const isMetricOutOfAnthropometricRange = (
  metric: HandMetricKey,
  widthMm: number,
  lengthMm: number,
): boolean => {
  const bounds = METRIC_ANTHROPOMETRIC_BOUNDS[metric];
  if (!bounds) return false;
  if (isOutsideBoundRange({ value: widthMm, range: bounds.width })) {
    return true;
  }
  return isOutsideBoundRange({ value: lengthMm, range: bounds.length });
};

export interface SoftExpiryStatus {
  ageStatus: CalibrationAgeStatus;
  softExpired: boolean;
  needsRecalibrationPrompt: boolean;
  effectiveConfidence: number;
}

/**
 * Soft Expiry never destroys user data: it flags aging/stale/expired calibrations
 * with a non-destructive prompt to re-verify.
 */
export const evaluateSoftExpiry = (
  session: HandCalibrationSession,
  nowIso: string,
): SoftExpiryStatus => {
  const decay = computeConfidenceDecay(
    session.screenCalibration.confidence,
    session.screenCalibration.verifiedAt,
    nowIso,
  );
  const softExpired =
    decay.calibrationAgeStatus === "stale" ||
    decay.calibrationAgeStatus === "expired";
  return {
    ageStatus: decay.calibrationAgeStatus,
    softExpired,
    needsRecalibrationPrompt:
      softExpired || session.state === "partial_recovery" || session.state === "needs_recheck",
    effectiveConfidence: decay.effectiveConfidence,
  };
};

/**
 * Extended consistency check adding Batch 3 `manual_override` and `stale_unit`
 * flags on top of Batch 1 dominant/secondary & anatomical ratio checks.
 */
const ALL_HAND_METRICS: HandMetricKey[] = [
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
];

const buildStaleUnitWarning = (options: {
  severity: ConsistencyWarning["severity"];
  deltaRatio: number;
}): ConsistencyWarning => ({
  code: "stale_unit",
  severity: options.severity,
  deltaRatio: options.deltaRatio,
  affectedMetrics: ALL_HAND_METRICS,
});

const collectManualLockedMetrics = (
  handMetrics: HandCalibrationSession["handMetrics"],
): HandMetricKey[] =>
  ALL_HAND_METRICS.filter((metricKey) => {
    const metric = handMetrics[metricKey];
    return metric.manualLockOnMetric;
  });

const resolveSoftExpirySeverity = (
  ageStatus: CalibrationAgeStatus,
): ConsistencyWarning["severity"] =>
  ageStatus === "expired" ? "warning" : "info";

export const evaluateExtendedConsistencyWarning = (
  session: HandCalibrationSession,
  nowIso: string,
  options: { unitScaleChanged?: boolean } = {},
): ConsistencyWarning | undefined => {
  if (options.unitScaleChanged) {
    return buildStaleUnitWarning({ severity: "warning", deltaRatio: 0 });
  }

  const base = evaluateConsistencyWarning(session.handMetrics);
  if (base) return base;

  const manualLocked = collectManualLockedMetrics(session.handMetrics);
  if (manualLocked.length > 0) {
    return {
      code: "manual_override",
      severity: "info",
      deltaRatio: 0,
      affectedMetrics: manualLocked,
    };
  }

  const softExpiry = evaluateSoftExpiry(session, nowIso);
  if (!softExpiry.softExpired) return undefined;
  return buildStaleUnitWarning({
    severity: resolveSoftExpirySeverity(softExpiry.ageStatus),
    deltaRatio: Math.round((1 - softExpiry.effectiveConfidence) * 1000) / 1000,
  });
};
