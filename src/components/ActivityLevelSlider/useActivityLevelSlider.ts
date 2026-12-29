import { ACTIVITY_LEVELS, type ActivityLevelKey } from "@/src/utils/measurementUnits";
import { useCallback, useMemo, useRef, useState } from "react";
import type { GestureResponderEvent } from "react-native";

export const ACTIVITY_SLIDER_HORIZONTAL_PADDING = 12;
const DEFAULT_ACTIVITY_INDEX = 2;

const resolveSelectedIndex = (value: ActivityLevelKey): number => {
  const idx = ACTIVITY_LEVELS.findIndex((item) => item.key === value);
  return idx >= 0 ? idx : DEFAULT_ACTIVITY_INDEX;
};

const resolveNextIndexFromX = (rawX: number, width: number, maxIndex: number): number => {
  const usableWidth = Math.max(1, width - ACTIVITY_SLIDER_HORIZONTAL_PADDING * 2);
  const clampedX = Math.min(
    usableWidth,
    Math.max(0, rawX - ACTIVITY_SLIDER_HORIZONTAL_PADDING),
  );
  return Math.min(maxIndex, Math.max(0, Math.round((clampedX / usableWidth) * maxIndex)));
};

const resolveSliderGeometry = (trackWidth: number, selectedIndex: number, maxIndex: number) => {
  const progressRatio = maxIndex > 0 ? selectedIndex / maxIndex : 0;
  const usableTrackWidth = Math.max(0, trackWidth - ACTIVITY_SLIDER_HORIZONTAL_PADDING * 2);
  const thumbCenterX = ACTIVITY_SLIDER_HORIZONTAL_PADDING + progressRatio * usableTrackWidth;
  return { progressRatio, usableTrackWidth, thumbCenterX };
};

export const useActivityLevelSlider = ({
  value,
  onChange,
}: {
  value: ActivityLevelKey;
  onChange: (nextLevel: ActivityLevelKey) => void;
}) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const startLocationXRef = useRef(0);
  const startPageXRef = useRef(0);
  const selectedIndex = useMemo(() => resolveSelectedIndex(value), [value]);
  const maxIndex = ACTIVITY_LEVELS.length - 1;

  const commitFromX = useCallback(
    (rawX: number) => {
      const nextIndex = resolveNextIndexFromX(rawX, trackWidthRef.current, maxIndex);
      const nextOption = ACTIVITY_LEVELS[nextIndex];
      if (!nextOption || nextOption.key === value) return;
      onChange(nextOption.key);
    },
    [maxIndex, onChange, value],
  );

  const handleResponderGrant = useCallback(
    (event: GestureResponderEvent) => {
      const locationX = event.nativeEvent.locationX ?? 0;
      startLocationXRef.current = locationX;
      startPageXRef.current = event.nativeEvent.pageX ?? 0;
      commitFromX(locationX);
    },
    [commitFromX],
  );

  const handleResponderMove = useCallback(
    (event: GestureResponderEvent) => {
      const pageX = event.nativeEvent.pageX;
      if (typeof pageX === "number") {
        commitFromX(startLocationXRef.current + (pageX - startPageXRef.current));
        return;
      }
      commitFromX(event.nativeEvent.locationX ?? startLocationXRef.current);
    },
    [commitFromX],
  );

  const handleLayout = useCallback((width: number) => {
    trackWidthRef.current = width;
    setTrackWidth(width);
  }, []);

  const geometry = resolveSliderGeometry(trackWidth, selectedIndex, maxIndex);
  return {
    selectedIndex, maxIndex, trackWidth, ...geometry,
    handleLayout, handleResponderGrant, handleResponderMove,
  };
};
