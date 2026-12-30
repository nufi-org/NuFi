import Button from "@/src/components/Button";
import { DisclosureSection } from "@/src/components/shared/DisclosureSection";
import { Text, View } from "react-native";
import {
  NUTRITION_CAPTURE_QUALITY_WARNING,
  type NutritionLabErrorDiagnostic,
} from "@/src/utils/nutritionLabel/errors";
import {
  QUALITY_TRANSLATION_KEYS,
  resolveFailureBodyKey,
  resolveFailureMessageKey,
  type LabTranslate,
  type NutritionLabScanFailure,
} from "./labHelpers";

export const NutritionLabelLabRecoveryPanel = ({
  failure,
  hasRecord,
  isRunning,
  isBackingOff,
  canRetry,
  exportLocation,
  t,
  onRetry,
  onManualEntry,
  onExportReplay,
  onBack,
}: {
  failure: NutritionLabScanFailure;
  hasRecord: boolean;
  isRunning: boolean;
  isBackingOff: boolean;
  canRetry: boolean;
  exportLocation?: string;
  t: LabTranslate;
  onRetry: () => void;
  onManualEntry: () => void;
  onExportReplay: () => void;
  onBack: () => void;
}) => {
  const { diagnostic } = failure;
  const titleKey = resolveFailureMessageKey(diagnostic);
  const bodyKey = resolveFailureBodyKey(diagnostic);
  const issues = diagnostic.qualityIssues ?? [];
  const retryDisabled =
    isRunning || isBackingOff || !canRetry || !failure.retryable;
  const retryLabel = isBackingOff
    ? t("nutritionLabelLab.recovery.retryingLater")
    : canRetry
      ? t("nutritionLabelLab.recovery.retry")
      : t("nutritionLabelLab.recovery.retryLimitReached");
  const manualLabel = hasRecord
    ? t("nutritionLabelLab.recovery.continueEditing")
    : t("nutritionLabelLab.recovery.manualEntry");
  return (
    <View
      testID="nutrition-label-recovery-panel"
      accessibilityRole="alert"
      className="mb-4 gap-3 rounded-2xl border border-amber-400 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40"
    >
      <Text
        testID="nutrition-label-recovery-category"
        className="text-base font-bold text-amber-900 dark:text-amber-200"
      >
        {t(titleKey, { category: diagnostic.category })}
      </Text>
      <Text className="text-sm leading-5 text-amber-900 dark:text-amber-200">
        {t(bodyKey)}
      </Text>
      {issues.length > 0 ? (
        <Text
          testID="nutrition-label-recovery-quality-issues"
          className="text-sm text-amber-800 dark:text-amber-300"
        >
          {t("nutritionLabelLab.recovery.qualityIssues", {
            issues: issues
              .map((issue) => t(QUALITY_TRANSLATION_KEYS[issue]))
              .join(", "),
          })}
        </Text>
      ) : null}
      <View className="gap-2">
        <Button
          label={retryLabel}
          disabled={retryDisabled}
          onPress={onRetry}
        />
        <Button label={manualLabel} onPress={onManualEntry} />
        <Button label={t("General.BACK")} onPress={onBack} />
      </View>
      <DisclosureSection
        title={t("General.DETAILS_DIAGNOSTICS")}
        testID="nutrition-label-recovery-details"
      >
        <Text
          testID="nutrition-label-recovery-diagnostic"
          className="text-xs text-amber-800 dark:text-amber-300"
        >
          {t("nutritionLabelLab.recovery.diagnostic", {
            stage: diagnostic.stage,
            code: diagnostic.code,
          })}
        </Text>
        <Button
          label={t("nutritionLabelLab.recovery.exportReplay")}
          onPress={onExportReplay}
        />
        {exportLocation ? (
          <Text className="text-xs text-amber-800 dark:text-amber-300">
            {t("nutritionLabelLab.recovery.exportLocation", {
              location: exportLocation,
            })}
          </Text>
        ) : null}
      </DisclosureSection>
    </View>
  );
};

export type RecoveryPanelDiagnostic = NutritionLabErrorDiagnostic;
export const isCaptureQualityFailure = (
  failure: NutritionLabScanFailure,
): boolean => failure.category === NUTRITION_CAPTURE_QUALITY_WARNING;
