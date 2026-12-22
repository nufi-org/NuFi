import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import type {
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

const METRIC_KEYS: readonly HandMetricKey[] = [
  "palm",
  "fist",
  "thumb",
  "cuppedHand",
];

export const ProfileAndShadowPanel: React.FC<ProfileAndShadowPanelProps> = ({
  session,
  baselineSession,
  storageTier,
  onUpdateLabel,
  onChangeDominantHand,
  onToggleSecondaryHand,
  onToggleManualLock,
  onAdjustBiasFactor,
  onResetProfile,
  onImportProfile,
  onDeleteProfile,
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const [labelDraft, setLabelDraft] = useState(session.profileLabel);
  const [prevProfileLabel, setPrevProfileLabel] = useState(session.profileLabel);
  const [labelError, setLabelError] = useState(false);
  if (session.profileLabel !== prevProfileLabel) {
    setPrevProfileLabel(session.profileLabel);
    setLabelDraft(session.profileLabel);
    setLabelError(false);
  }

  // Two-step confirmations
  const [pendingDominantHand, setPendingDominantHand] =
    useState<DominantHand | null>(null);
  const [outOfRangeArm, setOutOfRangeArm] = useState<"idle" | "armed" | "active">("idle");
  const [resetArmed, setResetArmed] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  // Export / Import state
  const [exportedJson, setExportedJson] = useState<string>("");
  const [importDraft, setImportDraft] = useState<string>("");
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
    softExpiry.ageStatus === "fresh"
      ? "softExpiryFresh"
      : softExpiry.ageStatus === "aging"
        ? "softExpiryAging"
        : softExpiry.ageStatus === "stale"
          ? "softExpiryStale"
          : "softExpiryExpired";

  const handleApplyLabel = () => {
    const parsed = profileLabelSchema.safeParse(labelDraft);
    if (!parsed.success) {
      setLabelError(true);
      return;
    }
    setLabelError(false);
    onUpdateLabel(parsed.data);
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
    onImportProfile(result.session);
    setImportFeedback(
      t("handCalibration.exportImport.importSuccess", {
        fromId: result.session.importedFromId ?? "",
      }),
    );
    setImportDraft("");
  };

  const corr = session.optionalCorrections;

  return (
    <View className="gap-5">
      {/* Status & Soft Expiry Banner (Saved vs Needs Recalibration) */}
      <View
        className={`gap-2 rounded-2xl border p-4 ${
          needsRecalibration
            ? "border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/30"
            : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/30"
        }`}
      >
        <View className="flex-row items-center gap-2">
          <Ionicons
            name={
              needsRecalibration
                ? "alert-circle-outline"
                : "checkmark-circle-outline"
            }
            size={18}
            color={
              needsRecalibration
                ? isDark
                  ? "#fbbf24"
                  : "#b45309"
                : isDark
                  ? "#34d399"
                  : "#059669"
            }
          />
          <Text
            className={`text-sm font-semibold ${
              needsRecalibration
                ? "text-amber-800 dark:text-amber-300"
                : "text-emerald-800 dark:text-emerald-300"
            }`}
          >
            {t(
              needsRecalibration
                ? "handCalibration.profile.needsRecalibrationStatus"
                : "handCalibration.profile.savedStatus",
            )}
          </Text>
        </View>
        <Text className="text-xs text-neutral-700 dark:text-neutral-300">
          {t(`handCalibration.profile.${softExpiryMessageKey}`)}
        </Text>
        {session.state === "partial_recovery" &&
        session.recoveredBlocks &&
        session.recoveredBlocks.length > 0 ? (
          <Text className="text-xs font-medium text-amber-800 dark:text-amber-300">
            {t("handCalibration.storage.partialRecoveryBanner", {
              blocks: session.recoveredBlocks.join(", "),
            })}
          </Text>
        ) : null}
      </View>

      {/* Free profile labeling */}
      <View className="gap-2">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.profile.labelTitle")}
        </Text>
        <View className="flex-row gap-2">
          <TextInput
            value={labelDraft}
            onChangeText={(txt) => {
              setLabelDraft(txt);
              setLabelError(false);
            }}
            placeholder={t("handCalibration.profile.labelPlaceholder")}
            placeholderTextColor={isDark ? "#737373" : "#a3a3a3"}
            className="min-h-[44px] flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
          <Pressable
            accessibilityRole="button"
            onPress={handleApplyLabel}
            className="min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4"
          >
            <Text className="text-xs font-semibold text-white">
              {t("handCalibration.profile.applyLabel")}
            </Text>
          </Pressable>
        </View>
        {labelError ? (
          <Text className="text-xs text-red-600 dark:text-red-400">
            {t("handCalibration.profile.labelRejectedPii")}
          </Text>
        ) : null}
      </View>

      {/* Dominant hand with confirmation + optional secondary hand */}
      <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.profile.dominantHandTitle")}
        </Text>
        <View className="flex-row gap-2">
          {(["left", "right"] as const).map((hand) => {
            const active = session.handMetrics.dominantHand === hand;
            return (
              <Pressable
                key={hand}
                accessibilityRole="button"
                onPress={() => {
                  if (!active) setPendingDominantHand(hand);
                }}
                className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
                  active
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 dark:border-neutral-700"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    active
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {t(
                    hand === "left"
                      ? "handCalibration.profile.handLeft"
                      : "handCalibration.profile.handRight",
                  )}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {pendingDominantHand ? (
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onChangeDominantHand(pendingDominantHand);
                setPendingDominantHand(null);
              }}
              className="min-h-[44px] flex-1 items-center justify-center rounded-xl bg-amber-600 px-3"
            >
              <Text className="text-xs font-semibold text-white">
                {t("handCalibration.profile.confirmDominantChange", {
                  hand: t(
                    pendingDominantHand === "left"
                      ? "handCalibration.profile.handLeft"
                      : "handCalibration.profile.handRight",
                  ),
                })}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPendingDominantHand(null)}
              className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
            >
              <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {t("handCalibration.profile.cancelAction")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Optional secondary hand */}
        <View className="mt-1 flex-row items-center justify-between gap-2">
          <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
            {t("handCalibration.profile.secondaryTitle")}
          </Text>
          {session.handMetrics.secondaryHandMetrics?.palm ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onToggleSecondaryHand(false)}
              className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-3 dark:border-neutral-700"
            >
              <Text className="text-xs text-neutral-700 dark:text-neutral-300">
                {t("handCalibration.profile.secondaryRemove")}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => onToggleSecondaryHand(true)}
              className="min-h-[44px] items-center justify-center rounded-xl border border-emerald-600 px-3"
            >
              <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t("handCalibration.profile.secondaryAddCopy")}
              </Text>
            </Pressable>
          )}
        </View>
        {session.handMetrics.secondaryHandMetrics?.palm ? (
          <Text
            className="text-xs text-neutral-600 dark:text-neutral-400"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.profile.secondaryPalmWidth", {
              val: session.handMetrics.secondaryHandMetrics.palm.widthMm.toFixed(1),
            })}
          </Text>
        ) : null}
      </View>

      {/* Per-metric manualLockOnMetric */}
      <View className="gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.profile.manualLockTitle")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {METRIC_KEYS.map((key) => {
            const locked = session.handMetrics[key].manualLockOnMetric;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                onPress={() => onToggleManualLock(key)}
                className={`min-h-[44px] min-w-[46%] flex-1 items-center justify-center rounded-xl border px-3 ${
                  locked
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-neutral-300 dark:border-neutral-700"
                }`}
              >
                <Text className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  {t(`handCalibration.measurement.steps.${key}`)}
                </Text>
                <Text
                  className={`text-[11px] ${
                    locked
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-neutral-500 dark:text-neutral-400"
                  }`}
                >
                  {t(
                    locked
                      ? "handCalibration.profile.manualLockOn"
                      : "handCalibration.profile.manualLockOff",
                  )}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Optional biasFactor (0.80–1.20) bound to calibrationFingerprint & definitionVersion */}
      <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.bias.title")}
        </Text>
        <Text
          className="text-xs text-neutral-700 dark:text-neutral-300"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.bias.valueReadout", {
            val: corr.biasFactor.toFixed(2),
          })}
        </Text>
        <Text
          className="text-[11px] text-neutral-500 dark:text-neutral-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.bias.boundMeta", {
            fp: session.screenCalibration.calibrationFingerprint.slice(0, 8),
            def: session.definitionVersion,
          })}
        </Text>
        <Text className="text-xs text-neutral-600 dark:text-neutral-400">
          {t(`handCalibration.bias.disabledReasons.${corr.disabledReason}`)}
        </Text>
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => onAdjustBiasFactor(corr.biasFactor - 0.02, true)}
            className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
          >
            <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              {t("handCalibration.bias.minusStep")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onAdjustBiasFactor(1.0, false)}
            className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-3 dark:border-neutral-700"
          >
            <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              {t("handCalibration.bias.resetNeutral")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onAdjustBiasFactor(corr.biasFactor + 0.02, true)}
            className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
          >
            <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              {t("handCalibration.bias.plusStep")}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Double confirmations: outOfRangeOverride & reset */}
      <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.profile.outOfRangeTitle")}
        </Text>
        <Text className="text-xs text-neutral-600 dark:text-neutral-400">
          {t("handCalibration.profile.outOfRangeHint")}
        </Text>
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setOutOfRangeArm((prev) =>
                prev === "idle" ? "armed" : prev === "armed" ? "active" : "idle",
              )
            }
            className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
              outOfRangeArm === "armed"
                ? "border-amber-600 bg-amber-600"
                : outOfRangeArm === "active"
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                outOfRangeArm === "armed"
                  ? "text-white"
                  : outOfRangeArm === "active"
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-neutral-800 dark:text-neutral-200"
              }`}
            >
              {t(
                outOfRangeArm === "idle"
                  ? "handCalibration.profile.outOfRangeArm"
                  : outOfRangeArm === "armed"
                    ? "handCalibration.profile.outOfRangeConfirm"
                    : "handCalibration.profile.outOfRangeActive",
              )}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!resetArmed) {
                setResetArmed(true);
                return;
              }
              setResetArmed(false);
              onResetProfile();
            }}
            className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
              resetArmed
                ? "border-red-600 bg-red-600"
                : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                resetArmed ? "text-white" : "text-neutral-800 dark:text-neutral-200"
              }`}
            >
              {t(
                resetArmed
                  ? "handCalibration.profile.resetConfirm"
                  : "handCalibration.profile.resetArm",
              )}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Storage fallback, blockChecksums, and errorRing */}
      <View className="gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.storage.title")}
        </Text>
        <Text className="text-xs text-neutral-700 dark:text-neutral-300">
          {t("handCalibration.storage.activeTierLabel", {
            tier: t(`handCalibration.storage.tiers.${storageTier}`),
          })}
        </Text>
        <Text
          className="text-xs text-neutral-600 dark:text-neutral-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.storage.checksumsLabel")}
          {t("handCalibration.common.separator")}
          {checksums.screen && checksums.metrics && checksums.corrections
            ? t("handCalibration.storage.checksumOk")
            : t("handCalibration.storage.checksumMismatch")}
        </Text>
        <Text className="text-xs text-neutral-600 dark:text-neutral-400">
          {session.errorRing.length > 0
            ? t("handCalibration.storage.errorRingLabel", {
                count: session.errorRing.length,
              })
            : t("handCalibration.storage.errorRingEmpty")}
        </Text>
      </View>

      {/* PII-stripped export + 3-line summary + importAsProfile + double-confirm delete */}
      <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.exportImport.title")}
        </Text>
        <View className="gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/70">
          {summaryLines.map((line, i) => (
            <Text
              key={`sum-${i}`}
              className="text-xs text-neutral-700 dark:text-neutral-300"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {line}
            </Text>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setExportedJson(exportProfilePiiStrippedJson(session))}
          className="min-h-[44px] items-center justify-center rounded-xl border border-emerald-600 px-3"
        >
          <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {t("handCalibration.exportImport.exportButton")}
          </Text>
        </Pressable>
        {exportedJson ? (
          <TextInput
            value={exportedJson}
            editable={false}
            multiline
            className="max-h-28 rounded-xl border border-neutral-200 bg-neutral-50 p-2 font-mono text-[10px] text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
          />
        ) : null}
        <TextInput
          value={importDraft}
          onChangeText={setImportDraft}
          placeholder={t("handCalibration.exportImport.importPlaceholder")}
          placeholderTextColor={isDark ? "#737373" : "#a3a3a3"}
          multiline
          className="min-h-[60px] rounded-xl border border-neutral-300 bg-white p-2.5 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
        />
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={handleImport}
            className="min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-600 px-3"
          >
            <Text className="text-xs font-semibold text-white">
              {t("handCalibration.exportImport.importButton")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (needsDoubleConfirmDelete && !deleteArmed) {
                setDeleteArmed(true);
                return;
              }
              setDeleteArmed(false);
              onDeleteProfile();
              setImportFeedback(t("handCalibration.exportImport.deleteDone"));
            }}
            className={`min-h-[44px] items-center justify-center rounded-xl border px-3 ${
              deleteArmed
                ? "border-red-600 bg-red-600"
                : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                deleteArmed ? "text-white" : "text-neutral-800 dark:text-neutral-200"
              }`}
            >
              {t(
                deleteArmed
                  ? "handCalibration.exportImport.deleteConfirmActive"
                  : "handCalibration.exportImport.deleteButton",
              )}
            </Text>
          </Pressable>
        </View>
        {importFeedback ? (
          <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
            {importFeedback}
          </Text>
        ) : null}
      </View>

      {/* Shadow Mode ServingMappingInput + Bucket Shift Gate (<= 10%) */}
      <View className="gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          {t("handCalibration.shadowMode.title")}
        </Text>
        <Text className="text-xs text-neutral-500 dark:text-neutral-400">
          {t("handCalibration.shadowMode.note")}
        </Text>
        <Text
          className="text-xs text-neutral-700 dark:text-neutral-300"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.shadowMode.mappingMeta", {
            version: shadowReport.mappingInput.mappingVersion,
            tier: t(
              `handCalibration.shadowMode.tiers.${shadowReport.mappingInput.disclaimerTier}`,
            ),
          })}
        </Text>
        <Text
          className="text-xs text-neutral-600 dark:text-neutral-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.shadowMode.uncertaintyMeta", {
            pct: Math.round(
              shadowReport.mappingInput.uncertaintyBudget.totalRatio * 100,
            ),
            age: t(
              `handCalibration.shadowMode.ageStatuses.${shadowReport.mappingInput.calibrationAgeStatus}`,
            ),
          })}
        </Text>
        <Text
          className={`text-xs font-semibold ${
            shadowReport.bucketShiftGate.passed
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-amber-700 dark:text-amber-400"
          }`}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t(
            shadowReport.bucketShiftGate.passed
              ? "handCalibration.shadowMode.bucketGatePass"
              : "handCalibration.shadowMode.bucketGateFail",
            {
              pct: (shadowReport.bucketShiftGate.shiftRatio * 100).toFixed(1),
            },
          )}
        </Text>
        <View className="mt-1 gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/60">
          <Text
            className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("handCalibration.shadowMode.catalog.title", {
              version: CATALOG_HAND_MAPPING_VERSION,
            })}
          </Text>
          <Text className="text-[11px] text-neutral-600 dark:text-neutral-400">
            {t("handCalibration.shadowMode.catalog.exclusionsPolicy")}
          </Text>
          {(() => {
            const isPromotionBlocked =
              SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked ||
              !SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified ||
              !shadowReport.bucketShiftGate.passed ||
              session.errorRing.length > 0 ||
              session.screenCalibration.driftRatio >=
                session.screenCalibration.maxDriftLockRatio;
            return (
              <Text
                className={`text-[11px] font-medium ${
                  isPromotionBlocked
                    ? "text-amber-800 dark:text-amber-300"
                    : "text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {t(
                  isPromotionBlocked
                    ? "handCalibration.shadowMode.catalog.promotionBlocked"
                    : "handCalibration.shadowMode.catalog.promotionApprovedShadow",
                )}
              </Text>
            );
          })()}
        </View>
      </View>
    </View>
  );
};

export default ProfileAndShadowPanel;
