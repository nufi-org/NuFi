import { clamp } from "lodash";
import React, { useCallback, useMemo, useRef } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { DUMMY_TRANSFORMATION_DATA } from "../dummy_data";
import { Item } from "./Item";
import { TransformationImage } from "./TransformationImage";

type TransformationItem = {
  date: string | null;
  url: string | null;
  weight: number;
};

const TIMELINE_DATA: (TransformationItem | null)[] = [
  null,
  ...DUMMY_TRANSFORMATION_DATA,
  null,
];

const GALLERY_ITEMS = DUMMY_TRANSFORMATION_DATA;

export const TransformationTimeline = () => {
  const { width: viewportWidth } = useWindowDimensions();
  const listRef = useRef<FlatList<TransformationItem>>(null);
  const scrollPosition = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollPosition.value = event.contentOffset.x;
    },
  });

  const snapOffsets = useMemo(
    () => [viewportWidth / 3, (viewportWidth / 3) * 2, viewportWidth],
    [viewportWidth],
  );

  const handleSelectItem = useCallback((index: number) => {
    listRef.current?.scrollToIndex({
      index: clamp(index - 1, 0, TIMELINE_DATA.length - 1),
      animated: true,
    });
  }, []);

  const renderTimelineItem = useCallback(
    ({ item, index }: { item: TransformationItem; index: number }) => (
      <Item
        date={item?.date ?? null}
        url={item?.url ?? null}
        width={viewportWidth}
        weight={item?.weight ?? 0}
        onPress={() => handleSelectItem(index)}
      />
    ),
    [handleSelectItem, viewportWidth],
  );

  return (
    <>
      <View style={{ flex: 1 }}>
        {GALLERY_ITEMS.map((item, index) => (
          <TransformationImage
            key={`image-${index}`}
            index={index}
            scrollPosition={scrollPosition}
            width={viewportWidth}
            url={item.url}
          />
        ))}
      </View>

      <View style={{ height: 96, width: "100%" }}>
        <Animated.FlatList
          ref={listRef}
          data={TIMELINE_DATA as TransformationItem[]}
          horizontal
          pagingEnabled
          snapToOffsets={snapOffsets}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          keyExtractor={(_, index) => index.toString()}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          renderItem={renderTimelineItem}
        />
      </View>
    </>
  );
};
