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

type CustomizationState = ReturnType<typeof useCustomizationStore.getState>;
type LayoutItems = CustomizationState["layouts"][string];
type WidgetRegistry = Awaited<ReturnType<typeof getUnifiedWidgetRegistry>>;

const syncLayoutWithRegistry = (params: {
  state: CustomizationState;
  currentScreen: string;
  registryById: Map<string, WidgetRegistry[number]>;
}) => {
  const { state, currentScreen, registryById } = params;
  const items = state.layouts[currentScreen] ?? [];
  for (const item of items) {
    if (item.source !== "addon") continue;
    const descriptor = registryById.get(item.widgetId);
    if (!descriptor) {
      state.removeItem(currentScreen, item.instanceId);
      continue;
    }
    const supportedSize = resolveSupportedSize(descriptor, item.size);
    if (supportedSize !== item.size) {
      state.resizeItem(currentScreen, item.instanceId, supportedSize, descriptor);
    }
  }
  return state.layouts[currentScreen] ?? [];
};

const syncExistingPlacement = async (params: {
  widgetId: string;
  currentScreen: string;
  placementInstanceId: string;
  existingInstanceId: string;
}) => {
  const { widgetId, currentScreen, placementInstanceId, existingInstanceId } = params;
  if (existingInstanceId === placementInstanceId) return;
  await migrateStandaloneAddonPlacementInstanceId(
    widgetId,
    currentScreen,
    placementInstanceId,
    existingInstanceId,
  );
};

const addPlacementItem = (params: {
  state: CustomizationState;
  currentScreen: string;
  descriptor: WidgetRegistry[number];
  widget: InstalledStandaloneWidget;
  placement: ReturnType<typeof getAddonScreenPlacements>[number];
}) => {
  const { state, currentScreen, descriptor, widget, placement } = params;
  state.addItem(currentScreen, descriptor, {
    order: placement.order,
    size: placement.size ?? widget.size ?? widget.defaultSize,
    instanceId: placement.instanceId,
    row: placement.position.y,
    col: placement.position.x,
    checkPrefixConflict: false,
  });
};

const syncWidgetPlacements = async (params: {
  state: CustomizationState;
  currentScreen: string;
  currentItems: LayoutItems;
  widget: InstalledStandaloneWidget;
  descriptor: WidgetRegistry[number];
}) => {
  const { state, currentScreen, widget, descriptor } = params;
  let { currentItems } = params;
  const placements = getAddonScreenPlacements(widget, currentScreen).sort(
    (left, right) => left.order - right.order,
  );
  const existingItems = currentItems
    .filter((item) => item.widgetId === widget.id)
    .sort((left, right) => left.order - right.order);

  for (const [index, placement] of placements.entries()) {
    const existingItem = existingItems[index];
    if (existingItem) {
      await syncExistingPlacement({
        widgetId: widget.id,
        currentScreen,
        placementInstanceId: placement.instanceId,
        existingInstanceId: existingItem.instanceId,
      });
      continue;
    }
    addPlacementItem({ state, currentScreen, descriptor, widget, placement });
    currentItems = state.layouts[currentScreen] ?? [];
  }
  return currentItems;
};

const dedupeWidgets = (installedWidgets: InstalledStandaloneWidget[]) =>
  [...new Map(installedWidgets.map((widget) => [widget.id, widget])).values()];

const resolveHideTargetInstanceId = (params: {
  widgets: InstalledStandaloneWidget[];
  addonId: string;
  currentScreen: string;
  instanceId?: string;
}) => {
  const { widgets, addonId, currentScreen, instanceId } = params;
  if (instanceId) return instanceId;
  const widget = widgets.find((entry) => entry.id === addonId) ?? { id: addonId };
  const placements = getAddonScreenPlacements(widget, currentScreen).sort(
    (left, right) => left.order - right.order,
  );
  return placements[placements.length - 1]?.instanceId;
};

function resolveRenderableWidgetSize(widget: InstalledStandaloneWidget) {
  if (widget.size === "compact") return widget.size;
  if (widget.size === "half") return widget.size;
  if (widget.size === "full") return widget.size;
  return undefined;
}

const InstalledAddonPlacements = ({ screenId }: InstalledAddonPlacementsProps) => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const [widgets, setWidgets] = useState<InstalledStandaloneWidget[]>([]);
  const layout = useCustomizationStore(
    (state) => state.layouts[normalizeAddonScreenId(screenId)] ?? [],
  );
  const customizedWidgetIds = new Set(
    layout.filter((item) => item.source === "addon").map((item) => item.widgetId),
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
      const registryById = new Map(registry.map((entry) => [entry.id, entry]));
      let currentItems = syncLayoutWithRegistry({ state, currentScreen, registryById });
      for (const widget of dedupeWidgets(installedWidgets)) {
        const descriptor = registry.find((entry) => entry.id === widget.id);
        if (!descriptor) continue;
        currentItems = await syncWidgetPlacements({
          state,
          currentScreen,
          currentItems,
          widget,
          descriptor,
        });
      }
    } catch (error) {
      console.error(`Could not load installed addons for screen ${screenId}:`, error);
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
      const targetInstanceId = resolveHideTargetInstanceId({
        widgets,
        addonId,
        currentScreen,
        instanceId,
      });
      await removeStandaloneAddonFromScreen(addonId, screenId, instanceId);
      if (targetInstanceId) {
        useCustomizationStore.getState().removeItem(currentScreen, targetInstanceId);
      }
      await loadWidgets();
    } catch (error) {
      console.error(`Could not hide addon ${addonId}:`, error);
    }
  };

  const legacyWidgets = widgets.filter((widget) => !customizedWidgetIds.has(widget.id));
  if (customize === "1") return null;
  if (legacyWidgets.length === 0) return null;

  return (
    <View className="mb-4">
      {legacyWidgets.map((widget) => (
        <DynamicAddonRenderer
          key={widget.instanceId ?? widget.id}
          widget={widget}
          size={resolveRenderableWidgetSize(widget)}
          screenId={screenId}
          instanceId={widget.instanceId}
          onHide={() => void hideWidget(widget.id, widget.instanceId)}
        />
      ))}
    </View>
  );
};

export default InstalledAddonPlacements;
