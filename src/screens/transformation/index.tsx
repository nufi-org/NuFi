import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { clamp } from "lodash";
import { useColorScheme } from "nativewind";
import React, { useEffect, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";

import ScreenView from "@/src/components/ScreenView";
import { Item } from "./components/Item";
import { TransformationImage } from "./components/TransformationImage";
import { DUMMY_TRANSFORMATION_DATA } from "./dummy_data";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { useCustomizationStore } from "@/src/store/customizationStore";

type TransformationItem = {
  date: string | null;
  url: string | null;
  weight: number;
};

const TransformationScreen = () => {
  const { width } = useWindowDimensions();
  const viewportWidth = width;
  const listRef = useRef<FlatList>(null);
  const { colorScheme } = useColorScheme();
  const layout = useCustomizationStore(
    (state) => state.layouts.transformation ?? [],
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);

  useEffect(() => {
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
  }, []);

  const data = [null, ...DUMMY_TRANSFORMATION_DATA, null];

  const scrollPosition = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollPosition.value = event.contentOffset.x;
    },
  });

  const journey = (
    <>
      <View style={{ flex: 1 }}>
        {data
          .filter((i) => i)
          .map((item, index) => (
            <TransformationImage
              key={`image-${index}`}
              index={index}
              scrollPosition={scrollPosition}
              width={viewportWidth}
              url={item?.url ?? null}
            />
          ))}

        {data.length > 2 && (
          <Pressable
            className="absolute bottom-4 right-4 flex-row items-center justify-center gap-2 rounded-full bg-gray-200/80 p-4 dark:bg-gray-800/80"
            onPress={() => {
              // Share functionality here
            }}
          >
            <Ionicons
              name="share-outline"
              size={24}
              color={colorScheme === "dark" ? "white" : "black"}
            />
          </Pressable>
        )}
      </View>

      <View style={{ height: 96, width: "100%" }}>
        <Animated.FlatList
          ref={listRef}
          data={data as TransformationItem[]}
          horizontal
          pagingEnabled
          snapToOffsets={[
            viewportWidth / 3,
            (viewportWidth / 3) * 2,
            viewportWidth,
          ]}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          keyExtractor={(_, i) => i.toString()}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <Item
              {...item}
              width={viewportWidth}
              weight={item?.weight ?? 0}
              onPress={() => {
                listRef.current?.scrollToIndex({
                  index: clamp(index - 1, 0, data.length - 1),
                  animated: true,
                });
              }}
            />
          )}
        />
      </View>
    </>
  );
  const renderWidget = (widgetId: string) => {
    const descriptor = widgets.find((entry) => entry.id === widgetId);
    if (descriptor?.integration?.component === "transformation.timeline") {
      return journey;
    }
    const widget = descriptor?.installedWidget;
    const item = layout.find((entry) => entry.widgetId === widgetId);
    return widget ? (
      <DynamicAddonRenderer
        widget={widget}
        screenId="transformation"
        size={item?.size}
        onHide={() => {
          if (item) removeItem("transformation", item.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable={false}>
        <View className="flex-row items-center justify-end px-4 pb-1 pt-2">
          <Pressable
            className="flex-row items-center gap-2 p-1"
            onPress={() =>
              router.push(
                "/(auth)/(tabs)/(transformation)/transformationMethod",
              )
            }
          >
            <Ionicons
              name="add-circle-outline"
              size={24}
              color={colorScheme === "dark" ? "white" : "black"}
            />
          </Pressable>
        </View>
        <InstalledAddonPlacements screenId="transformation" />
        {layout
          .filter((item) => item.visible)
          .sort((left, right) => left.order - right.order)
          .map((item) => (
            <View key={item.instanceId} style={{ flex: 1 }}>
              {renderWidget(item.widgetId)}
            </View>
          ))}
      </ScreenView>
    </SafeAreaView>
  );
};

export default TransformationScreen;
