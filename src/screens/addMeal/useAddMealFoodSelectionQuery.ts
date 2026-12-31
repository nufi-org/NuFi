import { startTransition, useCallback, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import {
  FOOD_SEARCH_PAGE_SIZE,
  type Datum,
} from "@/src/query/hooks/useFoodSearch";
import type { FoodCategoryFilterOption } from "@/src/utils/usdaDatabase";
import {
  buildDisplayedSearchRows,
  buildExcludedCategoryKey,
  computeAllCategoriesHidden,
  computePaginationState,
  computeVisibleCategories,
} from "./addMealDraftMachine";
import type { getMealTimeMeta } from "./selectionUtils";

export const PAGE_SIZE = FOOD_SEARCH_PAGE_SIZE;

export const resolveIsPreSearchMode = ({
  isSupplementCategory,
  searchTerm,
  debouncedSearchTerm,
}: {
  isSupplementCategory: boolean;
  searchTerm: string;
  debouncedSearchTerm: string;
}): boolean => {
  if (isSupplementCategory) return false;
  if (searchTerm.trim().length === 0) return true;
  return debouncedSearchTerm.trim().length === 0;
};

export const useAddMealCategoryFilters = ({
  isDrinkMode,
  categories,
}: {
  isDrinkMode: boolean;
  categories: FoodCategoryFilterOption[];
}) => {
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<number[]>([]);
  const visibleCategories = useMemo(
    () => computeVisibleCategories(categories, isDrinkMode),
    [categories, isDrinkMode],
  );

  const handleToggleCategory = useCallback((categoryId: number) => {
    startTransition(() => {
      setExcludedCategoryIds((prev) => {
        if (prev.includes(categoryId)) {
          return prev.filter((id) => id !== categoryId);
        }
        return [...prev, categoryId];
      });
    });
  }, []);
  const handleSelectAllCategories = useCallback(
    () => startTransition(() => setExcludedCategoryIds([])),
    [],
  );
  const handleClearAllCategories = useCallback(
    () =>
      startTransition(() =>
        setExcludedCategoryIds(visibleCategories.map((category) => category.id)),
      ),
    [visibleCategories],
  );

  const excludedKey = useMemo(
    () => buildExcludedCategoryKey(excludedCategoryIds),
    [excludedCategoryIds],
  );
  const allCategoriesHidden = computeAllCategoriesHidden(
    visibleCategories,
    excludedCategoryIds,
  );

  return {
    excludedCategoryIds,
    visibleCategories,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    excludedKey,
    allCategoriesHidden,
  };
};

export const useAddMealPagination = ({
  filterSignature,
  isPreSearchMode,
  results,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  filterSignature: string;
  isPreSearchMode: boolean;
  results: Datum[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown> | void;
}) => {
  const [pagination, setPagination] = useState({
    signature: filterSignature,
    count: PAGE_SIZE,
  });
  const displayCount =
    pagination.signature === filterSignature ? pagination.count : PAGE_SIZE;

  const handleEndReached = useCallback(() => {
    if (isPreSearchMode) return;
    const action = computePaginationState({
      prevSignature: pagination.signature,
      prevCount: pagination.count,
      filterSignature,
      pageSize: PAGE_SIZE,
      totalLoaded: results.length,
      hasNextPage: Boolean(hasNextPage),
      isFetchingNextPage,
    });
    if (action.nextCount !== null) {
      setPagination({ signature: filterSignature, count: action.nextCount });
    }
    if (action.shouldFetchNext) {
      void fetchNextPage();
    }
  }, [
    fetchNextPage,
    filterSignature,
    hasNextPage,
    isFetchingNextPage,
    isPreSearchMode,
    pagination.count,
    pagination.signature,
    results.length,
  ]);

  return { displayCount, handleEndReached };
};

export const useDisplayedSearchRows = ({
  isSupplementCategory,
  isPreSearchMode,
  results,
  displayCount,
  t,
}: {
  isSupplementCategory: boolean;
  isPreSearchMode: boolean;
  results: Datum[];
  displayCount: number;
  t: TFunction;
}) => {
  return useMemo(() => {
    if (isSupplementCategory) return [];
    if (isPreSearchMode) return [];
    return buildDisplayedSearchRows({ results, displayCount, t });
  }, [displayCount, isPreSearchMode, isSupplementCategory, results, t]);
};

export const useAddMealFilterSignature = ({
  debouncedSearchTerm,
  excludedKey,
  mealMeta,
}: {
  debouncedSearchTerm: string;
  excludedKey: string;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
}) => `${debouncedSearchTerm}::${excludedKey}::${mealMeta.mealTime}`;
