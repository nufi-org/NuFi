import ScreenView from "@/src/components/ScreenView";
import {
  CUSTOMIZATION_SCREENS,
  type CustomizableWidget,
  getUnifiedWidgetRegistry,
} from "@/src/screens/customization/builtInRegistry";
import { CUSTOMIZATION_SCREEN_ROUTES } from "@/src/screens/customization/screenRoutes";
import { router, type Href } from "expo-router";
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
        {CUSTOMIZATION_SCREENS.map((screen) => {
          const count = widgets.filter(
            (widget) => widget.screenId === screen.id,
          ).length;
          return (
            <Pressable
              key={screen.id}
              accessibilityRole="button"
              onPress={() => {
                router.push({
                  pathname: CUSTOMIZATION_SCREEN_ROUTES[screen.id],
                  params: { customize: "1" },
                } as Href);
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
