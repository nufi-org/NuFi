import React, { useCallback, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
  type DimensionValue,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";

export interface SmoothRangeSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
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

interface SliderPointerEvent {
  pointerId: number;
  clientX: number;
  currentTarget?: {
    getBoundingClientRect?: () => { left: number };
    setPointerCapture?: (id: number) => void;
    releasePointerCapture?: (id: number) => void;
  };
}

interface SliderKeyEvent {
  key?: string;
  preventDefault?: () => void;
}

interface SliderNativeEvent {
  nativeEvent: { pageX?: number };
}

const resolveSliderKeyDirection = (
  key: string | undefined,
  isRtl: boolean,
): -1 | 1 | null => {
  if (key === "ArrowLeft" || key === "ArrowDown") {
    return isRtl && key === "ArrowLeft" ? 1 : -1;
  }
  if (key === "ArrowRight" || key === "ArrowUp") {
    return isRtl && key === "ArrowRight" ? -1 : 1;
  }
  return null;
};

const computeNativeDragValue = (params: {
  pageX: number;
  startPageX: number;
  startValue: number;
  trackWidth: number;
  safeSpan: number;
  isRtl: boolean;
  min: number;
  max: number;
  step: number;
}): number => {
  const deltaX = params.pageX - params.startPageX;
  const signedDelta = params.isRtl ? -deltaX : deltaX;
  const nextVal =
    params.startValue + (signedDelta / params.trackWidth) * params.safeSpan;
  return snapToStep(nextVal, params.min, params.max, params.step);
};

/**
 * Zero-dependency accessible continuous slider for iOS, Android, and Web Live Preview.
 * Applies UX psychology mitigations for mobile touchscreens:
 * - Relative pageX offset drag on native (fixes Android locationX jumps across child views)
 * - Floating value bubble above the thumb while dragging (prevents finger occlusion)
 * - Instant tactile thumb expansion on active drag (<100ms Doherty Threshold feedback)
 * - onDragStart / onDragEnd hooks so 1 drag gesture creates 1 Undo snapshot
 */
export const SmoothRangeSlider: React.FC<SmoothRangeSliderProps> = ({
  value,
  min,
  max,
  step,
  onChange,
  onDragStart,
  onDragEnd,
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
  const [isDragging, setIsDragging] = useState(false);

  const draggingRef = useRef(false);
  const dragStartPageXRef = useRef(0);
  const dragStartValRef = useRef(value);

  const safeSpan = Math.max(max - min, 0.0001);
  const ratio = clamp((value - min) / safeSpan, 0, 1);

  const finishDrag = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    onDragEnd?.();
  }, [onDragEnd]);

  const updateFromX = useCallback(
    (xPx: number) => {
      if (trackWidth <= 0) return;
      const rawRatio = clamp(xPx / trackWidth, 0, 1);
      const effectiveRatio = isRtl ? 1 - rawRatio : rawRatio;
      onChange(snapToStep(min + effectiveRatio * safeSpan, min, max, step));
    },
    [trackWidth, isRtl, min, max, safeSpan, step, onChange],
  );

  const handleStep = useCallback(
    (dir: -1 | 1) => {
      onDragStart?.();
      onChange(snapToStep(value + dir * step, min, max, step));
      onDragEnd?.();
    },
    [value, step, min, max, onChange, onDragStart, onDragEnd],
  );

  const handleWebPointerDown = useCallback(
    (e: SliderPointerEvent) => {
      const rect = e.currentTarget?.getBoundingClientRect?.();
      if (!rect) return;
      draggingRef.current = true;
      setIsDragging(true);
      onDragStart?.();
      e.currentTarget?.setPointerCapture?.(e.pointerId);
      updateFromX(e.clientX - rect.left);
    },
    [onDragStart, updateFromX],
  );

  const handleWebPointerMove = useCallback(
    (e: SliderPointerEvent) => {
      if (!draggingRef.current) return;
      const rect = e.currentTarget?.getBoundingClientRect?.();
      if (!rect) return;
      updateFromX(e.clientX - rect.left);
    },
    [updateFromX],
  );

  const handleWebPointerUp = useCallback(
    (e: SliderPointerEvent) => {
      finishDrag();
      e.currentTarget?.releasePointerCapture?.(e.pointerId);
    },
    [finishDrag],
  );

  const handleWebKeyDown = useCallback(
    (e: SliderKeyEvent) => {
      const dir = resolveSliderKeyDirection(e.key, isRtl);
      if (dir === null) return;
      e.preventDefault?.();
      handleStep(dir);
    },
    [isRtl, handleStep],
  );

  const handleNativeGrant = useCallback(
    (e: SliderNativeEvent) => {
      draggingRef.current = true;
      setIsDragging(true);
      dragStartPageXRef.current = e.nativeEvent.pageX ?? 0;
      dragStartValRef.current = value;
      onDragStart?.();
    },
    [value, onDragStart],
  );

  // Native relative pageX delta avoids erratic jumps when crossing track subviews
  const handleNativeMove = useCallback(
    (e: SliderNativeEvent) => {
      if (!draggingRef.current || trackWidth <= 0) return;
      onChange(
        computeNativeDragValue({
          pageX: e.nativeEvent.pageX ?? 0,
          startPageX: dragStartPageXRef.current,
          startValue: dragStartValRef.current,
          trackWidth,
          safeSpan,
          isRtl,
          min,
          max,
          step,
        }),
      );
    },
    [trackWidth, safeSpan, isRtl, min, max, step, onChange],
  );

  const webPointerHandlers: Record<string, unknown> =
    Platform.OS === "web"
      ? {
          onPointerDown: handleWebPointerDown,
          onPointerMove: handleWebPointerMove,
          onPointerUp: handleWebPointerUp,
          onPointerCancel: finishDrag,
          onKeyDown: handleWebKeyDown,
          tabIndex: 0,
        }
      : {};

  const nativeHandlers: Record<string, unknown> =
    Platform.OS !== "web"
      ? {
          onStartShouldSetResponder: () => true,
          onMoveShouldSetResponder: () => true,
          onResponderGrant: handleNativeGrant,
          onResponderMove: handleNativeMove,
          onResponderRelease: finishDrag,
          onResponderTerminate: finishDrag,
        }
      : {};

  const thumbOffsetPct: DimensionValue = `${Math.round(ratio * 1000) / 10}%`;
  const thumbSize = isDragging ? 30 : 24;
  const displayValue = formatValue ? formatValue(value) : String(value);
  const webTrackStyle: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          touchAction: "none",
          userSelect: "none",
          outlineStyle: "none",
          cursor: "pointer",
        } as unknown as ViewStyle)
      : undefined;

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
              {displayValue}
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
                ...(isRtl
                  ? { right: thumbOffsetPct, marginRight: -28 }
                  : { left: thumbOffsetPct, marginLeft: -28 }),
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
              ...(isRtl
                ? { right: thumbOffsetPct, marginRight: -(thumbSize / 2) }
                : { left: thumbOffsetPct, marginLeft: -(thumbSize / 2) }),
            }}
            className="border-emerald-600 bg-white shadow-sm dark:bg-neutral-950"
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
