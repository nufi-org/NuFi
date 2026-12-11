import type { WheelPickerOption } from "@/src/utils/measurementUnits";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

type VerticalWheelPickerProps = {
  options: WheelPickerOption[];
  selectedValue: number;
  onValueChange: (value: number) => void;
  unitKey: string;
  itemHeight?: number;
};

const DEFAULT_ITEM_HEIGHT = 38;

const VerticalWheelPicker = ({
  options,
  selectedValue,
  onValueChange,
  unitKey,
  itemHeight = DEFAULT_ITEM_HEIGHT,
}: VerticalWheelPickerProps) => {
  const listRef = useRef<FlatList<WheelPickerOption>>(null);
  const webScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetProgrammaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const isProgrammaticScrollRef = useRef(false);
  const lastUnitKeyRef = useRef<string>(unitKey);
  const skipNextEffectRef = useRef<boolean>(false);

  const selectedIndex = useMemo(() => {
    if (options.length === 0) return 0;
    let bestIndex = 0;
    let smallestDiff = Math.abs(options[0].value - selectedValue);
    for (let i = 1; i < options.length; i++) {
      const diff = Math.abs(options[i].value - selectedValue);
      if (diff < smallestDiff) {
        smallestDiff = diff;
        bestIndex = i;
      }
    }
    return bestIndex;
  }, [options, selectedValue]);

  const clearPendingTimers = useCallback(() => {
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
      webScrollTimerRef.current = null;
    }
    if (resetProgrammaticTimerRef.current) {
      clearTimeout(resetProgrammaticTimerRef.current);
      resetProgrammaticTimerRef.current = null;
    }
  }, []);

  const scheduleProgrammaticReset = useCallback((delayMs: number) => {
    if (resetProgrammaticTimerRef.current) {
      clearTimeout(resetProgrammaticTimerRef.current);
    }
    resetProgrammaticTimerRef.current = setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      resetProgrammaticTimerRef.current = null;
    }, delayMs);
  }, []);

  const commitOffset = useCallback(
    (offsetY: number, snapAnimated = false) => {
      if (options.length === 0) return;
      const clampedIndex = Math.min(
        options.length - 1,
        Math.max(0, Math.round(offsetY / itemHeight)),
      );
      if (snapAnimated) {
        isProgrammaticScrollRef.current = true;
        listRef.current?.scrollToOffset({
          offset: clampedIndex * itemHeight,
          animated: true,
        });
        scheduleProgrammaticReset(140);
      }
      const nextOption = options[clampedIndex];
      if (nextOption && nextOption.value !== selectedValue) {
        skipNextEffectRef.current = true;
        onValueChange(nextOption.value);
      }
    },
    [
      itemHeight,
      onValueChange,
      options,
      scheduleProgrammaticReset,
      selectedValue,
    ],
  );

  useEffect(() => {
    const unitChanged = lastUnitKeyRef.current !== unitKey;
    lastUnitKeyRef.current = unitKey;

    if (unitChanged) {
      clearPendingTimers();
    }

    if (skipNextEffectRef.current && !unitChanged) {
      skipNextEffectRef.current = false;
      return;
    }
    skipNextEffectRef.current = false;
    isProgrammaticScrollRef.current = true;
    const targetOffset = selectedIndex * itemHeight;
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({
        offset: targetOffset,
        animated: false,
      });
      scheduleProgrammaticReset(120);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    clearPendingTimers,
    itemHeight,
    scheduleProgrammaticReset,
    selectedIndex,
    unitKey,
  ]);

  useEffect(() => {
    return () => {
      clearPendingTimers();
    };
  }, [clearPendingTimers]);

  const handleMomentumScrollEnd = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (isProgrammaticScrollRef.current) return;
    commitOffset(event.nativeEvent.contentOffset.y);
  };

  const handleScrollEndDrag = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (isProgrammaticScrollRef.current) return;
    const velocityY = Math.abs(event.nativeEvent.velocity?.y ?? 0);
    if (velocityY < 0.08 || Platform.OS === "web") {
      commitOffset(event.nativeEvent.contentOffset.y);
    }
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Platform.OS !== "web" || isProgrammaticScrollRef.current) return;
    const offsetY = event.nativeEvent.contentOffset.y;
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
    }
    webScrollTimerRef.current = setTimeout(() => {
      if (!isProgrammaticScrollRef.current) {
        commitOffset(offsetY, true);
      }
    }, 100);
  };

  const handleItemPress = (index: number, value: number) => {
    isProgrammaticScrollRef.current = true;
    listRef.current?.scrollToOffset({
      offset: index * itemHeight,
      animated: true,
    });
    scheduleProgrammaticReset(180);
    if (value !== selectedValue) {
      skipNextEffectRef.current = true;
      onValueChange(value);
    }
  };

  const containerHeight = itemHeight * 3;

  return (
    <View
      style={{ height: containerHeight }}
      className="relative overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
    >
      {/* Center selection band */}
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
        contentContainerStyle={{
          paddingVertical: itemHeight,
        }}
        getItemLayout={(_, index) => ({
          length: itemHeight,
          offset: itemHeight * index,
          index,
        })}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScrollEndDrag={handleScrollEndDrag}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        renderItem={({ item, index }) => {
          const isSelected = index === selectedIndex;
          return (
            <Pressable
              onPress={() => handleItemPress(index, item.value)}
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
        }}
      />
    </View>
  );
};

export default VerticalWheelPicker;
