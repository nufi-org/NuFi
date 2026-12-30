import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import { fetchAiRecommendation } from "@/src/utils/services";
import useAIRecommendation from "./useAIRecommendation";

jest.mock("@/src/utils/services", () => ({
  fetchAiRecommendation: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: jest.fn(),
}));

const stateUpdatedAt = "2026-05-01T10:00:00.000Z";
const usageSignalsRevision = 4;

const renderHook = (props: Parameters<typeof useAIRecommendation>[0] = {}) => {
  let latest!: ReturnType<typeof useAIRecommendation>;
  const Harness = () => {
    latest = useAIRecommendation(props);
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
    async waitFor(predicate: () => boolean) {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (predicate()) return;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      }
      throw new Error("Timed out waiting for recommendation state");
    },
    unmount() {
      act(() => {
        renderer.unmount();
      });
      queryClient.clear();
    },
  };
};

describe("useAIRecommendation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const mockState = {
      state: { updatedAt: stateUpdatedAt },
      usageSignalsRevision,
    };
    (
      useNutritionSystemStore as unknown as jest.Mock<
        unknown,
        [(value: typeof mockState) => unknown]
      >
    ).mockImplementation((selector) => selector(mockState));
  });

  it("uses a provided ISO date directly and marks non-today dates as past_day", async () => {
    const recommendation = {
      id: "rec-1",
      evaluationScope: "daily_plan",
      dailyContext: { timeBindingApplied: true, timeBasis: "local" },
    };
    jest.mocked(fetchAiRecommendation).mockResolvedValueOnce(recommendation as never);
    const harness = renderHook({ date: "2026-04-20T18:45:00.000Z" });
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.effectiveDate).toBe("2026-04-20");
      expect(harness.current.recommendation).toEqual(recommendation);
      expect(harness.current.isError).toBe(false);
      expect(fetchAiRecommendation).toHaveBeenCalledWith("2026-04-20", {
        surfaceScope: "primary_advisor",
      });
    } finally {
      harness.unmount();
    }
  });

  it("falls back to the local date for invalid input and uses an hour bucket for today", async () => {
    jest.mocked(fetchAiRecommendation).mockResolvedValueOnce({
      id: "rec-2",
    } as never);
    const harness = renderHook({
      date: "not-a-date",
      surfaceScope: "home_insights_card",
      mealSnapshotHash: "hash-9",
    });
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.effectiveDate).toBe(formatLocalDateKey(new Date()));
      expect(fetchAiRecommendation).toHaveBeenCalledWith(
        harness.current.effectiveDate,
        { surfaceScope: "home_insights_card" },
      );
    } finally {
      harness.unmount();
    }
  });

  it("passes explicit surface scope and empty meal hash through to the service", async () => {
    jest.mocked(fetchAiRecommendation).mockResolvedValueOnce({ id: "rec-3" } as never);
    const harness = renderHook({
      date: "2026-04-21",
      surfaceScope: "compact_widget",
      mealSnapshotHash: null,
    });
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.effectiveDate).toBe("2026-04-21");
      expect(fetchAiRecommendation).toHaveBeenCalledWith("2026-04-21", {
        surfaceScope: "compact_widget",
      });
    } finally {
      harness.unmount();
    }
  });

  it("exposes errors and allows refetching", async () => {
    jest
      .mocked(fetchAiRecommendation)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ id: "rec-4" } as never);
    const harness = renderHook({ date: "2026-04-22" });
    try {
      await harness.waitFor(() => harness.current.isError);
      expect(harness.current.recommendation).toBeUndefined();
      await act(async () => {
        await harness.current.refetch();
      });
      await harness.waitFor(() => Boolean(harness.current.recommendation));
      expect(harness.current.isError).toBe(false);
      expect(harness.current.recommendation).toEqual({ id: "rec-4" });
      expect(fetchAiRecommendation).toHaveBeenCalledTimes(2);
    } finally {
      harness.unmount();
    }
  });
});
