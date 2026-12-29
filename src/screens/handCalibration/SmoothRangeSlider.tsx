import React from "react";
import { useColorScheme } from "nativewind";
import type { SmoothRangeSliderProps } from "./SmoothRangeSliderTypes";
import { SmoothRangeSliderView } from "./SmoothRangeSliderView";
import {
  useSliderDragState,
  useSliderPlatformHandlers,
} from "./useSmoothRangeSlider";

export type { SmoothRangeSliderProps } from "./SmoothRangeSliderTypes";

/**
 * Zero-dependency accessible continuous slider for iOS, Android, and Web Live Preview.
 * Applies UX psychology mitigations for mobile touchscreens:
 * - Relative pageX offset drag on native (fixes Android locationX jumps across child views)
 * - Floating value bubble above the thumb while dragging (prevents finger occlusion)
 * - Instant tactile thumb expansion on active drag (<100ms Doherty Threshold feedback)
 * - onDragStart / onDragEnd hooks so 1 drag gesture creates 1 Undo snapshot
 */
export const SmoothRangeSlider: React.FC<SmoothRangeSliderProps> = (props) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = props.isRtl ?? false;
  const drag = useSliderDragState({
    value: props.value,
    min: props.min,
    max: props.max,
    step: props.step,
    onChange: props.onChange,
    onDragStart: props.onDragStart,
    onDragEnd: props.onDragEnd,
    isRtl,
  });
  const platform = useSliderPlatformHandlers({
    draggingRef: drag.draggingRef,
    setIsDragging: drag.setIsDragging,
    onDragStart: props.onDragStart,
    finishDrag: drag.finishDrag,
    updateFromX: drag.updateFromX,
    handleStep: drag.handleStep,
    safeSpan: drag.safeSpan,
    isRtl,
    min: props.min,
    max: props.max,
    step: props.step,
    onChange: props.onChange,
    value: props.value,
    trackWidth: drag.trackWidth,
    dragStartPageXRef: drag.dragStartPageXRef,
    dragStartValRef: drag.dragStartValRef,
  });

  return (
    <SmoothRangeSliderView
      props={props}
      isDark={isDark}
      drag={drag}
      platform={platform}
    />
  );
};

export default SmoothRangeSlider;
