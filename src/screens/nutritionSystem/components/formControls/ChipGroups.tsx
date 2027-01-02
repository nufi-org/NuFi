import { memo } from "react";
import { Pressable, Text, View } from "react-native";

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

const ChipButton = memo(function ChipButton({
  label,
  selected,
  variant,
  onPress,
}: {
  label: string;
  selected: boolean;
  variant: "single" | "multi";
  onPress: () => void;
}) {
  const containerClass =
    variant === "single"
      ? selected
        ? "rounded-xl border border-emerald-600 bg-emerald-600 px-3 py-2 dark:border-lime-500 dark:bg-lime-500"
        : "rounded-xl border border-gray-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800"
      : selected
        ? "rounded-lg border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 dark:border-lime-400 dark:bg-emerald-950/50"
        : "rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800";

  const textClass =
    variant === "single"
      ? selected
        ? "text-xs font-semibold text-white dark:text-black"
        : "text-xs font-semibold text-gray-800 dark:text-gray-200"
      : selected
        ? "text-xs font-medium text-emerald-800 dark:text-lime-300"
        : "text-xs font-medium text-gray-700 dark:text-gray-300";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={
        variant === "single" ? { selected } : { checked: selected }
      }
      onPress={onPress}
      className={containerClass}
    >
      <Text className={textClass}>{label}</Text>
    </Pressable>
  );
});

export interface OptionChipsProps<T extends string> {
  label?: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
}

const OptionChipsInner = <T extends string>({
  label,
  options,
  value,
  onChange,
}: OptionChipsProps<T>) => (
  <View className="gap-1.5">
    {label ? (
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </Text>
    ) : null}
    <View className="flex-row flex-wrap gap-2">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <ChipButton
            key={opt.value}
            label={opt.label}
            selected={selected}
            variant="single"
            onPress={() => {
              if (!selected) onChange(opt.value);
            }}
          />
        );
      })}
    </View>
  </View>
);

export const OptionChips = memo(OptionChipsInner) as typeof OptionChipsInner;

export interface MultiSelectChipsProps {
  label: string;
  options: ChipOption<string>[];
  selectedValues: string[];
  onToggle: (value: string) => void;
}

export const MultiSelectChips = memo(function MultiSelectChips({
  label,
  options,
  selectedValues,
  onToggle,
}: MultiSelectChipsProps) {
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-1.5">
        {options.map((opt) => (
          <ChipButton
            key={opt.value}
            label={opt.label}
            selected={
              Array.isArray(selectedValues) &&
              selectedValues.includes(opt.value)
            }
            variant="multi"
            onPress={() => onToggle(opt.value)}
          />
        ))}
      </View>
    </View>
  );
});
