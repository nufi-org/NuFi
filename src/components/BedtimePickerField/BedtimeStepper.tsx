import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { BedtimeStepButton } from "./BedtimeStepButton";
import { BedtimeTimeInput } from "./BedtimeTimeInput";

interface BedtimeStepperProps {
  testIDPrefix: string;
  displayedHHMM: string;
  draftText: string;
  isEditing: boolean;
  stepperSize: number;
  isDark: boolean;
  onStepMinutes: (deltaMinutes: number) => void;
  onFocus: () => void;
  onBlur: () => void;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
}

export const BedtimeStepper = ({
  testIDPrefix,
  displayedHHMM,
  draftText,
  isEditing,
  stepperSize,
  isDark,
  onStepMinutes,
  onFocus,
  onBlur,
  onChangeText,
  onSubmit,
}: BedtimeStepperProps) => {
  const { t } = useTranslation();
  return (
    <View className="w-full flex-row items-center gap-2">
      <BedtimeStepButton
        testID={`${testIDPrefix}-minus-30`}
        accessibilityLabel={t("nutritionSystem.bedtime.minus30")}
        label={t("nutritionSystem.bedtime.minus30Short")}
        size={stepperSize}
        onPress={() => onStepMinutes(-30)}
      />
      <BedtimeTimeInput
        testID={`${testIDPrefix}-input`}
        isEditing={isEditing}
        displayedHHMM={displayedHHMM}
        draftText={draftText}
        isDark={isDark}
        stepperSize={stepperSize}
        onFocus={onFocus}
        onBlur={onBlur}
        onChangeText={onChangeText}
        onSubmit={onSubmit}
      />
      <BedtimeStepButton
        testID={`${testIDPrefix}-plus-30`}
        accessibilityLabel={t("nutritionSystem.bedtime.plus30")}
        label={t("nutritionSystem.bedtime.plus30Short")}
        size={stepperSize}
        onPress={() => onStepMinutes(30)}
      />
    </View>
  );
};
