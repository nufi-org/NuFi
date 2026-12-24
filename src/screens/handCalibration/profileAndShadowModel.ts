import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
  CalibrationAgeStatus,
  DominantHand,
  HandCalibrationSession,
  HandMetricKey,
  StorageBackendTier,
} from "@/src/types/handCalibration";
import {
  CATALOG_HAND_MAPPING_VERSION,
  SHADOW_MODE_PROMOTION_CONFIG,
  buildShadowModeReport,
  buildThreeLineHumanSummary,
  evaluateSoftExpiry,
  exportProfilePiiStrippedJson,
  importProfileFromJson,
  profileLabelSchema,
  requiresDoubleConfirmForDeleteOrReplace,
  verifyBlockChecksums,
} from "@/src/utils/handCalibration";
import {
  clampNumber,
  computeShadowStyleMetrics,
  type CalibrationShadowRegion,
} from "./calibrationFrame";

export interface ProfileAndShadowPanelProps {
  session: HandCalibrationSession;
  baselineSession: HandCalibrationSession;
  storageTier: StorageBackendTier;
  onUpdateLabel: (nextLabel: string) => void;
  onChangeDominantHand: (nextHand: DominantHand) => void;
  onToggleSecondaryHand: (add: boolean) => void;
  onToggleManualLock: (metric: HandMetricKey) => void;
  onAdjustBiasFactor: (nextBias: number, enabled: boolean) => void;
  onResetProfile: () => void;
  onImportProfile: (imported: HandCalibrationSession) => void;
  onDeleteProfile: () => void;
}

export const PROFILE_METRIC_KEYS: readonly HandMetricKey[] = [
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
];

const AGE_STATUS_KEY_MAP: Record<CalibrationAgeStatus, string> = {
  fresh: "softExpiryFresh",
  aging: "softExpiryAging",
  stale: "softExpiryStale",
  expired: "softExpiryExpired",
};

export interface ShadowCardSurfaceStyle {
  readonly shadowColor: string;
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly shadowOffset: { readonly width: number; readonly height: number };
  readonly elevation: number;
}

export const deriveProfileShadowStyle = (options: {
  isDark?: boolean;
  needsRecalibration?: boolean;
  confidence?: number;
  elevationPreset?: "subtle" | "elevated" | "alert";
}): ShadowCardSurfaceStyle => {
  const region: CalibrationShadowRegion = computeShadowStyleMetrics(options);
  return {
    shadowColor: options.isDark ? "#000000" : "#0f172a",
    shadowOpacity: region.shadowOpacity,
    shadowRadius: region.shadowBlurRadius,
    shadowOffset: {
      width: region.shadowOffsetX,
      height: region.shadowOffsetY,
    },
    elevation: region.elevation,
  };
};

export const sanitizeBiasAdjustment = (
  currentBias: number,
  delta: number,
): number => {
  const safeBase = clampNumber(currentBias, 0.8, 1.2, 1.0);
  const safeDelta = Number.isFinite(delta) ? delta : 0;
  return clampNumber(Math.round((safeBase + safeDelta) * 100) / 100, 0.8, 1.2, 1.0);
};

export const useProfileAndShadowController = (
  props: ProfileAndShadowPanelProps,
) => {
  const { session, baselineSession, storageTier } = props;
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const [labelDraftState, setLabelDraftState] = useState({
    source: session.profileLabel,
    value: session.profileLabel,
    error: false,
  });
  const labelDraft =
    labelDraftState.source === session.profileLabel
      ? labelDraftState.value
      : session.profileLabel;
  const labelError =
    labelDraftState.source === session.profileLabel
      ? labelDraftState.error
      : false;

  const [pendingDominantHand, setPendingDominantHand] =
    useState<DominantHand | null>(null);
  const [outOfRangeArm, setOutOfRangeArm] = useState<"idle" | "armed" | "active">(
    "idle",
  );
  const [resetArmed, setResetArmed] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [exportedJson, setExportedJson] = useState("");
  const [importDraft, setImportDraft] = useState("");
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const nowIso = session.updatedAt;
  const softExpiry = useMemo(
    () => evaluateSoftExpiry(session, nowIso),
    [session, nowIso],
  );
  const checksums = useMemo(() => verifyBlockChecksums(session), [session]);
  const shadowReport = useMemo(
    () => buildShadowModeReport(baselineSession, session, nowIso),
    [baselineSession, session, nowIso],
  );
  const summaryLines = useMemo(
    () =>
      buildThreeLineHumanSummary(session, nowIso, {
        line1: (p) =>
          t("handCalibration.exportImport.summaryLine1", {
            label: p.label,
            method: t(`handCalibration.methods.${p.method}`),
            deg: p.deg,
            state: t(`handCalibration.states.${p.state}`),
          }),
        line2: (p) => t("handCalibration.exportImport.summaryLine2", p),
        line3: (p) =>
          t("handCalibration.exportImport.summaryLine3", {
            confidencePct: p.confidencePct,
            ageStatus: t(`handCalibration.shadowMode.ageStatuses.${p.ageStatus}`),
            bias: p.bias,
          }),
      }),
    [session, nowIso, t],
  );

  const needsRecalibration =
    session.state === "needs_recheck" ||
    session.state === "partial_recovery" ||
    softExpiry.softExpired;

  const needsDoubleConfirmDelete = requiresDoubleConfirmForDeleteOrReplace(
    session,
    session.calibrationId,
  );

  const softExpiryMessageKey =
    AGE_STATUS_KEY_MAP[softExpiry.ageStatus] ?? "softExpiryExpired";

  const statusShadowStyle = useMemo(
    () =>
      deriveProfileShadowStyle({
        isDark,
        needsRecalibration,
        confidence: session.screenCalibration.confidence,
        elevationPreset: needsRecalibration ? "alert" : "subtle",
      }),
    [isDark, needsRecalibration, session.screenCalibration.confidence],
  );

  const isPromotionBlocked =
    SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked ||
    !SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified ||
    !shadowReport.bucketShiftGate.passed ||
    session.errorRing.length > 0 ||
    session.screenCalibration.driftRatio >=
      session.screenCalibration.maxDriftLockRatio;

  const updateLabelDraft = (nextText: string) => {
    setLabelDraftState({
      source: session.profileLabel,
      value: nextText,
      error: false,
    });
  };

  const handleApplyLabel = () => {
    const parsed = profileLabelSchema.safeParse(labelDraft);
    if (!parsed.success) {
      setLabelDraftState({
        source: session.profileLabel,
        value: labelDraft,
        error: true,
      });
      return;
    }
    setLabelDraftState({
      source: session.profileLabel,
      value: parsed.data,
      error: false,
    });
    props.onUpdateLabel(parsed.data);
  };

  const handleImport = () => {
    const result = importProfileFromJson(importDraft, {
      newCalibrationId: `cal_imp_${Date.now().toString(36)}`,
      profileLabel: labelDraft || session.profileLabel,
      nowIso: new Date().toISOString(),
    });
    if (!result.ok || !result.session) {
      setImportFeedback(
        t("handCalibration.exportImport.importFailed", {
          code: result.errorCode ?? "INVALID_JSON",
        }),
      );
      return;
    }
    props.onImportProfile(result.session);
    setImportFeedback(
      t("handCalibration.exportImport.importSuccess", {
        fromId: result.session.importedFromId ?? "",
      }),
    );
    setImportDraft("");
  };

  const handleDeletePress = () => {
    if (needsDoubleConfirmDelete && !deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setDeleteArmed(false);
    props.onDeleteProfile();
    setImportFeedback(t("handCalibration.exportImport.deleteDone"));
  };

  const handleResetPress = () => {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setResetArmed(false);
    props.onResetProfile();
  };

  const stepBias = (delta: number) => {
    props.onAdjustBiasFactor(
      sanitizeBiasAdjustment(session.optionalCorrections.biasFactor, delta),
      true,
    );
  };

  return {
    isDark,
    session,
    storageTier,
    statusShadowStyle,
    labelDraft,
    labelError,
    updateLabelDraft,
    handleApplyLabel,
    pendingDominantHand,
    setPendingDominantHand,
    outOfRangeArm,
    cycleOutOfRangeArm: () =>
      setOutOfRangeArm((prev) =>
        prev === "idle" ? "armed" : prev === "armed" ? "active" : "idle",
      ),
    resetArmed,
    handleResetPress,
    deleteArmed,
    handleDeletePress,
    exportedJson,
    exportSessionJson: () => setExportedJson(exportProfilePiiStrippedJson(session)),
    importDraft,
    setImportDraft,
    importFeedback,
    handleImport,
    needsRecalibration,
    softExpiryMessageKey,
    checksumsOk:
      checksums.screen && checksums.metrics && checksums.corrections,
    shadowReport,
    summaryLines,
    isPromotionBlocked,
    catalogVersion: CATALOG_HAND_MAPPING_VERSION,
    stepBias,
    resetBiasNeutral: () => props.onAdjustBiasFactor(1.0, false),
    onChangeDominantHand: props.onChangeDominantHand,
    onToggleSecondaryHand: props.onToggleSecondaryHand,
    onToggleManualLock: props.onToggleManualLock,
  };
};

export type ProfileAndShadowController = ReturnType<
  typeof useProfileAndShadowController
>;
