import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import ScreenView from "@/src/components/ScreenView";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  EMPTY_LAYOUT,
  useCustomizationStore,
  type CustomizationState,
  type LayoutItem,
} from "@/src/store/customizationStore";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TransformationTimeline } from "./components/TransformationTimeline";

const selectTransformationLayout = (
  state: CustomizationState,
  isCustomizing: boolean,
): LayoutItem[] => {
  if (state.isEditing && isCustomizing) {
    return (
      state.draftLayouts?.transformation ?? state.layouts.transformation ?? EMPTY_LAYOUT
    );
  }
  return state.layouts.transformation ?? EMPTY_LAYOUT;
};

const TransformationScreen = () => {
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { colorScheme } = useColorScheme();
  const isCustomizing = customize === "1";

  const layout = useCustomizationStore((state) =>
    selectTransformationLayout(state, isCustomizing),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getUnifiedWidgetRegistry("transformation").then(
        (loaded) => {
          if (active) setWidgets(loaded);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, []),
  );

  const widgetsById = useMemo(
    () => new Map(widgets.map((widget) => [widget.id, widget])),
    [widgets],
  );

  const handleOpenAddMethod = useCallback(() => {
    router.push("/(auth)/(tabs)/(transformation)/transformationMethod");
  }, []);

  const renderWidget = useCallback(
    (item: LayoutItem) => {
      const descriptor = widgetsById.get(item.widgetId);
      if (descriptor?.integration?.component === "transformation.timeline") {
        return <TransformationTimeline />;
      }
      const addonWidget = descriptor?.installedWidget;
      if (!addonWidget) {
        return null;
      }
      return (
        <DynamicAddonRenderer
          widget={addonWidget}
          screenId="transformation"
          size={item.size}
          onHide={() => {
            removeItem("transformation", item.instanceId);
          }}
        />
      );
    },
    [removeItem, widgetsById],
  );

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable={isCustomizing}>
        <View className="flex-row items-center justify-end px-4 pb-1 pt-2">
          <Pressable
            className="flex-row items-center gap-2 p-1"
            onPress={handleOpenAddMethod}
          >
            <Ionicons
              name="add-circle-outline"
              size={24}
              color={colorScheme === "dark" ? "white" : "black"}
            />
          </Pressable>
        </View>
        <InstalledAddonPlacements screenId="transformation" />
        <CustomizableScreenLayout
          screenId="transformation"
          items={layout}
          widgets={widgets}
          renderItem={renderWidget}
        />
      </ScreenView>
    </SafeAreaView>
  );
};

export default TransformationScreen;
