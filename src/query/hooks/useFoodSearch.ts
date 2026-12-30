import { fetchFoodSearch } from "@/src/utils/services";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export interface Datum {
  carbohydrate: number;
  protein: number;
  fat: number;
  energy: number;
  name: string;
  image: string;
  id: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  searchMetadata?: {
    rank?: number;
    score?: number;
    fromHistory?: boolean;
    historyTier?: 1 | 2 | 3;
    historyFrequency?: number;
  };
  categoryId?: number;
  category?: string;
  category_ar?: string;
  fromHistory?: boolean;
  historyTier?: 1 | 2 | 3;
  historyFrequency?: number;
}
export type Food = Datum;

export const FOOD_SEARCH_PAGE_SIZE = 20;

type FoodSearchPage = {
  data: Datum[];
  page: number;
  hasNextPage?: boolean;
};

function resolveExcludedCategoryKey(excludedCategoryIds?: number[]): string {
  if (!excludedCategoryIds || excludedCategoryIds.length === 0) return "";
  return [...excludedCategoryIds].sort((a, b) => a - b).join(",");
}

function resolveNextPageParam(
  lastPage: FoodSearchPage | undefined,
  pageSize: number,
): number | undefined {
  if (typeof lastPage?.hasNextPage === "boolean") {
    return lastPage.hasNextPage ? lastPage.page + 1 : undefined;
  }
  return lastPage?.data?.length === pageSize ? lastPage.page + 1 : undefined;
}

function useFoodSearchQuery(params: {
  searchTerm: string;
  initialPage: number;
  pageSize: number;
  language: string;
  excludedKey: string;
  excludedCategoryIds?: number[];
  mealTime?: string;
  enabled: boolean;
}) {
  const {
    searchTerm,
    initialPage,
    pageSize,
    language,
    excludedKey,
    excludedCategoryIds,
    mealTime,
    enabled,
  } = params;
  return useInfiniteQuery<FoodSearchPage, Error>({
    queryKey: ["food", "search", searchTerm, language, pageSize, excludedKey, mealTime ?? ""],
    enabled,
    staleTime: 1000 * 30,
    getNextPageParam: (lastPage) => resolveNextPageParam(lastPage, pageSize),
    placeholderData: keepPreviousData,
    initialPageParam: initialPage,
    queryFn: ({ pageParam, signal }) =>
      fetchFoodSearch({
        searchTerm,
        page: Number(pageParam),
        pageSize,
        language,
        excludedCategoryIds,
        mealTime,
        signal,
      }),
  });
}

export const useFoodSearch = ({
  searchTerm,
  initialPage = 1,
  pageSize = FOOD_SEARCH_PAGE_SIZE,
  initialData,
  language: customLanguage,
  excludedCategoryIds,
  mealTime,
  enabled = true,
}: {
  searchTerm: string;
  initialPage?: number;
  pageSize?: number;
  initialData?: Datum[];
  language?: string;
  excludedCategoryIds?: number[];
  mealTime?: string;
  enabled?: boolean;
}) => {
  const { i18n } = useTranslation();
  const language = customLanguage ?? i18n.language;
  const excludedKey = useMemo(
    () => resolveExcludedCategoryKey(excludedCategoryIds),
    [excludedCategoryIds],
  );
  const {
    data,
    isError,
    fetchNextPage,
    hasNextPage,
    isLoading,
    isFetchingNextPage,
  } = useFoodSearchQuery({
    searchTerm,
    initialPage,
    pageSize,
    language,
    excludedKey,
    excludedCategoryIds,
    mealTime,
    enabled,
  });
  const results = useMemo(() => {
    if (initialData) return initialData;
    return data?.pages.flatMap((page) => page.data).filter(Boolean) ?? [];
  }, [data, initialData]);
  return {
    results,
    isLoading,
    isError,
    fetchNextPage,
    hasNextPage: Boolean(hasNextPage),
    isFetchingNextPage,
  };
};
