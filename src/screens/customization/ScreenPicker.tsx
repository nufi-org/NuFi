import ScreenView from "@/src/components/ScreenView";
import {
  CUSTOMIZATION_SCREENS,
  normalizeCustomizationScreen,
  type CustomizableWidget,
  getUnifiedWidgetRegistry,
} from "@/src/screens/customization/builtInRegistry";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

const ScreenPicker = () => {
  const { t } = useTranslation();
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const [registryError, setRegistryError] = useState(false);
  const loadRegistry = useCallback(() => {
    setRegistryError(false);
    void getUnifiedWidgetRegistry().then(
      setWidgets,
      () => setRegistryError(true),
    );
  }, []);
  const screens = [
    ...CUSTOMIZATION_SCREENS,
    ...Array.from(
      new Set(
        widgets.flatMap((widget) => [
          ...(widget.installedWidget?.targetScreens ?? []),
          ...(widget.installedWidget?.defaultScreen
            ? [widget.installedWidget.defaultScreen]
            : []),
          ...Object.keys(widget.installedWidget?.screenPlacements ?? {}),
        ]),
      ),
    )
      .map(normalizeCustomizationScreen)
      .filter(
        (id) => !CUSTOMIZATION_SCREENS.some((screen) => screen.id === id),
      )
      .map((id) => ({
        id,
        titleKey: `customization.screenNames.${id}`,
      })),
  ];

  useEffect(() => {
    let active = true;
    void getUnifiedWidgetRegistry().then(
      (loaded) => {
        if (active) setWidgets(loaded);
      },
      () => {
        if (active) setRegistryError(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <ScreenView scrollable padding>
      <View className="gap-3">
        <Text className="mb-1 text-xl font-bold text-black dark:text-white">
          {t("customization.chooseScreen")}
        </Text>
        {registryError ? (
          <Pressable
            accessibilityRole="button"
            onPress={loadRegistry}
            className="rounded-lg bg-amber-100 p-3 dark:bg-amber-950"
          >
            <Text className="text-amber-900 dark:text-amber-100">
              {t("customization.registryError")}
            </Text>
          </Pressable>
        ) : null}
        {screens.map((screen) => {
          const count = widgets.filter(
            (widget) => widget.screenId === screen.id,
          ).length;
          return (
            <Pressable
              key={screen.id}
              accessibilityRole="button"
              onPress={() => {
                if (screen.id === "home") {
                  router.push("/(auth)/(tabs)/(home)");
                } else if (screen.id === "foods") {
                  router.push("/(auth)/(tabs)/(foods)");
                } else if (screen.id === "transformation") {
                  router.push("/(auth)/(tabs)/(transformation)");
                } else if (screen.id === "achievements") {
                  router.push("/(auth)/(tabs)/(achievements)");
                } else if (screen.id === "profile") {
                  router.push("/(auth)/(tabs)/(profile)");
                } else {
                  router.push({
                    pathname: "/customization/editor",
                    params: { screen: screen.id },
                  });
                }
              }}
              className="flex-row items-center justify-between rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-800"
            >
              <View>
                <Text className="text-base font-semibold text-black dark:text-white">
                  {t(screen.titleKey, { defaultValue: screen.id })}
                </Text>
                <Text className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {t("customization.widgetCount", { count })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScreenView>
  );
};

export default ScreenPicker;
