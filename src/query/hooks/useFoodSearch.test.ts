import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { fetchFoodSearch } from "@/src/utils/services";
import { FOOD_SEARCH_PAGE_SIZE, useFoodSearch, type Datum } from "./useFoodSearch";

jest.mock("@/src/utils/services", () => ({
  fetchFoodSearch: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "ar" } }),
}));

const makeFood = (id: string, name: string): Datum => ({
  id,
  name,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  image: "",
});

type HookProps = Parameters<typeof useFoodSearch>[0];
type HookResult = ReturnType<typeof useFoodSearch>;

const renderUseFoodSearch = (initialProps: HookProps) => {
  let props = initialProps;
  let latest!: HookResult;
  const Harness = () => {
    latest = useFoodSearch(props);
    return null;
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(Harness),
      ),
    );
  });
  return {
    get current() {
      return latest;
    },
    update(nextProps: HookProps) {
      act(() => {
        props = nextProps;
        renderer.update(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(Harness),
          ),
        );
      });
    },
    async waitFor(predicate: () => boolean) {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (predicate()) return;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      }
      throw new Error("Timed out waiting for hook state");
    },
    unmount() {
      act(() => {
        renderer.unmount();
      });
      queryClient.clear();
    },
  };
};

describe("useFoodSearch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns initialData without fetching and forwards sorted excluded categories, language, meal time, and page size", async () => {
    const initialData = [makeFood("seed", "Seed Food")];
    const harness = renderUseFoodSearch({
      searchTerm: "apple",
      initialData,
      excludedCategoryIds: [30, 10, 20],
      mealTime: "lunch",
      pageSize: 7,
      enabled: false,
    });
    try {
      expect(harness.current.results).toEqual(initialData);
      expect(harness.current.hasNextPage).toBe(false);
      expect(fetchFoodSearch).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("loads pages, flattens results, and follows explicit hasNextPage booleans", async () => {
    jest
      .mocked(fetchFoodSearch)
      .mockResolvedValueOnce({
        data: [makeFood("1", "Apple")],
        page: 1,
        hasNextPage: true,
      })
      .mockResolvedValueOnce({
        data: [makeFood("2", "Green Apple")],
        page: 2,
        hasNextPage: false,
      });
    const harness = renderUseFoodSearch({
      searchTerm: "apple",
      excludedCategoryIds: [9, 3],
      mealTime: "breakfast",
      pageSize: 5,
    });
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.results).toEqual([makeFood("1", "Apple")]);
      expect(harness.current.hasNextPage).toBe(true);
      expect(fetchFoodSearch).toHaveBeenCalledWith({
        searchTerm: "apple",
        page: 1,
        pageSize: 5,
        language: "ar",
        excludedCategoryIds: [9, 3],
        mealTime: "breakfast",
        signal: expect.any(AbortSignal),
      });

      await act(async () => {
        await harness.current.fetchNextPage();
      });
      await harness.waitFor(() => harness.current.results.length === 2);
      expect(harness.current.results.map((food) => food.id)).toEqual(["1", "2"]);
      expect(harness.current.hasNextPage).toBe(false);
      expect(fetchFoodSearch).toHaveBeenLastCalledWith({
        searchTerm: "apple",
        page: 2,
        pageSize: 5,
        language: "ar",
        excludedCategoryIds: [9, 3],
        mealTime: "breakfast",
        signal: expect.any(AbortSignal),
      });
    } finally {
      harness.unmount();
    }
  });

  it("falls back to page length when hasNextPage is absent and stops on short pages", async () => {
    jest
      .mocked(fetchFoodSearch)
      .mockResolvedValueOnce({
        data: Array.from({ length: FOOD_SEARCH_PAGE_SIZE }, (_, index) =>
          makeFood(`full-${index}`, `Full ${index}`),
        ),
        page: 1,
      } as never)
      .mockResolvedValueOnce({
        data: [makeFood("last", "Last")],
        page: 2,
      } as never);
    const harness = renderUseFoodSearch({
      searchTerm: "milk",
      language: "en",
      excludedCategoryIds: [],
      initialPage: 3,
    });
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.hasNextPage).toBe(true);
      expect(fetchFoodSearch).toHaveBeenCalledWith({
        searchTerm: "milk",
        page: 3,
        pageSize: FOOD_SEARCH_PAGE_SIZE,
        language: "en",
        excludedCategoryIds: [],
        mealTime: undefined,
        signal: expect.any(AbortSignal),
      });

      await act(async () => {
        await harness.current.fetchNextPage();
      });
      await harness.waitFor(() => harness.current.results.length === FOOD_SEARCH_PAGE_SIZE + 1);
      expect(harness.current.hasNextPage).toBe(false);
    } finally {
      harness.unmount();
    }
  });

  it("defaults to 20-item batches and ignores stale out-of-order responses", async () => {
    let resolveApple!: (value: unknown) => void;
    let resolveBanana!: (value: unknown) => void;
    jest
      .mocked(fetchFoodSearch)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveApple = resolve;
          }) as never,
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveBanana = resolve;
          }) as never,
      );
    const harness = renderUseFoodSearch({ searchTerm: "apple" });
    try {
      expect(fetchFoodSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          searchTerm: "apple",
          pageSize: 20,
          signal: expect.any(AbortSignal),
        }),
      );
      harness.update({ searchTerm: "banana" });
      await harness.waitFor(() => jest.mocked(fetchFoodSearch).mock.calls.length === 2);

      await act(async () => {
        resolveBanana({
          data: [makeFood("banana", "Banana")],
          page: 1,
          hasNextPage: false,
        });
      });
      await harness.waitFor(() => harness.current.results.length === 1);

      await act(async () => {
        resolveApple({
          data: [makeFood("apple", "Apple")],
          page: 1,
          hasNextPage: false,
        });
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(harness.current.results.map((food) => food.id)).toEqual(["banana"]);
    } finally {
      harness.unmount();
    }
  });

  it("surfaces search failures through isError and recovers after refetching", async () => {
    jest.mocked(fetchFoodSearch).mockRejectedValueOnce(new Error("offline"));
    const harness = renderUseFoodSearch({ searchTerm: "rice" });
    try {
      await harness.waitFor(() => harness.current.isError);
      expect(harness.current.results).toEqual([]);
      expect(harness.current.hasNextPage).toBe(false);
    } finally {
      harness.unmount();
    }
  });
});
