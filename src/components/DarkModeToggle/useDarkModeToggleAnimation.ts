import { useEffect, useState } from "react";
import { Animated, I18nManager } from "react-native";

const TRACK_WIDTH = 56;
const TRACK_HEIGHT = 30;
const BORDER_WIDTH = 1.5;
const INNER_WIDTH = TRACK_WIDTH - BORDER_WIDTH * 2;
const INNER_HEIGHT = TRACK_HEIGHT - BORDER_WIDTH * 2;
const KNOB_SIZE = 22;
const EDGE_PADDING = 2.5;
const LEFT_POS = EDGE_PADDING;
const RIGHT_POS = INNER_WIDTH - KNOB_SIZE - EDGE_PADDING;
const KNOB_TOP = (INNER_HEIGHT - KNOB_SIZE) / 2;

export const DARK_TOGGLE_METRICS = {
  TRACK_WIDTH,
  TRACK_HEIGHT,
  BORDER_WIDTH,
  KNOB_SIZE,
  KNOB_TOP,
};

function createInterpolations(progress: Animated.Value, isRTL: boolean) {
  const startX = isRTL ? RIGHT_POS : LEFT_POS;
  const endX = isRTL ? LEFT_POS : RIGHT_POS;
  return {
    knobTranslateX: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [startX, endX],
    }),
    trackBackgroundColor: progress.interpolate({
      inputRange: [0, 1],
      outputRange: ["#f3f4f6", "#18181b"],
    }),
    trackBorderColor: progress.interpolate({
      inputRange: [0, 1],
      outputRange: ["#d1d5db", "#3f3f46"],
    }),
    knobBackgroundColor: progress.interpolate({
      inputRange: [0, 1],
      outputRange: ["#ffffff", "#fef3c7"],
    }),
    knobBorderColor: progress.interpolate({
      inputRange: [0, 1],
      outputRange: ["#e5e7eb", "#f59e0b"],
    }),
  };
}

function createIconOpacities(progress: Animated.Value) {
  const inputRange = [0, 0.5, 1];
  return {
    sunOpacity: progress.interpolate({ inputRange, outputRange: [1, 0.2, 0] }),
    moonOpacity: progress.interpolate({ inputRange, outputRange: [0, 0.2, 1] }),
  };
}

export function useDarkModeToggleAnimation(value: boolean, isRTL: boolean) {
  const [progress] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(progress, {
      toValue: value ? 1 : 0,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [progress, value]);
  return {
    ...createInterpolations(progress, isRTL),
    ...createIconOpacities(progress),
  };
}

export function isDarkToggleRtl(selectedLanguage: string): boolean {
  return selectedLanguage.toLowerCase().startsWith("ar") || I18nManager.isRTL;
}
