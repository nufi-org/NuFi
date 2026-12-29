import { TextInput } from "react-native";
import { useTranslation } from "react-i18next";

interface BedtimeTimeInputProps {
  testID: string;
  isEditing: boolean;
  displayedHHMM: string;
  draftText: string;
  isDark: boolean;
  stepperSize: number;
  onFocus: () => void;
  onBlur: () => void;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
}

export const BedtimeTimeInput = ({
  testID,
  isEditing,
  displayedHHMM,
  draftText,
  isDark,
  stepperSize,
  onFocus,
  onBlur,
  onChangeText,
  onSubmit,
}: BedtimeTimeInputProps) => {
  const { t } = useTranslation();
  return (
    <TextInput
      testID={testID}
      value={isEditing ? draftText : displayedHHMM}
      onFocus={onFocus}
      onBlur={onBlur}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmit}
      placeholder={t("nutritionSystem.bedtime.inputPlaceholder")}
      placeholderTextColor={isDark ? "#71717A" : "#9CA3AF"}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      style={{
        fontVariant: ["tabular-nums"],
        height: stepperSize,
        minWidth: 0,
        flexShrink: 1,
      }}
      className="min-w-0 flex-1 shrink rounded-xl border border-indigo-300 bg-indigo-50/50 px-2 text-center text-base font-black text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/35 dark:text-indigo-100"
    />
  );
};
