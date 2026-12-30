import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DisclosureSection } from "@/src/components/shared/DisclosureSection";
import { useTranslation } from "react-i18next";
import {
  PROFILE_METRIC_KEYS,
  type ProfileAndShadowController,
} from "./profileAndShadowModel";

const OUT_OF_RANGE_STYLES = {
  idle: {
    box: "border-neutral-300 dark:border-neutral-700",
    text: "text-neutral-800 dark:text-neutral-200",
    key: "handCalibration.profile.outOfRangeArm",
  },
  armed: {
    box: "border-amber-600 bg-amber-600",
    text: "text-white",
    key: "handCalibration.profile.outOfRangeConfirm",
  },
  active: {
    box: "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40",
    text: "text-emerald-700 dark:text-emerald-300",
    key: "handCalibration.profile.outOfRangeActive",
  },
} as const;

const STATUS_BANNER_STYLES = {
  recal: {
    container: "border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/30",
    iconName: "alert-circle-outline",
    darkColor: "#fbbf24",
    lightColor: "#b45309",
    titleClass: "text-amber-800 dark:text-amber-300",
    titleKey: "handCalibration.profile.needsRecalibrationStatus",
  },
  saved: {
    container: "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/30",
    iconName: "checkmark-circle-outline",
    darkColor: "#34d399",
    lightColor: "#059669",
    titleClass: "text-emerald-800 dark:text-emerald-300",
    titleKey: "handCalibration.profile.savedStatus",
  },
} as const;

export const ProfileStatusBanner: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { session, needsRecalibration, isDark, softExpiryMessageKey } = ctrl;
  const spec = needsRecalibration
    ? STATUS_BANNER_STYLES.recal
    : STATUS_BANNER_STYLES.saved;

  return (
    <View
      style={ctrl.statusShadowStyle}
      className={`gap-2 rounded-2xl border p-4 ${spec.container}`}
    >
      <View className="flex-row items-center gap-2">
        <Ionicons
          name={spec.iconName}
          size={18}
          color={isDark ? spec.darkColor : spec.lightColor}
        />
        <Text className={`text-sm font-semibold ${spec.titleClass}`}>
          {t(spec.titleKey)}
        </Text>
      </View>
      <Text className="text-xs text-neutral-700 dark:text-neutral-300">
        {t(`handCalibration.profile.${softExpiryMessageKey}`)}
      </Text>
      {session.state === "partial_recovery" &&
      session.recoveredBlocks &&
      session.recoveredBlocks.length > 0 ? (
        <Text className="text-xs font-medium text-amber-800 dark:text-amber-300">
          {t("handCalibration.storage.partialRecoveryBanner")}
        </Text>
      ) : null}
    </View>
  );
};

const ProfileLabelSection: React.FC<{ ctrl: ProfileAndShadowController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  return (
    <View className="gap-2">
      <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {t("handCalibration.profile.labelTitle")}
      </Text>
      <View className="flex-row gap-2">
        <TextInput
          value={ctrl.labelDraft}
          onChangeText={ctrl.updateLabelDraft}
          placeholder={t("handCalibration.profile.labelPlaceholder")}
          placeholderTextColor={ctrl.isDark ? "#737373" : "#a3a3a3"}
          className="min-h-[44px] flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
        />
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.handleApplyLabel}
          className="min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handCalibration.profile.applyLabel")}
          </Text>
        </Pressable>
      </View>
      {ctrl.labelError ? (
        <Text className="text-xs text-red-600 dark:text-red-400">
          {t("handCalibration.profile.labelRejectedPii")}
        </Text>
      ) : null}
    </View>
  );
};

function resolveHandLabelKey(hand: "left" | "right"): string {
  return hand === "left"
    ? "handCalibration.profile.handLeft"
    : "handCalibration.profile.handRight";
}

function resolveDominantHandClasses(active: boolean) {
  return {
    containerClass: active
      ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
      : "border-neutral-300 dark:border-neutral-700",
    textClass: active
      ? "text-emerald-700 dark:text-emerald-300"
      : "text-neutral-700 dark:text-neutral-300",
  };
}

function resolveSecondaryToggleLabelKey(hasSecondary: boolean): string {
  return hasSecondary
    ? "handCalibration.profile.secondaryRemove"
    : "handCalibration.profile.secondaryAddCopy";
}

const ProfileDominantHandSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { session, pendingDominantHand } = ctrl;
  const secondaryPalm = session.handMetrics.secondaryHandMetrics?.palm;
  const handLabelKey = resolveHandLabelKey;

  return (
    <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {t("handCalibration.profile.dominantHandTitle")}
      </Text>
      <View className="flex-row gap-2">
        {(["left", "right"] as const).map((hand) => {
          const active = session.handMetrics.dominantHand === hand;
          const classes = resolveDominantHandClasses(active);
          const handlePress = () => {
            if (!active) ctrl.setPendingDominantHand(hand);
          };
          return (
            <Pressable
              key={hand}
              accessibilityRole="button"
              onPress={handlePress}
              className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${classes.containerClass}`}
            >
              <Text className={`text-xs font-semibold ${classes.textClass}`}>
                {t(handLabelKey(hand))}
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
              ctrl.onChangeDominantHand(pendingDominantHand);
              ctrl.setPendingDominantHand(null);
            }}
            className="min-h-[44px] flex-1 items-center justify-center rounded-xl bg-amber-600 px-3"
          >
            <Text className="text-xs font-semibold text-white">
              {t("handCalibration.profile.confirmDominantChange", {
                hand: t(handLabelKey(pendingDominantHand)),
              })}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => ctrl.setPendingDominantHand(null)}
            className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
          >
            <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              {t("handCalibration.profile.cancelAction")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View className="mt-1 flex-row items-center justify-between gap-2">
        <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {t("handCalibration.profile.secondaryTitle")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => ctrl.onToggleSecondaryHand(!secondaryPalm)}
          className={`min-h-[44px] items-center justify-center rounded-xl border px-3 ${
            secondaryPalm ? "border-neutral-300 dark:border-neutral-700" : "border-emerald-600"
          }`}
        >
          <Text
            className={`text-xs ${
              secondaryPalm
                ? "text-neutral-700 dark:text-neutral-300"
                : "font-semibold text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {t(resolveSecondaryToggleLabelKey(Boolean(secondaryPalm)))}
          </Text>
        </Pressable>
      </View>
      {secondaryPalm ? (
        <Text
          className="text-xs text-neutral-600 dark:text-neutral-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.profile.secondaryPalmWidth", {
            val: secondaryPalm.widthMm.toFixed(1),
          })}
        </Text>
      ) : null}
    </View>
  );
};

export const ProfileLabelAndHandSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => (
  <>
    <ProfileLabelSection ctrl={ctrl} />
    <ProfileDominantHandSection ctrl={ctrl} />
  </>
);

const ProfileManualLocksSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  return (
    <View className="gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {t("handCalibration.profile.manualLockTitle")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {PROFILE_METRIC_KEYS.map((key) => {
          const locked = ctrl.session.handMetrics[key].manualLockOnMetric;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: locked }}
              onPress={() => ctrl.onToggleManualLock(key)}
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
  );
};

const ProfileBiasSection: React.FC<{ ctrl: ProfileAndShadowController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  const corr = ctrl.session.optionalCorrections;
  return (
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
          fp: ctrl.session.screenCalibration.calibrationFingerprint.slice(0, 8),
          def: ctrl.session.definitionVersion,
        })}
      </Text>
      <Text className="text-xs text-neutral-600 dark:text-neutral-400">
        {t(`handCalibration.bias.disabledReasons.${corr.disabledReason}`)}
      </Text>
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={() => ctrl.stepBias(-0.02)}
          className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
        >
          <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.bias.minusStep")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.resetBiasNeutral}
          className="min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-3 dark:border-neutral-700"
        >
          <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.bias.resetNeutral")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => ctrl.stepBias(0.02)}
          className="min-h-[44px] flex-1 items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
        >
          <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            {t("handCalibration.bias.plusStep")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const ProfileSafetyActionsSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const armStyle = OUT_OF_RANGE_STYLES[ctrl.outOfRangeArm];
  return (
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
          onPress={ctrl.cycleOutOfRangeArm}
          className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${armStyle.box}`}
        >
          <Text className={`text-xs font-semibold ${armStyle.text}`}>
            {t(armStyle.key)}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.handleResetPress}
          className={`min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 ${
            ctrl.resetArmed
              ? "border-red-600 bg-red-600"
              : "border-neutral-300 dark:border-neutral-700"
          }`}
        >
          <Text
            className={`text-xs font-semibold ${
              ctrl.resetArmed
                ? "text-white"
                : "text-neutral-800 dark:text-neutral-200"
            }`}
          >
            {t(
              ctrl.resetArmed
                ? "handCalibration.profile.resetConfirm"
                : "handCalibration.profile.resetArm",
            )}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export const ProfileLocksAndBiasSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => (
  <>
    <ProfileManualLocksSection ctrl={ctrl} />
    <ProfileBiasSection ctrl={ctrl} />
    <ProfileSafetyActionsSection ctrl={ctrl} />
  </>
);

const ProfileStorageSummary: React.FC<{ ctrl: ProfileAndShadowController }> = ({
  ctrl,
}) => {
  const { t } = useTranslation();
  return (
    <View className="gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {t("handCalibration.storage.title")}
      </Text>
      <Text className="text-xs text-neutral-700 dark:text-neutral-300">
        {t("handCalibration.storage.activeTierLabel", {
          tier: t(`handCalibration.storage.tiers.${ctrl.storageTier}`),
        })}
      </Text>
      <Text
        className="text-xs text-neutral-600 dark:text-neutral-400"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {t("handCalibration.storage.checksumsLabel")}
        {t("handCalibration.common.separator")}
        {ctrl.checksumsOk
          ? t("handCalibration.storage.checksumOk")
          : t("handCalibration.storage.checksumMismatch")}
      </Text>
      <Text className="text-xs text-neutral-600 dark:text-neutral-400">
        {ctrl.session.errorRing.length > 0
          ? t("handCalibration.storage.errorRingLabel", {
              count: ctrl.session.errorRing.length,
            })
          : t("handCalibration.storage.errorRingEmpty")}
      </Text>
    </View>
  );
};

const ProfileExportImportBlock: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  return (
    <View className="gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <Text className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {t("handCalibration.exportImport.title")}
      </Text>
      <View className="gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/70">
        {ctrl.summaryLines.map((line, i) => (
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
        onPress={ctrl.exportSessionJson}
        className="min-h-[44px] items-center justify-center rounded-xl border border-emerald-600 px-3"
      >
        <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {t("handCalibration.exportImport.exportButton")}
        </Text>
      </Pressable>
      {ctrl.exportedJson ? (
        <TextInput
          value={ctrl.exportedJson}
          editable={false}
          multiline
          className="max-h-28 rounded-xl border border-neutral-200 bg-neutral-50 p-2 font-mono text-[10px] text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
        />
      ) : null}
      <TextInput
        value={ctrl.importDraft}
        onChangeText={ctrl.setImportDraft}
        placeholder={t("handCalibration.exportImport.importPlaceholder")}
        placeholderTextColor={ctrl.isDark ? "#737373" : "#a3a3a3"}
        multiline
        className="min-h-[60px] rounded-xl border border-neutral-300 bg-white p-2.5 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
      />
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.handleImport}
          className="min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-600 px-3"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handCalibration.exportImport.importButton")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={ctrl.handleDeletePress}
          className={`min-h-[44px] items-center justify-center rounded-xl border px-3 ${
            ctrl.deleteArmed
              ? "border-red-600 bg-red-600"
              : "border-neutral-300 dark:border-neutral-700"
          }`}
        >
          <Text
            className={`text-xs font-semibold ${
              ctrl.deleteArmed
                ? "text-white"
                : "text-neutral-800 dark:text-neutral-200"
            }`}
          >
            {t(
              ctrl.deleteArmed
                ? "handCalibration.exportImport.deleteConfirmActive"
                : "handCalibration.exportImport.deleteButton",
            )}
          </Text>
        </Pressable>
      </View>
      {ctrl.importFeedback ? (
        <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {ctrl.importFeedback}
        </Text>
      ) : null}
    </View>
  );
};

const ProfileShadowModeBlock: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  const { shadowReport } = ctrl;
  return (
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
      <View
        style={ctrl.statusShadowStyle}
        className="mt-1 gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/60"
      >
        <Text
          className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {t("handCalibration.shadowMode.catalog.title", {
            version: ctrl.catalogVersion,
          })}
        </Text>
        <Text className="text-[11px] text-neutral-600 dark:text-neutral-400">
          {t("handCalibration.shadowMode.catalog.exclusionsPolicy")}
        </Text>
        <Text
          className={`text-[11px] font-medium ${
            ctrl.isPromotionBlocked
              ? "text-amber-800 dark:text-amber-300"
              : "text-emerald-700 dark:text-emerald-400"
          }`}
        >
          {t(
            ctrl.isPromotionBlocked
              ? "handCalibration.shadowMode.catalog.promotionBlocked"
              : "handCalibration.shadowMode.catalog.promotionApprovedShadow",
          )}
        </Text>
      </View>
    </View>
  );
};

export const ProfileStorageExportShadowSection: React.FC<{
  ctrl: ProfileAndShadowController;
}> = ({ ctrl }) => {
  const { t } = useTranslation();
  return (
    <>
      <ProfileShadowModeBlock ctrl={ctrl} />
      <DisclosureSection
        title={t("General.DETAILS_DIAGNOSTICS")}
        testID="hand-calibration-profile-details"
      >
        <ProfileStorageSummary ctrl={ctrl} />
        <ProfileExportImportBlock ctrl={ctrl} />
      </DisclosureSection>
    </>
  );
};
