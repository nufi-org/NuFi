import { normalizeCustomizationScreen } from "@/src/screens/customization/builtInRegistry";
import { getCustomizationScreenRoute } from "@/src/screens/customization/screenRoutes";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect } from "react";

export default function CustomizationEditorRoute() {
  const { screen } = useLocalSearchParams<{ screen?: string }>();

  useEffect(() => {
    if (!screen) {
      router.replace("/customization");
      return;
    }
    const screenId = normalizeCustomizationScreen(screen);
    const pathname = getCustomizationScreenRoute(screenId);
    if (!pathname) {
      router.replace("/customization");
      return;
    }
    router.replace({
      pathname,
      params: { customize: "1" },
    } as Href);
  }, [screen]);

  return null;
}
