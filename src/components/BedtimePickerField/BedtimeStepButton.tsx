import { Pressable, Text } from "react-native";

interface BedtimeStepButtonProps {
  testID: string;
  accessibilityLabel: string;
  label: string;
  size: number;
  onPress: () => void;
}

export const BedtimeStepButton = ({
  testID,
  accessibilityLabel,
  label,
  size,
  onPress,
}: BedtimeStepButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    onPress={onPress}
    style={{ minWidth: size, height: size }}
    className="shrink-0 flex-row items-center justify-center rounded-xl border border-gray-300 bg-gray-50 px-2.5 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
  >
    <Text
      style={{ fontVariant: ["tabular-nums"] }}
      className="text-xs font-extrabold text-gray-800 dark:text-gray-100"
    >
      {label}
    </Text>
  </Pressable>
);
