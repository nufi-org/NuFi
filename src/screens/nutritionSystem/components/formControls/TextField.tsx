import { memo, useCallback } from "react";
import { Text, TextInput as RNTextInput, View } from "react-native";
import { useColorScheme } from "nativewind";
import { useBufferedField } from "./inputLifecycle";

export interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  debounceMs?: number;
  commitOnBlurOrSubmit?: boolean;
  error?: string;
  testID?: string;
  accessibilityLabel?: string;
}

export const TextField = memo(function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  debounceMs = 200,
  commitOnBlurOrSubmit = false,
  error,
  testID,
  accessibilityLabel,
}: TextFieldProps) {
  const { colorScheme } = useColorScheme();
  const field = useBufferedField<string>({
    externalText: value,
    onCommit: onChangeText,
    debounceMs,
    commitOnBlurOrSubmit,
  });

  const handleChange = useCallback(
    (next: string) => {
      field.setDraftText(next);
      field.scheduleCommit(next);
    },
    [field],
  );

  const borderClass = error
    ? "border-red-500 dark:border-red-400"
    : "border-gray-300 dark:border-zinc-700";

  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </Text>
      <RNTextInput
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label}
        value={field.displayedValue}
        onFocus={field.handleFocus}
        onBlur={field.handleBlur}
        onSubmitEditing={field.handleSubmit}
        onChangeText={handleChange}
        placeholder={placeholder}
        placeholderTextColor={colorScheme === "dark" ? "#71717A" : "#9CA3AF"}
        multiline={multiline}
        returnKeyType={multiline ? "default" : "done"}
        className={`rounded-xl border bg-white px-3 py-2.5 text-sm text-gray-900 dark:bg-zinc-800 dark:text-white ${borderClass}`}
      />
      {error ? (
        <Text
          accessibilityRole="alert"
          className="text-[11px] font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
});
