import { type ConsumedAtPresetId } from "@/src/utils/consumedAt";
import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { ConsumedAtPickerModal } from "./ConsumedAtPickerModal";
import { useConsumedAtChipState } from "./useConsumedAtChipState";

export interface ConsumedAtChipProps {
  /** Optional controlled value (when editing an existing record). Defaults to EntryTimestampContext. */
  value?: Date;
  /** Optional controlled change handler (pair with value). */
  onChange?: (nextDate: Date, preset: ConsumedAtPresetId) => void;
  /** Visual density variant for tight modal bars vs form rows. */
  variant?: "compact" | "form";
  /** Disable interaction while submitting. */
  disabled?: boolean;
  testID?: string;
}

function resolveChipPalette(isHighlightedOverride: boolean, isDark: boolean) {
  if (isHighlightedOverride) {
    return {
      chipTextColor: isDark ? "#A7F3D0" : "#065F46",
      chipBorderClass:
        "border-emerald-500/70 bg-emerald-50 dark:border-emerald-500/60 dark:bg-emerald-950/50",
      iconColor: isDark ? "#34D399" : "#059669",
    };
  }
  return {
    chipTextColor: isDark ? "#E2E8F0" : "#334155",
    chipBorderClass:
      "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900",
    iconColor: isDark ? "#CBD5E1" : "#475569",
  };
}

export const ConsumedAtChip: React.FC<ConsumedAtChipProps> = ({
  value,
  onChange,
  variant = "compact",
  disabled = false,
  testID = "consumed-at-chip",
}) => {
  const vm = useConsumedAtChipState({ value, onChange, variant, disabled });
  const {
    t,
    isDark,
    isRTL,
    isHighlightedOverride,
    chipLabel,
    metrics,
    actions,
  } = vm;

  const { chipTextColor, chipBorderClass, iconColor } = resolveChipPalette(
    isHighlightedOverride,
    isDark,
  );

  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${t("consumedAt.changeA11y")}: ${chipLabel}`}
        disabled={disabled}
        onPress={actions.openPicker}
        style={{
          minHeight: metrics.chipMinHeight,
          direction: isRTL ? "rtl" : "ltr",
        }}
        className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1 active:opacity-80 ${
          variant === "form"
            ? "w-full justify-between rounded-xl px-3.5"
            : "shrink-0"
        } ${chipBorderClass} ${disabled ? "opacity-50" : ""}`}
      >
        <View className="flex-row items-center gap-1.5">
          <Ionicons
            name="time-outline"
            size={metrics.iconSize}
            color={iconColor}
          />
          {variant === "form" ? (
            <Text
              style={{ fontSize: metrics.chipFontSize }}
              className="font-medium text-slate-600 dark:text-slate-300"
            >
              {t("consumedAt.chipLabel")}
            </Text>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          style={{
            fontSize: metrics.chipFontSize,
            color: chipTextColor,
            fontVariant: ["tabular-nums"],
          }}
          className="font-semibold"
        >
          {chipLabel}
        </Text>
      </Pressable>

      <ConsumedAtPickerModal vm={vm} />
    </>
  );
};

export default ConsumedAtChip;
