import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { insertMeal } from "@/src/utils/services";
import useInsertMeal, { type InsertMealVariables } from "./useInsertMeal";

const mockClearLiveMealSnapshotCache = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockSyncUsageSignals = jest.fn();

jest.mock("@/src/utils/nutritionSystem/liveMealSnapshot", () => ({
  clearLiveMealSnapshotCache: () => mockClearLiveMealSnapshotCache(),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({ syncUsageSignals: mockSyncUsageSignals }),
  },
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: (...args: unknown[]) => mockInvalidateQueries(...args),
  },
}));

jest.mock("@/src/utils/services", () => ({
  insertMeal: jest.fn(),
}));

type HookResult = ReturnType<typeof useInsertMeal>;

const initialVariables: InsertMealVariables = {
  foods: [{ id: "food-1", multiplier: 1 }],
  mealTime: "lunch",
  date: new Date("2026-02-03T12:00:00.000Z"),
  consumedAt: "2026-02-03T12:00:00.000Z",
  timezone: "UTC",
  utcOffsetMinutes: 0,
};

const renderHookHarness = (variables?: InsertMealVariables) => {
  let latest!: HookResult;
  const Harness = () => {
    latest = useInsertMeal(variables);
    return null;
  };
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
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
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
      queryClient.clear();
    },
  };
};

const expectCommonInvalidations = () => {
  for (const queryKey of [
    ["meals"],
    ["summary"],
    ["aiRecommendation"],
    ["food", "preSearch"],
    ["food", "search"],
  ]) {
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey });
  }
};

describe("useInsertMeal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockResolvedValue(undefined);
    jest.mocked(insertMeal).mockResolvedValue({
      status: true,
      payload: {
        id: "meal-1",
        consumedAt: "2026-02-03T12:00:00.000Z",
        day: "2026-02-03",
        timezone: "UTC",
        utcOffsetMinutes: 0,
      },
    });
  });

  it("uses initial variables and invalidates the inserted meal day", async () => {
    const harness = renderHookHarness(initialVariables);
    try {
      await act(async () => {
        harness.current.insertMeal();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    } finally {
      harness.unmount();
    }

    expect(insertMeal).toHaveBeenCalledTimes(1);
    expect(jest.mocked(insertMeal).mock.calls[0]?.[0]).toEqual(initialVariables);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["meals", "date", "2026-02-03", "2026-02-03"],
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["summary", "2026-02-03", "2026-02-03"],
    });
    expectCommonInvalidations();
    expect(mockClearLiveMealSnapshotCache).toHaveBeenCalledTimes(1);
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(1);
  });

  it("accepts per-call overrides and skips day invalidation when no day is returned", async () => {
    jest.mocked(insertMeal).mockResolvedValueOnce({
      status: true,
      payload: undefined,
    } as never);
    const override: InsertMealVariables = {
      ...initialVariables,
      foods: [{ id: "food-2", multiplier: 2 }],
      mealTime: "dinner",
      date: new Date("2026-02-04T18:00:00.000Z"),
    };
    const harness = renderHookHarness(initialVariables);
    try {
      let result: unknown;
      await act(async () => {
        result = await harness.current.insertMealAsync(override);
      });
      expect(result).toEqual({ status: true, payload: undefined });
    } finally {
      harness.unmount();
    }

    expect(insertMeal).toHaveBeenCalledTimes(1);
    expect(jest.mocked(insertMeal).mock.calls[0]?.[0]).toEqual(override);
    expect(mockInvalidateQueries).not.toHaveBeenCalledWith({
      queryKey: ["meals", "date", "2026-02-03", "2026-02-03"],
    });
    expectCommonInvalidations();
  });

  it("supports hooks without initial variables", async () => {
    const harness = renderHookHarness();
    try {
      await act(async () => {
        await harness.current.insertMealAsync(initialVariables);
      });
    } finally {
      harness.unmount();
    }
    expect(insertMeal).toHaveBeenCalledTimes(1);
    expect(jest.mocked(insertMeal).mock.calls[0]?.[0]).toEqual(initialVariables);
  });
});

