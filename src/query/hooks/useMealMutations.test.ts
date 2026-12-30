import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { MealTime } from "@/src/screens/home/types";
import {
  deleteLoggedMealItem,
  moveLoggedMealItemType,
  replaceLoggedMealItem,
  updateLoggedMealConsumedAt,
  updateLoggedMealItemQuantity,
  type LoggedMealItemRef,
} from "@/src/utils/services";
import useMealMutations from "./useMealMutations";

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
  updateLoggedMealItemQuantity: jest.fn(),
  moveLoggedMealItemType: jest.fn(),
  updateLoggedMealConsumedAt: jest.fn(),
  replaceLoggedMealItem: jest.fn(),
  deleteLoggedMealItem: jest.fn(),
}));

type HookResult = ReturnType<typeof useMealMutations>;

const reference: LoggedMealItemRef = {
  storedMealId: "meal-1",
  storedFoodIndex: 0,
  foodId: "food-1",
};

const renderHookHarness = () => {
  let latest!: HookResult;
  const Harness = () => {
    latest = useMealMutations();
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

const runMutation = async (
  action: (api: HookResult) => Promise<unknown>,
) => {
  const harness = renderHookHarness();
  try {
    await act(async () => {
      await action(harness.current);
    });
  } finally {
    harness.unmount();
  }
};

const expectBaseInvalidations = () => {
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

describe("useMealMutations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvalidateQueries.mockResolvedValue(undefined);
    jest.mocked(updateLoggedMealItemQuantity).mockResolvedValue({ status: true });
    jest.mocked(moveLoggedMealItemType).mockResolvedValue({ status: true });
    jest.mocked(replaceLoggedMealItem).mockResolvedValue({ status: true });
    jest.mocked(deleteLoggedMealItem).mockResolvedValue({ status: true });
    jest.mocked(updateLoggedMealConsumedAt).mockResolvedValue({
      status: true,
      previousDay: "2026-01-01",
      nextDay: "2026-01-02",
      affectedDays: ["2026-01-01", "2026-01-02"],
      consumedAt: "2026-01-02T10:00:00.000Z",
      timezone: "UTC",
      utcOffsetMinutes: 0,
      targetMealId: "meal-1",
    });
  });

  it("wires quantity and meal-type mutations into invalidation and usage sync", async () => {
    const harness = renderHookHarness();
    expect(harness.current.isPending).toBe(false);

    await act(async () => {
      await harness.current.updateQuantity({ ref: reference, multiplier: 2 });
      await harness.current.moveMealType({
        ref: reference,
        targetMealTime: MealTime.Dinner,
      });
    });

    expect(updateLoggedMealItemQuantity).toHaveBeenCalledWith({
      ref: reference,
      multiplier: 2,
    });
    expect(moveLoggedMealItemType).toHaveBeenCalledWith({
      ref: reference,
      targetMealTime: MealTime.Dinner,
    });
    expectBaseInvalidations();
    expect(mockClearLiveMealSnapshotCache).toHaveBeenCalledTimes(2);
    expect(mockSyncUsageSignals).toHaveBeenCalledTimes(2);
    harness.unmount();
  });

  it("wires replacement and deletion mutations", async () => {
    const replacementFood = { id: "replacement", multiplier: 1.5 };
    const harness = renderHookHarness();
    try {
      await act(async () => {
        await harness.current.replaceFood({
          ref: reference,
          replacementFood,
          targetMealTime: MealTime.Lunch,
        });
        await harness.current.deleteMealItem({ ref: reference });
      });
    } finally {
      harness.unmount();
    }

    expect(replaceLoggedMealItem).toHaveBeenCalledWith({
      ref: reference,
      replacementFood,
      targetMealTime: MealTime.Lunch,
    });
    expect(deleteLoggedMealItem).toHaveBeenCalledWith({ ref: reference });
    expectBaseInvalidations();
  });

  it("invalidates per-day meal and summary queries for moved timestamps", async () => {
    await runMutation((api) =>
      api.updateConsumedAt({
        ref: reference,
        consumedAt: "2026-01-02T10:00:00.000Z",
        timezone: "UTC",
        utcOffsetMinutes: 0,
      }),
    );

    expect(updateLoggedMealConsumedAt).toHaveBeenCalledWith({
      ref: reference,
      consumedAt: "2026-01-02T10:00:00.000Z",
      timezone: "UTC",
      utcOffsetMinutes: 0,
    });
    for (const day of ["2026-01-01", "2026-01-02"]) {
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: ["meals", "date", day, day],
      });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: ["summary", day, day],
      });
    }
    expectBaseInvalidations();
  });

  it("skips per-day invalidation when affected days are empty", async () => {
    jest.mocked(updateLoggedMealConsumedAt).mockResolvedValueOnce({
      status: true,
      affectedDays: [],
    } as never);

    await runMutation((api) =>
      api.updateConsumedAt({ ref: reference, consumedAt: "2026-01-02" }),
    );

    expect(mockInvalidateQueries).not.toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: expect.arrayContaining(["meals", "date"]),
      }),
    );
    expectBaseInvalidations();
  });
});
