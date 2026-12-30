import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, Text } from "react-native";

type IoniconName = ComponentProps<typeof Ionicons>["name"];
type IoniconStyle = ComponentProps<typeof Ionicons>["style"];

export interface ToolbarIconButtonProps {
  testID: string;
  accessibilityLabel: string;
  onPress: () => void;
  className: string;
  iconName: IoniconName;
  iconColor: string;
  iconSize?: number;
  iconStyle?: IoniconStyle;
  disabled?: boolean;
}

export const ToolbarIconButton = ({
  testID,
  accessibilityLabel,
  onPress,
  className,
  iconName,
  iconColor,
  iconSize = 15,
  iconStyle,
  disabled,
}: ToolbarIconButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    disabled={disabled}
    onPress={onPress}
    className={className}
  >
    <Ionicons
      name={iconName}
      size={iconSize}
      color={iconColor}
      style={iconStyle}
    />
  </Pressable>
);

export interface ToolbarActionButtonProps {
  testID: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  className: string;
  iconName: IoniconName;
  iconColor: string;
  iconSize?: number;
  textClassName: string;
  label: string;
}

export const ToolbarActionButton = ({
  testID,
  accessibilityLabel,
  onPress,
  disabled,
  className,
  iconName,
  iconColor,
  iconSize = 15,
  textClassName,
  label,
}: ToolbarActionButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    disabled={disabled}
    onPress={onPress}
    className={className}
  >
    <Ionicons name={iconName} size={iconSize} color={iconColor} />
    <Text numberOfLines={1} className={textClassName}>
      {label}
    </Text>
  </Pressable>
);
