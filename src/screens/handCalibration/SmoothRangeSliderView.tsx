import React from "react";
import { View, type DimensionValue } from "react-native";
import {
  SliderHeader,
  SliderStepButton,
  SliderTrack,
} from "./SmoothRangeSliderParts";
import type { SmoothRangeSliderProps } from "./SmoothRangeSliderTypes";
import type {
  SliderDragState,
  SliderPlatformHandlers,
} from "./useSmoothRangeSlider";

interface SmoothRangeSliderViewProps {
  props: SmoothRangeSliderProps;
  isDark: boolean;
  drag: SliderDragState;
  platform: SliderPlatformHandlers;
}

export const SmoothRangeSliderView = ({
  props,
  isDark,
  drag,
  platform,
}: SmoothRangeSliderViewProps) => {
  const {
    value,
    min,
    max,
    accessibilityLabel,
    minusAccessibilityLabel,
    plusAccessibilityLabel,
    isRtl = false,
    showStepButtons = true,
    formatValue,
    label,
  } = props;
  const thumbOffsetPct: DimensionValue = `${Math.round(drag.ratio * 1000) / 10}%`;
  const thumbSize = drag.isDragging ? 30 : 24;
  const displayValue = formatValue ? formatValue(value) : String(value);
  const isAtMin = value <= min + 0.0001;
  const isAtMax = value >= max - 0.0001;

  return (
    <View className="gap-1.5">
      <SliderHeader
        label={label}
        displayValue={displayValue}
        hasFormatValue={Boolean(formatValue)}
      />

      <View className="flex-row items-center gap-2">
        {showStepButtons ? (
          <SliderStepButton
            direction={-1}
            accessibilityLabel={minusAccessibilityLabel ?? accessibilityLabel}
            disabled={isAtMin}
            isDark={isDark}
            onPress={() => drag.handleStep(-1)}
          />
        ) : null}

        <SliderTrack
          accessibilityLabel={accessibilityLabel}
          min={min}
          max={max}
          value={value}
          isRtl={isRtl}
          isDragging={drag.isDragging}
          thumbOffsetPct={thumbOffsetPct}
          thumbSize={thumbSize}
          displayValue={displayValue}
          webTrackStyle={platform.webTrackStyle}
          nativeHandlers={platform.nativeHandlers}
          webPointerHandlers={platform.webPointerHandlers}
          onLayout={drag.setTrackWidth}
        />

        {showStepButtons ? (
          <SliderStepButton
            direction={1}
            accessibilityLabel={plusAccessibilityLabel ?? accessibilityLabel}
            disabled={isAtMax}
            isDark={isDark}
            onPress={() => drag.handleStep(1)}
          />
        ) : null}
      </View>
    </View>
  );
};
