import React from "react";
import { ActivityIndicator, FlatList, Text, View } from "react-native";
import type { Datum } from "@/src/query/hooks/useFoodSearch";
import type { EditMealItemDraftController } from "../useEditMealItemDraft";
import { ReplacementFoodRow } from "./ReplacementFoodRow";

const ReplaceEmptyState: React.FC<{
  isLoading: boolean;
  isDark: boolean;
  t: EditMealItemDraftController["t"];
}> = ({ isLoading, isDark, t }) => (
  <View className="items-center justify-center py-10">
    {isLoading ? (
      <ActivityIndicator
        size="small"
        color={isDark ? "#34D399" : "#059669"}
      />
    ) : (
      <Text className="text-sm text-gray-500 dark:text-gray-400">
        {t("foods.noResults")}
      </Text>
    )}
  </View>
);

export const ReplaceResultsList: React.FC<{
  draft: EditMealItemDraftController;
}> = ({ draft }) => {
  const { t, isDark, isRTL, replaceSearch } = draft;
  const handleEndReached = () => {
    if (replaceSearch.hasNextPage && !replaceSearch.isFetchingNextPage) {
      void replaceSearch.fetchNextPage();
    }
  };
  const renderItem = ({ item: food }: { item: Datum }) => (
    <ReplacementFoodRow
      food={food}
      effectiveQty={draft.effectiveQty}
      language={draft.language}
      isRTL={isRTL}
      t={t}
      onSelect={draft.handleSelectReplacement}
    />
  );

  return (
    <FlatList
      data={replaceSearch.results}
      keyExtractor={(entry) => entry.id}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ maxHeight: draft.replaceListMaxHeight }}
      onEndReachedThreshold={0.4}
      onEndReached={handleEndReached}
      ListEmptyComponent={
        <ReplaceEmptyState
          isLoading={replaceSearch.isLoading}
          isDark={isDark}
          t={t}
        />
      }
      renderItem={renderItem}
    />
  );
};
