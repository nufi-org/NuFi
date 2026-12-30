import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  SWITCH_THUMB_COLOR,
  SWITCH_THUMB_SIZE,
  SWITCH_TRACK_COLOR_OFF,
  SWITCH_TRACK_COLOR_ON,
  SWITCH_TRACK_HEIGHT,
  SWITCH_TRACK_WIDTH,
  resolveSwitchThumbLeft,
  type DirectionalSwitchProps,
} from "./directionalSwitchModel";

export function DirectionalSwitch({
  accessibilityLabel,
  value,
  onValueChange,
  trackColor,
}: DirectionalSwitchProps) {
  const { i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const thumbLeft = resolveSwitchThumbLeft({ value, isRTL });
  const trackBackground = value
    ? (trackColor?.true ?? SWITCH_TRACK_COLOR_ON)
    : (trackColor?.false ?? SWITCH_TRACK_COLOR_OFF);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      aria-checked={value}
      onPress={() => onValueChange(!value)}
      style={{
        width: SWITCH_TRACK_WIDTH,
        height: SWITCH_TRACK_HEIGHT,
        borderRadius: SWITCH_TRACK_HEIGHT / 2,
        backgroundColor: trackBackground,
        position: "relative",
      }}
    >
      <View
        pointerEvents="none"
        className="transition-all duration-150"
        style={{
          position: "absolute",
          top: 0,
          left: thumbLeft,
          width: SWITCH_THUMB_SIZE,
          height: SWITCH_THUMB_SIZE,
          borderRadius: SWITCH_THUMB_SIZE / 2,
          backgroundColor: SWITCH_THUMB_COLOR,
          boxShadow: "0px 1px 3px rgba(0,0,0,0.5)",
        }}
      />
    </Pressable>
  );
}
