import type { WheelPickerOption } from "@/src/utils/measurementUnits";
import React from "react";
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Text,
  View,
} from "react-native";

const WheelPickerItem = ({
  item,
  index,
  selectedIndex,
  itemHeight,
  onPress,
}: {
  item: WheelPickerOption;
  index: number;
  selectedIndex: number;
  itemHeight: number;
  onPress: (index: number, value: number) => void;
}) => {
  const isSelected = index === selectedIndex;
  return (
    <Pressable
      onPress={() => onPress(index, item.value)}
      style={{ height: itemHeight }}
      className="items-center justify-center px-1"
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        className={
          isSelected
            ? "text-base font-bold text-emerald-700 dark:text-emerald-300"
            : "text-xs font-medium text-gray-400 dark:text-gray-500"
        }
      >
        {item.label}
      </Text>
    </Pressable>
  );
};

const CenterSelectionBand = ({ itemHeight }: { itemHeight: number }) => (
  <View
    style={{
      position: "absolute",
      top: itemHeight,
      left: 4,
      right: 4,
      height: itemHeight,
      zIndex: 1,
      pointerEvents: "none",
    }}
    className="rounded-lg border-y border-emerald-500/40 bg-emerald-500/10 dark:bg-emerald-500/20"
  />
);

export const VerticalWheelPickerView = ({
  options,
  selectedIndex,
  itemHeight,
  unitKey,
  containerHeight,
  listRef,
  onMomentumScrollEnd,
  onScrollEndDrag,
  onScroll,
  handleItemPress,
}: {
  options: WheelPickerOption[];
  selectedIndex: number;
  itemHeight: number;
  unitKey: string;
  containerHeight: number;
  listRef: React.RefObject<FlatList<WheelPickerOption> | null>;
  onMomentumScrollEnd: (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => void;
  onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  handleItemPress: (index: number, value: number) => void;
}) => (
  <View
    style={{ height: containerHeight }}
    className="relative overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
  >
    <CenterSelectionBand itemHeight={itemHeight} />
    <FlatList
      key={unitKey}
      ref={listRef}
      data={options}
      keyExtractor={(item) => `${unitKey}-${item.value}`}
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
      snapToInterval={itemHeight}
      decelerationRate="fast"
      bounces={false}
      initialScrollIndex={selectedIndex}
      initialNumToRender={12}
      maxToRenderPerBatch={16}
      windowSize={5}
      contentContainerStyle={{ paddingVertical: itemHeight }}
      getItemLayout={(_, index) => ({
        length: itemHeight,
        offset: itemHeight * index,
        index,
      })}
      onMomentumScrollEnd={onMomentumScrollEnd}
      onScrollEndDrag={onScrollEndDrag}
      onScroll={onScroll}
      scrollEventThrottle={16}
      renderItem={({ item, index }) => (
        <WheelPickerItem
          item={item}
          index={index}
          selectedIndex={selectedIndex}
          itemHeight={itemHeight}
          onPress={handleItemPress}
        />
      )}
    />
  </View>
);
