import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  normalizeAddonScreenId,
  getInstalledStandaloneWidgetsForScreen,
  removeStandaloneAddonFromScreen,
} from "@/src/utils/addonManager";
import { getUnifiedWidgetRegistry } from "@/src/screens/customization/builtInRegistry";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import {
  resolveSupportedSize,
  useCustomizationStore,
} from "@/src/store/customizationStore";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { View } from "react-native";

interface InstalledAddonPlacementsProps {
  screenId: string;
}

const InstalledAddonPlacements = ({
  screenId,
}: InstalledAddonPlacementsProps) => {
  const [widgets, setWidgets] = useState<InstalledStandaloneWidget[]>([]);
  const layout = useCustomizationStore(
    (state) => state.layouts[normalizeAddonScreenId(screenId)] ?? [],
  );
  const customizedWidgetIds = new Set(
    layout
      .filter((item) => item.source === "addon")
      .map((item) => item.widgetId),
  );

  const loadWidgets = useCallback(async () => {
    try {
      const [installedWidgets, registry] = await Promise.all([
        getInstalledStandaloneWidgetsForScreen(screenId),
        getUnifiedWidgetRegistry(screenId),
      ]);
      setWidgets(installedWidgets);

      const state = useCustomizationStore.getState();
      const currentScreen = normalizeAddonScreenId(screenId);
      let currentItems = state.layouts[currentScreen] ?? [];
      const registryById = new Map(
        registry.map((entry) => [entry.id, entry]),
      );
      for (const item of currentItems) {
        if (item.source !== "addon") continue;
        const descriptor = registryById.get(item.widgetId);
        if (!descriptor) {
          state.removeItem(currentScreen, item.instanceId);
          continue;
        }
        const supportedSize = resolveSupportedSize(descriptor, item.size);
        if (supportedSize !== item.size) {
          state.resizeItem(
            currentScreen,
            item.instanceId,
            supportedSize,
            descriptor,
          );
        }
      }

      currentItems = state.layouts[currentScreen] ?? [];
      const currentIds = new Set(currentItems.map((item) => item.widgetId));
      for (const [index, widget] of installedWidgets.entries()) {
        if (currentIds.has(widget.id)) continue;
        const descriptor = registry.find((entry) => entry.id === widget.id);
        if (!descriptor) continue;

        const placement = widget.screenPlacements?.[currentScreen] ??
          widget.screenPlacements?.[screenId];
        const legacyOrder =
          placement &&
          typeof placement === "object" &&
          "order" in placement &&
          typeof placement.order === "number"
            ? placement.order
            : index;
        const result = state.addItem(currentScreen, descriptor, {
          order: currentItems.length + legacyOrder,
          size:
            placement && typeof placement === "object" && "size" in placement
              ? placement.size
              : widget.size ?? widget.defaultSize,
        });
        if (result.status === "added" || result.status === "duplicate") {
          currentIds.add(widget.id);
        }
      }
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

  const legacyWidgets = widgets.filter(
    (widget) => !customizedWidgetIds.has(widget.id),
  );
  if (legacyWidgets.length === 0) return null;

  return (
    <View className="mb-4">
      {legacyWidgets.map((widget) => (
        <DynamicAddonRenderer
          key={widget.id}
          widget={widget}
          screenId={screenId}
          onHide={() => void hideWidget(widget.id)}
        />
      ))}
    </View>
  );
};

export default InstalledAddonPlacements;
