import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { verifyBlockChecksums } from "./checksums";
import {
  computeConfidenceDecay,
  evaluateDriftStatus,
} from "./metrics";

export type DiagnosticCheckCode =
  | "aspect_ratio"
  | "drift_ratio"
  | "browser_zoom_isolation"
  | "pivot_lock_rotation"
  | "block_checksums"
  | "storage_adapter"
  | "confidence_decay"
  | "cupped_hand_cap";

export type DiagnosticStatus = "pass" | "warn" | "fail";

export interface DiagnosticCheckItem {
  code: DiagnosticCheckCode;
  status: DiagnosticStatus;
  valueLabel: string;
}

/**
 * One-tap pure self-diagnostics runner. Emits machine-readable codes and
 * compact numeric value labels only (no prose strings, no PII).
 */
export const runCalibrationSelfDiagnostics = (
  session: HandCalibrationSession,
  nowIso: string,
): DiagnosticCheckItem[] => {
  const { screenCalibration: screen, handMetrics } = session;
  const driftStatus = evaluateDriftStatus(
    screen.driftRatio,
    screen.maxDriftWarningRatio,
    screen.maxDriftLockRatio,
  );
  const checksums = verifyBlockChecksums(session);
  const allChecksumsValid =
    checksums.screen && checksums.metrics && checksums.corrections;
  const decay = computeConfidenceDecay(
    screen.confidence,
    screen.verifiedAt,
    nowIso,
  );
  const cuppedCap = Math.min(
    handMetrics.palm.confidence,
    handMetrics.cuppedHand.spreadConfidence,
  );

  return [
    {
      code: "aspect_ratio",
      status: screen.aspectRatioCheck.passed ? "pass" : "warn",
      valueLabel: `${(screen.aspectRatioCheck.deltaRatio * 100).toFixed(1)}%`,
    },
    {
      code: "drift_ratio",
      status:
        driftStatus === "ok"
          ? "pass"
          : driftStatus === "warning"
            ? "warn"
            : "fail",
      valueLabel: `${(screen.driftRatio * 100).toFixed(1)}%`,
    },
    {
      code: "browser_zoom_isolation",
      status: Math.abs(screen.browserZoom - 1) <= 0.01 ? "pass" : "warn",
      valueLabel: `${screen.browserZoom.toFixed(2)}× / ${screen.cardScale.toFixed(2)}×`,
    },
    {
      code: "pivot_lock_rotation",
      status: screen.pivotLock ? "pass" : "warn",
      valueLabel: `${screen.orientationDeg}°`,
    },
    {
      code: "block_checksums",
      status: allChecksumsValid ? "pass" : "fail",
      valueLabel: allChecksumsValid ? "3/3" : "ERR",
    },
    {
      code: "storage_adapter",
      status: session.storageErrorCode === "NONE" ? "pass" : "warn",
      valueLabel: session.storageErrorCode,
    },
    {
      code: "confidence_decay",
      status:
        decay.calibrationAgeStatus === "fresh"
          ? "pass"
          : decay.calibrationAgeStatus === "aging" ||
              decay.calibrationAgeStatus === "stale"
            ? "warn"
            : "fail",
      valueLabel: `${Math.round(decay.effectiveConfidence * 100)}%`,
    },
    {
      code: "cupped_hand_cap",
      status: handMetrics.cuppedHand.confidence <= cuppedCap + 1e-6 ? "pass" : "fail",
      valueLabel: `${Math.round(handMetrics.cuppedHand.confidence * 100)}%`,
    },
  ];
};
