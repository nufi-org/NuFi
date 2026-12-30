import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Platform, Text, TextInput, View } from "react-native";

const resolveBorderTone = (invalid: boolean): string => {
  if (invalid) return "border-red-500 dark:border-red-400";
  return "border-slate-200 dark:border-zinc-800";
};

const resolveIconColor = (invalid: boolean, isDark: boolean): string => {
  if (invalid) return isDark ? "#f87171" : "#dc2626";
  return isDark ? "#38bdf8" : "#0284c7";
};

export function ManualAmountInput({
  isDark,
  validationError,
  isOverflowActive,
  manualInputText,
  unitLabel,
  onChangeText,
}: {
  isDark: boolean;
  validationError: "invalid" | "nonPositive" | null;
  isOverflowActive: boolean;
  manualInputText: string;
  unitLabel: string;
  onChangeText: (text: string) => void;
}) {
  const { t } = useTranslation();
  const invalid = Boolean(validationError) || isOverflowActive;
  return (
    <View
      className={`w-full max-w-[260px] flex-row items-center overflow-hidden rounded-2xl border bg-slate-50/90 px-3.5 dark:bg-zinc-900 ${resolveBorderTone(invalid)}`}
    >
      <Ionicons
        name="water-outline"
        size={17}
        color={resolveIconColor(invalid, isDark)}
      />
      <TextInput
        testID="add-water-manual-input"
        accessibilityLabel={t("home.addWater.labels.manualAmount")}
        keyboardType={Platform.OS === "ios" ? "decimal-pad" : "numeric"}
        value={manualInputText}
        onChangeText={onChangeText}
        placeholder={t("home.addWater.labels.manualPlaceholder", {
          unit: unitLabel,
        })}
        placeholderTextColor={isDark ? "#64748b" : "#94a3b8"}
        style={{
          fontVariant: ["tabular-nums"],
          textAlign: "center",
          minWidth: 0,
        }}
        className="h-11 flex-1 px-2 text-base font-extrabold text-slate-900 dark:text-white"
      />
      <Text className="shrink-0 text-sm font-bold text-sky-700 dark:text-sky-300">
        {unitLabel}
      </Text>
    </View>
  );
}
