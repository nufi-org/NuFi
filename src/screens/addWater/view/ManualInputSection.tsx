import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type { AutoSwapInfo, HysteresisBoundaryState } from "../waterLoggingLogic";
import type { WaterValidationError } from "../useWaterLoggingDraft";
import { AutoSwapChip } from "./AutoSwapChip";
import { ManualAmountInput } from "./ManualAmountInput";

const resolveBoundaryTextKey = (
  boundaryState: HysteresisBoundaryState,
): string => {
  if (boundaryState === "near_promote") {
    return "home.addWater.autoSwap.nearPromote";
  }
  return "home.addWater.autoSwap.nearDemote";
};

function ValidationMessage({
  validationError,
}: {
  validationError: WaterValidationError;
}) {
  const { t } = useTranslation();
  if (!validationError) return null;
  return (
    <Text
      testID="add-water-validation-error"
      accessibilityRole="alert"
      className="mt-1.5 text-center text-xs font-semibold text-red-600 dark:text-red-400"
    >
      {validationError === "invalid"
        ? t("home.addWater.warnings.invalidNumber")
        : t("home.addWater.warnings.nonPositive")}
    </Text>
  );
}

export function ManualInputSection({
  isDark,
  validationError,
  isOverflowActive,
  manualInputText,
  onChangeText,
  unitLabel,
  autoSwap,
  autoSwapReasonText,
  heroLabel,
  previousVesselLabel,
  onRevertAutoSwap,
  boundaryState,
}: {
  isDark: boolean;
  validationError: WaterValidationError;
  isOverflowActive: boolean;
  manualInputText: string;
  onChangeText: (text: string) => void;
  unitLabel: string;
  autoSwap: AutoSwapInfo | null;
  autoSwapReasonText: string;
  heroLabel: string;
  previousVesselLabel: string;
  onRevertAutoSwap: () => void;
  boundaryState: HysteresisBoundaryState;
}) {
  const { t } = useTranslation();
  const showBoundary =
    boundaryState === "near_promote" || boundaryState === "near_demote";
  return (
    <View className="mt-3 items-center">
      <ManualAmountInput
        isDark={isDark}
        validationError={validationError}
        isOverflowActive={isOverflowActive}
        manualInputText={manualInputText}
        unitLabel={unitLabel}
        onChangeText={onChangeText}
      />
      <ValidationMessage validationError={validationError} />
      {autoSwap && !isOverflowActive ? (
        <AutoSwapChip
          isDark={isDark}
          autoSwapReasonText={autoSwapReasonText}
          heroLabel={heroLabel}
          previousVesselLabel={previousVesselLabel}
          onRevert={onRevertAutoSwap}
        />
      ) : null}
      {showBoundary ? (
        <Text
          testID="add-water-boundary-hint"
          className="mt-1.5 text-center text-[11px] font-medium text-sky-700 dark:text-sky-300"
        >
          {t(resolveBoundaryTextKey(boundaryState))}
        </Text>
      ) : null}
    </View>
  );
}
