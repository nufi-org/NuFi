import { useState } from "react";
import type { TFunction } from "i18next";
import useDebounce from "@/src/hooks/useDebounce";
import { useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { getMealTimeMeta } from "./selectionUtils";
import {
  PAGE_SIZE,
  useDisplayedSearchRows,
  useAddMealCategoryFilters,
  useAddMealFilterSignature,
  useAddMealPagination,
  resolveIsPreSearchMode,
} from "./useAddMealFoodSelectionQuery";
import {
  useDrinkFallbackPicks,
  useFoodCategories,
  useFoodHistoryClock,
  usePreSearchRows,
} from "./useAddMealFoodSelectionSources";
import { useAddMealFoodSelectionActions } from "./useAddMealFoodSelectionActions";

interface UseAddMealFoodSelectionOptions {
  isSupplementCategory: boolean;
  isDrinkMode: boolean;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  language: string;
  t: TFunction;
}

const resolveSearchEnabled = (
  isSupplementCategory: boolean,
  isPreSearchMode: boolean,
): boolean => {
  if (isSupplementCategory) return false;
  return !isPreSearchMode;
};

export const useAddMealFoodSelection = ({
  isSupplementCategory,
  isDrinkMode,
  mealMeta,
  language,
  t,
}: UseAddMealFoodSelectionOptions) => {
  const { evaluatedNow, historyRevision, bumpHistoryClock } = useFoodHistoryClock(isSupplementCategory);
  const categories = useFoodCategories({ isSupplementCategory, bumpHistoryClock });
  const drinkFallbackPicks = useDrinkFallbackPicks({ historyRevision, isDrinkMode, language });
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const isPreSearchMode = resolveIsPreSearchMode({ isSupplementCategory, searchTerm, debouncedSearchTerm });
  const filters = useAddMealCategoryFilters({ isDrinkMode, categories });
  const filterSignature = useAddMealFilterSignature({
    debouncedSearchTerm, excludedKey: filters.excludedKey, mealMeta,
  });
  const search = useFoodSearch({
    searchTerm: debouncedSearchTerm, pageSize: PAGE_SIZE,
    excludedCategoryIds: filters.excludedCategoryIds, mealTime: mealMeta.mealTime,
    enabled: resolveSearchEnabled(isSupplementCategory, isPreSearchMode),
  });
  const preSearchRows = usePreSearchRows({
    isSupplementCategory, isPreSearchMode, evaluatedNow, historyRevision, language,
    excludedCategoryIds: filters.excludedCategoryIds, mealMeta, isDrinkMode,
    drinkFallbackPicks, t,
  });
  const pagination = useAddMealPagination({
    filterSignature, isPreSearchMode, results: search.results,
    hasNextPage: search.hasNextPage, isFetchingNextPage: search.isFetchingNextPage,
    fetchNextPage: search.fetchNextPage,
  });
  const displayedSearchRows = useDisplayedSearchRows({
    isSupplementCategory, isPreSearchMode, results: search.results,
    displayCount: pagination.displayCount, t,
  });
  const actions = useAddMealFoodSelectionActions(t);

  return {
    searchTerm, setSearchTerm, ...actions,
    visibleCategories: filters.visibleCategories,
    excludedCategoryIds: filters.excludedCategoryIds,
    handleToggleCategory: filters.handleToggleCategory,
    handleSelectAllCategories: filters.handleSelectAllCategories,
    handleClearAllCategories: filters.handleClearAllCategories,
    handleVoiceSaved: bumpHistoryClock,
    listData: isPreSearchMode ? preSearchRows : displayedSearchRows,
    handleEndReached: pagination.handleEndReached,
    evaluatedNow,
    allCategoriesHidden: filters.allCategoriesHidden,
    isPreSearchMode,
    isError: search.isError, isLoading: search.isLoading,
  };
};
