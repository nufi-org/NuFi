import { CUSTOMIZATION_SCREENS } from "./builtInRegistry";

export const CUSTOMIZATION_SCREEN_ROUTES = {
  home: "/(auth)/(tabs)/(home)",
  foods: "/(auth)/(tabs)/(foods)",
  transformation: "/(auth)/(tabs)/(transformation)",
  achievements: "/(auth)/(tabs)/(achievements)",
  profile: "/(auth)/(tabs)/(profile)",
} satisfies Record<(typeof CUSTOMIZATION_SCREENS)[number]["id"], string>;

export const getCustomizationScreenRoute = (
  screenId: string,
): string | undefined => {
  const screen = CUSTOMIZATION_SCREENS.find(({ id }) => id === screenId);
  return screen ? CUSTOMIZATION_SCREEN_ROUTES[screen.id] : undefined;
};
