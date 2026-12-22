import React, { useCallback, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";

export interface SmoothRangeSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  accessibilityLabel: string;
  minusAccessibilityLabel?: string;
  plusAccessibilityLabel?: string;
  isRtl?: boolean;
  showStepButtons?: boolean;
  formatValue?: (val: number) => string;
  label?: string;
}

const clamp = (val: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, val));

const snapToStep = (val: number, min: number, max: number, step: number): number => {
  const safeStep = Math.max(step, 0.0001);
  const snapped = Math.round((val - min) / safeStep) * safeStep + min;
  return Math.round(clamp(snapped, min, max) * 10_000) / 10_000;
};

/**
 * Zero-dependency accessible continuous slider for iOS, Android, and Web Live Preview.
 * Supports direct touch/pointer scrubbing, RTL mirroring, Web Arrow keys, and optional ± fine buttons.
 */
export const SmoothRangeSlider: React.FC<SmoothRangeSliderProps> = ({
  value,
  min,
  max,
  step,
  onChange,
  accessibilityLabel,
  minusAccessibilityLabel,
  plusAccessibilityLabel,
  isRtl = false,
  showStepButtons = true,
  formatValue,
  label,
}) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const [trackWidth, setTrackWidth] = useState(240);
  const draggingRef = useRef(false);

  const safeSpan = Math.max(max - min, 0.0001);
  const ratio = clamp((value - min) / safeSpan, 0, 1);

  const updateFromX = useCallback(
    (xPx: number) => {
      if (trackWidth <= 0) return;
      const rawRatio = clamp(xPx / trackWidth, 0, 1);
      const effectiveRatio = isRtl ? 1 - rawRatio : rawRatio;
      const next = snapToStep(min + effectiveRatio * safeSpan, min, max, step);
      onChange(next);
    },
    [trackWidth, isRtl, min, max, safeSpan, step, onChange],
  );

  const handleStep = useCallback(
    (dir: -1 | 1) => {
      onChange(snapToStep(value + dir * step, min, max, step));
    },
    [value, step, min, max, onChange],
  );

  const webPointerHandlers =
    Platform.OS === "web"
      ? ({
          onPointerDown: (e: any) => {
            const rect = e.currentTarget?.getBoundingClientRect?.();
            if (!rect) return;
            draggingRef.current = true;
            e.currentTarget?.setPointerCapture?.(e.pointerId);
            updateFromX(e.clientX - rect.left);
          },
          onPointerMove: (e: any) => {
            if (!draggingRef.current) return;
            const rect = e.currentTarget?.getBoundingClientRect?.();
            if (!rect) return;
            updateFromX(e.clientX - rect.left);
          },
          onPointerUp: (e: any) => {
            draggingRef.current = false;
            e.currentTarget?.releasePointerCapture?.(e.pointerId);
          },
          onPointerCancel: () => {
            draggingRef.current = false;
          },
          onKeyDown: (e: any) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault?.();
              handleStep(isRtl && e.key === "ArrowLeft" ? 1 : -1);
            } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault?.();
              handleStep(isRtl && e.key === "ArrowRight" ? -1 : 1);
            }
          },
          tabIndex: 0,
        } as Record<string, unknown>)
      : {};

  const nativeHandlers =
    Platform.OS !== "web"
      ? {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: (e: any) => {
            updateFromX(e.nativeEvent.locationX ?? 0);
          },
          onResponderMove: (e: any) => {
            updateFromX(e.nativeEvent.locationX ?? 0);
          },
        }
      : {};

  const thumbOffsetPct = `${Math.round(ratio * 1000) / 10}%`;

  return (
    <View className="gap-1.5">
      {label || formatValue ? (
        <View className="flex-row items-center justify-between px-0.5">
          {label ? (
            <Text className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              {label}
            </Text>
          ) : (
            <View />
          )}
          {formatValue ? (
            <Text
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {formatValue(value)}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View className="flex-row items-center gap-2">
        {showStepButtons ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={minusAccessibilityLabel ?? accessibilityLabel}
            onPress={() => handleStep(-1)}
            disabled={value <= min + 0.0001}
            className={`min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900 ${
              value <= min + 0.0001 ? "opacity-35" : ""
            }`}
          >
            <Ionicons
              name="remove"
              size={20}
              color={isDark ? "#f5f5f5" : "#171717"}
            />
          </Pressable>
        ) : null}

        <View
          accessibilityRole="adjustable"
          accessibilityLabel={accessibilityLabel}
          accessibilityValue={{ min, max, now: value }}
          onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          style={
            Platform.OS === "web"
              ? ({
                  touchAction: "none",
                  userSelect: "none",
                  outlineStyle: "none",
                  cursor: "pointer",
                } as any)
              : undefined
          }
          className="relative min-h-[44px] flex-1 justify-center"
          {...(nativeHandlers as any)}
          {...(webPointerHandlers as any)}
        >
          {/* Track background */}
          <View className="h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <View
              style={{
                width: thumbOffsetPct as any,
                alignSelf: isRtl ? "flex-end" : "flex-start",
              }}
              className="h-full rounded-full bg-emerald-600"
            />
          </View>

          {/* Draggable Thumb */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: 24,
              height: 24,
              borderRadius: 12,
              ...(isRtl
                ? { right: thumbOffsetPct as any, marginRight: -12 }
                : { left: thumbOffsetPct as any, marginLeft: -12 }),
            }}
            className="border-2 border-emerald-600 bg-white shadow-sm dark:bg-neutral-950"
          />
        </View>

        {showStepButtons ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={plusAccessibilityLabel ?? accessibilityLabel}
            onPress={() => handleStep(1)}
            disabled={value >= max - 0.0001}
            className={`min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900 ${
              value >= max - 0.0001 ? "opacity-35" : ""
            }`}
          >
            <Ionicons
              name="add"
              size={20}
              color={isDark ? "#f5f5f5" : "#171717"}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

export default SmoothRangeSlider;
