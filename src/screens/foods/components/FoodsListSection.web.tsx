import { memo, useCallback, useMemo, type RefObject } from "react";
import {
  Platform,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { FoodsListRow } from "../useFoodsScreenState";
import { FoodsEmptyState, FoodsListRowView } from "./FoodsListParts";

const END_REACHED_THRESHOLD_RATIO = 0.4;

type FoodsListSectionProps = {
  flashListRef: RefObject<any>;
  data: FoodsListRow[];
  height: number;
  isRTL: boolean;
  isPreSearchMode: boolean;
  isError: boolean;
  isLoading: boolean;
  allCategoriesHidden: boolean;
  onEndReached: () => void;
};

const FoodsListSectionComponent = ({
  flashListRef,
  data,
  height,
  isRTL,
  isPreSearchMode,
  isError,
  isLoading,
  allCategoriesHidden,
  onEndReached,
}: FoodsListSectionProps) => {
  const tokens = useModeTokens();
  const listTokens = tokens.surfaces.contentList;
  const focusScrollStyle =
    Platform.OS === "web"
      ? ({ scrollPaddingBottom: listTokens.listPaddingBottom } as object)
      : undefined;
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      const viewportHeight = layoutMeasurement.height;
      if (contentSize.height <= viewportHeight) return;
      const distanceFromEnd =
        contentSize.height - (contentOffset.y + viewportHeight);
      if (distanceFromEnd <= viewportHeight * END_REACHED_THRESHOLD_RATIO) {
        onEndReached();
      }
    },
    [onEndReached],
  );

  const emptyListElement = useMemo(
    () => (
      <FoodsEmptyState
        isPreSearchMode={isPreSearchMode}
        isError={isError}
        isLoading={isLoading}
        allCategoriesHidden={allCategoriesHidden}
      />
    ),
    [allCategoriesHidden, isError, isLoading, isPreSearchMode],
  );

  return (
    <View
      className="bg-slate-50/70 dark:bg-black"
      style={{ height, overflow: "hidden" }}
    >
      <ScrollView
        ref={flashListRef}
        style={{ flex: 1, ...focusScrollStyle }}
        contentContainerStyle={
          data.length === 0
            ? {
                flexGrow: 1,
                paddingTop: listTokens.listPaddingTop,
                paddingBottom: listTokens.listPaddingBottom,
              }
            : {
                paddingTop: listTokens.listPaddingTop,
                paddingBottom: listTokens.listPaddingBottom,
              }
        }
        onScroll={handleScroll}
        scrollEventThrottle={100}
        keyboardShouldPersistTaps="handled"
      >
        {data.length === 0
          ? emptyListElement
          : data.map((row) => (
              <FoodsListRowView key={row.id} row={row} isRTL={isRTL} />
            ))}
      </ScrollView>
    </View>
  );
};

export const FoodsListSection = memo(FoodsListSectionComponent);
FoodsListSection.displayName = "FoodsListSection";
