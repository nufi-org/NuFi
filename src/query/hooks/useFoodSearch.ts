import { fetchFoodSearch } from "@/src/utils/services";
import { useInfiniteQuery } from "@tanstack/react-query";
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
  categoryId?: number;
  category?: string;
  category_ar?: string;
}
export type Food = Datum;

export const useFoodSearch = ({
  searchTerm,
  initialPage = 1,
  initialData,
  language: customLanguage,
}: {
  searchTerm: string;
  initialPage?: number;
  initialData?: Datum[];
  language?: string;
}) => {
  const { i18n } = useTranslation();
  const language = customLanguage ?? i18n.language;

  const { data, isError, fetchNextPage, hasNextPage, isLoading } =
    useInfiniteQuery<
      {
        data: Datum[];
        page: number;
      },
      Error
    >({
      queryKey: ["food", "search", searchTerm, language],
      staleTime: 1000 * 60 * 60, // 1 hour
      getNextPageParam: (lastPage) => {
        return lastPage?.data?.length === 20 ? lastPage.page + 1 : undefined;
      },
      initialPageParam: initialPage,
      queryFn: ({ pageParam }) =>
        fetchFoodSearch({
          searchTerm,
          page: Number(pageParam),
          language,
        }),
    });

  const results = useMemo(() => {
    if (initialData) {
      return initialData;
    }
    return data?.pages.flatMap((page) => page.data).filter(Boolean) ?? [];
  }, [data, initialData]);

  return {
    results,
    isLoading,
    isError,
    fetchNextPage,
    hasNextPage,
  };
};
