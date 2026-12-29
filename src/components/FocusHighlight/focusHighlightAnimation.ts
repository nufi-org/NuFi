import { Animated, Easing, Platform, StyleSheet, type ViewStyle } from "react-native";
import { USE_NATIVE_DRIVER } from "./focusHighlightModel";

export const createFocusPulseSequence = (
  pulseOpacity: Animated.Value,
): Animated.CompositeAnimation =>
  Animated.sequence([
    Animated.timing(pulseOpacity, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }),
    Animated.delay(150),
    Animated.timing(pulseOpacity, {
      toValue: 0,
      duration: 220,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }),
    Animated.delay(130),
    Animated.timing(pulseOpacity, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }),
    Animated.delay(150),
    Animated.timing(pulseOpacity, {
      toValue: 0,
      duration: 300,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }),
  ]);

const resolveOverlayColors = (isDark: boolean) => {
  if (isDark) {
    return {
      borderColor: "#A3E635",
      backgroundColor: "rgba(163, 230, 53, 0.16)",
    };
  }
  return {
    borderColor: "#10B981",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
  };
};

const resolveWebShadow = (isDark: boolean): ViewStyle => {
  if (Platform.OS !== "web") return {};
  if (isDark) {
    return {
      boxShadow:
        "0 0 0 4px rgba(163, 230, 53, 0.28), 0 0 22px rgba(163, 230, 53, 0.24)",
    } as ViewStyle;
  }
  return {
    boxShadow:
      "0 0 0 4px rgba(16, 185, 129, 0.28), 0 0 22px rgba(16, 185, 129, 0.22)",
  } as ViewStyle;
};

export const buildFocusOverlayStyle = ({
  borderRadius,
  isDark,
  pulseOpacity,
}: {
  borderRadius: number;
  isDark: boolean;
  pulseOpacity: Animated.Value;
}) => {
  const colors = resolveOverlayColors(isDark);
  return [
    StyleSheet.absoluteFill,
    {
      borderRadius,
      borderWidth: 2.5,
      borderColor: colors.borderColor,
      backgroundColor: colors.backgroundColor,
      opacity: pulseOpacity,
      zIndex: 20,
      ...resolveWebShadow(isDark),
    },
  ];
};
