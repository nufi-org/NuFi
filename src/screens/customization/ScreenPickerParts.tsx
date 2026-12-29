import { FocusHighlight } from "@/src/components/FocusHighlight";
import { CUSTOMIZATION_SCREENS } from "@/src/screens/customization/builtInRegistry";
import { CUSTOMIZATION_SCREEN_ROUTES } from "@/src/screens/customization/screenRoutes";
import { router, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useCustomizationStore } from "@/src/store/customizationStore";
import type { GridResolution } from "@/src/utils/layoutGrid";

const GRID_OPTIONS: { resolution: GridResolution; labelKey: string }[] = [
  { resolution: "standard", labelKey: "customization.gridStandard" },
  { resolution: "highPrecision", labelKey: "customization.gridHighPrecision" },
];

export const GridDensitySection = ({
  gridResolution,
}: {
  gridResolution: GridResolution;
}) => {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      className="gap-2 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40"
    >
      <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {t("customization.gridDensity")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {GRID_OPTIONS.map(({ resolution, labelKey }) => {
          const selected = gridResolution === resolution;
          return (
            <Pressable
              key={resolution}
              testID={`customization-grid-resolution-${resolution}`}
              accessibilityRole="radio"
              accessibilityLabel={t(labelKey)}
              accessibilityState={{ selected }}
              onPress={() =>
                useCustomizationStore.getState().setGridResolution(resolution)
              }
              className={`flex-1 items-center rounded-lg border px-3 py-2 ${
                selected
                  ? "border-emerald-600 bg-emerald-600"
                  : "border-emerald-700/30 bg-white dark:border-emerald-300/30 dark:bg-zinc-900"
              }`}
            >
              <Text
                className={`text-sm font-semibold ${
                  selected
                    ? "text-white"
                    : "text-zinc-800 dark:text-zinc-200"
                }`}
              >
                {t(labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export const RegistryErrorBanner = ({ onRetry }: { onRetry: () => void }) => {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onRetry}
      className="rounded-lg bg-amber-100 p-3 dark:bg-amber-950"
    >
      <Text className="text-amber-900 dark:text-amber-100">
        {t("customization.registryError")}
      </Text>
    </Pressable>
  );
};

export const ScreenPickerRow = ({
  screen,
  widgetCount,
}: {
  screen: (typeof CUSTOMIZATION_SCREENS)[number];
  widgetCount: number;
}) => {
  const { t } = useTranslation();
  const row = (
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
          {t("customization.widgetCount", { count: widgetCount })}
        </Text>
      </View>
    </Pressable>
  );
  if (screen.id !== "home") return row;
  return (
    <FocusHighlight key={screen.id} id="customize-home" borderRadius={12}>
      {row}
    </FocusHighlight>
  );
};
