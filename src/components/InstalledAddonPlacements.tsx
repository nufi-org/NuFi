import AddonErrorBoundary from "@/src/components/AddonErrorBoundary";
import {
  getInstalledStandaloneWidgetsForScreen,
  removeStandaloneAddonFromScreen,
} from "@/src/utils/addonManager";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { useAddonTranslator } from "@/src/i18n/addonTranslations";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

interface InstalledAddonPlacementsProps {
  screenId: string;
}

const InstalledAddonCard = ({
  widget,
}: {
  widget: InstalledStandaloneWidget;
}) => {
  const { t } = useAddonTranslator(widget.id);
  const config = widget.config;
  const description = t("description", {
    city: typeof config.city === "string" ? config.city : "",
    count: Array.isArray(config.quotes) ? config.quotes.length : 0,
  });

  return (
    <View className="mb-3 rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-800">
      <Text className="mb-1 text-base font-semibold text-black dark:text-white">
        {t("title") || widget.id}
      </Text>
      {description ? (
        <Text className="text-sm text-gray-600 dark:text-gray-300">
          {description}
        </Text>
      ) : null}
    </View>
  );
};

const InstalledAddonPlacements = ({
  screenId,
}: InstalledAddonPlacementsProps) => {
  const { t } = useTranslation();
  const [widgets, setWidgets] = useState<InstalledStandaloneWidget[]>([]);

  const loadWidgets = useCallback(async () => {
    try {
      setWidgets(await getInstalledStandaloneWidgetsForScreen(screenId));
    } catch (error) {
      console.error(
        `Could not load installed addons for screen ${screenId}:`,
        error,
      );
    }
  }, [screenId]);

  useFocusEffect(
    useCallback(() => {
      void loadWidgets();
    }, [loadWidgets]),
  );

  const hideWidget = async (addonId: string) => {
    try {
      await removeStandaloneAddonFromScreen(addonId, screenId);
      await loadWidgets();
    } catch (error) {
      console.error(`Could not hide addon ${addonId}:`, error);
    }
  };

  if (widgets.length === 0) return null;

  return (
    <View className="mb-4">
      {widgets.map((widget) => (
        <AddonErrorBoundary
          key={widget.id}
          addonId={widget.id}
          fallbackMessage={t("addonsStore.render_error", {
            defaultValue: "This add-on could not be displayed.",
          })}
          retryLabel={t("addonsStore.retry", { defaultValue: "Retry" })}
          hideLabel={t("addonsStore.hide", { defaultValue: "Hide" })}
          removeLabel={t("addonsStore.delete_btn")}
          onHide={() => void hideWidget(widget.id)}
        >
          <InstalledAddonCard widget={widget} />
        </AddonErrorBoundary>
      ))}
    </View>
  );
};

export default InstalledAddonPlacements;
