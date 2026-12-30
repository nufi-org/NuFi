import Ionicons from "@expo/vector-icons/Ionicons";
import { Animated } from "react-native";
import { DARK_TOGGLE_METRICS } from "./useDarkModeToggleAnimation";

const iconLayerStyle = (
  isRTL: boolean,
  side: "sun" | "moon",
  opacity: Animated.AnimatedInterpolation<number>,
) => ({
  position: "absolute" as const,
  ...(side === "sun"
    ? isRTL
      ? { left: 6 }
      : { right: 6 }
    : isRTL
      ? { right: 6 }
      : { left: 6 }),
  opacity,
  justifyContent: "center" as const,
  alignItems: "center" as const,
});

export function DarkToggleIcons(props: {
  isRTL: boolean;
  sunOpacity: Animated.AnimatedInterpolation<number>;
  moonOpacity: Animated.AnimatedInterpolation<number>;
}) {
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={iconLayerStyle(props.isRTL, "sun", props.sunOpacity)}
      >
        <Ionicons name="sunny" size={14} color="#f59e0b" />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={iconLayerStyle(props.isRTL, "moon", props.moonOpacity)}
      >
        <Ionicons name="moon" size={13} color="#e2e8f0" />
      </Animated.View>
    </>
  );
}

export function DarkToggleKnob(props: {
  translateX: Animated.AnimatedInterpolation<number>;
  borderColor: Animated.AnimatedInterpolation<string>;
  backgroundColor: Animated.AnimatedInterpolation<string>;
}) {
  const { KNOB_SIZE, KNOB_TOP } = DARK_TOGGLE_METRICS;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: KNOB_TOP,
        width: KNOB_SIZE,
        height: KNOB_SIZE,
        borderRadius: KNOB_SIZE / 2,
        borderWidth: 1.5,
        borderColor: props.borderColor,
        backgroundColor: props.backgroundColor,
        transform: [{ translateX: props.translateX }],
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 2,
        elevation: 2,
      }}
    />
  );
}
