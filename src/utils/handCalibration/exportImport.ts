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
export const importProfileFromJson = (
  rawJson: string,
  options: ImportAsProfileOptions,
): ImportJsonResult => {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorCode: "INVALID_JSON" };
  }

  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    return { ok: false, errorCode: "INVALID_JSON" };
  }

  const record = parsedJson as Record<string, unknown>;
  const safeLabel = sanitizeExportLabel(options.profileLabel);

  // Reconstruct candidate strictly without allowing arbitrary unknown keys
  const candidate = {
    schemaVersion: record.schemaVersion,
    definitionVersion: record.definitionVersion,
    calibrationId: record.calibrationId,
    ...(record.importedFromId !== undefined
      ? { importedFromId: record.importedFromId }
      : {}),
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

  const validated = handCalibrationSessionSchema.safeParse(candidate);
  if (!validated.success) {
    return { ok: false, errorCode: "SCHEMA_MISMATCH" };
  }

  if (validated.data.screenCalibration.method === "non_standard_card") {
    return { ok: false, errorCode: "TEMPORARY_CARD_FORBIDDEN" };
  }

  const checks = verifyBlockChecksums(validated.data);
  if (!checks.screen || !checks.metrics || !checks.corrections) {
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

export const isMetricOutOfAnthropometricRange = (
  metric: HandMetricKey,
  widthMm: number,
  lengthMm: number,
): boolean => {
  if (metric === "palm") {
    return (
      widthMm < ANTHROPOMETRIC_BOUNDS_MM.palmWidth.min ||
      widthMm > ANTHROPOMETRIC_BOUNDS_MM.palmWidth.max ||
      lengthMm < ANTHROPOMETRIC_BOUNDS_MM.palmLength.min ||
      lengthMm > ANTHROPOMETRIC_BOUNDS_MM.palmLength.max
    );
  }
  if (metric === "fist") {
    return (
      widthMm < ANTHROPOMETRIC_BOUNDS_MM.fistWidth.min ||
      widthMm > ANTHROPOMETRIC_BOUNDS_MM.fistWidth.max ||
      lengthMm < ANTHROPOMETRIC_BOUNDS_MM.fistLength.min ||
      lengthMm > ANTHROPOMETRIC_BOUNDS_MM.fistLength.max
    );
  }
  if (metric === "thumb") {
    return (
      lengthMm < ANTHROPOMETRIC_BOUNDS_MM.thumbLength.min ||
      lengthMm > ANTHROPOMETRIC_BOUNDS_MM.thumbLength.max
    );
  }
  return false;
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
export const evaluateExtendedConsistencyWarning = (
  session: HandCalibrationSession,
  nowIso: string,
  options: { unitScaleChanged?: boolean } = {},
): ConsistencyWarning | undefined => {
  if (options.unitScaleChanged) {
    return {
      code: "stale_unit",
      severity: "warning",
      deltaRatio: 0,
      affectedMetrics: ["palm", "fist", "thumb", "cuppedHand"],
    };
  }

  const base = evaluateConsistencyWarning(session.handMetrics);
  if (base) return base;

  const { palm, fist, thumb, cuppedHand } = session.handMetrics;
  const manualLocked: HandMetricKey[] = [];
  if (palm.manualLockOnMetric) manualLocked.push("palm");
  if (fist.manualLockOnMetric) manualLocked.push("fist");
  if (thumb.manualLockOnMetric) manualLocked.push("thumb");
  if (cuppedHand.manualLockOnMetric) manualLocked.push("cuppedHand");

  if (manualLocked.length > 0) {
    return {
      code: "manual_override",
      severity: "info",
      deltaRatio: 0,
      affectedMetrics: manualLocked,
    };
  }

  const softExpiry = evaluateSoftExpiry(session, nowIso);
  if (softExpiry.softExpired) {
    return {
      code: "stale_unit",
      severity: softExpiry.ageStatus === "expired" ? "warning" : "info",
      deltaRatio: Math.round((1 - softExpiry.effectiveConfidence) * 1000) / 1000,
      affectedMetrics: ["palm", "fist", "thumb", "cuppedHand"],
    };
  }

  return undefined;
};
