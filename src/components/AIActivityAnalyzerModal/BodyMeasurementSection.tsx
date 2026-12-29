import { Text, TextInput, View } from "react-native";
import { translateText } from "@/src/i18n";
import type { AnalyzerGender } from "./activityAnalyzerMath";

const MeasurementInput = ({
  label,
  placeholder,
  value,
  onChangeText,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
}) => (
  <View className="flex-1">
    <Text className="mb-1 text-[10px] text-gray-500 dark:text-gray-400">
      {translateText(label)}
    </Text>
    <TextInput
      className="rounded-lg border border-gray-300 bg-white p-2 text-xs dark:border-gray-700 dark:bg-gray-900 dark:text-white"
      placeholder={placeholder}
      placeholderTextColor="#9ca3af"
      keyboardType="numeric"
      value={value}
      onChangeText={onChangeText}
    />
  </View>
);

export const BodyMeasurementSection = ({
  gender,
  waist,
  neck,
  hip,
  onChangeWaist,
  onChangeNeck,
  onChangeHip,
}: {
  gender: AnalyzerGender;
  waist: string;
  neck: string;
  hip: string;
  onChangeWaist: (value: string) => void;
  onChangeNeck: (value: string) => void;
  onChangeHip: (value: string) => void;
}) => (
  <View className="gap-1.5 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/40">
    <Text className="text-xs font-semibold dark:text-gray-200">
      {translateText(
        "2. Body Fat Precision (Optional: Circumference in cm) ",
      )}
    </Text>
    <View className="mt-1 flex-row gap-2">
      <MeasurementInput
        label="Waist (الخصر)"
        placeholder="e.g. 80"
        value={waist}
        onChangeText={onChangeWaist}
      />
      <MeasurementInput
        label="Neck (الرقبة)"
        placeholder="e.g. 38"
        value={neck}
        onChangeText={onChangeNeck}
      />
      {gender === "female" && (
        <MeasurementInput
          label="Hip (الأوراك)"
          placeholder="e.g. 95"
          value={hip}
          onChangeText={onChangeHip}
        />
      )}
    </View>
  </View>
);
