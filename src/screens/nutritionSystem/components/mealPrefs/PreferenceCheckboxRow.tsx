import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

interface PreferenceCheckboxProps {
  testID: string;
  checked: boolean;
  question: string;
  hint: string;
  statusText: string;
  checkboxSize: number;
  isDark: boolean;
  onPress: () => void;
}

export const PreferenceCheckboxRow = ({
  testID,
  checked,
  question,
  hint,
  statusText,
  checkboxSize,
  isDark,
  onPress,
}: PreferenceCheckboxProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    accessibilityLabel={question}
    onPress={onPress}
    className={`flex-row items-start gap-3 rounded-xl border p-3 active:opacity-85 ${
      checked
        ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700/70 dark:bg-emerald-950/35"
        : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
    }`}
  >
    <View
      style={{ width: checkboxSize, height: checkboxSize }}
      className={`mt-0.5 items-center justify-center rounded-lg border ${
        checked
          ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
          : "border-gray-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
      }`}
    >
      {checked ? (
        <Ionicons
          name="checkmark"
          size={16}
          color={isDark ? "#000000" : "#FFFFFF"}
        />
      ) : null}
    </View>

    <View className="flex-1 gap-0.5">
      <Text className="text-xs font-bold text-gray-900 dark:text-white">
        {question}
      </Text>
      <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
        {hint}
      </Text>
      <Text
        className={`mt-0.5 text-[11px] font-semibold ${
          checked
            ? "text-emerald-700 dark:text-lime-400"
            : "text-gray-500 dark:text-gray-400"
        }`}
      >
        {statusText}
      </Text>
    </View>
  </Pressable>
);
