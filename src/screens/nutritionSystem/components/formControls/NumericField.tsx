import { memo, useCallback, useState } from "react";
import { Text, TextInput as RNTextInput, View } from "react-native";
import { useColorScheme } from "nativewind";
import {
  formatFiniteNumber,
  normalizeNumericInput,
  parseClampedNumber,
  useBufferedField,
} from "./inputLifecycle";

export interface NumericFieldProps {
  label?: string;
  value: number | null | undefined;
  onChangeNumber: (next: number | null) => void;
  decimal?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  compact?: boolean;
  debounceMs?: number;
  error?: string;
  testID?: string;
  accessibilityLabel?: string;
  ltrValue?: boolean;
}

export const NumericField = memo(function NumericField({
  label,
  value,
  onChangeNumber,
  decimal = true,
  placeholder,
  min,
  max,
  compact = false,
  debounceMs = 160,
  error,
  testID,
  accessibilityLabel,
  ltrValue = true,
}: NumericFieldProps) {
  const { colorScheme } = useColorScheme();
  const formattedValue = formatFiniteNumber(value);
  const [hasInvalidDraft, setHasInvalidDraft] = useState(false);

  const field = useBufferedField<number | null>({
    externalText: formattedValue,
    onCommit: onChangeNumber,
    debounceMs,
  });

  const handleChange = useCallback(
    (raw: string) => {
      const normalized = normalizeNumericInput(raw);
      field.setDraftText(normalized);
      const parsed = parseClampedNumber(normalized, { decimal, min, max });
      if (parsed.kind === "invalid") {
        setHasInvalidDraft(true);
        return;
      }
      setHasInvalidDraft(false);
      field.scheduleCommit(parsed.value);
    },
    [decimal, field, max, min],
  );

  const handleBlur = useCallback(() => {
    setHasInvalidDraft(false);
    field.handleBlur();
  }, [field]);

  const borderClass =
    error || hasInvalidDraft
      ? "border-red-500 dark:border-red-400"
      : "border-gray-300 dark:border-zinc-700";

  return (
    <View className={compact ? "flex-1 gap-1" : "gap-1"}>
      {label ? (
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {label}
        </Text>
      ) : null}
      <RNTextInput
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label ?? placeholder}
        value={field.displayedValue}
        onFocus={field.handleFocus}
        onBlur={handleBlur}
        onSubmitEditing={field.handleSubmit}
        onChangeText={handleChange}
        placeholder={placeholder}
        placeholderTextColor={colorScheme === "dark" ? "#71717A" : "#9CA3AF"}
        keyboardType={decimal ? "decimal-pad" : "numeric"}
        style={
          ltrValue
            ? { writingDirection: "ltr", fontVariant: ["tabular-nums"] }
            : undefined
        }
        className={`rounded-xl border bg-white px-3 text-sm text-gray-900 dark:bg-zinc-800 dark:text-white ${borderClass} ${
          compact ? "py-2 text-center" : "py-2.5"
        }`}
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
