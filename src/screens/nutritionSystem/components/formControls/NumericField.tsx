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

function resolveFieldAppearance(params: {
  error?: string;
  hasInvalidDraft: boolean;
  compact: boolean;
}) {
  const { error, hasInvalidDraft, compact } = params;
  const hasError = Boolean(error) || hasInvalidDraft;
  return {
    borderClass: hasError
      ? "border-red-500 dark:border-red-400"
      : "border-gray-300 dark:border-zinc-700",
    containerClass: compact ? "flex-1 gap-1" : "gap-1",
    inputClass: compact ? "py-2 text-center" : "py-2.5",
  };
}

function resolveFieldInputConfig(params: {
  colorScheme: string | undefined;
  decimal: boolean;
  ltrValue: boolean;
  accessibilityLabel?: string;
  label?: string;
  placeholder?: string;
}) {
  const { colorScheme, decimal, ltrValue, accessibilityLabel, label, placeholder } = params;
  return {
    ariaLabel: accessibilityLabel ?? label ?? placeholder,
    placeholderTextColor: colorScheme === "dark" ? "#71717A" : "#9CA3AF",
    keyboardType: decimal ? ("decimal-pad" as const) : ("numeric" as const),
    style: ltrValue
      ? ({ writingDirection: "ltr", fontVariant: ["tabular-nums"] } as const)
      : undefined,
  };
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

  const { borderClass, containerClass, inputClass } = resolveFieldAppearance({
    error,
    hasInvalidDraft,
    compact,
  });
  const inputConfig = resolveFieldInputConfig({
    colorScheme,
    decimal,
    ltrValue,
    accessibilityLabel,
    label,
    placeholder,
  });

  return (
    <View className={containerClass}>
      {label ? (
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {label}
        </Text>
      ) : null}
      <RNTextInput
        testID={testID}
        accessibilityLabel={inputConfig.ariaLabel}
        value={field.displayedValue}
        onFocus={field.handleFocus}
        onBlur={handleBlur}
        onSubmitEditing={field.handleSubmit}
        onChangeText={handleChange}
        placeholder={placeholder}
        placeholderTextColor={inputConfig.placeholderTextColor}
        keyboardType={inputConfig.keyboardType}
        style={inputConfig.style}
        className={`rounded-xl border bg-white px-3 text-sm text-gray-900 dark:bg-zinc-800 dark:text-white ${borderClass} ${inputClass}`}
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
