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
function checkAspectRatio(screen: HandCalibrationSession["screenCalibration"]): DiagnosticCheckItem {
  return {
    code: "aspect_ratio",
    status: screen.aspectRatioCheck.passed ? "pass" : "warn",
    valueLabel: `${(screen.aspectRatioCheck.deltaRatio * 100).toFixed(1)}%`,
  };
}

function resolveDriftStatusLabel(driftStatus: ReturnType<typeof evaluateDriftStatus>): DiagnosticStatus {
  if (driftStatus === "ok") return "pass";
  if (driftStatus === "warning") return "warn";
  return "fail";
}

function resolveDecayStatusLabel(ageStatus: string): DiagnosticStatus {
  if (ageStatus === "fresh") return "pass";
  if (ageStatus === "aging" || ageStatus === "stale") return "warn";
  return "fail";
}

function resolveAllChecksumsValid(checksums: ReturnType<typeof verifyBlockChecksums>): boolean {
  return checksums.screen && checksums.metrics && checksums.corrections;
}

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
  const allChecksumsValid = resolveAllChecksumsValid(verifyBlockChecksums(session));
  const decay = computeConfidenceDecay(screen.confidence, screen.verifiedAt, nowIso);
  const cuppedCap = Math.min(handMetrics.palm.confidence, handMetrics.cuppedHand.spreadConfidence);
  return [
    checkAspectRatio(screen),
    {
      code: "drift_ratio",
      status: resolveDriftStatusLabel(driftStatus),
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
      status: resolveDecayStatusLabel(decay.calibrationAgeStatus),
      valueLabel: `${Math.round(decay.effectiveConfidence * 100)}%`,
    },
    {
      code: "cupped_hand_cap",
      status: handMetrics.cuppedHand.confidence <= cuppedCap + 1e-6 ? "pass" : "fail",
      valueLabel: `${Math.round(handMetrics.cuppedHand.confidence * 100)}%`,
    },
  ];
};