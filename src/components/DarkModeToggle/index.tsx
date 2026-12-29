import { useSelectedLanguage } from "@/src/i18n";
import { Animated, Pressable } from "react-native";
import { DarkToggleIcons, DarkToggleKnob } from "./DarkModeToggleParts";
import {
  DARK_TOGGLE_METRICS,
  isDarkToggleRtl,
  useDarkModeToggleAnimation,
} from "./useDarkModeToggleAnimation";

const DarkModeToggle = ({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) => {
  const selectedLanguage = useSelectedLanguage();
  const isRTL = isDarkToggleRtl(selectedLanguage);
  const animations = useDarkModeToggleAnimation(value, isRTL);
  const { TRACK_WIDTH, TRACK_HEIGHT, BORDER_WIDTH } = DARK_TOGGLE_METRICS;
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
          borderColor: animations.trackBorderColor,
          backgroundColor: animations.trackBackgroundColor,
          overflow: "hidden",
          position: "relative",
          justifyContent: "center",
          direction: "ltr",
        }}
      >
        <DarkToggleIcons
          isRTL={isRTL}
          sunOpacity={animations.sunOpacity}
          moonOpacity={animations.moonOpacity}
        />
        <DarkToggleKnob
          translateX={animations.knobTranslateX}
          borderColor={animations.knobBorderColor}
          backgroundColor={animations.knobBackgroundColor}
        />
      </Animated.View>
    </Pressable>
  );
};

export default DarkModeToggle;
