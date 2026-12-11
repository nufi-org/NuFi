import { useSelectedLanguage } from "@/src/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Animated, I18nManager, Pressable, View } from "react-native";

const TRACK_WIDTH = 56;
const TRACK_HEIGHT = 30;
const BORDER_WIDTH = 1.5;
const INNER_WIDTH = TRACK_WIDTH - BORDER_WIDTH * 2; // 53
const INNER_HEIGHT = TRACK_HEIGHT - BORDER_WIDTH * 2; // 27
const KNOB_SIZE = 22;
const EDGE_PADDING = 2.5;
const LEFT_POS = EDGE_PADDING; // 2.5
const RIGHT_POS = INNER_WIDTH - KNOB_SIZE - EDGE_PADDING; // 28.5
const KNOB_TOP = (INNER_HEIGHT - KNOB_SIZE) / 2; // 2.5

const DarkModeToggle = ({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) => {
  const selectedLanguage = useSelectedLanguage();
  const isRTL =
    selectedLanguage.toLowerCase().startsWith("ar") || I18nManager.isRTL;

  const [progress] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: value ? 1 : 0,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [progress, value]);

  const startX = isRTL ? RIGHT_POS : LEFT_POS;
  const endX = isRTL ? LEFT_POS : RIGHT_POS;

  const knobTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [startX, endX],
  });

  const trackBackgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["#f3f4f6", "#18181b"],
  });

  const trackBorderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["#d1d5db", "#3f3f46"],
  });

  const knobBackgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["#ffffff", "#fef3c7"],
  });

  const knobBorderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["#e5e7eb", "#f59e0b"],
  });

  const sunOpacity = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.2, 0],
  });

  const moonOpacity = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.2, 1],
  });

  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel="Dark mode"
      hitSlop={6}
    >
      <Animated.View
        style={{
          width: TRACK_WIDTH,
          height: TRACK_HEIGHT,
          borderRadius: TRACK_HEIGHT / 2,
          borderWidth: BORDER_WIDTH,
          borderColor: trackBorderColor,
          backgroundColor: trackBackgroundColor,
          overflow: "hidden",
          position: "relative",
          justifyContent: "center",
          direction: "ltr",
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            ...(isRTL ? { left: 6 } : { right: 6 }),
            opacity: sunOpacity,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Ionicons name="sunny" size={14} color="#f59e0b" />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            ...(isRTL ? { right: 6 } : { left: 6 }),
            opacity: moonOpacity,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Ionicons name="moon" size={13} color="#e2e8f0" />
        </Animated.View>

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
            borderColor: knobBorderColor,
            backgroundColor: knobBackgroundColor,
            transform: [{ translateX: knobTranslateX }],
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.15,
            shadowRadius: 2,
            elevation: 2,
          }}
        >
          <View style={{ flex: 1 }} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

export default DarkModeToggle;
