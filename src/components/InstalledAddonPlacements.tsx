import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  getAddonScreenPlacements,
  normalizeAddonScreenId,
  getInstalledStandaloneWidgetsForScreen,
  removeStandaloneAddonFromScreen,
} from "@/src/utils/addonManager";
import type { InstalledStandaloneWidget } from "@/src/utils/addonManager";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useCustomizationStore } from "@/src/store/customizationStore";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

interface InstalledAddonPlacementsProps {
  screenId: string;
}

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
  const tokens = useModeTokens();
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
      const installedWidgets = await getInstalledStandaloneWidgetsForScreen(screenId);
      setWidgets(installedWidgets);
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
    <View
      testID="home-addon-placements"
      style={{
        direction: tokens.direction,
        marginBottom: tokens.surfaces.shellWidgets.sectionGap,
      }}
      className="mb-4"
    >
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
