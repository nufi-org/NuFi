import type { Ionicons } from "@expo/vector-icons";
import type { Href } from "expo-router";

export type ProfileNavigationTarget =
  | "/personalDetails"
  | "/customization"
  | "/modes"
  | "/favorites"
  | "/dataAndLayout"
  | "/language"
  | "/(auth)/(tabs)/(profile)/handCalibration"
  | {
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem";
      params: { returnTo: string };
    };

export type ProfileNavigationRowSpec = {
  leftIcon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  subtitleKey?: string;
  sectionHeadingKey?: string;
  target: ProfileNavigationTarget;
  testId: string;
};

export type ProfileNavigationHandler = (
  target: ProfileNavigationTarget | Href,
) => void;
