import { Pressable, Text } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import { useModeTokens } from "@/src/modes/useModeTokens";

export type ActionButtonVariant =
  | "primary"
  | "danger"
  | "dangerOutline"
  | "neutral"
  | "successOutline"
  | "disabled";

const PALETTE_BY_VARIANT: Record<ActionButtonVariant, string> = {
  primary: "bg-emerald-600 active:bg-emerald-700",
  danger: "bg-red-600 active:bg-red-700",
  dangerOutline:
    "border border-red-300 bg-red-50 active:bg-red-100 dark:border-red-800 dark:bg-red-950/40",
  successOutline:
    "border border-emerald-300 bg-emerald-50 active:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40",
  disabled:
    "border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800",
  neutral:
    "border border-zinc-300 bg-zinc-50 active:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800",
};

const TEXT_COLOR_BY_VARIANT: Record<ActionButtonVariant, string> = {
  primary: "text-white",
  danger: "text-white",
  dangerOutline: "text-red-700 dark:text-red-200",
  successOutline: "text-emerald-800 dark:text-emerald-200",
  disabled: "text-zinc-400 dark:text-zinc-500",
  neutral: "text-zinc-800 dark:text-zinc-100",
};

interface ActionButtonProps {
  label: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  variant?: ActionButtonVariant;
  compact?: boolean;
}

export function ActionButton({
  label,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  disabled = false,
  testID,
  variant = "neutral",
  compact = false,
}: ActionButtonProps) {
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const palette = PALETTE_BY_VARIANT[variant];
  const textColor = TEXT_COLOR_BY_VARIANT[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={{
        minHeight: Math.max(
          compact ? 44 : 0,
          tokens.surfaces.modal.minTargetSize,
          responsiveSize(compact ? 38 : 46, {
            min: compact ? 36 : 44,
            max: compact ? 46 : 58,
          }),
        ),
        minWidth: Math.max(44, tokens.targetSize),
        paddingHorizontal: responsiveSize(compact ? 10 : 14, {
          min: 8,
          max: 18,
        }),
      }}
      className={`items-center justify-center self-start rounded-xl ${palette} ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <Text
        className={`font-semibold ${compact ? "text-xs" : "text-sm"} ${textColor}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
