import { memo } from "react";
import { View } from "react-native";
import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";
import { BedtimeHeader } from "./BedtimeHeader";
import { BedtimePresets } from "./BedtimePresets";
import { BedtimeStepper } from "./BedtimeStepper";
import { BedtimeSummary } from "./BedtimeSummary";
import { useBedtimePickerState } from "./useBedtimePickerState";

export { normalizeBedtimeInput } from "./bedtimeModel";

interface BedtimePickerFieldProps {
  title: string;
  subtitle?: string;
  value?: string | null;
  fallbackValue?: string | null;
  resetLabel?: string;
  sourceBadgeText: string;
  hasCustomValue: boolean;
  onChangeBedtime: (next: string | null) => void;
  testIDPrefix?: string;
}

const BedtimePickerField = memo(function BedtimePickerField({
  title,
  subtitle,
  value,
  fallbackValue,
  resetLabel,
  sourceBadgeText,
  hasCustomValue,
  onChangeBedtime,
  testIDPrefix = "bedtime-picker",
}: BedtimePickerFieldProps) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const state = useBedtimePickerState({
    value,
    fallbackValue,
    hasCustomValue,
    onChangeBedtime,
  });
  const stepperSize = responsiveSize(36, { min: 34, max: 42 });

  return (
    <View
      testID={`${testIDPrefix}-card`}
      className="w-full gap-3 overflow-hidden rounded-2xl border border-indigo-200 bg-white p-4 dark:border-indigo-900/60 dark:bg-zinc-900"
    >
      <BedtimeHeader
        title={title}
        subtitle={subtitle}
        hasCustomValue={hasCustomValue}
        sourceBadgeText={sourceBadgeText}
        isDark={isDark}
      />
      <BedtimeStepper
        testIDPrefix={testIDPrefix}
        displayedHHMM={state.displayedHHMM}
        draftText={state.draftText}
        isEditing={state.isEditing}
        stepperSize={stepperSize}
        isDark={isDark}
        onStepMinutes={state.handleStepMinutes}
        onFocus={state.handleFocus}
        onBlur={state.handleBlur}
        onChangeText={state.handleChangeText}
        onSubmit={state.handleSubmit}
      />
      <BedtimePresets
        testIDPrefix={testIDPrefix}
        displayedHHMM={state.displayedHHMM}
        onSelectPreset={state.handlePreset}
      />
      <BedtimeSummary
        testIDPrefix={testIDPrefix}
        resolvedSchedule={state.resolvedSchedule}
        hasCustomValue={hasCustomValue}
        resetLabel={resetLabel}
        onReset={state.handleReset}
      />
    </View>
  );
});

export default BedtimePickerField;
