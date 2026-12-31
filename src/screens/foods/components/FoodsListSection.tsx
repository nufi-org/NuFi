import { memo, useCallback, useMemo, type RefObject } from "react";
import { View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { FoodsListRow } from "../useFoodsScreenState";
import {
  FoodsEmptyState,
  FoodsListRowView,
} from "./FoodsListParts";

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
  const keyExtractor = useCallback((row: FoodsListRow) => row.id, []);
  const getItemType = useCallback((row: FoodsListRow) => row.type, []);

  const renderListRow = useCallback(
    ({ item }: { item: FoodsListRow }) => (
      <FoodsListRowView row={item} isRTL={isRTL} />
    ),
    [isRTL],
  );

  const emptyListComponent = useMemo(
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
      <FlashList
        ref={flashListRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: listTokens.listPaddingTop,
          paddingBottom: listTokens.listPaddingBottom,
        }}
        data={data}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        renderItem={renderListRow}
        onEndReachedThreshold={0.4}
        onEndReached={onEndReached}
        ListEmptyComponent={emptyListComponent}
      />
    </View>
  );
};

export const FoodsListSection = memo(FoodsListSectionComponent);
FoodsListSection.displayName = "FoodsListSection";
