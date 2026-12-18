import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  getAddonScreenPlacements,
  normalizeAddonScreenId,
  getInstalledStandaloneWidgetsForScreen,
  migrateStandaloneAddonPlacementInstanceId,
  removeStandaloneAddonFromScreen,
} from "@/src/utils/addonManager";
import { getUnifiedWidgetRegistry } from "@/src/screens/customization/builtInRegistry";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import {
  resolveSupportedSize,
  useCustomizationStore,
} from "@/src/store/customizationStore";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

interface InstalledAddonPlacementsProps {
  screenId: string;
}

const InstalledAddonPlacements = ({
  screenId,
}: InstalledAddonPlacementsProps) => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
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
      const registryById = new Map(registry.map((entry) => [entry.id, entry]));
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
      const uniqueWidgets = [
        ...new Map(
          installedWidgets.map((widget) => [widget.id, widget]),
        ).values(),
      ];
      for (const widget of uniqueWidgets) {
        const descriptor = registry.find((entry) => entry.id === widget.id);
        if (!descriptor) continue;
        const placements = getAddonScreenPlacements(widget, currentScreen).sort(
          (left, right) => left.order - right.order,
        );
        const existingItems = currentItems
          .filter((item) => item.widgetId === widget.id)
          .sort((left, right) => left.order - right.order);

        for (const [index, placement] of placements.entries()) {
          const existingItem = existingItems[index];
          if (existingItem) {
            if (existingItem.instanceId !== placement.instanceId) {
              await migrateStandaloneAddonPlacementInstanceId(
                widget.id,
                currentScreen,
                placement.instanceId,
                existingItem.instanceId,
              );
            }
            continue;
          }
          const result = state.addItem(currentScreen, descriptor, {
            order: placement.order,
            size: placement.size ?? widget.size ?? widget.defaultSize,
            instanceId: placement.instanceId,
            row: placement.position.y,
            col: placement.position.x,
            checkPrefixConflict: false,
          });
          if (result.status === "added") {
            currentItems = state.layouts[currentScreen] ?? [];
          }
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

  const hideWidget = async (addonId: string, instanceId?: string) => {
    try {
      const currentScreen = normalizeAddonScreenId(screenId);
      const placements = getAddonScreenPlacements(
        widgets.find((widget) => widget.id === addonId) ?? {
          id: addonId,
        },
        currentScreen,
      ).sort((left, right) => left.order - right.order);
      const targetInstanceId =
        instanceId ?? placements[placements.length - 1]?.instanceId;
      await removeStandaloneAddonFromScreen(addonId, screenId, instanceId);
      if (targetInstanceId) {
        useCustomizationStore
          .getState()
          .removeItem(currentScreen, targetInstanceId);
      }
      await loadWidgets();
    } catch (error) {
      console.error(`Could not hide addon ${addonId}:`, error);
    }
  };

  const legacyWidgets = widgets.filter(
    (widget) => !customizedWidgetIds.has(widget.id),
  );
  if (customize === "1") return null;
  if (legacyWidgets.length === 0) return null;

  return (
    <View className="mb-4">
      {legacyWidgets.map((widget) => (
        <DynamicAddonRenderer
          key={widget.instanceId ?? widget.id}
          widget={widget}
          size={
            widget.size === "compact" ||
            widget.size === "half" ||
            widget.size === "full"
              ? widget.size
              : undefined
          }
          screenId={screenId}
          instanceId={widget.instanceId}
          onHide={() => void hideWidget(widget.id, widget.instanceId)}
        />
      ))}
    </View>
  );
};

export default InstalledAddonPlacements;
