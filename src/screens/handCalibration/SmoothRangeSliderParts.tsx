import React from "react";
import {
  Pressable,
  Text,
  View,
  type DimensionValue,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

interface SliderHeaderProps {
  label?: string;
  displayValue: string;
  hasFormatValue: boolean;
}

export const SliderHeader = ({
  label,
  displayValue,
  hasFormatValue,
}: SliderHeaderProps) => {
  if (!label && !hasFormatValue) return null;
  return (
    <View className="flex-row items-center justify-between px-0.5">
      {label ? (
        <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {label}
        </Text>
      ) : (
        <View />
      )}
      {hasFormatValue ? (
        <Text
          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {displayValue}
        </Text>
      ) : null}
    </View>
  );
};

interface SliderStepButtonProps {
  direction: -1 | 1;
  accessibilityLabel: string;
  disabled: boolean;
  isDark: boolean;
  onPress: () => void;
}

export const SliderStepButton = ({
  direction,
  accessibilityLabel,
  disabled,
  isDark,
  onPress,
}: SliderStepButtonProps) => {
  const iconName = direction === -1 ? "remove" : "add";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      className={`min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900 ${
        disabled ? "opacity-35" : ""
      }`}
    >
      <Ionicons
        name={iconName}
        size={20}
        color={isDark ? "#f5f5f5" : "#171717"}
      />
    </Pressable>
  );
};

interface SliderTrackProps {
  accessibilityLabel: string;
  min: number;
  max: number;
  value: number;
  isRtl: boolean;
  isDragging: boolean;
  thumbOffsetPct: DimensionValue;
  thumbSize: number;
  displayValue: string;
  webTrackStyle: ViewStyle | undefined;
  nativeHandlers: Record<string, unknown>;
  webPointerHandlers: Record<string, unknown>;
  onLayout: (width: number) => void;
}

export const SliderTrack = ({
  accessibilityLabel,
  min,
  max,
  value,
  isRtl,
  isDragging,
  thumbOffsetPct,
  thumbSize,
  displayValue,
  webTrackStyle,
  nativeHandlers,
  webPointerHandlers,
  onLayout,
}: SliderTrackProps) => {
  const bubblePosition = isRtl
    ? { right: thumbOffsetPct, marginRight: -28 }
    : { left: thumbOffsetPct, marginLeft: -28 };
  const thumbPosition = isRtl
    ? { right: thumbOffsetPct, marginRight: -(thumbSize / 2) }
    : { left: thumbOffsetPct, marginLeft: -(thumbSize / 2) };

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      onLayout={(e) => onLayout(e.nativeEvent.layout.width)}
      style={webTrackStyle}
      className="relative min-h-[48px] flex-1 justify-center"
      {...(nativeHandlers as Partial<ViewProps>)}
      {...(webPointerHandlers as Partial<ViewProps>)}
    >
      {/* Floating occlusion-free value callout bubble while dragging */}
      {isDragging ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -26,
            ...bubblePosition,
            minWidth: 56,
          }}
          className="items-center rounded-lg bg-emerald-700 px-2 py-0.5 shadow-sm"
        >
          <Text
            className="text-[11px] font-semibold text-white"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {displayValue}
          </Text>
        </View>
      ) : null}

      {/* Track background */}
      <View
        pointerEvents="none"
        className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"
      >
        <View
          style={{
            width: thumbOffsetPct,
            alignSelf: isRtl ? "flex-end" : "flex-start",
          }}
          className="h-full rounded-full bg-emerald-600"
        />
      </View>

      {/* Draggable Thumb with cross-platform active ring */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: thumbSize,
          height: thumbSize,
          borderRadius: thumbSize / 2,
          borderWidth: isDragging ? 3 : 2,
          ...thumbPosition,
        }}
        className="border-emerald-600 bg-white shadow-sm dark:bg-neutral-950"
      />
    </View>
  );
};
